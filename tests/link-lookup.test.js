// Reading a pasted link's page title (apps-script/LinkLookup.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { createBackend } = require('./fake-gas');
const { loadScripts } = require('./helpers');

const A = 'adam@example.com|Adam';
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r.error)); return r.data; };
const s = loadScripts(['LinkLookup.js']);

test('finds the product name: JSON-LD first, then og:title, then <title>', () => {
  const ld = '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"Hape Quadrilla &amp; Friends"}]}</script><meta property="og:title" content="Other">';
  assert.strictEqual(s.titleFromHtml_(ld), 'Hape Quadrilla & Friends');
  assert.strictEqual(s.titleFromHtml_('<meta property="og:title" content="Kite &#39;Red&#39;"><title>x</title>'), "Kite 'Red'");
  assert.strictEqual(s.titleFromHtml_('<head><title>\n  Kite\n</title>'), 'Kite');
  assert.strictEqual(s.titleFromHtml_('<script type="application/ld+json">{broken</script><title>Fallback</title>'), 'Fallback');
});

test('strips store names from titles', () => {
  const cases = [
    ['Amazon.com: Hape Quadrilla Wooden Marble Run : Toys & Games', 'amazon.com', 'Hape Quadrilla Wooden Marble Run'],
    ['LEGO Star Wars Mandalorian Starfighter 75325 : Target', 'www.target.com', 'LEGO Star Wars Mandalorian Starfighter 75325'],
    ['Franklin Sports Street Hockey Goal Set - Walmart.com', 'www.walmart.com', 'Franklin Sports Street Hockey Goal Set'],
    ['Nintendo Switch – OLED Model White - Best Buy', 'www.bestbuy.com', 'Nintendo Switch - OLED Model White'],
    ['Millennium Falcon™ 75192 | Star Wars™ | Buy online at the Official LEGO® Shop US', 'www.lego.com', 'Millennium Falcon 75192 - Star Wars'],
    ['Quadrilla Rally - Hape Toys', 'shop.hape.com', 'Quadrilla Rally'],
  ];
  for (const [t, host, want] of cases) assert.strictEqual(s.cleanTitle_(t, host), want, t);
});

test('block pages and errors count as no title', () => {
  for (const t of ['Robot Check', 'Access Denied', 'Just a moment...', 'Page Not Found | Target', '']) assert.ok(s.isBlockedTitle_(t), t);
  assert.ok(!s.isBlockedTitle_('Hape Marble Run'));
});

test('lookupLink follows short links and returns the clean title', () => {
  const b = createBackend();
  b.fakePages['https://a.co/d/abc123'] = { status: 301, headers: { Location: 'https://www.amazon.com/Hape-Quadrilla/dp/B00B1GFWHI' } };
  b.fakePages['https://www.amazon.com/Hape-Quadrilla/dp/B00B1GFWHI'] = { status: 200, body: '<title>Amazon.com: Hape Quadrilla Wooden Marble Run : Toys &amp; Games</title>' };
  const d = ok(b.call(A, 'lookupLink', { url: 'https://a.co/d/abc123' }));
  assert.strictEqual(d.title, 'Hape Quadrilla Wooden Marble Run');
  assert.strictEqual(d.finalUrl, 'https://www.amazon.com/Hape-Quadrilla/dp/B00B1GFWHI');
});

test('a blocked or failing page gives no title (the app falls back to the link) and is cached', () => {
  const b = createBackend();
  b.fakePages['https://www.walmart.com/ip/x/1'] = { status: 200, body: '<title>Robot or human?</title><h1>Are you a human?</h1>' };
  b.fakePages['https://broken.example.com/p'] = { throws: 'DNS error' };
  assert.strictEqual(ok(b.call(A, 'lookupLink', { url: 'https://www.walmart.com/ip/x/1' })).title, '');
  assert.strictEqual(ok(b.call(A, 'lookupLink', { url: 'https://broken.example.com/p' })).title, '');
  const before = b.fetches.length;
  ok(b.call(A, 'lookupLink', { url: 'https://broken.example.com/p' }));
  assert.strictEqual(b.fetches.length, before, 'second lookup comes from the cache');
});

test('lookupLink refuses non-links and needs sign-in; it never uses a SerpApi search', () => {
  const b = createBackend(undefined, { SERPAPI_KEY: 'k' });
  assert.strictEqual(b.call(A, 'lookupLink', { url: 'javascript:alert(1)' }).error.code, 'invalid');
  assert.strictEqual(b.call('stranger@example.com', 'lookupLink', { url: 'https://x.com' }).error.code, 'not_allowed');
  b.fakePages['https://shop.example.com/kite'] = { status: 200, body: '<title>Kite - Example Shop</title>' };
  assert.strictEqual(ok(b.call(A, 'lookupLink', { url: 'https://shop.example.com/kite' })).title, 'Kite');
  assert.strictEqual(ok(b.call(A, 'bootstrap')).priceSearch.used, 0);
});
