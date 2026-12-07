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
    repeats: oneOf_(d.repeats, ['yearly', 'once'], 'once')
  };
}

function cleanItem_(i) {
  return {
    name: text_(i.name, 'Name', 120, true),
    url: url_(i.url),
    description: text_(i.description, 'Description', 1000, false)
  };
}
