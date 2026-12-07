'use strict';
// Startposition des Hauptfensters – als reine Funktion, damit sie ohne Electron testbar ist.
// Regeln:
//  1) Gespeicherte Position gewinnt, solange mindestens 160×100 px davon auf einem angeschlossenen
//     Bildschirm liegen (abgesteckter Zweitmonitor würde das Fenster sonst "unsichtbar" öffnen).
//  2) Sonst zentriert: beim allerersten Start und im Dev-Start ("npm start") auf dem Hauptbildschirm,
//     in der installierten App auf dem Bildschirm mit dem Mauszeiger (nicht über dem laufenden Spiel).
//  Größe wird immer auf den Arbeitsbereich begrenzt.
const MIN_VISIBLE_W = 160, MIN_VISIBLE_H = 100;

function visibleOn(b, displays) {
  return (displays || []).some(d => {
    const a = d.workArea;
    const ix = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const iy = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return ix >= MIN_VISIBLE_W && iy >= MIN_VISIBLE_H;
  });
}

// saved = settings.window; displays = screen.getAllDisplays(); primary/cursor = Display-Objekte
// Rückgabe: { bounds, reason: 'saved'|'first-start'|'invalid-saved', display: 'saved'|'primary'|'cursor' }
function pickInitialBounds(opts) {
  const saved = opts.saved || {};
  const displays = opts.displays || [];
  const primary = opts.primary || displays[0];
  const hasSaved = Number.isFinite(saved.x) && Number.isFinite(saved.y);
  const width = Number.isFinite(saved.width) && saved.width > 0 ? saved.width : 1280;
  const height = Number.isFinite(saved.height) && saved.height > 0 ? saved.height : 860;
  if (hasSaved) {
    const cand = { x: saved.x, y: saved.y, width, height };
    if (visibleOn(cand, displays)) return { bounds: cand, reason: 'saved', display: 'saved' };
  }
  const reason = hasSaved ? 'invalid-saved' : 'first-start';
  const usePrimary = !hasSaved || opts.isDev || !opts.cursor;
  const disp = (usePrimary ? primary : opts.cursor) || primary;
  const wa = (disp && disp.workArea) || { x: 0, y: 0, width: 1280, height: 860 };
  const w = Math.min(width, wa.width), h = Math.min(height, wa.height);
  return {
    bounds: { width: w, height: h, x: wa.x + Math.round((wa.width - w) / 2), y: wa.y + Math.round((wa.height - h) / 2) },
    reason,
    display: usePrimary ? 'primary' : 'cursor'
  };
}

module.exports = { pickInitialBounds, visibleOn };
