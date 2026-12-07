// Local development server: serves web/ and runs the real backend code against an
// in-memory sheet at /api. Sign-in is faked (see tests/fake-gas.js).
//   node tools/dev-server.js [port]     then open http://localhost:8080
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createBackend } = require('../tests/fake-gas');

const port = Number(process.argv[2] || 8080);
const web = path.join(__dirname, '..', 'web');
const backend = createBackend();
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
    res.end("window.APP_CONFIG = { API_URL: '/api', GOOGLE_CLIENT_ID: 'dev.apps.googleusercontent.com' };");
    return;
  }
  const file = path.normalize(path.join(web, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Gift List dev server: http://localhost:${port}`));
