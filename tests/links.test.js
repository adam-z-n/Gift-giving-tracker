// Reading product links and ranking offers (web/links.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const L = require('../web/links.js');

test('reads product names from the big stores’ links', () => {
  const cases = [
    ['https://www.amazon.com/Hape-Quadrilla-Wooden-Marble-Run/dp/B00B1GFWHI/ref=sr_1_3?keywords=x', 'Hape Quadrilla Wooden Marble Run'],
    ['https://www.target.com/p/lego-star-wars-mandalorian-n-1-starfighter-75325/-/A-82769183#lnk=sametab', 'Lego star wars mandalorian n 1 starfighter'],
    ['https://www.walmart.com/ip/Franklin-Sports-Street-Hockey-Goal-Set/123456789', 'Franklin Sports Street Hockey Goal Set'],
    ['https://www.bestbuy.com/site/nintendo-switch-oled-model-white/6470923.p?skuId=6470923', 'Nintendo switch oled model white'],
    ['https://www.etsy.com/listing/1234567890/personalized-wooden-name-puzzle', 'Personalized wooden name puzzle'],
    ['https://www.lego.com/en-us/product/millennium-falcon-75192', 'Millennium falcon'],
    ['https://www.costco.com/hape-wooden-kitchen.product.4000123.html', 'Hape wooden kitchen'],
  ];
  for (const [url, name] of cases) assert.strictEqual(L.nameFromUrl(url), name, url);
});

test('links with no name in them give nothing rather than junk', () => {
  for (const url of ['https://a.co/d/3xYzAbC', 'https://www.amazon.com/dp/B00B1GFWHI', 'https://amzn.to/4abc12', 'https://www.walmart.com/ip/123456789', 'not a link']) {
    assert.strictEqual(L.nameFromUrl(url), '', url);
  }
});

test('knows which store a link is from, including short Amazon links', () => {
  assert.strictEqual(L.storeOf('https://a.co/d/xyz').name, 'Amazon');
  assert.strictEqual(L.storeOf('https://smile.amazon.co.uk/x/dp/B0').name, 'Amazon');
  assert.strictEqual(L.storeOf('https://www.target.com/p/x').name, 'Target');
  assert.strictEqual(L.storeOf('https://shop.hape.com/products/x').name, 'Hape');
});

test('match score: share of the wanted words found in a title', () => {
  assert.strictEqual(L.matchScore('Hape Quadrilla Wooden Marble Run', 'Hape Quadrilla Marble Run Wooden Set, 72 pcs'), 1);
  assert.ok(L.matchScore('Hape Quadrilla Wooden Marble Run', 'Marble Genius Marble Run Starter') < 0.5);
  assert.strictEqual(L.matchScore('', 'anything'), 1);
});

test('ranking puts the link’s store first, then close matches cheapest first, and sets aside loose ones', () => {
  const offers = [
    { store: 'Walmart', title: 'Hape Quadrilla Wooden Marble Run', price: 45 },
    { store: 'Target', title: 'Hape Quadrilla Wooden Marble Run', price: 49 },
    { store: 'Amazon.com', title: 'Hape Quadrilla Marble Run (Wooden)', price: 47 },
    { store: 'Toy Shop', title: 'Generic Marble Track for Kids', price: 20 },
    { store: 'Kohl’s', title: 'Hape Quadrilla Wooden Marble Run - Rally', price: 52 },
  ];
  const key = (o) => o.store;
  const r = L.rankOffers(offers, 'Hape Quadrilla Wooden Marble Run', 'https://www.target.com/p/hape/-/A-1', key);
  assert.deepStrictEqual(r.offers.map(key), ['Target', 'Walmart', 'Amazon.com', 'Kohl’s']);
  assert.ok(r.offers[0].yourLink);
  assert.deepStrictEqual(r.looser.map(key), ['Toy Shop']);
  assert.deepStrictEqual(r.suggested, ['Target', 'Walmart', 'Amazon.com']);
});

test('without a link, the three cheapest close matches are suggested', () => {
  const offers = [3, 1, 2, 4].map((p) => ({ store: `S${p}`, title: 'Kite red', price: p }));
  const r = L.rankOffers(offers, 'red kite', '', (o) => o.store);
  assert.deepStrictEqual(r.suggested, ['S1', 'S2', 'S3']);
});
