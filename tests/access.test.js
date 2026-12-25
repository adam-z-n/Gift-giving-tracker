// Sharing rules (apps-script/Access.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { loadScripts } = require('./helpers');

const A = 'adam@example.com';
const B = 'partner@example.com';
const s = loadScripts(['Access.js']);

const db = {
  People: [
    { id: 'p-shared', name: 'Kid', visibility: 'shared', owner_email: A },
    { id: 'p-adam', name: 'Grandma', visibility: 'private', owner_email: A },
    { id: 'p-b', name: 'Secret', visibility: 'private', owner_email: B },
  ],
  Dates: [
    { id: 'd1', person_id: 'p-shared' }, { id: 'd2', person_id: 'p-adam' }, { id: 'd3', person_id: 'p-b' },
  ],
  Lists: [
    { id: 'l-shared', person_id: 'p-shared', visibility: 'shared', owner_email: A },
    { id: 'l-kid-private', person_id: 'p-shared', visibility: 'private', owner_email: A },
    { id: 'l-grandma', person_id: 'p-adam', visibility: 'shared', owner_email: A }, // stale "shared" on a private person
    { id: 'l-adhoc-shared', person_id: '', visibility: 'shared', owner_email: B },
    { id: 'l-adhoc-b', person_id: '', visibility: 'private', owner_email: B },
    { id: 'l-archived', person_id: '', visibility: 'shared', owner_email: A, archived: true },
    { id: 'l-orphan', person_id: 'gone', visibility: 'shared', owner_email: A },
  ],
  Items: [
    { id: 'i1', list_id: 'l-shared' }, { id: 'i2', list_id: 'l-grandma' }, { id: 'i3', list_id: 'l-adhoc-b' },
    { id: 'i4', list_id: 'l-adhoc-shared' },
  ],
};

const ids = (rows) => rows.map((r) => r.id).sort();

test('Adam sees his own and shared things', () => {
  const v = s.visibleData_(db, A);
  assert.deepStrictEqual(ids(v.people), ['p-adam', 'p-shared']);
  assert.deepStrictEqual(ids(v.dates), ['d1', 'd2']);
  assert.deepStrictEqual(ids(v.lists), ['l-adhoc-shared', 'l-grandma', 'l-kid-private', 'l-orphan', 'l-shared']);
  assert.deepStrictEqual(ids(v.items), ['i1', 'i2', 'i4']);
});

test('Partner never receives Adam’s "Only me" people, their lists, dates or items', () => {
  const v = s.visibleData_(db, B);
  assert.deepStrictEqual(ids(v.people), ['p-b', 'p-shared']);
  assert.deepStrictEqual(ids(v.dates), ['d1', 'd3']);
  // l-grandma is marked shared but its person is private, so it stays hidden.
  assert.deepStrictEqual(ids(v.lists), ['l-adhoc-b', 'l-adhoc-shared', 'l-orphan', 'l-shared']);
  assert.deepStrictEqual(ids(v.items), ['i1', 'i3', 'i4']);
});

test('archived lists are kept apart from current ones', () => {
  assert.ok(!ids(s.visibleData_(db, A).lists).includes('l-archived'));
  assert.ok(ids(s.visibleData_(db, A).archivedLists).includes('l-archived'));
});

test('a list for an "Only me" person is forced to "Only me", owned by the person’s owner', () => {
  const r = s.effectiveListSharing_('shared', db.People[1], B);
  assert.strictEqual(r.visibility, 'private');
  assert.strictEqual(r.owner_email, A);
});

test('list sharing is kept as chosen for a shared person or no person', () => {
  assert.strictEqual(s.effectiveListSharing_('private', db.People[0], A).visibility, 'private');
  assert.strictEqual(s.effectiveListSharing_('shared', null, B).visibility, 'shared');
  assert.strictEqual(s.effectiveListSharing_(undefined, null, B).visibility, 'shared');
});
