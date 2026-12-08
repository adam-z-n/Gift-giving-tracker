// Input checks (apps-script/Validate.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { loadScripts } = require('./helpers');

const s = loadScripts(['Validate.js']);
const invalid = (e) => e.code === 'invalid';

test('names are required and trimmed', () => {
  assert.strictEqual(s.cleanPerson_({ name: '  Grandma ' }).name, 'Grandma');
  assert.throws(() => s.cleanPerson_({ name: '   ' }), invalid);
});

test('sharing defaults to shared and only accepts known values', () => {
  assert.strictEqual(s.cleanPerson_({ name: 'x' }).visibility, 'shared');
  assert.strictEqual(s.cleanPerson_({ name: 'x', visibility: 'private' }).visibility, 'private');
  assert.strictEqual(s.cleanPerson_({ name: 'x', visibility: 'everyone' }).visibility, 'shared');
});

test('links must be http(s)', () => {
  assert.strictEqual(s.cleanItem_({ name: 'a', url: ' https://example.com/x?y=1 ' }).url, 'https://example.com/x?y=1');
  assert.strictEqual(s.cleanItem_({ name: 'a', url: '' }).url, '');
  assert.throws(() => s.cleanItem_({ name: 'a', url: 'javascript:alert(1)' }), invalid);
  assert.throws(() => s.cleanItem_({ name: 'a', url: 'example.com' }), invalid);
});

test('dates must be real calendar dates', () => {
  assert.strictEqual(s.cleanDate_({ label: 'Birthday', date: '2016-02-29', repeats: 'yearly' }).date, '2016-02-29');
  assert.throws(() => s.cleanDate_({ label: 'x', date: '2017-02-29' }), invalid);
  assert.throws(() => s.cleanDate_({ label: 'x', date: '01/18/2027' }), invalid);
  assert.throws(() => s.cleanDate_({ label: '', date: '2027-01-18' }), invalid);
  assert.strictEqual(s.cleanDate_({ label: 'x', date: '2027-01-18', repeats: 'weekly' }).repeats, 'once');
});

test('overly long text is refused with a readable message', () => {
  assert.throws(() => s.cleanItem_({ name: 'x'.repeat(121) }), (e) => invalid(e) && /too long/.test(e.message));
});

test('money amounts accept $ and commas, round to cents, and may be blank', () => {
  assert.strictEqual(s.cleanPurchase_({ paid_by: 'a', price_paid: '$1,027.499' }, '2026-12-07').price_paid, 1027.5);
  assert.strictEqual(s.cleanPurchase_({ paid_by: 'a', price_paid: '' }, '2026-12-07').price_paid, '');
  assert.throws(() => s.cleanPurchase_({ paid_by: 'a', price_paid: '-3' }, '2026-12-07'), invalid);
});

test('a purchase defaults to today and to "Both of us"', () => {
  const p = s.cleanPurchase_({ paid_by: 'adam@example.com' }, '2026-12-07');
  assert.deepStrictEqual([p.purchased_at, p.gift_from], ['2026-12-07', 'Both of us']);
});
