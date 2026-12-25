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
  // archived_date is the day an archived list was for (this year's birthday, say), so it can be filed by year.
  Lists: ['name', 'person_id', 'date', 'date_label', 'visibility', 'owner_email', 'archived', 'date_id', 'archived_date'],
  // url mirrors the item's first link; description is shown as "Notes"; assignee is who's getting it
  // (an email for one of us, or a typed name like "Grandma"; blank = not assigned).
  Items: ['list_id', 'name', 'description', 'url', 'target_price', 'watch', 'on_buy_now', 'status', 'added_by', 'search_query', 'assignee'],
  // Any number of links per item, in order.
  Links: ['item_id', 'url', 'store', 'position'],
  // One row per watched price. kind 'shopping' = a store found by SerpApi; kind 'page' = the price read
  // from one of our own links (link_id), or typed in (price_note 'entered'). first_price is where watching started.
  Sources: ['item_id', 'store', 'url', 'product_id', 'current_price', 'lowest_price', 'last_checked', 'title', 'first_price', 'kind', 'link_id', 'price_note'],
  PriceHistory: ['source_id', 'price', 'checked_at'],
  Purchases: ['item_id', 'paid_by', 'price_paid', 'store', 'going_to', 'gift_from', 'purchased_at'],
  Users: ['email', 'name'],
  // Phone setup links (see DeviceAuth.js). Only hashes are stored, never the codes or keys themselves.
  Invites: ['code_hash', 'email', 'name', 'expires_at', 'used_at'],
  Devices: ['key_hash', 'email', 'name', 'label', 'last_used', 'revoked'],
  Settings: ['key', 'value']
};

/** Columns holding calendar dates (YYYY-MM-DD), which Sheets would otherwise turn into date cells. */
var DATE_COLUMNS = ['date', 'purchased_at', 'archived_date'];

/** Full header row for a tab, in order. */
function headersFor(tabName) {
  var cols = SCHEMA[tabName];
  if (!cols) throw new Error('Unknown tab: ' + tabName);
  return tabName === 'Settings' ? cols.slice() : COMMON_COLUMNS.concat(cols);
}
