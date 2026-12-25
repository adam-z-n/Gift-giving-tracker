// Date math (web/dates.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const D = require('../web/dates.js');

test('yearly dates come around this year, or next year once passed', () => {
  assert.strictEqual(D.nextOccurrence('2016-01-18', 'yearly', '2026-12-07'), '2027-01-18');
  assert.strictEqual(D.nextOccurrence('2016-12-25', 'yearly', '2026-12-07'), '2026-12-25');
  assert.strictEqual(D.nextOccurrence('2016-12-07', 'yearly', '2026-12-07'), '2026-12-07', 'today counts as upcoming');
});

test('a Feb 29 birthday falls on Feb 28 in other years', () => {
  assert.strictEqual(D.nextOccurrence('2016-02-29', 'yearly', '2026-12-07'), '2027-02-28');
  assert.strictEqual(D.nextOccurrence('2016-02-29', 'yearly', '2027-12-07'), '2028-02-29');
});

test('one-time dates stay put, even when past', () => {
  assert.strictEqual(D.nextOccurrence('2027-06-12', 'once', '2026-12-07'), '2027-06-12');
  assert.strictEqual(D.nextOccurrence('2025-06-12', 'once', '2026-12-07'), '2025-06-12');
});

test('days between dates, across months, years and DST', () => {
  assert.strictEqual(D.daysBetween('2026-12-06', '2027-01-18'), 43);
  assert.strictEqual(D.daysBetween('2026-03-07', '2026-03-09'), 2);
  assert.strictEqual(D.daysBetween('2026-12-07', '2026-12-04'), -3);
});

test('labels and countdowns read naturally', () => {
  assert.strictEqual(D.label('2026-12-25', '2026-12-07'), 'Dec 25');
  assert.strictEqual(D.label('2027-01-18', '2026-12-07'), 'Jan 18', 'next month needs no year');
  assert.strictEqual(D.label('2027-12-12', '2026-12-07'), 'Dec 12, 2027', 'about a year away shows the year');
  assert.strictEqual(D.label('2025-06-12', '2026-12-07'), 'Jun 12, 2025', 'past years show the year');
  assert.deepStrictEqual([0, 1, 43, -1, -3].map(D.countdown), ['today', 'tomorrow', 'in 43 days', 'yesterday', '3 days ago']);
});

test('bad input returns nothing rather than throwing', () => {
  assert.strictEqual(D.nextOccurrence('', 'yearly', '2026-12-07'), null);
  assert.strictEqual(D.label('nope', '2026-12-07'), '');
});

test('Jewish-calendar dates move each year: Hanukkah\'s first night', () => {
  const D = require('../web/dates.js');
  assert.strictEqual(D.hebrewDay('2026-12-04'), 'Kislev 24');
  assert.strictEqual(D.nextOccurrence('2026-12-04', 'hebrew', '2026-11-01'), '2026-12-04');
  assert.strictEqual(D.nextOccurrence('2026-12-04', 'hebrew', '2026-12-16'), '2027-12-24');
  assert.strictEqual(D.nextOccurrence('2026-12-04', 'hebrew', '2028-01-01'), '2028-12-12');
});

test('lastOccurrence finds the latest time a date came around', () => {
  assert.strictEqual(D.lastOccurrence('2016-01-18', 'yearly', '2026-12-25'), '2026-01-18');
  assert.strictEqual(D.lastOccurrence('2016-12-31', 'yearly', '2026-12-25'), '2025-12-31');
  assert.strictEqual(D.lastOccurrence('2016-12-25', 'yearly', '2026-12-25'), '2026-12-25', 'today counts');
  assert.strictEqual(D.lastOccurrence('2016-02-29', 'yearly', '2026-12-25'), '2026-02-28');
  assert.strictEqual(D.lastOccurrence('2026-06-12', 'once', '2026-12-25'), '2026-06-12');
  assert.strictEqual(D.lastOccurrence('2027-06-12', 'once', '2026-12-25'), null);
  const next = D.nextOccurrence('2025-12-14', 'hebrew', '2026-01-01');
  assert.strictEqual(D.lastOccurrence('2025-12-14', 'hebrew', '2026-12-25'), next);
});
