'use strict';
// Lokaler Webserver der Desktop-App (nur 127.0.0.1).
// Warum überhaupt ein Server statt file://: Der Tracker braucht einen echten http-Origin
// (localStorage, Supabase-CORS, Fetch), und OBS soll das Overlay als normale URL laden können
// (http://127.0.0.1:7788/soullink-tracker.html?overlay=1&room=…). So bleibt die HTML-Datei
// 1:1 dieselbe wie früher im Web.
//
// Sicherheitsregeln: nur GET/HEAD, nur Dateien aus einer Whitelist unterhalb des Wurzelordners,
// kein Verzeichnis-Listing, keine Punkt-Dateien, Schutz gegen "../" (auch URL-kodiert) und
// Host-Header-Prüfung gegen DNS-Rebinding (fremde Webseiten sollen den Server nicht ansprechen).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.lua': 'text/plain; charset=utf-8'
};

// Was der Tracker braucht – alles andere (z.B. relay.js, package.json) wird nie ausgeliefert.
const DEFAULT_WHITELIST = ['soullink-tracker.html', 'data/', 'overlay-assets/'];

function isAllowed(rel, whitelist) {
  return whitelist.some(w => (w.endsWith('/') ? rel.startsWith(w) && rel.length > w.length : rel === w));
}

function createStaticServer(opts) {
  const root = path.resolve(opts.root);
  const whitelist = opts.whitelist || DEFAULT_WHITELIST;
  const log = opts.log || (() => {});
  let port = 0;

  function send(res, code, body, headers) {
    const h = Object.assign({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    }, headers || {});
    res.writeHead(code, h);
    res.end(res.req && res.req.method === 'HEAD' ? undefined : body);
  }

  function handler(req, res) {
    res.req = req;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    }
    // DNS-Rebinding-Schutz: nur Aufrufe, die uns ausdrücklich als 127.0.0.1/localhost ansprechen.
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port && host !== '[::1]:' + port) {
      return send(res, 403, 'Forbidden');
    }
    const rawPath = String(req.url || '/').split('?')[0].split('#')[0];
    const query = String(req.url || '').includes('?') ? String(req.url).slice(String(req.url).indexOf('?')) : '';
    let decoded;
    try { decoded = decodeURIComponent(rawPath); } catch (e) { return send(res, 400, 'Bad Request'); }
    if (decoded === '/' || decoded === '') {
      return send(res, 302, 'Found', { Location: '/soullink-tracker.html' + query });
    }
    // Rohpfad UND dekodierten Pfad auf ".."-Segmente, Backslashes und Nullbytes prüfen:
    // Browser normalisieren "/../x" selbst, andere Clients (curl --path-as-is, Skripte) nicht.
    const segs = decoded.split('/');
    if (decoded.includes('\0') || decoded.includes('\\') || segs.some(s => s === '..' || s === '.') || /%2e%2e/i.test(rawPath)) {
      return send(res, 403, 'Forbidden');
    }
    const rel = decoded.replace(/^\/+/, '');
    if (!rel || segs.some(s => s.startsWith('.') && s.length > 0) || !isAllowed(rel, whitelist)) {
      return send(res, 404, 'Not Found');
    }
    const file = path.resolve(root, rel);
    // Letzte Verteidigungslinie: aufgelöster Pfad muss wirklich unterhalb der Wurzel liegen.
    if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden');

    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, 'Not Found'); // Ordner -> 404, kein Listing
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(file);
      stream.on('error', e => { log.warn && log.warn('Lesefehler', rel, e.message); res.destroy(); });
      stream.pipe(res);
    });
  }

  const server = http.createServer(handler);
  // Verbindungen merken, damit close() beim Beenden nicht auf Keep-Alive-Sockets (OBS!) wartet.
  const sockets = new Set();
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });

  return {
    server,
    root,
    get port() { return port; },
    listen(p, host) {
      return new Promise((resolve, reject) => {
        const onError = e => { server.removeListener('listening', onListening); reject(e); };
        const onListening = () => { server.removeListener('error', onError); port = server.address().port; resolve(port); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(p, host || '127.0.0.1');
      });
    },
    close() {
      return new Promise(resolve => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      });
    }
  };
}

// Prüft, ob ein Port auf 127.0.0.1 frei ist (für Fehlerdialog + Relais-Vorprüfung).
function probePort(port, host) {
  return new Promise(resolve => {
    const srv = http.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host || '127.0.0.1');
  });
}

module.exports = { createStaticServer, probePort, MIME, DEFAULT_WHITELIST };
