'use strict';
// Einfache Log-Datei für den Hauptprozess (userData/logs/main.log).
// Warum selbst gebaut: keine zusätzliche Laufzeit-Abhängigkeit, und für Bug-Reports reicht eine
// Textdatei, die Nutzer über "Logs im Explorer zeigen" finden und anhängen können.
// Rotation: wird die Datei größer als 1 MB, wird sie zu main.log.1 (die alte .1 fliegt weg).
const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

const MAX_BYTES = 1024 * 1024;

function createLogger(dir, opts) {
  opts = opts || {};
  const file = path.join(dir, 'main.log');
  let writes = 0;
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* Ordner nicht anlegbar -> nur Konsole */ }

  function rotateIfNeeded() {
    try {
      const st = fs.statSync(file);
      if (st.size > MAX_BYTES) {
        try { fs.rmSync(file + '.1', { force: true }); } catch (e) {}
        fs.renameSync(file, file + '.1');
      }
    } catch (e) { /* Datei existiert noch nicht */ }
  }
  rotateIfNeeded();

  function write(level, args) {
    const line = new Date().toISOString() + ' [' + level + '] ' +
      args.map(a => (typeof a === 'string' ? a : util.inspect(a, { depth: 4, breakLength: 160 }))).join(' ');
    if (opts.echo !== false) {
      // Im Smoke-Test/Dev hilft die Konsole; in der gepackten App gibt es keine sichtbare Konsole.
      (level === 'ERROR' ? console.error : console.log)(line);
    }
    try {
      fs.appendFileSync(file, line + '\n');
      // Größe nur alle 200 Zeilen prüfen – stat bei jeder Zeile wäre unnötig teuer.
      if (++writes % 200 === 0) rotateIfNeeded();
    } catch (e) { /* Schreiben fehlgeschlagen (z.B. Platte voll) – App soll trotzdem laufen */ }
  }

  const log = (...a) => write('INFO', a);
  log.info = log;
  log.warn = (...a) => write('WARN', a);
  log.error = (...a) => write('ERROR', a);
  log.file = file;
  log.dir = dir;
  return log;
}

module.exports = { createLogger, MAX_BYTES };
