// Loads Apps Script files into a Node sandbox so their pure functions can be tested.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadScripts(files, sandbox = {}) {
  const ctx = vm.createContext(Object.assign({ console }, sandbox));
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

module.exports = { loadScripts };
