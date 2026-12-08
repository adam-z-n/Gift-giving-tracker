// Store search and watched stores (apps-script/PriceSearch.js, saveItem). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { createBackend } = require('./fake-gas');
const { loadScripts } = require('./helpers');

const A = 'adam@example.com|Adam';
const B = 'partner@example.com|Sam';
const KEY = { SERPAPI_KEY: 'test-key' };
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r.error)); return r.data; };
const plain = (x) => JSON.parse(JSON.stringify(x));

test('parses Google Shopping results: cheapest first, one per store and title, priced offers only', () => {
  const s = loadScripts(['PriceSearch.js']);
  const offers = plain(s.parseShopping_({
    shopping_results: [
      { title: 'Kite', source: 'Target', extracted_price: 30, product_id: 'p1', product_link: 'https://g/1' },
      { title: 'Kite', source: 'Target', extracted_price: 25, product_id: 'p2', product_link: 'https://g/2' },
      { title: 'Kite', source: 'Amazon.com', price: '$1,019.99', delivery: 'Free delivery' },
      { title: 'Kite', source: 'Shop', extracted_price: 20, extracted_old_price: 28 },
      { title: 'Kite', source: 'NoPrice' },
    ],
    categorized_shopping_results: [{ shopping_results: [{ title: 'Kite 2', source: 'Walmart', extracted_price: 22 }] }],
  }));
  assert.deepStrictEqual(offers.map((o) => [o.store, o.price]), [['Shop', 20], ['Walmart', 22], ['Target', 25], ['Amazon.com', 1019.99]]);
  assert.strictEqual(offers[0].note, 'On sale');
  assert.strictEqual(offers[0].old_price, 28);
  assert.strictEqual(offers[3].note, 'Free delivery');
});

test('without SERPAPI_KEY, searching says it isn’t set up (and costs nothing)', () => {
  const b = createBackend();
  const r = b.call(A, 'searchPrices', { query: 'Marble run' });
  assert.strictEqual(r.error.code, 'not_configured');
  assert.strictEqual(b.fetches.length, 0);
  assert.strictEqual(ok(b.call(A, 'bootstrap')).priceSearch.configured, false);
});

test('a search returns offers and counts against this month’s budget', () => {
  const b = createBackend(undefined, KEY);
  const d = ok(b.call(A, 'searchPrices', { query: 'Wooden marble run' }));
  assert.deepStrictEqual(d.offers.map((o) => o.store), ['Target', 'Amazon.com', 'Walmart', 'Toy Shop']);
  assert.strictEqual(d.offers[0].price, 42.99);
  assert.deepStrictEqual([d.usage.used, d.usage.limit], [1, 250]);
  assert.match(b.fetches[0], /engine=google_shopping/);
  assert.match(b.fetches[0], /q=Wooden%20marble%20run/);
});

test('the same search within 6 hours uses the cache and costs nothing', () => {
  const b = createBackend(undefined, KEY);
  ok(b.call(A, 'searchPrices', { query: 'Kite' }));
  const again = ok(b.call(B, 'searchPrices', { query: '  kite ' }));
  assert.strictEqual(again.cached, true);
  assert.strictEqual(b.fetches.length, 1);
  assert.strictEqual(ok(b.call(A, 'bootstrap')).priceSearch.used, 1);
});

test('searching stops at the monthly limit', () => {
  const b = createBackend(undefined, Object.assign({ SERPAPI_MONTHLY_LIMIT: '2' }, KEY));
  ok(b.call(A, 'searchPrices', { query: 'one' }));
  ok(b.call(A, 'searchPrices', { query: 'two' }));
  const r = b.call(A, 'searchPrices', { query: 'three' });
  assert.strictEqual(r.error.code, 'budget');
  assert.strictEqual(b.fetches.length, 2);
});

test('no results is an empty list, and a bad key gets a clear message', () => {
  const b = createBackend(undefined, KEY);
  assert.deepStrictEqual(plain(ok(b.call(A, 'searchPrices', { query: 'nothing at all' })).offers), []);
  b.fakeSerp.status = 401;
  assert.match(b.call(A, 'searchPrices', { query: 'kite' }).error.message, /isn’t valid/);
});

function newItemWithStores(b, who = A, visibility = 'shared') {
  const list = ok(b.call(who, 'saveList', { name: 'Christmas', visibility })).list;
  const offers = ok(b.call(who, 'searchPrices', { query: 'Marble run' })).offers;
  const d = ok(b.call(who, 'saveItem', { list_id: list.id, name: 'Marble run', search_query: 'Marble run', target_price: '$38',
    sources: offers.slice(0, 3) }));
  return { list, offers, item: d.item, sources: d.sources };
}

test('saving with stores starts watching them, with a target price and first price history', () => {
  const b = createBackend(undefined, KEY);
  const { item, sources } = newItemWithStores(b);
  assert.strictEqual(item.watch, true);
  assert.strictEqual(item.target_price, 38);
  assert.strictEqual(item.search_query, 'Marble run');
  assert.deepStrictEqual(sources.map((s) => [s.store, s.current_price, s.lowest_price, s.first_price]),
    [['Target', 42.99, 42.99, 42.99], ['Amazon.com', 44.5, 44.5, 44.5], ['Walmart', 46, 46, 46]]);
  assert.strictEqual(b.ss.getSheetByName('PriceHistory').data.length - 1, 3);
  const d = ok(b.call(B, 'bootstrap'));
  assert.strictEqual(d.sources.length, 3, 'partner sees the watched stores on a shared list');
});

test('changing the stores keeps ones still chosen (and their history) and drops the rest', () => {
  const b = createBackend(undefined, KEY);
  const { item, offers, sources } = newItemWithStores(b);
  const keepId = sources.find((s) => s.store === 'Target').id;
  const d = ok(b.call(A, 'saveItem', { id: item.id, list_id: item.list_id, name: item.name, sources: [offers[0], offers[3]] }));
  assert.deepStrictEqual(d.sources.map((s) => s.store).sort(), ['Target', 'Toy Shop']);
  assert.ok(d.sources.some((s) => s.id === keepId), 'Target keeps its row');
  const stop = ok(b.call(A, 'saveItem', { id: item.id, list_id: item.list_id, name: item.name, sources: [] }));
  assert.deepStrictEqual([stop.item.watch, stop.sources.length], [false, 0]);
  assert.strictEqual(b.ss.getSheetByName('PriceHistory').data.length - 1, 0);
});

test('saving without sending stores leaves them alone', () => {
  const b = createBackend(undefined, KEY);
  const { item } = newItemWithStores(b);
  ok(b.call(A, 'saveItem', { id: item.id, list_id: item.list_id, name: 'Renamed' }));
  assert.strictEqual(ok(b.call(A, 'bootstrap')).sources.length, 3);
});

test('watched stores on "Only me" lists never reach the partner', () => {
  const b = createBackend(undefined, KEY);
  newItemWithStores(b, A, 'private');
  assert.strictEqual(ok(b.call(B, 'bootstrap')).sources.length, 0);
});

test('deleting an item, list or person removes its stores and price history', () => {
  const b = createBackend(undefined, KEY);
  const { list, item } = newItemWithStores(b);
  ok(b.call(A, 'deleteItem', { id: item.id }));
  assert.strictEqual(b.ss.getSheetByName('Sources').data.length - 1, 0);
  assert.strictEqual(b.ss.getSheetByName('PriceHistory').data.length - 1, 0);
  const again = newItemWithStores(b);
  ok(b.call(A, 'deleteList', { id: again.list.id }));
  assert.strictEqual(b.ss.getSheetByName('Sources').data.length - 1, 0);
  assert.ok(list);
});

test('marking bought stops watching, and bad store input is refused', () => {
  const b = createBackend(undefined, KEY);
  const { item } = newItemWithStores(b);
  assert.strictEqual(ok(b.call(A, 'markBought', { item_id: item.id, paid_by: 'adam@example.com' })).item.watch, false);
  const r = b.call(A, 'saveItem', { list_id: item.list_id, name: 'x', sources: [{ store: 'S', price: 0 }] });
  assert.strictEqual(r.error.code, 'invalid');
  assert.strictEqual(b.call(A, 'saveItem', { list_id: item.list_id, name: 'x', target_price: 'cheap' }).error.code, 'invalid');
});
