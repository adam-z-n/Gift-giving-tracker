/**
 * Run setup() once from the Apps Script editor (Run > setup).
 * It creates the "Gift List data" spreadsheet if there isn't one yet, adds every tab
 * and column the app needs, and checks the Script Properties. Safe to run again:
 * it only adds what is missing and never deletes data.
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss = getSpreadsheet_(true);
  props.setProperty('SPREADSHEET_ID', ss.getId());

  Object.keys(SCHEMA).forEach(function (tab) { ensureTab_(ss, tab); });

  // Remove the blank default tab a new spreadsheet starts with.
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);

  var problems = [];
  if (authMode_() !== 'device' && !props.getProperty('OAUTH_CLIENT_ID')) problems.push('OAUTH_CLIENT_ID is not set (or set AUTH_MODE to device)');
  if (!props.getProperty('ALLOWED_EMAILS')) problems.push('ALLOWED_EMAILS is not set');

  Logger.log('Spreadsheet ready: ' + ss.getUrl());
  Logger.log(problems.length ? 'Still to do: ' + problems.join('; ') : 'Script Properties look good.');
}

/** Makes sure a tab exists with all its columns. Returns the sheet. */
function ensureTab_(ss, tab) {
  var sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
  var wanted = headersFor(tab);
  var lastCol = sheet.getLastColumn();
  var have = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var missing = wanted.filter(function (h) { return have.indexOf(h) === -1; });
  if (missing.length) {
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  }
  // Keep calendar-date columns as plain text so Sheets doesn't reformat them.
  var headers = have.concat(missing);
  DATE_COLUMNS.forEach(function (col) {
    var c = headers.indexOf(col);
    if (c !== -1) sheet.getRange(1, c + 1, sheet.getMaxRows(), 1).setNumberFormat('@');
  });
  return sheet;
}

/** Opens the data spreadsheet. With create=true, makes one if none is configured. */
function getSpreadsheet_(create) {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var active = SpreadsheetApp.getActiveSpreadsheet && SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  if (!create) throw new Error('No spreadsheet configured. Run setup() first.');
  return SpreadsheetApp.create('Gift List data');
}
