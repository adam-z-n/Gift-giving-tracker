/**
 * Sheet tabs and their columns. Missing tabs and columns are added automatically
 * the first time they're used (and by setup()). Columns are never removed.
 * Every tab except Settings also gets the common columns below.
 */
var COMMON_COLUMNS = ['id', 'created_at', 'updated_at', 'created_by'];

var SCHEMA = {
  People: ['name', 'likes', 'sizes', 'has', 'avoid', 'visibility', 'owner_email'],
  Dates: ['person_id', 'label', 'date', 'repeats'],
  // date_id links a list to one of its person's dates; otherwise date/date_label hold its own date.
  Lists: ['name', 'person_id', 'date', 'date_label', 'visibility', 'owner_email', 'archived', 'date_id'],
  Items: ['list_id', 'name', 'description', 'url', 'target_price', 'watch', 'on_buy_now', 'status', 'added_by', 'search_query'],
  // One row per store being watched for an item. first_price is the price when it started being watched.
  Sources: ['item_id', 'store', 'url', 'product_id', 'current_price', 'lowest_price', 'last_checked', 'title', 'first_price'],
  PriceHistory: ['source_id', 'price', 'checked_at'],
  Purchases: ['item_id', 'paid_by', 'price_paid', 'store', 'going_to', 'gift_from', 'purchased_at'],
  Users: ['email', 'name'],
  // Phone setup links (see DeviceAuth.js). Only hashes are stored, never the codes or keys themselves.
  Invites: ['code_hash', 'email', 'name', 'expires_at', 'used_at'],
  Devices: ['key_hash', 'email', 'name', 'label', 'last_used', 'revoked'],
  Settings: ['key', 'value']
};

/** Columns holding calendar dates (YYYY-MM-DD), which Sheets would otherwise turn into date cells. */
var DATE_COLUMNS = ['date'];

/** Full header row for a tab, in order. */
function headersFor(tabName) {
  var cols = SCHEMA[tabName];
  if (!cols) throw new Error('Unknown tab: ' + tabName);
  return tabName === 'Settings' ? cols.slice() : COMMON_COLUMNS.concat(cols);
}
