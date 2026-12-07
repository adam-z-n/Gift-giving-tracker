/**
 * Sign-in check for every API request.
 *
 * The front end signs in with Google Identity Services and sends the Google ID token.
 * We ask Google to validate it (tokeninfo), then check that it was issued for our
 * OAuth client, that the email is verified, and that the email is on the allowlist.
 * A passing result is cached briefly so each request doesn't call Google again.
 */
var TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
var AUTH_CACHE_SECONDS = 300;

function AuthError(code, message) {
  this.name = 'AuthError';
  this.code = code;
  this.message = message;
}
AuthError.prototype = Object.create(Error.prototype);

/** Lower-cased, trimmed emails from the ALLOWED_EMAILS Script Property (comma separated). */
function allowedEmails_() {
  var raw = PropertiesService.getScriptProperties().getProperty('ALLOWED_EMAILS') || '';
  return raw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
}

/**
 * Checks the claims Google returned for a token. Pure function, so it can be tested.
 * Returns the user's email, or throws AuthError.
 */
function checkClaims_(claims, clientId, allowed, nowSeconds) {
  if (!claims || typeof claims !== 'object') throw new AuthError('bad_token', 'Sign-in could not be checked.');
  if (!clientId) throw new AuthError('server_config', 'The server is missing OAUTH_CLIENT_ID.');
  if (claims.aud !== clientId) throw new AuthError('bad_token', 'This sign-in was not made for this app.');
  var iss = claims.iss;
  if (iss !== 'accounts.google.com' && iss !== 'https://accounts.google.com') {
    throw new AuthError('bad_token', 'This sign-in did not come from Google.');
  }
  if (!(Number(claims.exp) > nowSeconds)) throw new AuthError('expired', 'Your sign-in has expired. Please sign in again.');
  if (String(claims.email_verified) !== 'true') throw new AuthError('bad_token', 'This Google account email is not verified.');
  var email = String(claims.email || '').toLowerCase();
  if (!email || allowed.indexOf(email) === -1) {
    throw new AuthError('not_allowed', 'This Google account is not allowed to use Gift List.');
  }
  return email;
}

/** Verifies an ID token and returns the signed-in email, or throws AuthError. */
function requireUser_(idToken) {
  return requireUserInfo_(idToken).email;
}

/** Verifies an ID token and returns { email, name } (name = Google first name), or throws AuthError. */
function requireUserInfo_(idToken) {
  if (!idToken || typeof idToken !== 'string') throw new AuthError('signed_out', 'Please sign in.');

  var cacheKey = 'auth:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  var cache = CacheService.getScriptCache();
  var hit = cache.get(cacheKey);
  if (hit) {
    var cached = JSON.parse(hit);
    if (cached.exp > Date.now() / 1000) return { email: cached.email, name: cached.name || '' };
  }

  var res = UrlFetchApp.fetch(TOKENINFO_URL + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new AuthError('expired', 'Your sign-in has expired. Please sign in again.');
  var claims = JSON.parse(res.getContentText());

  var props = PropertiesService.getScriptProperties();
  var email = checkClaims_(claims, props.getProperty('OAUTH_CLIENT_ID'), allowedEmails_(), Date.now() / 1000);

  var name = String(claims.given_name || claims.name || email.split('@')[0]).slice(0, 40);
  var ttl = Math.max(1, Math.min(AUTH_CACHE_SECONDS, Math.floor(Number(claims.exp) - Date.now() / 1000)));
  cache.put(cacheKey, JSON.stringify({ email: email, name: name, exp: Number(claims.exp) }), ttl);
  return { email: email, name: name };
}
