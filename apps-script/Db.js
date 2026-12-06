/**
 * Small helpers for reading and writing sheet rows as objects.
 * Phase 2 builds the people, lists and items actions on top of these.
 */

function sheet_(tab) {
  var sheet = getSpreadsheet_(false).getSheetByName(tab);
  if (!sheet) throw new Error('Missing tab "' + tab + '". Run setup().');
  return sheet;
}

/** All rows of a tab as objects keyed by header. Includes _row (the sheet row number). */
function readAll_(tab) {
  var sheet = sheet_(tab);
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(String);
  return values.slice(1).map(function (row, i) {
    var obj = { _row: i + 2 };
    headers.forEach(function (h, c) { obj[h] = row[c]; });
    return obj;
  });
}

/** Adds a row. Fills id and timestamps. Returns the stored object. */
function insert_(tab, fields, email) {
  return withLock_(function () {
    var sheet = sheet_(tab);
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    var now = new Date().toISOString();
    var obj = Object.assign({}, fields, {
      id: Utilities.getUuid(), created_at: now, updated_at: now, created_by: email
    });
    sheet.appendRow(headers.map(function (h) { return obj[h] === undefined ? '' : obj[h]; }));
    return obj;
  });
}

/** Updates the named fields of the row with this id. Returns the updated object, or null. */
function update_(tab, id, fields) {
  return withLock_(function () {
    var rows = readAll_(tab);
    var row = rows.filter(function (r) { return r.id === id; })[0];
    if (!row) return null;
    var sheet = sheet_(tab);
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    var merged = Object.assign({}, row, fields, { updated_at: new Date().toISOString() });
    ['id', 'created_at', 'created_by'].forEach(function (k) { merged[k] = row[k]; });
    sheet.getRange(row._row, 1, 1, headers.length)
      .setValues([headers.map(function (h) { return merged[h] === undefined ? '' : merged[h]; })]);
    return merged;
  });
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
