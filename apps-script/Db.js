/**
 * Reading and writing sheet rows as plain objects.
 * Values come back normalized: calendar dates as 'YYYY-MM-DD', timestamps as ISO strings,
 * 'true'/'false' as booleans, empty cells as ''.
 */

/** Bump this when SCHEMA changes; the next request then adds any missing tabs and columns once. */
var SCHEMA_VERSION = '6';
var SS_ = null;

function sheet_(tab) {
  if (!SS_) {
    SS_ = getSpreadsheet_(false);
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty('SCHEMA_VERSION') !== SCHEMA_VERSION) {
      var from = Number(props.getProperty('SCHEMA_VERSION') || 0);
      withLock_(function () {
        Object.keys(SCHEMA).forEach(function (t) { ensureTab_(SS_, t); });
        if (from < 5) migrateLinks_();
        props.setProperty('SCHEMA_VERSION', SCHEMA_VERSION);
      });
    }
  }
  return SS_.getSheetByName(tab);
}

function headers_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
}

function normalizeCell_(header, v) {
  if (v instanceof Date) {
    return DATE_COLUMNS.indexOf(header) !== -1
      ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
      : v.toISOString();
  }
  if (v === 'TRUE' || v === 'true') return true;
  if (v === 'FALSE' || v === 'false') return false;
  return v;
}

/** Text that starts with = + - @ is stored with a leading apostrophe so Sheets never runs it as a formula. */
function safeCell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

/** All rows of a tab as objects keyed by header. Includes _row (the sheet row number). */
function readAll_(tab) {
  var sheet = sheet_(tab);
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(String);
  var out = [];
  values.slice(1).forEach(function (row, i) {
    if (row.every(function (v) { return v === ''; })) return;
    var obj = { _row: i + 2 };
    headers.forEach(function (h, c) { obj[h] = normalizeCell_(h, row[c]); });
    out.push(obj);
  });
  return out;
}

/** Adds a row. Fills timestamps, and the id unless a valid one was given. Returns the stored object. */
function insert_(tab, fields, email) {
  try { return insertRow_(tab, fields, email); } finally { dropSnapshot_(); }
}

function insertRow_(tab, fields, email) {
  return withLock_(function () {
    var sheet = sheet_(tab);
    var headers = headers_(sheet);
    var now = new Date().toISOString();
    var obj = Object.assign({}, fields, {
      id: isUuid_(fields.id) ? fields.id : Utilities.getUuid(),
      created_at: now, updated_at: now, created_by: email
    });
    sheet.appendRow(headers.map(function (h) { return safeCell_(obj[h]); }));
    return obj;
  });
}

/** Updates the named fields of the row with this id. Returns the updated object, or null. */
function update_(tab, id, fields) {
  try { return updateRow_(tab, id, fields); } finally { dropSnapshot_(); }
}

function updateRow_(tab, id, fields) {
  return withLock_(function () {
    var row = readAll_(tab).filter(function (r) { return r.id === id; })[0];
    if (!row) return null;
    var sheet = sheet_(tab);
    var headers = headers_(sheet);
    var merged = Object.assign({}, row, fields, { updated_at: new Date().toISOString() });
    ['id', 'created_at', 'created_by'].forEach(function (k) { merged[k] = row[k]; });
    sheet.getRange(row._row, 1, 1, headers.length)
      .setValues([headers.map(function (h) { return safeCell_(merged[h]); })]);
    return merged;
  });
}

/** Deletes every row whose id is in ids. */
function removeIds_(tab, ids) {
  try { return removeRows_(tab, ids); } finally { dropSnapshot_(); }
}

function removeRows_(tab, ids) {
  if (!ids.length) return 0;
  return withLock_(function () {
    var sheet = sheet_(tab);
    var rows = readAll_(tab).filter(function (r) { return ids.indexOf(r.id) !== -1; });
    rows.sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { sheet.deleteRow(r._row); });
    return rows.length;
  });
}

/** A row without the internal _row field. */
function clean_(row) {
  if (!row) return row;
  var out = {};
  Object.keys(row).forEach(function (k) { if (k !== '_row') out[k] = row[k]; });
  return out;
}

function isUuid_(s) {
  return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

/** Version 5: items can have several links. Copy each item's single link into the Links tab, once. */
function migrateLinks_() {
  var have = {};
  readAll_('Links').forEach(function (l) { have[l.item_id] = true; });
  readAll_('Items').forEach(function (i) {
    if (i.url && !have[i.id]) insert_('Links', { item_id: i.id, url: i.url, store: '', position: 0 }, i.created_by || 'migration');
  });
  readAll_('Sources').forEach(function (s) {
    if (!s.kind) update_('Sources', s.id, { kind: 'shopping' });
  });
}

var LOCK_DEPTH_ = 0;

/** Runs fn while holding the script lock, so two phones saving at once can't clash. Safe to nest. */
function withLock_(fn) {
  if (LOCK_DEPTH_ > 0) return fn();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  LOCK_DEPTH_++;
  try { return fn(); } finally { LOCK_DEPTH_--; lock.releaseLock(); }
}

// ---------- Snapshot: a copy of the sheet kept in the script cache ----------
// Opening the app reads every tab, which is the slow part. A copy of the tabs is kept in the
// cache (in pieces, since each cache value is limited to 100 KB) and is thrown away after any
// write. keepWarm() rebuilds it every 10 minutes, which also picks up edits made by hand in the sheet.
var SNAPSHOT_TABS_ = ['People', 'Dates', 'Lists', 'Items', 'Purchases', 'Sources', 'Links', 'Users', 'Settings'];
var SNAPSHOT_SECONDS_ = 900;
var SNAPSHOT_CHUNK_ = 30000;

function snapshotGen_(cache) {
  var gen = cache.get('snapgen');
  if (!gen) { gen = String(Date.now()); cache.put('snapgen', gen, 21600); }
  return gen;
}

/** Call after every change to the sheet, so the next read sees it. */
function dropSnapshot_() {
  try { CacheService.getScriptCache().put('snapgen', String(Date.now()) + Math.random(), 21600); } catch (e) { /* no cache: nothing to drop */ }
}

/** Every tab in SNAPSHOT_TABS_, from the cache when it's there, otherwise from the sheet. */
function snapshot_() {
  var cache = CacheService.getScriptCache();
  var gen = snapshotGen_(cache);
  var base = 'snap:' + gen + ':';
  var n = cache.get(base + 'n');
  if (n !== null) {
    var text = '';
    for (var i = 0; i < Number(n); i++) {
      var piece = cache.get(base + i);
      if (piece === null) { text = null; break; }
      text += piece;
    }
    if (text !== null) { try { return JSON.parse(text); } catch (e) { /* rebuild below */ } }
  }
  var db = {};
  SNAPSHOT_TABS_.forEach(function (t) { db[t] = readAll_(t); });
  var json = JSON.stringify(db);
  var count = Math.ceil(json.length / SNAPSHOT_CHUNK_);
  if (count <= 50) {
    for (var c = 0; c < count; c++) cache.put(base + c, json.slice(c * SNAPSHOT_CHUNK_, (c + 1) * SNAPSHOT_CHUNK_), SNAPSHOT_SECONDS_);
    cache.put(base + 'n', String(count), SNAPSHOT_SECONDS_);
  }
  return db;
}

/** Run by a timer every 10 minutes (see installKeepWarm): keeps the script loaded and the snapshot fresh. */
function keepWarm() {
  dropSnapshot_();
  snapshot_();
}

/**
 * Run this once from the Apps Script editor (choose installKeepWarm, then Run) and allow access.
 * It sets up the 10-minute keepWarm timer. Running it again replaces the timer, never doubles it.
 */
function installKeepWarm() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'keepWarm') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(10).create();
  keepWarm();
  console.log('Done: keepWarm runs every 10 minutes.');
}
