// The backend's actions, run end to end against an in-memory sheet. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { createBackend } = require('./fake-gas');

const A = 'adam@example.com|Adam';
const B = 'partner@example.com|Sam';

function ok(res) {
  assert.ok(res.ok, JSON.stringify(res.error));
  return res.data;
}

test('bootstrap records first names and starts empty', () => {
  const { call } = createBackend();
  ok(call(B, 'bootstrap'));
  const d = ok(call(A, 'bootstrap'));
  assert.deepStrictEqual(d.me, { email: 'adam@example.com', name: 'Adam' });
  assert.deepStrictEqual(d.users.map((u) => u.name).sort(), ['Adam', 'Sam']);
  assert.deepStrictEqual([d.people, d.lists, d.items].map((x) => x.length), [0, 0, 0]);
});

test('strangers are turned away', () => {
  const { call } = createBackend();
  const res = call('stranger@example.com', 'bootstrap');
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.error.code, 'not_allowed');
});

test('a shared person, their date, a list on that date, and an item are visible to both', () => {
  const { call } = createBackend();
  const kid = ok(call(A, 'savePerson', { name: 'Our kid', likes: 'space', visibility: 'shared' })).person;
  const bday = ok(call(A, 'saveDate', { person_id: kid.id, label: 'Birthday', date: '2016-01-18', repeats: 'yearly' })).date;
  const list = ok(call(B, 'saveList', { name: 'Birthday', person_id: kid.id, date_id: bday.id, visibility: 'shared' })).list;
  assert.strictEqual(list.date_label, 'Birthday');
  const item = ok(call(B, 'saveItem', { list_id: list.id, name: 'Marble run', url: 'https://example.com/m' })).item;
  assert.strictEqual(item.added_by, 'partner@example.com');
  assert.strictEqual(item.status, 'open');

  for (const who of [A, B]) {
    const d = ok(call(who, 'bootstrap'));
    assert.strictEqual(d.people.length, 1);
    assert.strictEqual(d.dates[0].date, '2016-01-18');
    assert.strictEqual(d.lists[0].date_id, bday.id);
    assert.strictEqual(d.items[0].name, 'Marble run');
  }
});

test('"a different date" on a new list is saved to the person’s profile', () => {
  const { call } = createBackend();
  const kid = ok(call(A, 'savePerson', { name: 'Our kid' })).person;
  const r = ok(call(A, 'saveList', { name: 'Graduation', person_id: kid.id,
    new_date: { label: '5th-grade graduation', date: '2027-06-12', repeats: 'once' } }));
  assert.strictEqual(r.dates.length, 1);
  assert.strictEqual(r.list.date_id, r.dates[0].id);
  assert.strictEqual(ok(call(A, 'bootstrap')).dates[0].label, '5th-grade graduation');
});

test('"Only me" people and their lists never reach the partner, and a list follows its person', () => {
  const { call } = createBackend();
  const gma = ok(call(A, 'savePerson', { name: 'Grandma', visibility: 'private' })).person;
  const list = ok(call(A, 'saveList', { name: 'Grandma bday', person_id: gma.id, visibility: 'shared' })).list;
  assert.strictEqual(list.visibility, 'private', 'list should follow its Only-me person');
  ok(call(A, 'saveItem', { list_id: list.id, name: 'Scarf' }));

  const d = ok(call(B, 'bootstrap'));
  assert.deepStrictEqual([d.people.length, d.lists.length, d.items.length], [0, 0, 0]);
  assert.strictEqual(call(B, 'saveItem', { list_id: list.id, name: 'sneaky' }).error.code, 'not_found');
  assert.strictEqual(call(B, 'deletePerson', { id: gma.id }).error.code, 'not_found');
});

test('making a shared person "Only me" makes their lists "Only me" too; only the owner can do it', () => {
  const { call } = createBackend();
  const kid = ok(call(A, 'savePerson', { name: 'Our kid', visibility: 'shared' })).person;
  ok(call(B, 'saveList', { name: 'Christmas', person_id: kid.id, visibility: 'shared' }));
  assert.strictEqual(call(B, 'savePerson', { id: kid.id, name: 'Our kid', visibility: 'private' }).error.code, 'forbidden');
  ok(call(A, 'savePerson', { id: kid.id, name: 'Our kid', visibility: 'private' }));
  const a = ok(call(A, 'bootstrap'));
  assert.strictEqual(a.lists[0].visibility, 'private');
  assert.strictEqual(a.lists[0].owner_email, 'adam@example.com');
  assert.strictEqual(ok(call(B, 'bootstrap')).lists.length, 0);
});

test('only the list’s owner can change its sharing, but both can edit it', () => {
  const { call } = createBackend();
  const list = ok(call(A, 'saveList', { name: 'Teacher gifts', visibility: 'shared' })).list;
  ok(call(B, 'saveList', { id: list.id, name: 'Teacher gifts 2027', visibility: 'shared' }));
  assert.strictEqual(call(B, 'saveList', { id: list.id, name: 'x', visibility: 'private' }).error.code, 'forbidden');
  const a = ok(call(A, 'bootstrap'));
  assert.strictEqual(a.lists[0].name, 'Teacher gifts 2027');
  assert.strictEqual(a.lists[0].owner_email, 'adam@example.com');
});

test('deleting a person removes their dates, lists and items', () => {
  const { call } = createBackend();
  const kid = ok(call(A, 'savePerson', { name: 'Our kid' })).person;
  ok(call(A, 'saveDate', { person_id: kid.id, label: 'Birthday', date: '2016-01-18', repeats: 'yearly' }));
  const list = ok(call(A, 'saveList', { name: 'Birthday', person_id: kid.id })).list;
  ok(call(A, 'saveItem', { list_id: list.id, name: 'Kite' }));
  ok(call(A, 'saveList', { name: 'Ad hoc' }));
  ok(call(A, 'deletePerson', { id: kid.id }));
  const d = ok(call(A, 'bootstrap'));
  assert.deepStrictEqual([d.people.length, d.dates.length, d.lists.length, d.items.length], [0, 0, 1, 0]);
});

test('deleting a date unlinks lists that used it', () => {
  const { call } = createBackend();
  const kid = ok(call(A, 'savePerson', { name: 'Our kid' })).person;
  const bday = ok(call(A, 'saveDate', { person_id: kid.id, label: 'Birthday', date: '2016-01-18', repeats: 'yearly' })).date;
  ok(call(A, 'saveList', { name: 'Birthday', person_id: kid.id, date_id: bday.id }));
  ok(call(A, 'deleteDate', { id: bday.id }));
  const l = ok(call(A, 'bootstrap')).lists[0];
  assert.deepStrictEqual([l.date_id, l.date, l.date_label], ['', '', '']);
});

test('an item deleted and then undone comes back with the same id', () => {
  const { call } = createBackend();
  const list = ok(call(A, 'saveList', { name: 'L' })).list;
  const id = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
  ok(call(A, 'saveItem', { id, list_id: list.id, name: 'Kite', description: 'red' }));
  ok(call(A, 'deleteItem', { id }));
  ok(call(A, 'saveItem', { id, list_id: list.id, name: 'Kite', description: 'red' }));
  assert.strictEqual(ok(call(A, 'bootstrap')).items[0].id, id);
});

test('text that looks like a spreadsheet formula is stored as plain text', () => {
  const { call } = createBackend();
  const list = ok(call(A, 'saveList', { name: '=HYPERLINK("x")' })).list;
  assert.strictEqual(ok(call(A, 'bootstrap')).lists[0].name, '=HYPERLINK("x")');
  assert.ok(list);
});

test('bad input gets a readable error', () => {
  const { call } = createBackend();
  const res = call(A, 'saveItem', { list_id: 'nope', name: 'x' });
  assert.strictEqual(res.ok, false);
  assert.match(res.error.message, /no longer exists/);
  assert.strictEqual(call(A, 'savePerson', { name: '' }).error.code, 'invalid');
});
