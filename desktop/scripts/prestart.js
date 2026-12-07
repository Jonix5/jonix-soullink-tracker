'use strict';
// "prestart" (läuft automatisch vor "npm start"): schnelle Prüfungen, damit der Start nie still scheitert.
//  - fehlt node_modules/electron        -> klare Meldung "npm install"
//  - fehlt die Electron-Programmdatei   -> sichtbar nachladen (Electron 44 lädt sie erst beim ersten Start),
//                                          bei Fehlschlag konkrete Befehle nennen
//  - Web-Dateien fehlen                 -> Meldung + Lösung
//  - ELECTRON_RUN_AS_NODE gesetzt       -> Hinweis (launch.js entfernt die Variable für den Start)
// Ausführliche Diagnose: "npm run doctor".
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sc = require('./lib/startcheck');

function check(opts) {
  opts = opts || {};
  const desktopDir = opts.desktopDir || sc.DESKTOP;
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const nodeVersion = opts.nodeVersion || process.version;
  const install = opts.install || defaultInstall;
  const out = { ok: true, errors: [], warnings: [], infos: [], downloaded: false };
  const npmVer = sc.npmVersionFromUserAgent(env.npm_config_user_agent);
  const npmMajor = sc.majorOf(npmVer);

  if (!sc.versionAtLeast(nodeVersion, sc.MIN_NODE)) {
    out.warnings.push('Node ' + nodeVersion + ' ist älter als ' + sc.MIN_NODE.join('.') + ' (verlangt von Electron 44). Node LTS von https://nodejs.org installieren.');
  }
  if (sc.runAsNodeSet(env)) {
    out.warnings.push('ELECTRON_RUN_AS_NODE=' + env.ELECTRON_RUN_AS_NODE + ' ist gesetzt – wird für diesen Start entfernt. ' + sc.RUN_AS_NODE_FIX[2]);
  }
  const web = sc.webRootStatus(desktopDir, env);
  if (!web.ok) out.errors.push({ msg: 'Web-Dateien fehlen in ' + web.root + ': ' + web.missing.join(', '), fix: web.fix });

  let el = sc.electronStatus(desktopDir, platform, env);
  if (el.problem === 'no-node-modules' || el.problem === 'no-package') {
    out.errors.push({ msg: 'Electron ist nicht installiert (' + el.dir + ' fehlt).', fix: sc.electronFix(el, npmMajor) });
  } else if (!el.ok) {
    out.infos.push('Electron ' + el.version + ': Programmdatei fehlt noch (' + el.problem + ') – wird jetzt einmalig heruntergeladen (~100 MB) …');
    const r = install(el, env);
    el = sc.electronStatus(desktopDir, platform, env);
    out.downloaded = el.ok;
    if (!el.ok) out.errors.push({ msg: 'Electron-Programmdatei konnte nicht geladen werden (' + el.problem + (r && r.status ? ', Exit ' + r.status : '') + ').', fix: sc.electronFix(el, npmMajor) });
  }
  out.electron = el;
  out.ok = out.errors.length === 0;
  return out;
}

function defaultInstall(el, env) {
  // Sichtbar laufen lassen: Fortschritt/Fehler des Downloads soll man im cmd-Fenster sehen.
  const e = Object.assign({}, env); delete e.ELECTRON_RUN_AS_NODE;
  return spawnSync(process.execPath, [path.join(el.dir, 'install.js')], { stdio: 'inherit', env: e, cwd: el.dir });
}

function print(res, log, err) {
  log = log || console.log; err = err || console.error;
  for (const i of res.infos) log('[Start-Check] ' + i);
  for (const w of res.warnings) log('[Start-Check] WARNUNG: ' + w);
  for (const e of res.errors) {
    err('[Start-Check] FEHLER: ' + e.msg);
    for (const f of e.fix || []) err('    Lösung: ' + f);
  }
  if (!res.ok) err('[Start-Check] Start abgebrochen. Ausführliche Diagnose:  npm run doctor');
}

if (require.main === module) {
  const res = check();
  print(res);
  process.exit(res.ok ? 0 : 1);
}

module.exports = { check, print };
