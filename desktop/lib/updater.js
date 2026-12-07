'use strict';
// Auto-Update (electron-updater):
// Es wird nur geprüft, wenn die App gepackt ist UND in package.json -> build.publish ein echtes Ziel
// steht (GitHub owner/repo oder eine echte URL, nicht der Platzhalter). electron-builder schreibt das beim
// Bauen nach resources/app-update.yml – genau diese Datei lesen wir hier, damit die Prüfung auch in der
// fertigen App stimmt. Seit 2.0.0-beta.1: GitHub Releases Jonix5/soullink-tracker-releases.
// Beta-Versionen (x.y.z-beta.n) setzen in electron-updater automatisch allowPrerelease=true und finden
// über den Release-Feed die nächste Beta UND die fertige Version – egal ob das GitHub-Release als
// "Pre-release" markiert ist.
const fs = require('node:fs');
const path = require('node:path');

const PLACEHOLDER_MARKERS = ['example.invalid', 'UPDATE-URL-EINTRAGEN'];

function readUpdateConfig() {
  try {
    const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    const provider = (yml.match(/^provider:\s*(.+)$/m) || [])[1] || '';
    const url = (yml.match(/^url:\s*(.+)$/m) || [])[1] || '';
    const owner = (yml.match(/^owner:\s*(.+)$/m) || [])[1] || '';
    return { provider: provider.trim(), url: url.trim().replace(/^['"]|['"]$/g, ''), owner: owner.trim() };
  } catch (e) { return null; }
}

function isPlaceholder(cfg) {
  if (!cfg) return true;
  if (cfg.provider === 'github') return !cfg.owner; // GitHub braucht keine URL, nur owner/repo
  return !cfg.url || PLACEHOLDER_MARKERS.some(m => cfg.url.includes(m));
}

// send(statusObj) geht per IPC an den Tracker. Status: disabled | checking | none | available |
// downloading | downloaded | error
function initUpdater({ app, log, send }) {
  let last = { state: 'disabled', reason: 'dev' };
  let autoUpdater = null;
  const emit = s => { last = s; try { send(s); } catch (e) {} };

  if (!app.isPackaged) { last = { state: 'disabled', reason: 'dev' }; return api(); }
  const cfg = readUpdateConfig();
  if (isPlaceholder(cfg)) {
    last = { state: 'disabled', reason: 'placeholder' };
    log('Auto-Update aus: keine Update-URL eingetragen (Platzhalter).');
    return api();
  }
  try {
    autoUpdater = require('electron-updater').autoUpdater;
    autoUpdater.logger = { info: m => log('[update]', m), warn: m => log.warn('[update]', m), error: m => log.error('[update]', m), debug: () => {} };
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true; // "wird beim Neustart installiert"
    autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }));
    autoUpdater.on('update-not-available', () => emit({ state: 'none' }));
    autoUpdater.on('update-available', i => emit({ state: 'available', version: i && i.version }));
    autoUpdater.on('download-progress', p => emit({ state: 'downloading', percent: Math.round(p.percent || 0), version: last.version }));
    autoUpdater.on('update-downloaded', i => emit({ state: 'downloaded', version: i && i.version }));
    autoUpdater.on('error', e => emit({ state: 'error', message: String(e && e.message || e).slice(0, 200) }));
    // Kurz nach dem Start prüfen (nicht sofort – der Start soll schnell bleiben), dann alle 6 h.
    setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 8000);
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600 * 1000);
    last = { state: 'idle' };
  } catch (e) {
    last = { state: 'error', message: 'electron-updater: ' + e.message };
    log.error('Auto-Update Init fehlgeschlagen:', e.message);
  }
  return api();

  function api() {
    return {
      status: () => last,
      install() {
        if (autoUpdater && last.state === 'downloaded') { autoUpdater.quitAndInstall(false, true); return true; }
        return false;
      }
    };
  }
}

module.exports = { initUpdater, readUpdateConfig, isPlaceholder };
