// Several links per item, watching the price on our own links, and the version 5 migration.
// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { createBackend } = require('./fake-gas');
const { loadScripts } = require('./helpers');

const A = 'adam@example.com|Adam';
const B = 'partner@example.com|Sam';
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r.error)); return r.data; };
const s = loadScripts(['LinkLookup.js']);

const LINK = 'https://www.target.com/p/marble-run/-/A-123';
const page = (price) => ({ status: 200, body: `<title>Marble Run : Target</title><script type="application/ld+json">{"@type":"Product","name":"Marble Run","offers":{"@type":"Offer","price":"${price}"}}</script>` });

function newList(call, visibility = 'shared') {
  return ok(call(A, 'saveList', { name: 'Christmas', visibility })).list;
}

test('reads the price a page publishes', () => {
  assert.strictEqual(s.priceFromHtml_(page('42.99').body, 'www.target.com'), 42.99);
  assert.strictEqual(s.priceFromHtml_('<script type="application/ld+json">[{"@type":["Product"],"offers":[{"lowPrice":19}]}]</script>'), 19);
  assert.strictEqual(s.priceFromHtml_('<meta property="product:price:amount" content="1,299.00">'), 1299);
  assert.strictEqual(s.priceFromHtml_('<meta content="15.5" property="og:price:amount">'), 15.5);
  assert.strictEqual(s.priceFromHtml_('<span itemprop="price" content="7.25">$7.25</span>'), 7.25);
  assert.strictEqual(s.priceFromHtml_('{"price":{"current_retail":34.99}}', 'www.target.com'), 34.99);
  assert.strictEqual(s.priceFromHtml_('<title>No price here</title>'), null);
  assert.strictEqual(s.priceFromHtml_('<script type="application/ld+json">{"@type":"Product","offers":{"price":"0"}}</script>'), null);
});

test('lookupLink returns the price along with the title', () => {
  const b = createBackend();
  b.fakePages[LINK] = page('42.99');
  const d = ok(b.call(A, 'lookupLink', { url: LINK }));
  assert.strictEqual(d.title, 'Marble Run');
  assert.strictEqual(d.price, 42.99);
});

test('an item keeps several links in order; a tracked link watches its price', () => {
  const b = createBackend();
  const list = newList(b.call);
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Marble run', assignee: 'partner@example.com', links: [
    { url: LINK, track: true, price: 42.99 },
    { url: 'https://www.etsy.com/listing/1/marble', track: false },
  ] }));
  assert.strictEqual(r.item.assignee, 'partner@example.com');
  assert.strictEqual(r.item.url, LINK);
  assert.strictEqual(r.item.watch, true);
  assert.deepStrictEqual(r.links.map((l) => l.store), ['Target', 'Etsy']);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].kind, 'page');
  assert.strictEqual(r.sources[0].link_id, r.links[0].id);
  assert.strictEqual(r.sources[0].current_price, 42.99);

  // Both of us see the links.
  const boot = ok(b.call(B, 'bootstrap'));
  assert.strictEqual(boot.links.length, 2);

  // Reorder and stop tracking: the page source goes, links stay.
  const r2 = ok(b.call(A, 'saveItem', { id: r.item.id, name: 'Marble run', links: [
    { id: r.links[1].id, url: r.links[1].url },
    { id: r.links[0].id, url: LINK, track: false },
  ] }));
  assert.deepStrictEqual(r2.links.map((l) => l.store), ['Etsy', 'Target']);
  assert.strictEqual(r2.sources.length, 0);
  assert.strictEqual(r2.item.watch, false);
  assert.strictEqual(r2.item.url, 'https://www.etsy.com/listing/1/marble');

  // Removing a link removes it.
  const r3 = ok(b.call(A, 'saveItem', { id: r.item.id, name: 'Marble run', links: [] }));
  assert.strictEqual(r3.links.length, 0);
  assert.strictEqual(r3.item.url, '');
});

test('store search sources and link sources live side by side', () => {
  const b = createBackend();
  const list = newList(b.call);
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Marble run', links: [{ url: LINK, track: true, price: 42.99 }] }));
  const offer = { store: 'Walmart', title: 'Marble run', price: 46, product_id: 'pid-walmart', url: 'https://www.google.com/shopping/product/3' };
  const r2 = ok(b.call(A, 'saveItem', { id: r.item.id, name: 'Marble run', sources: [offer] }));
  assert.deepStrictEqual(r2.sources.map((x) => x.kind).sort(), ['page', 'shopping']);
  // Choosing no stores from search leaves the link's watch alone.
  const r3 = ok(b.call(A, 'saveItem', { id: r.item.id, name: 'Marble run', sources: [] }));
  assert.deepStrictEqual(r3.sources.map((x) => x.kind), ['page']);
});

test('Check price reads the page again and records a change', () => {
  const b = createBackend();
  const list = newList(b.call);
  b.fakePages[LINK] = page('42.99');
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Marble run', links: [{ url: LINK, track: true }] }));
  assert.strictEqual(r.sources[0].current_price, '');
  let c = ok(b.call(B, 'checkLinkPrice', { link_id: r.links[0].id }));
  assert.strictEqual(c.found, true);
  assert.strictEqual(c.source.current_price, 42.99);
  assert.strictEqual(c.source.first_price, 42.99);
  b.fakePages[LINK] = page('36.50');
  c = ok(b.call(A, 'checkLinkPrice', { link_id: r.links[0].id }));
  assert.strictEqual(c.source.current_price, 36.5);
  assert.strictEqual(c.source.lowest_price, 36.5);
  assert.strictEqual(c.source.first_price, 42.99);
  assert.strictEqual(b.ss.getSheetByName('PriceHistory').data.length - 1, 2);

  // A page that won't say: found false, nothing changes.
  b.fakePages[LINK] = { status: 200, body: '<title>Robot or human?</title>' };
  c = ok(b.call(A, 'checkLinkPrice', { link_id: r.links[0].id }));
  assert.strictEqual(c.found, false);
  assert.strictEqual(c.source.current_price, 36.5);
});

test('typing a price in works when the page will not say', () => {
  const b = createBackend();
  const list = newList(b.call);
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Kite', links: [{ url: 'https://shop.example.com/kite', track: true }] }));
  const s1 = ok(b.call(A, 'setLinkPrice', { link_id: r.links[0].id, price: '$24.00' })).source;
  assert.strictEqual(s1.current_price, 24);
  assert.strictEqual(s1.price_note, 'entered');
  assert.match(b.call(A, 'setLinkPrice', { link_id: r.links[0].id, price: '' }).error.message, /price/);
});

test('links on an Only me list are private', () => {
  const b = createBackend();
  const list = newList(b.call, 'private');
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Kite', links: [{ url: 'https://shop.example.com/kite', track: true }] }));
  assert.strictEqual(ok(b.call(B, 'bootstrap')).links.length, 0);
  assert.strictEqual(b.call(B, 'checkLinkPrice', { link_id: r.links[0].id }).error.code, 'not_found');
  assert.strictEqual(b.call(B, 'setLinkPrice', { link_id: r.links[0].id, price: 3 }).error.code, 'not_found');
});

test('a quick purchase needs nothing but the item, and deleting an item removes its links', () => {
  const b = createBackend();
  const list = newList(b.call);
  const r = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Kite', links: [{ url: 'https://shop.example.com/kite', track: true, price: 9 }] }));
  const bought = ok(b.call(B, 'markBought', { item_id: r.item.id }));
  assert.strictEqual(bought.item.status, 'bought');
  assert.strictEqual(bought.item.watch, false);
  assert.strictEqual(bought.purchase.paid_by, '');
  assert.strictEqual(ok(b.call(A, 'unmarkBought', { item_id: r.item.id })).item.watch, true);
  ok(b.call(A, 'deleteItem', { id: r.item.id }));
  const boot = ok(b.call(A, 'bootstrap'));
  assert.strictEqual(boot.links.length, 0);
  assert.strictEqual(boot.sources.length, 0);
});

test('version 5 moves each item\'s old single link into the Links tab, once', () => {
  const b = createBackend();
  const list = newList(b.call);
  const item = ok(b.call(A, 'saveItem', { list_id: list.id, name: 'Kite', url: 'https://shop.example.com/kite' })).item;
  // Pretend the sheet was made by version 4: no links yet, sources without a kind.
  b.ss.getSheetByName('Links').data.splice(1);
  b.props.SCHEMA_VERSION = '4';
  b.ctx.SS_ = null;
  let boot = ok(b.call(A, 'bootstrap'));
  assert.deepStrictEqual(boot.links.map((l) => [l.item_id, l.url]), [[item.id, 'https://shop.example.com/kite']]);
  b.props.SCHEMA_VERSION = '4';
  b.ctx.SS_ = null;
  boot = ok(b.call(A, 'bootstrap'));
  assert.strictEqual(boot.links.length, 1);
});
