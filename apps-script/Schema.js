/**
 * Sheet tabs and their columns. setup() creates any tab or column that is missing.
 * Every tab except Settings also gets the common columns below.
 */
var COMMON_COLUMNS = ['id', 'created_at', 'updated_at', 'created_by'];

var SCHEMA = {
  People: ['name', 'likes', 'sizes', 'has', 'avoid', 'visibility', 'owner_email'],
  Dates: ['person_id', 'label', 'date', 'repeats'],
  Lists: ['name', 'person_id', 'date', 'date_label', 'visibility', 'owner_email', 'archived'],
  Items: ['list_id', 'name', 'description', 'url', 'target_price', 'watch', 'on_buy_now', 'status', 'added_by'],
  Sources: ['item_id', 'store', 'url', 'product_id', 'current_price', 'lowest_price', 'last_checked'],
  PriceHistory: ['source_id', 'price', 'checked_at'],
  Purchases: ['item_id', 'paid_by', 'price_paid', 'store', 'going_to', 'gift_from', 'purchased_at'],
  Settings: ['key', 'value']
};

/** Full header row for a tab, in order. */
function headersFor(tabName) {
  var cols = SCHEMA[tabName];
  if (!cols) throw new Error('Unknown tab: ' + tabName);
  return tabName === 'Settings' ? cols.slice() : COMMON_COLUMNS.concat(cols);
}
