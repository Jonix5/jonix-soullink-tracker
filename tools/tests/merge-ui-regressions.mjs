// Regressionstests: Inline-Editor behält angefangene Eingabe bei Merge/Re-Render, Seitenleisten-
// Zähler folgen Einzel-Renders, bestätigtes Löschen nach Fremdstand (Suche per ID), [ / ] hinter Vollbild-Gates.
// (Timer-Merge während laufendem Speichern und "Champ besiegt" -> tools/tests/overlay2.mjs.)
// Aufruf: node tools/tests/merge-ui-regressions.mjs [pfad/zur/soullink-tracker.html]
// jsdom wird aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner (SOULLINK_HARNESS) geladen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: final-review test did not finish in 120s'); process.exit(2); }, 120000);
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); }
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 400) : '')); } }

const ROOM = () => ({ mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0, rev: 5,
  links: [ { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 19, caught: true, level: '5' } },
           { id: 'l2', route: 'Route 2', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } } ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '9' }, p2: { dex: 16, caught: true, level: '8' }, death: { by: 'p1', cause: 'crit' } } ],
  team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: [] });

// Supabase-Attrappe mit Revisionsprüfung (state->>rev) – ein Fremdstand in db.rooms erzeugt beim Speichern einen Konflikt.
async function boot(opts){
  opts = opts || {};
  const vc = new VirtualConsole(); const errors = [];
  vc.on('jsdomError', e => { const m = e.detail?.stack || e.message || String(e); if(!/Could not load img|Not implemented/.test(m)) errors.push('jsdomError: ' + m); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const db = { rooms: { TESTROOM: ROOM() } };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { state: 'running', resume(){ return Promise.resolve(); }, createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      const tbl = {
        select(){ let id = null; const q = { eq(k, v){ if(k === 'id') id = v; return q; }, single: async () => db.rooms[id] ? ({ data: { state: clone(db.rooms[id]) }, error: null }) : ({ data: null, error: { code: 'PGRST116' } }) }; return q; },
        upsert: async (row) => { db.rooms[row.id] = clone(row.state); return { error: null }; },
        update(row){ let id = null, rev; const snap = clone(row.state); const q = { eq(k, v){ if(k === 'id') id = v; if(k === 'state->>rev') rev = v; return q; }, is(k){ if(k === 'state->>rev') rev = null; return q; },
          select: async () => { const cur = db.rooms[id]; const curRev = cur && typeof cur.rev === 'number' ? String(cur.rev) : null; if(curRev !== (rev === undefined ? curRev : rev)) return { data: [], error: null }; db.rooms[id] = snap; return { data: [{ id }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async () => 'ok', track: async () => {}, presenceState: () => ({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1');
      window.localStorage.setItem('soullinkDcCeremony', '0');
    }
  });
  const { window } = dom;
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + '\n;window.__G = function(expr){ return eval(expr); };'); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  const G = e => window.__G(e);
  await sleep(100);
  const bs = window.document.getElementById('bootScreen'); if (bs) bs.click();
  for (let i = 0; i < 80 && !G('appReady'); i++) await sleep(50);
  await sleep(150);
  return { window, doc: window.document, G, errors, db };
}
const idle = async (G) => { for (let i = 0; i < 60 && (G('!!savePromise') || G('!!saveTimer')); i++) await sleep(50); };

try {
  // ===================================================================================
  console.log('[1] Inline-Editor: angefangene Eingabe übersteht Merge und Re-Render');
  {
    const { window, doc, G, errors, db } = await boot();
    G("nav.showTab('links')"); await sleep(30);
    G("ucOpenEditor('l2', '.route-input')"); await sleep(30);
    const ed = () => doc.querySelector('#linksBody .lrow-editor[data-link-id="l2"]');
    const route = ed().querySelector('.route-input');
    route.value = 'Route 2 Wald'; route.dispatchEvent(new window.Event('input', { bubbles: true }));
    route.dispatchEvent(new window.Event('change', { bubbles: true }));
    // Partner speichert parallel eine andere Änderung -> unser Speichern läuft in den Konflikt-/Merge-Pfad
    const r = db.rooms.TESTROOM; r.links[0].p1.level = '7'; r.rev = (r.rev || 0) + 1;
    await sleep(20);
    const mon = ed().querySelector('.ed-side[data-side="p1"] .mon-input');
    mon.focus(); mon.value = 'Pidg'; mon.dispatchEvent(new window.Event('input', { bubbles: true }));
    try{ mon.setSelectionRange(2, 2); }catch(e){}
    await sleep(900); await idle(G);
    const mon2 = ed() && ed().querySelector('.ed-side[data-side="p1"] .mon-input');
    check('Merge fand statt (Partner-Level + eigene Route im Stand)', G("state.links[0].p1.level") === '7' && G("state.links.find(l=>l.id==='l2').route") === 'Route 2 Wald');
    check('Merge rendert nicht unter dem tippenden Feld weg (gleiches Element, Fokus, Wert)', mon2 === mon && doc.activeElement === mon2 && mon2.value === 'Pidg', [mon2 === mon, mon2 && mon2.value]);
    // Das zurückgestellte Neu-Rendern kommt, sobald der Fokus die Eingabefelder verlässt
    check('Neu-Rendern ist vorgemerkt', G("typeof ucMergeRenderPending !== 'undefined' && ucMergeRenderPending") === true);
    // Direktes Re-Render (z. B. anderes Feature) während der Eingabe: Wert + Cursor bleiben
    G('renderLinks()');
    const mon3 = ed().querySelector('.ed-side[data-side="p1"] .mon-input');
    check('renderLinks während der Eingabe: neues Feld hat Fokus, Wert "Pidg" und Cursor 2', mon3 !== mon && doc.activeElement === mon3 && mon3.value === 'Pidg' && mon3.selectionStart === 2, [mon3 === mon, mon3.value, mon3.selectionStart]);
    // Übernommene Werte (Modell geändert) gewinnen gegen den alten Feldinhalt
    mon3.value = 'Rattata'; mon3.dispatchEvent(new window.Event('input', { bubbles: true }));
    G("state.links.find(l=>l.id==='l2').p1.dex = 19"); G('renderLinks()');
    const mon4 = ed().querySelector('.ed-side[data-side="p1"] .mon-input');
    check('Modell geändert -> gerenderter Wert gilt', mon4.value === G('nameForDex(19)'), mon4.value);
    mon4.blur(); doc.body.focus(); await sleep(30);
    check('Fokus weg -> vorgemerktes Neu-Rendern erledigt', G("typeof ucMergeRenderPending !== 'undefined' && ucMergeRenderPending") === false);
    check('Editor: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[2] Seitenleisten-Zähler folgen Einzel-Renders');
  {
    const { window, doc, G, errors } = await boot();
    const cnt = id => { const b = doc.querySelector('#uiNavList .ui-nav-item[data-tab="' + id + '"] .ui-nav-cnt'); return b ? b.textContent : null; };
    G("nav.showTab('links')"); await sleep(30);
    check('Start: Links 2, Team 1, Friedhof 1', cnt('links') === '2' && cnt('team') === '1' && cnt('graveyard') === '1', [cnt('links'), cnt('team'), cnt('graveyard')]);
    doc.getElementById('addLinkBtn').click(); await sleep(30);
    check('+ Route -> Links 3', cnt('links') === '3', cnt('links'));
    check('Seitenkopf-Untertitel folgt (3 Routen)', /3/.test(doc.getElementById('uiPageSub').textContent), doc.getElementById('uiPageSub').textContent);
    doc.querySelector('#linksBody .lrow[data-link-id="l1"] [data-uc-act="team"]').click(); await sleep(30);
    check('Team-Pokéball -> Team-Zähler weg', cnt('team') === null && G('state.team.filter(Boolean).length') === 0, cnt('team'));
    G('killLink(state.links[0], {})'); await sleep(50);
    check('Tod -> Friedhof 2, Links 2', cnt('graveyard') === '2' && cnt('links') === '2', [cnt('graveyard'), cnt('links')]);
    // gebündelt: viele Einzel-Renders -> ein Nachzeichnen
    let n = 0; G('nav').renderCounts = (orig => function(){ n++; return orig.apply(this, arguments); })(G('nav').renderCounts);
    G('renderLinks(); renderTeam(); renderGraveyard(); renderLinks();'); await sleep(20);
    check('mehrere Einzel-Renders -> genau ein Zähler-Update', n === 1, n);
    await sleep(100);
    check('keine Render-Schleife (danach keine weiteren Updates)', n === 1, n);
    check('Zähler: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[3] Bestätigtes Löschen nach Fremdstand (Suche per ID)');
  {
    const { window, doc, G, errors, db } = await boot();
    G("nav.showTab('links')"); G("ucOpenEditor('l2')"); await sleep(30);
    doc.querySelector('#linksBody .lrow-editor [data-uc-ed="delete"]').click(); await sleep(100);
    check('Bestätigung offen', !!doc.querySelector('#jxModalRoot.jx-modal-open'));
    const r = db.rooms.TESTROOM; r.links[0].route = 'Route 1 (Partner)'; r.rev++;
    await G('applyRemoteChanges()'); await sleep(30);
    check('Fremdstand übernommen (neue Objekte)', G('state.links[0].route') === 'Route 1 (Partner)');
    doc.querySelector('#jxModalRoot .jx-modal-btns .btn-danger, #jxModalRoot .jx-modal-btns .btn-primary').click(); await sleep(100);
    check('Route trotzdem gelöscht', !G("state.links.some(l=>l.id==='l2')") && G('state.links.length') === 1, G('state.links.map(l=>l.id)'));
    // Friedhof: endgültig löschen
    G("nav.showTab('graveyard')"); await sleep(30);
    doc.querySelector('#graveyardBody [data-link-id="d1"] [data-uc-grave="delete"]').click(); await sleep(100);
    await idle(G);
    const r2 = clone(G('state')); r2.links[0].route = 'Route 1 (Partner 2)'; r2.rev = (r2.rev || 0) + 1; db.rooms.TESTROOM = r2;
    await G('applyRemoteChanges()'); await sleep(30);
    check('Fremdstand 2 übernommen', G('state.links[0].route') === 'Route 1 (Partner 2)');
    doc.querySelector('#jxModalRoot .jx-modal-btns .btn-danger, #jxModalRoot .jx-modal-btns .btn-primary').click(); await sleep(100);
    check('Friedhof-Eintrag trotzdem gelöscht', G('state.deadLinks.length') === 0, G('state.deadLinks.map(l=>l.id)'));
    check('Löschen: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[4] [ / ] blättern nicht hinter Vollbild-Gates');
  {
    const { window, doc, G, errors } = await boot();
    G("nav.showTab('links')"); await sleep(20);
    const key = k => doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key(']'); await sleep(20);
    const after = G('currentTabId');
    check('ohne Gate: ] blättert weiter', after !== 'links', after);
    G("nav.showTab('links')"); await sleep(20);
    G('idpOpenWhoDialog()'); await sleep(50);
    check('"Wer bist du?"-Gate offen, kbBlocked', G('idpWhoDialogOpen()') === true && G('kbBlocked()') === true);
    if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    key(']'); await sleep(20);
    check('hinter dem Gate: ] ändert den Tab nicht', G('currentTabId') === 'links', G('currentTabId'));
    key('['); await sleep(20);
    check('hinter dem Gate: [ ändert den Tab nicht', G('currentTabId') === 'links', G('currentTabId'));
    check('Gate-Tasten: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }
} catch (e) {
  fail++; console.log('  FAIL runtime: ' + (e && e.stack || e));
}
console.log('\nFINAL-REVIEW: ' + pass + ' passed, ' + fail + ' failed');
console.log(fail ? 'FINAL-REVIEW FAILED' : 'FINAL-REVIEW OK');
process.exit(fail ? 1 : 0);
