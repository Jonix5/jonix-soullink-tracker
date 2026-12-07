'use strict';
// Startet das mGBA-Bridge-Relais (Feature 12, bridge/relay.js) im Hauptprozess der App.
// Vertrag: module.exports = { createRelayServer({port, host, log}) -> {server, close(), stats()} }
// Warum so defensiv: Das Modul entsteht parallel und fehlt evtl. noch; ein laufendes altes
// bridge.js (start.bat) belegt 7777. In beiden Fällen soll die App normal weiterlaufen und dem
// Nutzer erklären, was los ist – niemals abstürzen.
const fs = require('node:fs');
const { probePort } = require('./server');

function findRelayModule(candidates) {
  for (const c of candidates) {
    try { if (c && fs.existsSync(c)) return c; } catch (e) {}
  }
  return null;
}

// status: {running, port, error: null|'missing'|'busy'|'failed', message, module}
async function startRelay({ candidates, port, host, log, relayOptions }) {
  host = host || '127.0.0.1';
  const status = { running: false, port, error: null, message: '', module: null, handle: null };
  const mod = findRelayModule(candidates);
  if (!mod) {
    status.error = 'missing';
    status.message = 'relay.js nicht gefunden (' + candidates.filter(Boolean).join(' | ') + ')';
    log('Relais: ' + status.message + ' – App läuft ohne mGBA-Bridge weiter.');
    return status;
  }
  status.module = mod;
  // Vorprüfung: ist 7777 schon belegt (typisch: alte bridge.js läuft noch), gar nicht erst starten.
  if (!(await probePort(port, host))) {
    status.error = 'busy';
    status.message = 'Port ' + port + ' ist belegt (läuft noch die alte bridge.js / start.bat?)';
    log.warn('Relais: ' + status.message);
    return status;
  }
  try {
    const relayLog = (...a) => log('[relay]', ...a);
    relayLog.info = relayLog; relayLog.warn = (...a) => log.warn('[relay]', ...a); relayLog.error = (...a) => log.error('[relay]', ...a);
    const api = require(mod);
    if (!api || typeof api.createRelayServer !== 'function') throw new Error('createRelayServer fehlt im Modul');
    // relayOptions: z.B. dsQueueDirs (DS/BizHawk-Datei-Warteschlange, bridge/relay.js >= 2.1)
    const handle = await Promise.resolve(api.createRelayServer(Object.assign({}, relayOptions || {}, { port, host, log: relayLog })));
    status.handle = handle || null;
    const srv = handle && handle.server;
    if (srv && typeof srv.on === 'function') {
      // Fehler-Listener immer anhängen: ein unbehandeltes 'error'-Event würde den Hauptprozess beenden.
      srv.on('error', e => {
        status.running = false;
        status.error = e && e.code === 'EADDRINUSE' ? 'busy' : 'failed';
        status.message = String(e && e.message || e);
        log.warn('Relais-Fehler:', status.message);
      });
      if (!srv.listening) {
        // Manche Implementierungen rufen listen() asynchron – kurz auf 'listening' warten.
        await new Promise(resolve => {
          const t = setTimeout(resolve, 3000);
          srv.once('listening', () => { clearTimeout(t); resolve(); });
          srv.once('error', () => { clearTimeout(t); resolve(); });
        });
      }
      status.running = !!srv.listening && !status.error;
      if (!status.running && !status.error) { status.error = 'failed'; status.message = 'Relais lauscht nicht'; }
    } else {
      // Kein server-Objekt zurück: dem Modul vertrauen, sofern es nicht geworfen hat.
      status.running = true;
    }
    if (status.running) log('Relais läuft auf http://' + host + ':' + port + ' (' + mod + ')');
  } catch (e) {
    status.running = false;
    status.error = e && e.code === 'EADDRINUSE' ? 'busy' : 'failed';
    status.message = String(e && e.message || e);
    log.error('Relais konnte nicht starten:', status.message);
  }
  return status;
}

async function stopRelay(status) {
  try { if (status && status.handle && typeof status.handle.close === 'function') await status.handle.close(); } catch (e) {}
}

function publicStatus(status) {
  if (!status) return { running: false, port: null, error: 'missing', message: '' };
  let stats = null;
  try { if (status.running && status.handle && typeof status.handle.stats === 'function') stats = JSON.parse(JSON.stringify(status.handle.stats())); } catch (e) {}
  return { running: !!status.running, port: status.port, error: status.error, message: status.message || '', stats };
}

module.exports = { startRelay, stopRelay, publicStatus, findRelayModule };
