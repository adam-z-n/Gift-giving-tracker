// Local development server: serves web/ and runs the real backend code against an
// in-memory sheet at /api. Google sign-in is faked (see tests/fake-gas.js).
//   node tools/dev-server.js [port]                 then open http://localhost:8080
//   AUTH_MODE=google node tools/dev-server.js       to try the Google sign-in screens
//   NO_SERP=1 node tools/dev-server.js              to try it without a SerpApi key
// Phone setup links for local testing: open http://localhost:8080/__setup-links
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createBackend } = require('../tests/fake-gas');

const port = Number(process.argv[2] || 8080);
const web = path.join(__dirname, '..', 'web');
const authMode = process.env.AUTH_MODE === 'google' ? 'google' : 'device';
// Store search uses canned results (tests/fake-gas.js). NO_SERP=1 tries the "not set up yet" screens.
const backend = createBackend(undefined, Object.assign({ APP_URL: `http://localhost:${port}/` },
  process.env.NO_SERP ? {} : { SERPAPI_KEY: 'dev-fake-key' }));
// Sample product pages for trying "paste a link" locally (link lookups never leave this machine).
backend.fakePages['https://www.target.com/p/hape-quadrilla-wooden-marble-run-construction/-/A-14209318'] = { status: 200,
  body: '<script type="application/ld+json">{"@type":"Product","name":"Hape Quadrilla Wooden Marble Run Construction","offers":{"@type":"Offer","price":"42.99"}}</script><title>x : Target</title>' };
// The Amazon sample below shares no price, so "type the price" can be tried.
backend.fakePages['https://a.co/d/demo123'] = { status: 301, headers: { Location: 'https://www.amazon.com/dp/B00B1GFWHI' } };
backend.fakePages['https://www.amazon.com/dp/B00B1GFWHI'] = { status: 200, body: '<title>Amazon.com: Hape Quadrilla Wooden Marble Run : Toys &amp; Games</title>' };
// Add a loosely related result to every search, to show "looser matches".
const realRespond = backend.fakeSerp.respond.bind(backend.fakeSerp);
backend.fakeSerp.respond = (q) => {
  const r = realRespond(q);
  if (r.body.shopping_results) r.body.shopping_results.push({ title: 'Generic Marble Track Starter', source: 'Marble Mart', extracted_price: 19.99, product_id: 'pid-mm' });
  return r;
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const { token, action, payload } = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(backend.call(token, action, payload)));
    });
    return;
  }
  if (url.pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end(`window.APP_CONFIG = { AUTH_MODE: '${authMode}', API_URL: '/api', GOOGLE_CLIENT_ID: 'dev.apps.googleusercontent.com' };`);
    return;
  }
  if (url.pathname === '/__setup-links') { // local testing only: what makeSetupLinks() logs in Apps Script
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(backend.ctx.makeSetupLinks()));
    return;
  }
  const file = path.normalize(path.join(web, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Gift List dev server: http://localhost:${port}`));
