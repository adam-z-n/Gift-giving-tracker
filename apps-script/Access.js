/**
 * Sharing rules. Pure functions (no Google services), so they can be unit tested.
 *
 * - A person is visible to its owner, or to both of us if it's shared.
 * - A list for a person follows that person: if the person is "Only me", so is the list.
 * - A list is visible to its owner, or to both of us if it's shared (and its person is visible).
 * - Dates follow their person; items follow their list.
 * - Anyone who can see something can edit or delete it. Only the owner can change its sharing.
 */

function isShared_(row) { return row && row.visibility === 'shared'; }

function canSeePerson_(person, email) {
  return !!person && (person.owner_email === email || isShared_(person));
}

function canSeeList_(list, peopleById, email) {
  if (!list) return false;
  if (list.person_id) {
    var person = peopleById[list.person_id];
    if (person && !canSeePerson_(person, email)) return false;
    if (person && !isShared_(person)) return person.owner_email === email;
  }
  return list.owner_email === email || isShared_(list);
}

function indexById_(rows) {
  var out = {};
  rows.forEach(function (r) { out[r.id] = r; });
  return out;
}

/** Everything this email may see. db has People, Dates, Lists, Items (and optionally Purchases) arrays. */
function visibleData_(db, email) {
  var peopleById = indexById_(db.People);
  var people = db.People.filter(function (p) { return canSeePerson_(p, email); });
  var seenPeople = indexById_(people);
  var dates = db.Dates.filter(function (d) { return !!seenPeople[d.person_id]; });
  var allLists = db.Lists.filter(function (l) { return canSeeList_(l, peopleById, email); });
  // Archived lists go separately, so phones on an older front end never show them as current.
  var lists = allLists.filter(function (l) { return !l.archived; });
  var archivedLists = allLists.filter(function (l) { return !!l.archived; });
  var seenLists = indexById_(allLists);
  var items = db.Items.filter(function (i) { return !!seenLists[i.list_id]; });
  var seenItems = indexById_(items);
  var purchases = (db.Purchases || []).filter(function (p) { return !!seenItems[p.item_id]; });
  var sources = (db.Sources || []).filter(function (s) { return !!seenItems[s.item_id]; });
  var seenSources = indexById_(sources);
  var priceHistory = (db.PriceHistory || []).filter(function (h) { return !!seenSources[h.source_id]; });
  var links = (db.Links || []).filter(function (l) { return !!seenItems[l.item_id]; });
  return { people: people, dates: dates, lists: lists, archivedLists: archivedLists, items: items, purchases: purchases, sources: sources, priceHistory: priceHistory, links: links };
}

/**
 * The sharing a list should end up with. Lists for an "Only me" person are always private,
 * and owned by that person's owner.
 */
function effectiveListSharing_(requested, person, email) {
  if (person && !isShared_(person)) return { visibility: 'private', owner_email: person.owner_email };
  return { visibility: requested === 'private' ? 'private' : 'shared', owner_email: email };
}
