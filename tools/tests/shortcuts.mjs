// Feature-Test 10 "shortcuts" (vereinfacht 2026-09-28): Einzeltasten N, L/G/T/C/M, ? (Kurzhilfe als jxModal).
// Keine Befehlspalette und keine Quick-Log-Grammatik mehr. Kürzel wirken nicht in Eingabefeldern, nicht hinter Dialogen
// und nicht mit Strg/Alt/Meta.
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/shortcuts.mjs soullink-tracker.html
import { makeDom, ROOM } from './cockpit-extras.mjs';
let failed = 0, passed = 0;
function ok(cond, label, extra){ if(cond){ passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jsErrors = errs => errs.filter(e => !/Not implemented|scrollIntoView/.test(e));

try {
  const S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
  const { window, doc, G } = S;
  const key = (k, opts, target) => (target || doc.body).dispatchEvent(new window.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, opts || {})));
  const tab = () => G('currentTabId');
  ok(G('appReady') && tab() === 'cockpit', 'Raum gebootet, Cockpit offen');
  ok(!doc.getElementById('qlpRoot') && typeof window.qlpOpen === 'undefined' && G("typeof qlpParse") === 'undefined', 'keine Befehlspalette/Grammatik mehr');

  console.log('[1] Tab-Kürzel');
  for (const [k, id] of [['l', 'links'], ['g', 'graveyard'], ['t', 'team'], ['m', 'moments'], ['c', 'cockpit'], ['L', 'links']]) {
    key(k); await sleep(20);
    ok(tab() === id, `"${k}" -> ${id}`, tab());
  }
  key('g', { ctrlKey: true }); await sleep(20);
  ok(tab() === 'links', 'Strg+G bleibt dem Browser');
  const n0 = G('state.links.length');
  key('k', { ctrlKey: true }); key('/'); await sleep(30);
  ok(!doc.body.classList.contains('jx-modal-active') && G('state.links.length') === n0, 'Strg+K und "/" tun nichts mehr');

  console.log('[2] N = neue Route');
  key('n'); await sleep(40);
  ok(G('state.links.length') === n0 + 1, 'N legt eine Route an', G('state.links.length'));
  const lastId = G('state.links[state.links.length-1].id');
  const inp = doc.querySelector('#linksBody .lrow-editor[data-link-id="' + lastId + '"] input.route-input');
  ok(inp && doc.activeElement === inp, 'Routenfeld der neuen Zeile fokussiert');
  key('n', {}, inp); await sleep(40);
  ok(G('state.links.length') === n0 + 1, 'N im Eingabefeld: keine weitere Route');
  inp.blur(); key('n'); await sleep(40);
  ok(G('state.links.length') === n0 + 1, 'leere letzte Zeile wird wiederverwendet');
  key('c'); await sleep(20);

  console.log('[3] ? = Kurzhilfe');
  key('?'); await sleep(60);
  ok(doc.body.classList.contains('jx-modal-active') && !!doc.querySelector('#jxModalRoot .kb-help'), 'Kurzhilfe als jxModal offen');
  const help = (doc.querySelector('#jxModalRoot .kb-help') || {}).textContent || '';
  ok(/Neue Route/.test(help) && /Friedhof/.test(help) && /Momente/.test(help) && !/r3|rattfratz|Quick-Log/i.test(help), 'Hilfe listet die Einzeltasten, keine Grammatik', help);
  key('g'); await sleep(20);
  ok(tab() === 'cockpit', 'hinter dem Dialog wirken keine Kürzel', tab());
  const okBtn = doc.querySelector('#jxModalRoot button');
  if (okBtn) okBtn.click();
  await sleep(250);
  ok(!doc.body.classList.contains('jx-modal-active'), 'Hilfe geschlossen');
  G("applyLanguage('en')");
  key('?'); await sleep(60);
  ok(/New route/.test((doc.querySelector('#jxModalRoot .kb-help') || {}).textContent || ''), 'Hilfe auf Englisch');
  const b2 = doc.querySelector('#jxModalRoot button'); if (b2) b2.click();
  await sleep(250);

  console.log('[4] Desktop-Hotkey newRoute nutzt dieselbe Sperre');
  G("jxConfirm('Test?')"); await sleep(60);
  const n1 = G('state.links.length');
  G("jdOnHotkey('newRoute')"); await sleep(80);
  ok(G('state.links.length') === n1, 'newRoute hinter Dialog wirkungslos');
  ok(jsErrors(S.errors).length === 0, 'keine JS-Fehler', jsErrors(S.errors).slice(0, 3));
  S.window.close();
} catch (e) {
  failed++; console.log('  FAIL Ausnahme ' + (e.stack || e));
}
console.log(`SHORTCUTS: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
