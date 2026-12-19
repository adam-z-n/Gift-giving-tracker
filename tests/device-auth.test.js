// Phone setup links (apps-script/DeviceAuth.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { createBackend } = require('./fake-gas');

const APP = { APP_URL: 'https://example.github.io/Gift-giving-tracker' };

function links(backend) {
  return JSON.parse(JSON.stringify(backend.ctx.makeSetupLinks())); // copy out of the sandbox
}

function redeem(backend, code, label = 'iPhone') {
  return backend.call(null, 'redeemInvite', { code, label });
}

test('makeSetupLinks makes one full link per allowed email', () => {
  const b = createBackend(undefined, APP);
  const l = links(b);
  assert.deepStrictEqual(l.map((x) => x.email), ['adam@example.com', 'partner@example.com']);
  assert.match(l[0].link, /^https:\/\/example\.github\.io\/Gift-giving-tracker\/#setup\/[0-9a-f]{64}$/);
});

test('a setup code becomes a device key that works on its own, with no Google sign-in', () => {
  const b = createBackend(undefined, APP);
  const code = links(b)[1].code;
  const r = redeem(b, code);
  assert.ok(r.ok, JSON.stringify(r.error));
  assert.match(r.data.token, /^dev_[0-9a-f]{64}$/);
  assert.strictEqual(r.data.me.email, 'partner@example.com');
  const d = b.call(r.data.token, 'bootstrap');
  assert.ok(d.ok, JSON.stringify(d.error));
  assert.strictEqual(d.data.me.email, 'partner@example.com');
});

test('the whole link can be pasted instead of just the code', () => {
  const b = createBackend(undefined, APP);
  const l = links(b)[0];
  assert.ok(redeem(b, `  ${l.link} `).ok);
});

test('a setup code works only once', () => {
  const b = createBackend(undefined, APP);
  const code = links(b)[0].code;
  assert.ok(redeem(b, code).ok);
  const again = redeem(b, code);
  assert.strictEqual(again.ok, false);
  assert.match(again.error.message, /already been used/);
});

test('wrong, partial and expired codes are refused', () => {
  const b = createBackend(undefined, APP);
  const code = links(b)[0].code;
  assert.match(redeem(b, code.slice(0, 20)).error.message, /isn’t complete/);
  assert.match(redeem(b, 'f'.repeat(64)).error.message, /isn’t right/);
  const inv = b.ss.getSheetByName('Invites');
  const col = inv.data[0].indexOf('expires_at');
  inv.data[1][col] = new Date(Date.now() - 1000).toISOString();
  assert.match(redeem(b, code).error.message, /expired/);
});

test('only hashes are stored: the sheet never holds a usable code or key', () => {
  const b = createBackend(undefined, APP);
  const code = links(b)[0].code;
  const key = redeem(b, code).data.token.slice(4);
  const everything = JSON.stringify(b.ss.sheets.map((s) => s.data));
  assert.ok(!everything.includes(code));
  assert.ok(!everything.includes(key));
});

test('revoking a device in the sheet locks it out', () => {
  const b = createBackend(undefined, APP);
  const token = redeem(b, links(b)[0].code).data.token;
  assert.ok(b.call(token, 'bootstrap').ok);
  const dev = b.ss.getSheetByName('Devices');
  dev.data[1][dev.data[0].indexOf('revoked')] = true;
  b.cache.clear(); // the real cache expires within 5 minutes
  const r = b.call(token, 'bootstrap');
  assert.strictEqual(r.error.code, 'signed_out');
});

test('removing an email from the allowlist locks its devices out', () => {
  const b = createBackend(undefined, APP);
  const token = redeem(b, links(b)[1].code).data.token;
  b.props.ALLOWED_EMAILS = 'adam@example.com';
  b.cache.clear();
  assert.strictEqual(b.call(token, 'bootstrap').error.code, 'not_allowed');
});

test('made-up device keys are refused', () => {
  const b = createBackend(undefined, APP);
  assert.strictEqual(b.call('dev_' + 'a'.repeat(64), 'bootstrap').error.code, 'signed_out');
  assert.strictEqual(b.call('dev_short', 'bootstrap').error.code, 'signed_out');
});

test('AUTH_MODE chooses what is accepted, so switching back to Google is a setting', () => {
  const b = createBackend(undefined, APP);
  const token = redeem(b, links(b)[0].code).data.token;
  // default "both": either works
  assert.ok(b.call(token, 'bootstrap').ok);
  assert.ok(b.call('adam@example.com|Adam', 'bootstrap').ok);
  // device only
  b.props.AUTH_MODE = 'device';
  assert.ok(b.call(token, 'bootstrap').ok);
  assert.strictEqual(b.call('adam@example.com|Adam', 'bootstrap').error.code, 'signed_out');
  // google only
  b.props.AUTH_MODE = 'google';
  assert.strictEqual(b.call(token, 'bootstrap').error.code, 'signed_out');
  assert.ok(b.call('adam@example.com|Adam', 'bootstrap').ok);
  assert.strictEqual(redeem(b, links(b)[1].code).error.code, 'signed_out');
});

test('a device user sees the same data and sharing as with Google sign-in', () => {
  const b = createBackend(undefined, APP);
  b.call('adam@example.com|Adam', 'bootstrap');
  const adamDevice = redeem(b, links(b)[0].code).data.token;
  assert.strictEqual(b.call(adamDevice, 'bootstrap').data.me.name, 'Adam', 'name carried over from Google sign-in');
  const gma = b.call(adamDevice, 'savePerson', { name: 'Grandma', visibility: 'private' });
  assert.ok(gma.ok);
  const partner = redeem(b, links(b)[1].code).data.token;
  assert.strictEqual(b.call(partner, 'bootstrap').data.people.length, 0);
  assert.strictEqual(b.call('adam@example.com|Adam', 'bootstrap').data.people.length, 1);
});

test('with BACKEND_URL set, setup codes carry the backend address and still work', () => {
  const backendUrl = 'https://script.google.com/macros/s/AKfycbxExample_123/exec';
  const b = createBackend(undefined, Object.assign({ BACKEND_URL: backendUrl }, APP));
  const l = links(b);
  const [code, tail] = l[0].code.split('.');
  assert.strictEqual(Buffer.from(tail, 'base64url').toString(), backendUrl);
  assert.ok(l[0].link.endsWith('#setup/' + l[0].code));
  const r = b.call(null, 'redeemInvite', { code: l[0].link, label: 'iPhone' });
  assert.ok(r.ok, JSON.stringify(r.error));
  assert.strictEqual(code.length >= 32, true);
});
