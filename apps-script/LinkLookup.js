/**
 * Reads a pasted product link's page title, once, so store search can use the real
 * product name. This is the one place we load a store's page, and only its title:
 * prices always come from SerpApi. Short links (a.co, amzn.to) are followed to the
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

/** Looks up a link: { title, finalUrl } with title '' when the page wouldn't say. */
function lookupLink_(url) {
  var start = url_(url);
  if (!start) throw new AppError('invalid', 'Paste a link that starts with http:// or https://');
  var cache = CacheService.getScriptCache();
  var cacheKey = 'link:' + sha256_(start);
  var hit = cache.get(cacheKey);
  if (hit) return JSON.parse(hit);

  var current = start;
  var result = { title: '', finalUrl: start };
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
        result.finalUrl = current;
        continue;
      }
      if (code === 200) {
        var raw = titleFromHtml_(res.getContentText());
        var host = (current.match(/^https?:\/\/([^\/?#]+)/i) || [])[1] || '';
        result.title = isBlockedTitle_(raw) ? '' : cleanTitle_(raw, host);
      }
      break;
    }
  } catch (e) {
    console.warn('lookupLink failed for ' + start + ': ' + e);
  }
  cache.put(cacheKey, JSON.stringify(result), LINK_CACHE_SECONDS);
  return result;
}
