/**
 * Store search with SerpApi's Google Shopping engine.
 *
 * - The SERPAPI_KEY Script Property holds the key. Without it, searching says it isn't set up.
 * - Searches are counted per calendar month in the Settings tab (key "serpapi_calls:YYYY-MM").
 *   At SERPAPI_MONTHLY_LIMIT (default 250, the free plan) searching stops until next month.
 * - The same search within 6 hours is answered from a cache and costs nothing.
 */
var SERPAPI_URL = 'https://serpapi.com/search.json';
var SERP_CACHE_SECONDS = 6 * 3600;
var SERP_MAX_OFFERS = 15;

function serpKey_() {
  return String(PropertiesService.getScriptProperties().getProperty('SERPAPI_KEY') || '').trim();
}

function serpLimit_() {
  var n = Number(PropertiesService.getScriptProperties().getProperty('SERPAPI_MONTHLY_LIMIT'));
  return n > 0 ? Math.floor(n) : 250;
}

function serpMonthKey_() {
  return 'serpapi_calls:' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
}

// ----- Settings tab (key/value) -----
function settingGet_(key) {
  var row = readAll_('Settings').filter(function (r) { return r.key === key; })[0];
  return row ? row.value : '';
}

function settingSet_(key, value) {
  return withLock_(function () {
    var row = readAll_('Settings').filter(function (r) { return r.key === key; })[0];
    var sheet = sheet_('Settings');
    if (row) sheet.getRange(row._row, 2, 1, 1).setValues([[value]]);
    else sheet.appendRow([key, value]);
    dropSnapshot_();
  });
}

/** { configured, used, limit } for this month. */
/** settingsRows: the Settings tab if already read (from the snapshot), to save a read. */
function serpUsage_(settingsRows) {
  var row = settingsRows ? settingsRows.filter(function (r) { return r.key === serpMonthKey_(); })[0] : null;
  var used = settingsRows ? (row ? row.value : '') : settingGet_(serpMonthKey_());
  return { configured: !!serpKey_(), used: Number(used) || 0, limit: serpLimit_() };
}

function countSerpCall_() {
  return withLock_(function () {
    var key = serpMonthKey_();
    var used = (Number(settingGet_(key)) || 0) + 1;
    settingSet_(key, used);
    return used;
  });
}

function priceNumber_(v) {
  if (typeof v === 'number') return v;
  var n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  return isFinite(n) ? n : 0;
}

/**
 * Turns a SerpApi Google Shopping response into offers:
 * [{ store, title, price, old_price, product_id, url, note }], cheapest first, one per store+title.
 * Pure function, so it can be tested.
 */
function parseShopping_(json) {
  var raw = [].concat(json && json.shopping_results || []);
  (json && json.categorized_shopping_results || []).forEach(function (c) { raw = raw.concat(c.shopping_results || []); });
  var best = {};
  raw.forEach(function (r) {
    var price = r.extracted_price !== undefined ? Number(r.extracted_price) : priceNumber_(r.price);
    if (!r.source || !(price > 0)) return;
    var old = r.extracted_old_price !== undefined ? Number(r.extracted_old_price) : priceNumber_(r.old_price);
    var offer = {
      store: String(r.source).slice(0, 80),
      title: String(r.title || '').slice(0, 200),
      price: Math.round(price * 100) / 100,
      old_price: old > price ? Math.round(old * 100) / 100 : '',
      product_id: String(r.product_id || '').slice(0, 200),
      url: String(r.product_link || r.link || ''),
      note: String(r.delivery || (old > price ? 'On sale' : '') || '').slice(0, 80)
    };
    var key = (offer.store + '|' + offer.title).toLowerCase();
    if (!best[key] || best[key].price > offer.price) best[key] = offer;
  });
  return Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return a.price - b.price; })
    .slice(0, SERP_MAX_OFFERS);
}

/** Runs (or reuses) a Google Shopping search. Returns { query, offers, usage, cached }. */
function searchPrices_(query) {
  var q = text_(query, 'Search', 120, true);
  var key = serpKey_();
  if (!key) throw new AppError('not_configured', 'Price search isn’t set up yet. Add SERPAPI_KEY in Script Properties.');

  var cache = CacheService.getScriptCache();
  var cacheKey = 'serp:' + sha256_(q.toLowerCase());
  var hit = cache.get(cacheKey);
  if (hit) return { query: q, offers: JSON.parse(hit), usage: serpUsage_(), cached: true };

  var usage = serpUsage_();
  if (usage.used >= usage.limit) {
    throw new AppError('budget', 'You’ve used all ' + usage.limit + ' price searches for this month. Save the link only for now; searching starts again next month.');
  }

  var url = SERPAPI_URL + '?engine=google_shopping&gl=us&hl=en&q=' + encodeURIComponent(q) + '&api_key=' + encodeURIComponent(key);
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  var body = {};
  try { body = JSON.parse(res.getContentText()); } catch (e) { body = {}; }
  if (res.getResponseCode() !== 200 || body.error) {
    var msg = String(body.error || ('HTTP ' + res.getResponseCode()));
    if (/(no|any) results/i.test(msg)) return { query: q, offers: [], usage: usage, cached: false };
    if (/invalid api key/i.test(msg)) throw new AppError('not_configured', 'The SerpApi key in Script Properties isn’t valid.');
    throw new AppError('search_failed', 'Price search didn’t work just now (' + msg.slice(0, 120) + '). Try again, or save the link only.');
  }
  var used = countSerpCall_();
  var offers = parseShopping_(body);
  cache.put(cacheKey, JSON.stringify(offers), SERP_CACHE_SECONDS);
  return { query: q, offers: offers, usage: { configured: true, used: used, limit: usage.limit }, cached: false };
}
