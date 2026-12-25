// Buy now grouping and countdowns (web/occasions.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const O = require('../web/occasions.js');

const TODAY = '2026-12-07';
const data = () => ({
  people: [{ id: 'kid', name: 'Our kid' }, { id: 'gma', name: 'Grandma' }, { id: 'jess', name: 'Jess' }],
  dates: [
    { id: 'kid-bday', person_id: 'kid', label: 'Birthday', date: '2016-01-18', repeats: 'yearly' },
    { id: 'gma-bday', person_id: 'gma', label: 'Birthday', date: '1950-03-03', repeats: 'yearly' },
    { id: 'jess-bday', person_id: 'jess', label: 'Birthday', date: '1990-12-20', repeats: 'yearly' },
  ],
  lists: [
    { id: 'xmas', name: 'Christmas', person_id: 'kid', date: '2026-12-25', date_label: 'Christmas' },
    { id: 'bday', name: 'Birthday', person_id: 'kid', date_id: 'kid-bday' },
    { id: 'teacher', name: 'Teacher gifts', person_id: '' },
    { id: 'old', name: 'Recital', person_id: '', date: '2026-11-01', date_label: 'Recital' },
  ],
  items: [
    { id: 'i1', list_id: 'xmas', name: 'Marble run', on_buy_now: true, status: 'open' },
    { id: 'i2', list_id: 'xmas', name: 'Projector', on_buy_now: true, status: 'bought' },
    { id: 'i3', list_id: 'bday', name: 'Space set', on_buy_now: true, status: 'open' },
    { id: 'i4', list_id: 'teacher', name: 'Mug', on_buy_now: true, status: 'open' },
    { id: 'i5', list_id: 'xmas', name: 'Not shortlisted', on_buy_now: false, status: 'open' },
    { id: 'i6', list_id: 'old', name: 'Flowers', on_buy_now: true, status: 'open' },
  ],
  purchases: [{ item_id: 'i2', price_paid: 27.5, purchased_at: '2026-12-01', paid_by: 'adam@example.com' }],
});

test('groups shortlisted items by occasion: soonest first, then Anytime, then passed', () => {
  const g = O.buyNowGroups(data(), TODAY);
  assert.deepStrictEqual(g.map((x) => x.title), ['Christmas', 'Our kid’s Birthday', 'Anytime', 'Recital']);
  assert.deepStrictEqual(g[0].items.map((x) => x.item.name), ['Marble run'], 'bought items are counted, not listed');
  assert.deepStrictEqual([g[0].toBuy, g[0].bought, g[0].spent], [1, 1, 27.5]);
  assert.strictEqual(g[1].days, 42);
});

test('items not on Buy now are left out', () => {
  const names = O.buyNowGroups(data(), TODAY).flatMap((x) => x.items.map((i) => i.item.name));
  assert.ok(!names.includes('Not shortlisted'));
});

test('a bought item leaves the shortlist but counts until the occasion passes', () => {
  const d = data();
  assert.strictEqual(O.buyNowGroups(d, '2026-12-25')[0].bought, 1, 'still counted on the day');
  assert.ok(!O.buyNowGroups(d, TODAY).some((g) => g.items.some((i) => i.item.id === 'i2')), 'not listed');
  const after = O.buyNowGroups(d, '2026-12-26');
  assert.strictEqual(after.find((g) => g.title === 'Christmas').bought, 0, 'not counted the day after');
});

test('a bought gift for a yearly date doesn’t come back next year', () => {
  const d = data();
  d.items.push({ id: 'i7', list_id: 'bday', name: 'Kite', on_buy_now: true, status: 'bought' });
  d.purchases.push({ item_id: 'i7', purchased_at: '2027-01-10' });
  const before = O.buyNowGroups(d, '2027-01-18').find((g) => g.key === 'date:kid-bday');
  assert.strictEqual(before.bought, 1);
  const after = O.buyNowGroups(d, '2027-01-19').find((g) => g.key === 'date:kid-bday');
  assert.strictEqual(after.bought, 0);
});

test('bought "Anytime" items drop off after 30 days', () => {
  const d = data();
  d.items[3].status = 'bought';
  d.purchases.push({ item_id: 'i4', purchased_at: '2026-12-01' });
  assert.ok(O.buyNowGroups(d, '2026-12-31').some((g) => g.key === 'anytime'));
  assert.ok(!O.buyNowGroups(d, '2027-01-01').some((g) => g.key === 'anytime'));
});

test('countdown cards: next two dates from profiles and lists, even with nothing shortlisted', () => {
  const u = O.upcoming(data(), TODAY);
  assert.deepStrictEqual(u.map((x) => [x.title, x.days]), [['Jess’ Birthday', 13], ['Christmas', 18]]);
  assert.deepStrictEqual([u[0].toBuy, u[1].toBuy, u[1].bought], [0, 1, 1]);
});

test('a list linked to a profile date counts as that one occasion, not two', () => {
  const u = O.upcoming(data(), TODAY, 10);
  assert.strictEqual(u.filter((x) => x.title === 'Our kid’s Birthday').length, 1);
  assert.ok(!u.some((x) => x.title === 'Recital'), 'past dates are not upcoming');
});

test('"spent" counts what we paid, not gifts someone else paid for', () => {
  const d = data();
  d.items[0].status = 'bought';
  d.purchases.push({ item_id: 'i1', price_paid: 40, purchased_at: '2026-12-02', paid_by: 'Grandma' });
  const g = O.buyNowGroups(d, TODAY)[0];
  assert.deepStrictEqual([g.bought, g.spent], [2, 27.5]);
});

test('a running list follows whichever of its person\'s dates is next', () => {
  const d = data();
  d.dates.push({ id: 'gma-xmas', person_id: 'gma', label: 'Christmas', date: '2000-12-25', repeats: 'yearly' });
  d.lists.push({ id: 'gma-all', name: 'Ideas', person_id: 'gma', date_id: 'all' });
  d.items.push({ id: 'g1', list_id: 'gma-all', name: 'Scarf', on_buy_now: true, status: 'open' },
    { id: 'g2', list_id: 'gma-all', name: 'Tea', on_buy_now: true, status: 'bought' });
  d.purchases.push({ item_id: 'g2', purchased_at: '2026-12-05', paid_by: 'adam@example.com', price_paid: 12 });
  // Before Christmas: it groups under Grandma's Christmas, and the purchase counts.
  let g = O.buyNowGroups(d, TODAY).find((x) => x.key === 'date:gma-xmas');
  assert.deepStrictEqual(g.items.map((x) => x.item.name), ['Scarf']);
  assert.strictEqual(g.bought, 1);
  // After Christmas: it moves to her birthday, and the Christmas purchase drops off.
  g = O.buyNowGroups(d, '2026-12-27').find((x) => x.key === 'date:gma-bday');
  assert.strictEqual(g.bought, 0);
  assert.deepStrictEqual(g.items.map((x) => x.item.name), ['Scarf']);
  // No dates at all: anytime.
  d.lists.push({ id: 'teach-all', name: 'Running', person_id: 'nobody', date_id: 'all' });
  assert.strictEqual(O.occasionForList(d.lists[d.lists.length - 1], { people: {}, dates: {}, lists: {} }, TODAY).key, 'anytime');
});

test('a purchase date read back from the sheet as a timestamp does not break Buy now', () => {
  const d = {
    people: [{ id: 'p', name: 'Kid' }],
    dates: [{ id: 'b', person_id: 'p', label: 'Birthday', date: '2015-01-18', repeats: 'yearly' }],
    lists: [{ id: 'l', name: 'Birthday', person_id: 'p', date_id: 'b' }, { id: 'r', name: 'Running', person_id: 'p', date_id: 'all' }],
    items: [{ id: 'i', list_id: 'l', name: 'Kite', on_buy_now: true, status: 'bought' },
      { id: 'j', list_id: 'r', name: 'Book', on_buy_now: true, status: 'bought' }],
    purchases: [{ item_id: 'i', purchased_at: '2026-12-01T05:00:00.000Z' }, { item_id: 'j', purchased_at: '2026-12-01T05:00:00.000Z' }],
    sources: [], links: []
  };
  const groups = O.buyNowGroups(d, TODAY);
  assert.strictEqual(groups.reduce((n, g) => n + g.bought, 0), 2);
});
