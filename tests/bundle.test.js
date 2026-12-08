// The one-file backend (deploy/Code.gs) must match apps-script/. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../tools/bundle');

test('deploy/Code.gs is up to date (run: node tools/bundle.js)', () => {
  const current = fs.readFileSync(path.join(__dirname, '..', 'deploy', 'Code.gs'), 'utf8');
  assert.strictEqual(current, build());
});

test('deploy/Code.gs is valid JavaScript', () => {
  new vm.Script(build());
});
