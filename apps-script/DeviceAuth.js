/**
 * Device setup links: a second way to sign in, with no Google sign-in in the app.
 *
 * - makeSetupLinks() (run from the Apps Script editor) creates a one-time setup link for
 *   each email in ALLOWED_EMAILS, valid for 7 days.
 * - Opening a link and tapping "Set up this phone" swaps it for a long random device key,
 *   which the phone keeps and sends with every request.
 * - Only SHA-256 hashes of codes and keys are stored (Invites and Devices tabs), so the
 *   sheet never holds anything that could be used to sign in.
 * - A device stops working when its row in Devices is deleted or marked revoked, or its
 *   email is removed from ALLOWED_EMAILS (within 5 minutes, because of caching).
 *
 * The AUTH_MODE Script Property chooses what the server accepts:
 *   'both' (default): Google sign-in or a device key.  'device': device keys only.  'google': Google only.
 */
var DEVICE_TOKEN_PREFIX = 'dev_';
var INVITE_DAYS = 7;
var DEVICE_TOUCH_MS = 24 * 3600 * 1000;

function authMode_() {
  var m = String(PropertiesService.getScriptProperties().getProperty('AUTH_MODE') || 'both').trim().toLowerCase();
  return ['both', 'device', 'google'].indexOf(m) !== -1 ? m : 'both';
}

function sha256_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s));
}

/** About 244 random bits, as letters and digits. */
function randomSecret_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

/** The display name we know for an email: from the Users tab, else the part before @. */
function knownName_(email) {
  var u = readAll_('Users').filter(function (r) { return r.email === email; })[0];
  if (u && u.name) return String(u.name);
  var base = email.split('@')[0];
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** Verifies any request token: a device key, or a Google ID token. Returns { email, name }. */
function requireAnyUser_(token) {
  var mode = authMode_();
  if (typeof token === 'string' && token.indexOf(DEVICE_TOKEN_PREFIX) === 0) {
    if (mode === 'google') throw new AuthError('signed_out', 'Phone setup links are turned off. Please sign in with Google.');
    return requireDeviceUser_(token.slice(DEVICE_TOKEN_PREFIX.length));
  }
  if (mode === 'device') throw new AuthError('signed_out', 'This phone needs a setup link.');
  return requireUserInfo_(token);
}

function requireDeviceUser_(key) {
  if (!key || key.length < 32) throw new AuthError('signed_out', 'This phone isn’t set up. Ask for a new setup link.');
  var keyHash = sha256_(key);
  var cache = CacheService.getScriptCache();
  var hit = cache.get('dev:' + keyHash);
  if (hit) return JSON.parse(hit);

  var device = readAll_('Devices').filter(function (d) { return d.key_hash === keyHash; })[0];
  if (!device || device.revoked === true) {
    throw new AuthError('signed_out', 'This phone isn’t set up anymore. Ask for a new setup link.');
  }
  if (allowedEmails_().indexOf(String(device.email).toLowerCase()) === -1) {
    throw new AuthError('not_allowed', 'This account is not allowed to use Gift List.');
  }
  var last = device.last_used ? new Date(device.last_used).getTime() : 0;
  if (!(Date.now() - last < DEVICE_TOUCH_MS)) update_('Devices', device.id, { last_used: new Date().toISOString() });

  var user = { email: String(device.email).toLowerCase(), name: String(device.name || knownName_(device.email)) };
  cache.put('dev:' + keyHash, JSON.stringify(user), AUTH_CACHE_SECONDS);
  return user;
}

/**
 * Run this from the Apps Script editor (choose makeSetupLinks, then Run).
 * The log shows one setup link per person. Each works once, for 7 days.
 * Set the APP_URL Script Property to the app's address first.
 */
function makeSetupLinks() {
  var props = PropertiesService.getScriptProperties();
  var base = String(props.getProperty('APP_URL') || '').trim();
  // BACKEND_URL (optional): this backend's web app URL. When set, it rides along in each setup
  // code, so a phone can use a shared copy of the app with this family's own backend.
  var backend = String(props.getProperty('BACKEND_URL') || '').trim();
  var suffix = backend ? '.' + Utilities.base64EncodeWebSafe(backend).replace(/=+$/, '') : '';
  if (base && base.slice(-1) !== '/') base += '/';
  var expires = new Date(Date.now() + INVITE_DAYS * 24 * 3600 * 1000).toISOString();
  var out = allowedEmails_().map(function (email) {
    var code = randomSecret_();
    var name = knownName_(email);
    insert_('Invites', { code_hash: sha256_(code), email: email, name: name, expires_at: expires, used_at: '' }, 'setup');
    return { email: email, name: name, code: code + suffix, link: (base || '<APP_URL>/') + '#setup/' + code + suffix };
  });
  if (!base) Logger.log('Tip: set the APP_URL Script Property (your app address) so these become full links.');
  out.forEach(function (o) { Logger.log(o.name + ' (' + o.email + '): ' + o.link); });
  Logger.log('Each link works once and expires in ' + INVITE_DAYS + ' days. Send each one privately.');
  return out;
}

/** Swaps a setup code for a device key. Doesn't need sign-in: the code is the proof. */
function redeemInvite_(payload) {
  if (authMode_() === 'google') throw new AuthError('signed_out', 'Phone setup links are turned off.');
  var code = String((payload && payload.code) || '').trim().replace(/^.*#setup\//, '').split('.')[0];
  if (code.length < 32) throw new AppError('invalid', 'That setup code isn’t complete. Copy the whole code and try again.');
  var codeHash = sha256_(code);
  return withLock_(function () {
    var invite = readAll_('Invites').filter(function (i) { return i.code_hash === codeHash; })[0];
    if (!invite) throw new AppError('invalid', 'That setup code isn’t right. Check you copied all of it.');
    if (invite.used_at) throw new AppError('invalid', 'That setup code has already been used. Ask for a new link.');
    if (new Date(invite.expires_at).getTime() < Date.now()) throw new AppError('invalid', 'That setup code has expired. Ask for a new link.');
    var email = String(invite.email).toLowerCase();
    if (allowedEmails_().indexOf(email) === -1) throw new AuthError('not_allowed', 'This account is not allowed to use Gift List.');

    update_('Invites', invite.id, { used_at: new Date().toISOString() });
    var key = randomSecret_();
    var label = String((payload && payload.label) || 'Phone').slice(0, 60);
    insert_('Devices', { key_hash: sha256_(key), email: email, name: invite.name || knownName_(email), label: label,
      last_used: new Date().toISOString(), revoked: false }, email);
    return { token: DEVICE_TOKEN_PREFIX + key, me: { email: email, name: invite.name || knownName_(email) } };
  });
}
