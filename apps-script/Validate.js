/**
 * Input checks for everything the app saves. Pure functions; they throw AppError
 * with a message that's safe to show on screen.
 */

function AppError(code, message) {
  this.name = 'AppError';
  this.code = code;
  this.message = message;
}
AppError.prototype = Object.create(Error.prototype);

function text_(v, label, max, required) {
  var s = v === undefined || v === null ? '' : String(v).trim();
  if (required && !s) throw new AppError('invalid', label + ' is required.');
  if (s.length > max) throw new AppError('invalid', label + ' is too long (' + max + ' characters max).');
  return s;
}

function url_(v) {
  var s = text_(v, 'Link', 2000, false);
  if (!s) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(s)) throw new AppError('invalid', 'The link should start with http:// or https://');
  return s;
}

/** A real calendar date as YYYY-MM-DD, or '' when blank and not required. */
function ymd_(v, label, required) {
  var s = text_(v, label, 10, required);
  if (!s) return '';
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new AppError('invalid', label + ' should be a date.');
  var y = +m[1], mo = +m[2], d = +m[3];
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 1900 || y > 2200) {
    throw new AppError('invalid', label + ' is not a real date.');
  }
  return s;
}

function oneOf_(v, allowed, fallback) {
  return allowed.indexOf(v) !== -1 ? v : fallback;
}

function cleanPerson_(p) {
  return {
    name: text_(p.name, 'Name', 80, true),
    likes: text_(p.likes, 'Likes', 500, false),
    sizes: text_(p.sizes, 'Sizes', 300, false),
    has: text_(p.has, 'Has', 500, false),
    avoid: text_(p.avoid, 'Avoid', 500, false),
    visibility: oneOf_(p.visibility, ['shared', 'private'], 'shared')
  };
}

function cleanDate_(d) {
  return {
    label: text_(d.label, 'Date name', 60, true),
    date: ymd_(d.date, 'Date', true),
    repeats: oneOf_(d.repeats, ['yearly', 'hebrew', 'once'], 'once')
  };
}

function cleanItem_(i) {
  var out = {
    name: text_(i.name, 'Name', 120, true),
    url: url_(i.url),
    description: text_(i.description, 'Description', 1000, false)
  };
  if (i.on_buy_now !== undefined) out.on_buy_now = i.on_buy_now === true;
  if (i.target_price !== undefined) out.target_price = money_(i.target_price, 'Target price');
  if (i.search_query !== undefined) out.search_query = text_(i.search_query, 'Search', 120, false);
  if (i.assignee !== undefined) out.assignee = text_(i.assignee, 'Who’s getting it', 80, false);
  return out;
}

/** One of an item's links. price (optional) is a price read from its page or typed in. */
function cleanLink_(l) {
  var url = url_(l.url);
  if (!url) throw new AppError('invalid', 'Each link should start with http:// or https://');
  var price = money_(l.price, 'Price');
  return {
    id: isUuidLike_(l.id) ? l.id : '',
    url: url,
    store: text_(l.store, 'Store', 80, false),
    track: l.track === true,
    price: price > 0 ? price : '',
    price_note: l.price_note === 'entered' ? 'entered' : 'page'
  };
}

function isUuidLike_(s) {
  return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

/** A store offer chosen for watching. */
function cleanSource_(s) {
  var price = money_(s.price, 'Store price');
  if (!(price > 0)) throw new AppError('invalid', 'Each store needs a price.');
  return {
    store: text_(s.store, 'Store', 80, true),
    title: text_(s.title, 'Product name', 200, false),
    url: url_(s.url),
    product_id: text_(s.product_id, 'Product id', 200, false),
    price: price
  };
}

/** A money amount like 27.5 or '$1,027.50'. Returns a number rounded to cents, or '' when blank. */
function money_(v, label) {
  if (v === undefined || v === null || String(v).trim() === '') return '';
  var n = Number(String(v).replace(/[$,\s]/g, ''));
  if (!isFinite(n) || n < 0 || n > 1000000) throw new AppError('invalid', label + ' should be an amount like 27.50');
  return Math.round(n * 100) / 100;
}

/**
 * paid_by is an email (one of us) or a name typed in for someone else.
 * purchased_at defaults to today (todayYmd).
 */
function cleanPurchase_(p, todayYmd) {
  return {
    paid_by: text_(p.paid_by, 'Who paid', 80, false),
    price_paid: money_(p.price_paid, 'Price paid'),
    store: text_(p.store, 'Store', 80, false),
    going_to: text_(p.going_to, 'Going to', 80, false),
    gift_from: text_(p.gift_from, 'Gift from', 80, false) || 'Both of us',
    purchased_at: ymd_(p.purchased_at, 'Date bought', false) || todayYmd
  };
}
