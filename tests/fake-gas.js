// An in-memory stand-in for the Google Apps Script services the backend uses,
// so the real backend code can run under Node for tests and local development.
// Sign-in is faked: the "token" is simply the email address (plus an optional "|Name").
const crypto = require('node:crypto');
const { loadScripts } = require('./helpers');

const BACKEND_FILES = ['Schema.js', 'Setup.js', 'Db.js', 'Access.js', 'Validate.js', 'Actions.js', 'PriceSearch.js', 'LinkLookup.js', 'Auth.js', 'DeviceAuth.js', 'Api.js'];

class FakeRange {
  constructor(sheet, row, col, nr, nc) { Object.assign(this, { sheet, row, col, nr, nc }); }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const line = [];
      for (let c = 0; c < this.nc; c++) {
        const v = (this.sheet.data[this.row - 1 + r] || [])[this.col - 1 + c];
        line.push(v === undefined ? '' : v);
      }
      out.push(line);
    }
    return out;
  }
  setValues(values) {
    values.forEach((line, r) => line.forEach((v, c) => {
      const rr = this.row - 1 + r;
      while (this.sheet.data.length <= rr) this.sheet.data.push([]);
      // Like Sheets: a leading apostrophe means "store as text" and isn't kept.
      this.sheet.data[rr][this.col - 1 + c] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
    }));
    return this;
  }
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
}

class FakeSheet {
  constructor(name) { this.name = name; this.data = []; }
  getName() { return this.name; }
  getLastRow() { return this.data.length; }
  getLastColumn() { return Math.max(0, ...this.data.map((r) => r.length)); }
  getMaxRows() { return Math.max(1000, this.data.length); }
  getRange(r, c, nr = 1, nc = 1) { return new FakeRange(this, r, c, nr, nc); }
  getDataRange() { return new FakeRange(this, 1, 1, this.getLastRow(), this.getLastColumn()); }
  appendRow(values) { this.data.push(values.map((v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v))); }
  deleteRow(r) { this.data.splice(r - 1, 1); }
  setFrozenRows() {}
}

class FakeSpreadsheet {
  constructor() { this.sheets = []; }
  getId() { return 'fake-sheet-id'; }
  getName() { return 'Gift List data'; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/fake'; }
  getSheets() { return this.sheets; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new FakeSheet(n); this.sheets.push(s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}

/** Creates a backend with fresh, empty data. allowed: list of allowed emails. */
/** Canned Google Shopping results for any search, priced around a base that tests can change. */
function makeFakeSerp() {
  return {
    base: 40,
    status: 200,
    respond(q) {
      if (this.status !== 200) return { status: this.status, body: { error: 'Invalid API key. Your API key should be here.' } };
      if (/nothing/i.test(q)) return { status: 200, body: { error: "Google Shopping hasn't returned any results for this query." } };
      const b = this.base;
      const r = (pos, source, price, extra = {}) => Object.assign({ position: pos, title: q, product_id: `pid-${source.toLowerCase().replace(/\W/g, '')}`,
        product_link: `https://www.google.com/shopping/product/${pos}`, source, price: `$${price.toFixed(2)}`, extracted_price: price }, extra);
      return { status: 200, body: { shopping_results: [
        r(1, 'Amazon.com', b + 4.5, { delivery: 'Free delivery' }),
        r(2, 'Target', b + 2.99),
        r(3, 'Walmart', b + 6, { extracted_old_price: b + 12, old_price: `$${(b + 12).toFixed(2)}` }),
        r(4, 'Target', b + 9.99), // same store and title, pricier: dropped
        r(5, 'Toy Shop', b + 9.95, { title: `${q} (similar)` }),
        { position: 6, title: 'No price listed', source: 'Mystery' },
      ] } };
    },
  };
}

function createBackend(allowed = ['adam@example.com', 'partner@example.com'], extraProps = {}) {
  const ss = new FakeSpreadsheet();
  const fakeSerp = makeFakeSerp();
  const fakePages = {}; // url -> { status, headers, body } for link lookups
  const props = Object.assign({ OAUTH_CLIENT_ID: 'test-client', ALLOWED_EMAILS: allowed.join(',') }, extraProps);
  const cache = new Map();
  const sandbox = {
    SpreadsheetApp: { openById: () => ss, create: () => ss, getActiveSpreadsheet: () => null },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'America/New_York' },
    Logger: { log() {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_a, s) => Array.from(crypto.createHash('sha256').update(s).digest()),
      base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
    },
    UrlFetchApp: {
      calls: [],
      // Fake tokeninfo: the token is "email" or "email|Name". SerpApi calls go to fakeSerp.
      fetch(url, opts) {
        if (!url.startsWith('https://oauth2.googleapis.com/') && !url.startsWith('https://serpapi.com/')) {
          this.calls.push(url);
          const page = fakePages[url] || { status: 404, body: '<title>Page not found</title>' };
          if (page.throws) throw new Error(page.throws);
          return { getResponseCode: () => page.status || 200, getHeaders: () => page.headers || {}, getContentText: () => page.body || '' };
        }
        if (url.startsWith('https://serpapi.com/')) {
          this.calls.push(url);
          const q = decodeURIComponent(new URL(url).searchParams.get('q'));
          const { status, body } = fakeSerp.respond(q);
          return { getResponseCode: () => status, getContentText: () => JSON.stringify(body) };
        }
        const token = decodeURIComponent(url.split('id_token=')[1]);
        let [email, name] = token.split('|');
        if (token.split('.').length === 3) { // a fake JWT from the browser tests
          const c = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
          email = c.email; name = c.given_name;
        }
        const claims = { aud: 'test-client', iss: 'accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 3600),
          email, email_verified: 'true', given_name: name || email.split('@')[0] };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(claims) };
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType() { return this; }, text }),
    },
  };
  const ctx = loadScripts(BACKEND_FILES, sandbox);
  ctx.setup();

  /** Calls an action the way the web app does. Returns the parsed { ok, data | error }. */
  function call(token, action, payload = {}) {
    const res = ctx.doPost({ postData: { contents: JSON.stringify({ token, action, payload }) } });
    return JSON.parse(res.text);
  }
  return { call, ss, ctx, props, cache, fakeSerp, fakePages, fetches: sandbox.UrlFetchApp.calls };
}

module.exports = { createBackend, BACKEND_FILES };
