'use strict';
// Test-Doppel für bridge/relay.js (Feature 12) – erfüllt nur den Vertrag
// createRelayServer({port, host, log}) -> {server, close(), stats()}, damit der Smoke-Test die
// Einbindung prüfen kann, solange das echte Modul noch nicht gemerged ist.
const http = require('node:http');

function createRelayServer({ port, host, log }) {
  let received = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      if (req.method === 'POST') received++;
      log && log('fake-relay', req.method, req.url, body.slice(0, 80));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  server.listen(port, host || '127.0.0.1');
  return {
    server,
    close: () => new Promise(r => server.close(() => r())),
    stats: () => ({ received, fake: true })
  };
}

module.exports = { createRelayServer };
