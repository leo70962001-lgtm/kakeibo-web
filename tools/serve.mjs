// 本機靜態伺服器：node tools/serve.mjs [port]。只綁 localhost。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), port = +process.argv[2] || 5260;
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg' };
http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(root + path.sep) && f !== root + path.sep) { r.writeHead(403).end(); return; }
  if (f.endsWith(path.sep)) f += 'index.html';
  fs.stat(f, (e, s) => {
    if (e || !s.isFile()) { r.writeHead(404).end('not found'); return; }
    r.writeHead(200, { 'Content-Type': types[path.extname(f).slice(1)] || 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(r);
  });
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
