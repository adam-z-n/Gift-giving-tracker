// Making sense of product links, and ranking store offers against them.
// Pure functions: run in the browser (window.Links) and in Node tests.
(function (root) {
  // Hosts we know, and how their store names appear in Google Shopping results.
  const STORES = [
    [/(^|\.)amazon\.[a-z.]+$|(^|\.)a\.co$|(^|\.)amzn\.(to|com)$/, 'Amazon', 'amazon'],
    [/(^|\.)target\.com$/, 'Target', 'target'],
    [/(^|\.)walmart\.com$/, 'Walmart', 'walmart'],
    [/(^|\.)bestbuy\.com$/, 'Best Buy', 'best buy'],
    [/(^|\.)lego\.com$/, 'LEGO', 'lego'],
    [/(^|\.)ebay\.[a-z.]+$/, 'eBay', 'ebay'],
    [/(^|\.)etsy\.com$/, 'Etsy', 'etsy'],
    [/(^|\.)homedepot\.com$/, 'The Home Depot', 'home depot'],
    [/(^|\.)lowes\.com$/, 'Lowe’s', 'lowe'],
    [/(^|\.)costco\.com$/, 'Costco', 'costco'],
    [/(^|\.)kohls\.com$/, 'Kohl’s', 'kohl'],
    [/(^|\.)macys\.com$/, 'Macy’s', 'macy'],
    [/(^|\.)barnesandnoble\.com$/, 'Barnes & Noble', 'barnes'],
    [/(^|\.)dickssportinggoods\.com$/, 'Dick’s Sporting Goods', 'dick'],
    [/(^|\.)rei\.com$/, 'REI', 'rei'],
    [/(^|\.)apple\.com$/, 'Apple', 'apple'],
    [/(^|\.)nike\.com$/, 'Nike', 'nike'],
    [/(^|\.)crateandbarrel\.com$/, 'Crate & Barrel', 'crate'],
    [/(^|\.)potterybarn(kids)?\.com$/, 'Pottery Barn', 'pottery barn'],
    [/(^|\.)wayfair\.com$/, 'Wayfair', 'wayfair'],
    [/(^|\.)michaels\.com$/, 'Michaels', 'michaels'],
    [/(^|\.)gamestop\.com$/, 'GameStop', 'gamestop'],
    [/(^|\.)nordstrom\.com$/, 'Nordstrom', 'nordstrom'],
  ];

  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase().replace(/^www\d?\./, ''); } catch (e) { return ''; }
  }

  /** { name, key } for a link's store: a known store, or the site's own name. */
  function storeOf(url) {
    const host = hostOf(url);
    if (!host) return null;
    for (const [re, name, key] of STORES) if (re.test(host)) return { name, key };
    const base = host.split('.').slice(-2)[0] || host;
    return { name: base.charAt(0).toUpperCase() + base.slice(1), key: base.toLowerCase() };
  }

  /** Words from a URL slug: 'hape-quadrilla_marble+run' -> 'hape quadrilla marble run'. */
  function slugWords(seg) {
    let s;
    try { s = decodeURIComponent(seg); } catch (e) { s = seg; }
    return s.replace(/\.(html?|aspx?|php|p|product)$/i, '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // A segment that's a code, not words: ids, SKUs, ASINs, "A-12345", "dp", etc.
  function isCode(seg) {
    const w = slugWords(seg);
    if (!w || !/[a-z]/i.test(w) || w.length < 3) return true;
    if (/^(dp|gp|p|ip|s|product|products|item|items|itm|listing|site|w|shop|en us|en|us|c|b|buy|detail|pd)$/i.test(w)) return true;
    if (/^[A-Z0-9]{10}$/.test(seg)) return true; // ASIN
    if (/^A \d+$/i.test(w)) return true; // Target "A-12345"
    if (w.split(' ').length === 1 && /\d/.test(w)) return true; // "12345678", "sku123"
    return false;
  }

  function tidy(words) {
    // Drop trailing ids like "... 75313" or "... 6501234", then capitalise the first letter.
    const s = words.replace(/(\s+[A-Z]?\d[\dA-Z]{3,})+$/i, '').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1, 120) : '';
  }

  /** The product name a link's address spells out, or '' when it has none (e.g. a.co/d/xyz). */
  function nameFromUrl(url) {
    let u;
    try { u = new URL(url); } catch (e) { return ''; }
    const host = hostOf(url);
    const segs = u.pathname.split('/').filter(Boolean);
    let pick = '';
    if (/amazon\./.test(host)) {
      const i = segs.findIndex((s) => s === 'dp' || s === 'gp');
      pick = i > 0 ? segs[i - 1] : '';
    } else if (/target\.com$/.test(host) && segs[0] === 'p') pick = segs[1] || '';
    else if (/walmart\.com$/.test(host) && segs[0] === 'ip') pick = segs.length > 2 ? segs[1] : '';
    else if (/bestbuy\.com$/.test(host) && segs[0] === 'site') pick = segs[1] || '';
    else if (/etsy\.com$/.test(host) && segs[0] === 'listing') pick = segs[2] || '';
    else if (/ebay\./.test(host) && segs[0] === 'itm') pick = segs.length > 2 ? segs[1] : '';
    else if (/costco\.com$/.test(host)) pick = (segs[0] || '').replace(/\.product\..*$/, '');
    if (!pick) pick = segs.filter((s) => !isCode(s)).sort((a, b) => slugWords(b).length - slugWords(a).length)[0] || '';
    if (!pick || isCode(pick)) return '';
    return tidy(slugWords(pick));
  }

  // ----- ranking offers against what we're looking for -----
  const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'for', 'with', 'of', 'to', 'in', 'on', 'by', 'kids', 'kid', 'set', 'new', 'pack', 'pcs', 'piece', 'pieces', 'toy', 'toys', 'gift', 'gifts', 'edition', 'inch', 'in.']);

  function words(s) {
    return String(s || '').toLowerCase().replace(/[®™©]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  }

  /** How much of what we're looking for appears in an offer's title: 0 to 1. */
  function matchScore(wanted, title) {
    const want = [...new Set(words(wanted))];
    if (!want.length) return 1;
    const have = new Set(words(title));
    const hits = want.filter((w) => have.has(w) || [...have].some((h) => h.length > 3 && (h.startsWith(w) || w.startsWith(h)))).length;
    return hits / want.length;
  }

  function sameStore(offerStore, linkStore) {
    if (!linkStore) return false;
    const s = String(offerStore || '').toLowerCase();
    return s.includes(linkStore.key) || s.replace(/[^a-z]/g, '').includes(linkStore.key.replace(/[^a-z]/g, ''));
  }

  /**
   * Orders offers for the chooser: the link's own store first, then close matches cheapest first.
   * Loose matches (under half the words) go in `looser`. Returns { offers, looser, suggested }
   * where suggested are the keys to tick: the link's store plus the cheapest close matches, 3 in all.
   */
  function rankOffers(offers, wanted, linkUrl, keyOf) {
    const linkStore = linkUrl ? storeOf(linkUrl) : null;
    const scored = offers.map((o) => Object.assign({}, o, { score: matchScore(wanted, o.title), yourLink: sameStore(o.store, linkStore) }));
    const close = scored.filter((o) => o.score >= 0.5 || (o.yourLink && o.score >= 0.34));
    const looser = scored.filter((o) => !close.includes(o));
    close.sort((a, b) => Number(b.yourLink) - Number(a.yourLink) || a.price - b.price);
    looser.sort((a, b) => b.score - a.score || a.price - b.price);
    const yours = close.filter((o) => o.yourLink).slice(0, 1);
    const others = close.filter((o) => !yours.includes(o)).slice(0, 3 - yours.length);
    return { offers: close, looser, suggested: yours.concat(others).map(keyOf) };
  }

  const api = { hostOf, storeOf, nameFromUrl, matchScore, rankOffers, words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Links = api;
})(this);
