/**
 * Reads our own pasted product links: the page title (so store search can use the real product
 * name) and, for links we track, the price the page publishes. These are the only store pages we
 * load. Prices for stores found by search always come from SerpApi. Short links (a.co, amzn.to) are followed to the
 * product page. Some stores block this; then the app falls back to the name in the link.
 * Results are cached for 24 hours per link.
 */
var LINK_CACHE_SECONDS = 24 * 3600;
var LINK_MAX_REDIRECTS = 4;
var LINK_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

function decodeEntities_(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(Number(d)); })
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** The best product title in a page: JSON-LD Product name, og:title, twitter:title, then <title>. */
function titleFromHtml_(html) {
  var h = String(html || '').slice(0, 600000);
  var m;
  var ld = h.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (var i = 0; i < ld.length; i++) {
    try {
      var json = JSON.parse(ld[i].replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, ''));
      var nodes = [].concat(json && json['@graph'] ? json['@graph'] : json);
      for (var j = 0; j < nodes.length; j++) {
        var t = nodes[j] && [].concat(nodes[j]['@type'] || []);
        if (t && t.indexOf('Product') !== -1 && nodes[j].name) return decodeEntities_(nodes[j].name);
      }
    } catch (e) { /* not valid JSON: skip */ }
  }
  var metas = [/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i, /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i,
    /<meta[^>]+name=["']twitter:title["'][^>]*content=["']([^"']+)["']/i];
  for (var k = 0; k < metas.length; k++) { m = h.match(metas[k]); if (m) return decodeEntities_(m[1]); }
  m = h.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities_(m[1].replace(/\s+/g, ' ')).trim() : '';
}

/** Pages that are a block, a challenge or an error, not the product. */
function isBlockedTitle_(title) {
  return !title || /robot check|robot or human|captcha|access denied|just a moment|are you a (robot|human)|page not found|not found|^404|forbidden|sorry|unavailable|verify you are|attention required|bot detection/i.test(title);
}

/** Removes store names around a page title: 'Amazon.com: X : Toys & Games', 'X : Target', 'X - Walmart.com'. */
function cleanTitle_(title, host) {
  var t = String(title || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^amazon\.[a-z.]+\s*:\s*/i, '');
  var base = String(host || '').replace(/^www\d?\./, '').split('.').slice(-2)[0] || '';
  var storeish = new RegExp('(' + (base ? base.replace(/[^a-z0-9]/gi, '') + '|' : '') +
    'amazon|target|walmart|best ?buy|lego|ebay|etsy|home depot|costco|kohl|macy|barnes|shop|store|\\.com|official site|toys? (&|and) games|clothing|electronics)', 'i');
  var parts = t.split(/\s+(?:\||-|–|—|:)\s+/);
  while (parts.length > 1 && storeish.test(parts[parts.length - 1])) parts.pop();
  if (parts.length > 1 && /amazon\./i.test(host) && parts[parts.length - 1].split(' ').length <= 4) parts.pop(); // Amazon's category tail
  return parts.join(' - ').replace(/[®™]/g, '').trim().slice(0, 120);
}

/**
 * The price a product page publishes for itself, or null. Reads, in order: JSON-LD Product offers
 * (price, lowPrice), the product:price:amount / og:price:amount meta tags, itemprop="price", and
 * Target's own page data. Pure function, so it can be tested.
 */
function priceFromHtml_(html, host) {
  var h = String(html || '').slice(0, 1500000);
  var num = function (v) {
    var n = Number(String(v === undefined || v === null ? '' : v).replace(/[^0-9.]/g, ''));
    return isFinite(n) && n > 0 && n < 1000000 ? Math.round(n * 100) / 100 : null;
  };
  var ld = h.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (var i = 0; i < ld.length; i++) {
    try {
      var json = JSON.parse(ld[i].replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, ''));
      var nodes = [].concat(json && json['@graph'] ? json['@graph'] : json);
      for (var j = 0; j < nodes.length; j++) {
        var t = nodes[j] && [].concat(nodes[j]['@type'] || []);
        if (!t || t.indexOf('Product') === -1 || !nodes[j].offers) continue;
        var offers = [].concat(nodes[j].offers);
        for (var k = 0; k < offers.length; k++) {
          var o = offers[k] || {};
          var v = num(o.price) || num(o.lowPrice) || num(o.priceSpecification && [].concat(o.priceSpecification)[0].price);
          if (v) return v;
        }
      }
    } catch (e) { /* not valid JSON: skip */ }
  }
  var metas = [/<meta[^>]+(?:property|name)=["'](?:product|og):price:amount["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:product|og):price:amount["']/i,
    /itemprop=["']price["'][^>]*content=["']([^"']+)["']/i];
  for (var m = 0; m < metas.length; m++) { var hit = h.match(metas[m]); if (hit && num(hit[1])) return num(hit[1]); }
  if (/target\.com$/i.test(host || '')) {
    var tgt = h.match(/\\?"current_retail\\?"\s*:\s*([0-9.]+)/);
    if (tgt && num(tgt[1])) return num(tgt[1]);
  }
  return null;
}

/** Loads a page once, following up to 4 redirects. Returns { finalUrl, host, html } (html '' if it failed). */
function fetchPage_(url) {
  var current = url;
  var out = { finalUrl: url, host: '', html: '' };
  try {
    for (var hop = 0; hop <= LINK_MAX_REDIRECTS; hop++) {
      var res = UrlFetchApp.fetch(current, {
        muteHttpExceptions: true, followRedirects: false, validateHttpsCertificates: true,
        headers: { 'User-Agent': LINK_USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html' }
      });
      var code = res.getResponseCode();
      if (code >= 300 && code < 400) {
        var headers = res.getHeaders() || {};
        var loc = headers.Location || headers.location;
        if (!loc) break;
        current = /^https?:\/\//i.test(loc) ? loc : current.replace(/^(https?:\/\/[^\/]+).*$/i, '$1') + (loc.charAt(0) === '/' ? '' : '/') + loc;
        out.finalUrl = current;
        continue;
      }
      if (code === 200) out.html = res.getContentText();
      break;
    }
  } catch (e) {
    console.warn('Loading ' + url + ' failed: ' + e);
  }
  out.host = (out.finalUrl.match(/^https?:\/\/([^\/?#]+)/i) || [])[1] || '';
  return out;
}

/** The price on a page right now: { price (number or null), finalUrl }. Never cached. */
function pagePrice_(url) {
  var page = fetchPage_(url);
  var title = titleFromHtml_(page.html);
  var blocked = !page.html || (isBlockedTitle_(title) && !/<script[^>]+ld\+json/i.test(page.html));
  return { price: blocked ? null : priceFromHtml_(page.html, page.host), finalUrl: page.finalUrl };
}

/** Looks up a link: { title, finalUrl, price } with '' / null when the page wouldn't say. Cached 24 hours. */
function lookupLink_(url) {
  var start = url_(url);
  if (!start) throw new AppError('invalid', 'Paste a link that starts with http:// or https://');
  var cache = CacheService.getScriptCache();
  var cacheKey = 'link2:' + sha256_(start);
  var hit = cache.get(cacheKey);
  if (hit) return JSON.parse(hit);
  var page = fetchPage_(start);
  var raw = titleFromHtml_(page.html);
  var blocked = !page.html || isBlockedTitle_(raw);
  var result = {
    title: blocked ? '' : cleanTitle_(raw, page.host),
    finalUrl: page.finalUrl,
    price: blocked ? null : priceFromHtml_(page.html, page.host)
  };
  cache.put(cacheKey, JSON.stringify(result), LINK_CACHE_SECONDS);
  return result;
}
