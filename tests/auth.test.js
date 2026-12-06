// Unit tests for the sign-in checks in apps-script/Auth.js.
// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Load Apps Script files into a sandbox with tiny stand-ins for Google services.
function loadBackend(props = {}, tokeninfo = null) {
  const cache = new Map();
  const sandbox = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_a, s) => Array.from(require('node:crypto').createHash('sha256').update(s).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
    },
    UrlFetchApp: {
      calls: 0,
      fetch() {
        this.calls++;
        return { getResponseCode: () => (tokeninfo ? 200 : 400), getContentText: () => JSON.stringify(tokeninfo || {}) };
      },
    },
  };
  vm.createContext(sandbox);
  for (const f of ['Auth.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', f), 'utf8'), sandbox, { filename: f });
  }
  return sandbox;
}

const CLIENT = 'client-123.apps.googleusercontent.com';
const NOW = 1_800_000_000;
const good = { aud: CLIENT, iss: 'https://accounts.google.com', exp: String(NOW + 600), email: 'Adam@Example.com', email_verified: 'true' };
const allowed = ['adam@example.com', 'partner@example.com'];

test('accepts a valid token for an allowed email (case-insensitive)', () => {
  const b = loadBackend();
  assert.strictEqual(b.checkClaims_(good, CLIENT, allowed, NOW), 'adam@example.com');
});

test('rejects a token made for another app', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_({ ...good, aud: 'other' }, CLIENT, allowed, NOW), (e) => e.code === 'bad_token');
});

test('rejects an expired token', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_({ ...good, exp: String(NOW - 1) }, CLIENT, allowed, NOW), (e) => e.code === 'expired');
});

test('rejects an unverified email', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_({ ...good, email_verified: 'false' }, CLIENT, allowed, NOW), (e) => e.code === 'bad_token');
});

test('rejects an email that is not on the allowlist', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_({ ...good, email: 'stranger@example.com' }, CLIENT, allowed, NOW), (e) => e.code === 'not_allowed');
});

test('rejects a wrong issuer', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_({ ...good, iss: 'evil.example' }, CLIENT, allowed, NOW), (e) => e.code === 'bad_token');
});

test('fails closed when the server has no client id configured', () => {
  const b = loadBackend();
  assert.throws(() => b.checkClaims_(good, '', allowed, NOW), (e) => e.code === 'server_config');
});

test('requireUser_ checks with Google once, then uses the cache', () => {
  const realNow = Math.floor(Date.now() / 1000);
  const claims = { ...good, exp: String(realNow + 600) };
  const b = loadBackend({ OAUTH_CLIENT_ID: CLIENT, ALLOWED_EMAILS: ' adam@example.com , partner@example.com ' }, claims);
  assert.strictEqual(b.requireUser_('tok'), 'adam@example.com');
  assert.strictEqual(b.requireUser_('tok'), 'adam@example.com');
  assert.strictEqual(b.UrlFetchApp.calls, 1);
});

test('requireUser_ rejects a missing token and a token Google refuses', () => {
  const b = loadBackend({ OAUTH_CLIENT_ID: CLIENT, ALLOWED_EMAILS: 'adam@example.com' }, null);
  assert.throws(() => b.requireUser_(''), (e) => e.code === 'signed_out');
  assert.throws(() => b.requireUser_('garbage'), (e) => e.code === 'expired');
});
