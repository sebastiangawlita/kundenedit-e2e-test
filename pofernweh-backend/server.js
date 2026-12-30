// Lokaler Start. Auf Vercel übernimmt api/index.js.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { behandeln } from './src/app.js';

process.env.LOKAL = '1';
const arten = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.ico': 'image/x-icon' };
const dateien = new Map(fs.readdirSync('public').map(n => ['/' + n, path.join('public', n)]));
const port = process.env.PORT || 3000;
http.createServer((req, res) => {
  const datei = dateien.get(req.url.split('?')[0]);
  if (!datei) return behandeln(req, res);
  res.setHeader('Content-Type', arten[path.extname(datei)] || 'application/octet-stream');
  fs.createReadStream(datei).pipe(res);
}).listen(port, () => console.log('Läuft auf http://localhost:' + port));
