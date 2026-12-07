// Performance-Messung im echten Chromium (Playwright, headless). Kein Test mit Budgets – dafür ist
// tools/tests/perf-budget.mjs da (jsdom, schnell, stabil). Dieses Skript liefert die
// Messwerte im echten Browser.
//
//   NODE_PATH=$(npm root -g) node tools/perf/browser-bench.mjs [soullink-tracker.html] [--json out.json] [--only app|overlay]
//
// Supabase wird gemockt (Zähler für Lese-/Schreibzugriffe), Sprites kommen als 1x1-PNG lokal (keine Netzstreuung).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire((process.env.NODE_PATH || '/usr/lib/node_modules') + '/');
const pw = require('playwright');
const args = process.argv.slice(2);
const HTML = path.resolve(args.find(a => a.endsWith('.html')) || 'soullink-tracker.html');
const ROOT = path.dirname(HTML);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const RUNS = +(process.env.PERF_RUNS || 7);

// ---------- statischer Server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.js': 'application/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u === '/' ? path.basename(HTML) : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const BASE = `${ORIGIN}/${path.basename(HTML)}`;
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// ---------- Demo-Stand mit N Links ----------
const ago = m => new Date(Date.now() - m * 60000).toISOString();
function makeState(n) {
  const mon = (i, side) => ({ dex: 1 + ((i * 37 + (side === 'p2' ? 11 : 0)) % 386), caught: i % 9 !== 4, level: String(5 + (i % 50)), nick: i % 3 ? 'N' + i : '' });
  const links = [];
  for (let i = 0; i < n; i++) links.push({ id: 'l' + i, route: 'Route ' + (i + 1), p1: mon(i, 'p1'), p2: i % 13 === 7 ? { dex: 0, caught: false, level: '' } : mon(i, 'p2') });
  const deadLinks = [];
  for (let i = 0; i < Math.round(n / 6); i++) deadLinks.push({ id: 'd' + i, route: 'Höhle ' + i, p1: mon(i + 500, 'p1'), p2: mon(i + 500, 'p2'), death: { at: ago(300 - i), by: 'p1', victim: 'both', cause: 'crit', killer: 'Trainer ' + i, levels: { p1: '12', p2: '12' } } });
  const events = [];
  for (let i = 0; i < Math.min(400, n * 3); i++) events.push({ id: 'e' + i, ts: ago(600 - i), try: 1, type: i % 5 === 0 ? 'death' : 'catch', by: i % 2 ? 'p2' : 'p1', linkId: 'l' + (i % Math.max(1, n)), route: 'Route ' + i, side: i % 2 ? 'p2' : 'p1', dex: 1 + (i % 150) });
  return {
    mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1, 2, 3], tryCount: 2, levelCapIndex: 3, rev: 5,
    links, deadLinks, team: links.filter(l => l.p1.caught && l.p2.caught && l.p2.dex).slice(0, 6).map(l => l.id), fights: null, cheats: [], archive: [],
    timer: { running: true, startedAt: ago(90), accMs: 0, try: 2, at: ago(90), by: 'p1', autoNew: true, autoStop: true }, events,
  };
}

// Supabase-Mock: Stand in window.__S (vom Test änderbar = "Partner hat gespeichert"), Zähler in window.__sbStats.
const MOCK = `(function(){
window.__sbStats={select:0,selectLight:0,bytes:0,update:0,upsert:0,send:0,track:0};
const q=(cols)=>{const o={eq(){return o},is(){return o},select(){return o},order(){return o},limit(){return o},
 single:async()=>{if(cols==='updated_at'){__sbStats.selectLight++;__sbStats.bytes+=60;return {data:{updated_at:'r'+window.__S.rev+':'+JSON.stringify(window.__S).length},error:null}}
  __sbStats.select++;const j=JSON.stringify(window.__S);__sbStats.bytes+=j.length;return {data:{state:JSON.parse(j)},error:null}},
 maybeSingle:async()=>{__sbStats.select++;return {data:{state:JSON.parse(JSON.stringify(window.__S))},error:null}},
 then(r){return Promise.resolve({data:[],error:null}).then(r)}};return o};
window.supabase={createClient:()=>({from:()=>({select:(c)=>q(c),
 update:(r)=>{__sbStats.update++;const u={eq(){return u},is(){return u},select:async()=>{window.__S=JSON.parse(JSON.stringify(r.state));return {data:[{id:'x'}],error:null}}};return u},
 upsert:async(r)=>{__sbStats.upsert++;window.__S=JSON.parse(JSON.stringify(r.state));return {error:null}},insert:async()=>({error:null})}),
 rpc:async()=>({data:null,error:null}),
 channel:()=>{const ch={_b:[],on(t,f,cb){if(t==='broadcast')ch._b.push(cb);return ch},subscribe(cb){setTimeout(()=>{try{cb&&cb('SUBSCRIBED')}catch(e){}},30);window.__ch=ch;return ch},
  send:async()=>{__sbStats.send++;return 'ok'},track:async()=>{__sbStats.track++},presenceState:()=>({}),untrack:async()=>{}};return ch},removeChannel(){}})};
})();`;

const browser = await pw.chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined, args: ['--ignore-certificate-errors', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const out = { meta: { html: path.basename(HTML), size: fs.statSync(HTML).size, date: new Date().toISOString(), runs: RUNS } };
const med = a => { const s = [...a].sort((x, y) => x - y); return +(s[Math.floor(s.length / 2)]).toFixed(2); };
const p90 = a => { const s = [...a].sort((x, y) => x - y); return +(s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]).toFixed(2); };

async function newPage({ state, url = BASE, w = 1600, h = 900, clock = false }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('soullink_lang', 'de'); localStorage.setItem('soullink_room', 'PERF01');
      localStorage.setItem('soullinkWho_PERF01', 'p1'); localStorage.setItem('soullinkIdpAsked_PERF01', '1');
      localStorage.setItem('soullinkTrackerTheme', 'night'); sessionStorage.setItem('soullinkBootedAt', String(Date.now()));
    } catch (e) {}
    // Boot-Zeitpunkt: erster Moment, in dem appReady true ist und Link-Zeilen stehen
    const t = setInterval(() => { try { if (typeof appReady !== 'undefined' && appReady && document.querySelector('#linksBody .lrow')) { window.__readyAt = performance.now(); clearInterval(t); } } catch (e) {} }, 2);
    window.__longTasks = [];
    try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__longTasks.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  });
  await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'application/javascript', body: `window.__S=${JSON.stringify(state)};` + MOCK }));
  await ctx.route(/cloudflareinsights/, r => r.abort());
  // Ein Proxy ignoriert die Bypass-Liste -> lokale Dateien direkt ausliefern
  await ctx.route(u => u.origin === ORIGIN, r => {
    const u = decodeURIComponent(new URL(r.request().url()).pathname);
    const f = path.join(ROOT, u === '/' ? path.basename(HTML) : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await ctx.route(/raw\.githubusercontent\.com|pokeapi|play\.pokemonshowdown/, r => r.fulfill({ contentType: 'image/png', body: PNG1 }));
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  if (process.env.PERF_DEBUG) { p.on('console', m => console.error('[console]', m.type(), m.text().slice(0, 300))); p.on('pageerror', e => console.error('[pageerror]', e.message)); p.on('requestfailed', r => console.error('[reqfail]', r.url().slice(0, 120))); p.on('response', r => { if (r.status() >= 400) console.error('[http]', r.status(), r.url().slice(0, 120)); }); }
  if (clock) await p.clock.install();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  return { ctx, p, cdp, errs };
}
async function metrics(cdp) { const { metrics } = await cdp.send('Performance.getMetrics'); const m = {}; metrics.forEach(x => m[x.name] = x.value); return m; }
async function gc(p, cdp) { try { await cdp.send('HeapProfiler.collectGarbage'); } catch (e) { await p.evaluate(() => window.gc && window.gc()); } }

// ============================== App ==============================
async function benchApp() {
  const R = out.app = {};
  // --- Boot (3 Durchläufe, Warmstart wie nach Reload) ---
  const boots = [], longT = [];
  for (let i = 0; i < 3; i++) {
    const { ctx, p } = await newPage({ state: makeState(30) });
    await p.goto(BASE);
    await p.waitForFunction(() => window.__readyAt, null, { timeout: 30000 });
    boots.push(await p.evaluate(() => window.__readyAt));
    longT.push(await p.evaluate(() => window.__longTasks.filter(e => e[0] < window.__readyAt).reduce((s, e) => s + e[1], 0)));
    await ctx.close();
  }
  R.bootReadyMs = med(boots); R.bootLongTaskMs = med(longT);

  for (const N of [30, 80, 150]) {
    const { ctx, p, cdp, errs } = await newPage({ state: makeState(N) });
    await p.goto(BASE);
    await p.waitForFunction(() => window.__readyAt, null, { timeout: 30000 });
    await p.keyboard.press('Escape');
    await p.evaluate(() => nav.showTab('links'));
    await p.waitForTimeout(1500);
    // Aufrufzähler für die Render-Funktionen (globale Bindungen umhüllen)
    await p.evaluate(() => {
      window.__cnt = {};
      for (const n of ['renderLinks', 'renderGraveyard', 'renderDex', 'renderTeam', 'renderCapBar', 'renderCaps', 'renderAll', 'renderCheats']) {
        const f = window[n]; if (typeof f !== 'function') continue;
        window[n] = function () { window.__cnt[n] = (window.__cnt[n] || 0) + 1; return f.apply(this, arguments); };
      }
      window.__time = async (fn, layout) => {
        const t0 = performance.now(); await fn(); if (layout) document.body.getBoundingClientRect() && document.body.offsetHeight; return performance.now() - t0;
      };
    });
    const r = R['links' + N] = {};
    // renderAll: nur JS und JS + Style/Layout (erzwungen)
    const js = [], lay = [];
    for (let i = 0; i < RUNS + 2; i++) {
      const a = await p.evaluate(() => { const t0 = performance.now(); renderAll(); const t1 = performance.now(); document.body.offsetHeight; return [t1 - t0, performance.now() - t0]; });
      if (i >= 2) { js.push(a[0]); lay.push(a[1]); }
    }
    r.renderAllJs = med(js); r.renderAllWithLayout = med(lay);
    await p.evaluate(() => { window.__cnt = {}; renderAll(); });
    await p.waitForTimeout(300);
    r.callsPerRenderAll = await p.evaluate(() => window.__cnt);
    // renderLinks allein
    const rl = [];
    for (let i = 0; i < RUNS; i++) rl.push(await p.evaluate(() => { const t0 = performance.now(); renderLinks(); document.body.offsetHeight; return performance.now() - t0; }));
    r.renderLinksWithLayout = med(rl);
    // DOM/Speicher
    await gc(p, cdp);
    const m = await metrics(cdp);
    r.nodes = m.Nodes; r.jsHeapMB = +(m.JSHeapUsedSize / 1048576).toFixed(1); r.listeners = m.JSEventListeners;
    r.linksBodyNodes = await p.evaluate(() => document.getElementById('linksBody').getElementsByTagName('*').length);
    r.docNodes = await p.evaluate(() => document.getElementsByTagName('*').length);

    // Tastendruck im Inline-Editor (Route-Feld): Event-Timing (Eingabe bis nächster Frame)
    const mid = 'l' + Math.floor(N / 2);
    await p.evaluate(id => { ucOpenEditor(id, '.route-input'); }, mid);
    await p.waitForTimeout(200);
    await p.evaluate(() => {
      window.__ev = [];
      window.__po = new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.name === 'keydown' || e.name === 'keypress' || e.name === 'input' || e.name === 'keyup') window.__ev.push([e.name, e.duration, e.processingEnd - e.processingStart, e.interactionId]); }));
      window.__po.observe({ type: 'event', durationThreshold: 0, buffered: false });
      window.__kd = [];
      document.addEventListener('keydown', () => { const t0 = performance.now(); requestAnimationFrame(() => setTimeout(() => window.__kd.push(performance.now() - t0), 0)); }, true);
    });
    await p.keyboard.type(' Nord Nord Nord', { delay: 60 });
    await p.waitForTimeout(700);   // Save-Debounce (400 ms) + Speichern
    const kd = await p.evaluate(() => window.__kd);
    const ev = await p.evaluate(() => window.__ev);
    r.keyToFrameMs = { median: med(kd), p90: p90(kd) };
    const inter = {}; ev.forEach(e => { if (e[3]) inter[e[3]] = Math.max(inter[e[3]] || 0, e[1]); });
    const iv = Object.values(inter); r.keyInteractionMs = iv.length ? { median: med(iv), p90: p90(iv) } : null;
    // Pokémon-Feld ändern (change -> ucDeferRender -> renderLinks+renderDex+renderTeam+renderCapBar)
    await p.evaluate(() => { window.__cnt = {}; });
    const monT = await p.evaluate(async id => {
      const inp = document.querySelector('#linksBody .lrow-editor .ed-side[data-side="p2"] .mon-input');
      inp.focus(); inp.value = 'Pikachu';
      const t0 = performance.now();
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
      document.body.offsetHeight;
      return performance.now() - t0;
    }, mid);
    await p.waitForTimeout(800);
    r.monChangeMs = +monT.toFixed(1);
    r.callsMonChange = await p.evaluate(() => window.__cnt);
    // Haken "gefangen"
    await p.evaluate(() => { window.__cnt = {}; });
    r.caughtToggleMs = +(await p.evaluate(() => { const cb = document.querySelector('#linksBody .lrow-editor .ed-side[data-side="p1"] input[type=checkbox]'); const t0 = performance.now(); cb.click(); document.body.offsetHeight; return performance.now() - t0; })).toFixed(1);
    await p.waitForTimeout(800);
    r.callsCaughtToggle = await p.evaluate(() => window.__cnt);
    await p.evaluate(() => { ucCloseEditor(); document.activeElement && document.activeElement.blur(); });
    await p.waitForTimeout(600);

    // Tab-Wechsel (je Tab: showTab + erzwungenes Layout, danach ein Frame)
    const tabs = await p.evaluate(() => nav.entries());
    const tabT = {};
    for (const id of tabs) {
      const a = [];
      for (let i = 0; i < 3; i++) {
        await p.evaluate(() => nav.showTab('links')); await p.waitForTimeout(80);
        a.push(await p.evaluate(async id => { const t0 = performance.now(); nav.showTab(id); document.body.offsetHeight; await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - t0; }, id));
      }
      tabT[id] = med(a);
    }
    r.tabSwitchMs = tabT;
    r.tabSwitchMax = Math.max(...Object.values(tabT)); r.tabSwitchSum = +Object.values(tabT).reduce((s, x) => s + x, 0).toFixed(1);
    await p.evaluate(() => nav.showTab('links'));
    await p.waitForTimeout(600);

    // Realtime: Partner speichert (Level geändert + Event), Broadcast 'saved' -> Nachladen + Rendern
    const rtT = [];
    for (let i = 0; i < 5; i++) {
      await p.evaluate(() => { window.__cnt = {}; document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
      rtT.push(await p.evaluate(async i => {
        const s = JSON.parse(JSON.stringify(window.__S)); s.rev = (s.rev || 0) + 1; s.updatedBy = 'partner';
        s.links[i].p2.level = String(60 + i); s.events.push({ id: 'rt' + i + Date.now(), ts: new Date().toISOString(), try: s.tryCount, type: 'catch', by: 'p2', linkId: s.links[i].id, side: 'p2', dex: s.links[i].p2.dex || 1 });
        window.__S = s;
        const t0 = performance.now();
        await rt._onRemoteSaved({ rev: s.rev });
        document.body.offsetHeight;
        return performance.now() - t0;
      }, i));
      await p.waitForTimeout(400);
    }
    r.realtimeApplyMs = med(rtT);
    r.callsRealtime = await p.evaluate(() => window.__cnt);

    // Speicher nach 50x renderAll (Leck-Check)
    await gc(p, cdp);
    const m0 = await metrics(cdp);
    await p.evaluate(() => { for (let i = 0; i < 50; i++) renderAll(); });
    await p.waitForTimeout(300);
    await gc(p, cdp);
    const m1 = await metrics(cdp);
    r.after50RenderAll = { nodesDelta: m1.Nodes - m0.Nodes, heapDeltaMB: +((m1.JSHeapUsedSize - m0.JSHeapUsedSize) / 1048576).toFixed(2), listenersDelta: m1.JSEventListeners - m0.JSEventListeners };

    // CPU-Profil von 10x renderAll (Top-Funktionen nach Self-Time)
    if (N === 80) {
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
      await cdp.send('Profiler.start');
      await p.evaluate(() => { for (let i = 0; i < 10; i++) { renderAll(); document.body.offsetHeight; } });
      const { profile } = await cdp.send('Profiler.stop');
      R.profile80 = topSelf(profile, 25);
    }
    r.errors = errs.slice(0, 5);
    await ctx.close();
  }
}
function topSelf(profile, n) {
  const byId = new Map(profile.nodes.map(x => [x.id, x]));
  const self = new Map();
  const dt = profile.timeDeltas; const samples = profile.samples;
  for (let i = 0; i < samples.length; i++) { const nd = byId.get(samples[i]); const cf = nd.callFrame; const k = (cf.functionName || '(anon)') + ':' + cf.lineNumber; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); }
  const total = [...self.values()].reduce((s, x) => s + x, 0);
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, +(v / 1000).toFixed(1), +(100 * v / total).toFixed(1) + '%']);
}

// ============================== Overlay ==============================
async function traceCount(p, cdp, ms) {
  const events = [];
  cdp.on('Tracing.dataCollected', d => events.push(...d.value));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  const m0 = await metrics(cdp);
  await p.waitForTimeout(ms);
  const m1 = await metrics(cdp);
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end'); await done;
  const c = n => events.filter(e => e.name === n && (e.ph === 'X' || e.ph === 'B' || e.ph === 'I' || e.ph === 'i')).length;
  const s = ms / 1000;
  return {
    paintPerSec: +(c('Paint') / s).toFixed(1), layoutPerSec: +(c('Layout') / s).toFixed(1), styleRecalcPerSec: +(c('UpdateLayoutTree') / s).toFixed(1),
    cpuTaskMsPerSec: +(1000 * (m1.TaskDuration - m0.TaskDuration) / s).toFixed(2), scriptMsPerSec: +(1000 * (m1.ScriptDuration - m0.ScriptDuration) / s).toFixed(2),
  };
}
async function benchOverlay() {
  const R = out.overlay = {};
  const st = makeState(30);
  for (const [name, qs] of [['duo', 'layout=duo&style=clean'], ['duoPixel', 'layout=duo&style=pixel'], ['alerts', 'element=alerts&dur=6'], ['timer', 'element=timer'], ['links', 'element=links']]) {
    const { ctx, p, cdp, errs } = await newPage({ state: st, w: 1920, h: 1080 });
    await p.goto(BASE + '?overlay=1&room=PERF01&lang=de&' + qs);
    await p.waitForTimeout(4000);
    const r = R[name] = {};
    r.idle = await traceCount(p, cdp, 8000);
    r.nodes = (await metrics(cdp)).Nodes;
    if (name === 'alerts' || name === 'duo') {
      // Partner-Ereignisse im Sekundentakt (Tod/Fang) -> Alerts
      await p.evaluate(() => {
        let i = 0;
        window.__alertIv = setInterval(() => {
          const s = JSON.parse(JSON.stringify(window.__S)); s.rev++;
          const L = s.links[i % s.links.length];
          s.events.push({ id: 'al' + i + '_' + Date.now(), ts: new Date().toISOString(), try: s.tryCount, type: i % 2 ? 'catch' : 'death', by: 'p2', linkId: L.id, side: 'p2', dex: L.p1.dex, route: L.route });
          window.__S = s; i++;
          (window.__ch && window.__ch._b || []).forEach(cb => cb({ payload: { type: 'saved', rev: s.rev, from: 'partner' } }));
        }, 3000);
      });
      r.alerts = await traceCount(p, cdp, 9000);
      await p.evaluate(() => clearInterval(window.__alertIv));
    }
    r.errors = errs.slice(0, 5);
    await ctx.close();
  }

  // 30 Minuten im Zeitraffer (Playwright-Clock): DOM-Knoten, Heap, Supabase-Zugriffe
  for (const [name, qs] of [['duo', 'layout=duo&style=clean'], ['alerts', 'element=alerts&dur=6']]) {
    const { ctx, p, cdp, errs } = await newPage({ state: st, w: 1920, h: 1080, clock: true });
    await p.goto(BASE + '?overlay=1&room=PERF01&lang=de&' + qs);
    await p.clock.runFor(5000);
    await gc(p, cdp);
    const m0 = await metrics(cdp); const s0 = await p.evaluate(() => ({ ...window.__sbStats }));
    const samples = [];
    for (let min = 1; min <= 30; min++) {
      if (min % 2 === 0) await p.evaluate(min => {   // alle 2 min ein Ereignis des Partners
        const s = JSON.parse(JSON.stringify(window.__S)); s.rev++;
        const L = s.links[min % s.links.length];
        s.events.push({ id: 'sim' + min, ts: new Date().toISOString(), try: s.tryCount, type: min % 4 ? 'catch' : 'death', by: 'p2', linkId: L.id, side: 'p2', dex: L.p1.dex, route: L.route });
        L.p1.level = String(+L.p1.level + 1);
        window.__S = s;
      }, min);
      await p.clock.runFor(60000);
      if (min % 5 === 0) { await gc(p, cdp); const m = await metrics(cdp); samples.push([min, m.Nodes, +(m.JSHeapUsedSize / 1048576).toFixed(2)]); }
    }
    const m1 = await metrics(cdp); const s1 = await p.evaluate(() => ({ ...window.__sbStats }));
    R['sim30_' + name] = { nodesStart: m0.Nodes, nodesEnd: m1.Nodes, heapStartMB: +(m0.JSHeapUsedSize / 1048576).toFixed(2), heapEndMB: +(m1.JSHeapUsedSize / 1048576).toFixed(2), samples, fullSelectsPerMin: +((s1.select - s0.select) / 30).toFixed(1), lightSelectsPerMin: +(((s1.selectLight || 0) - (s0.selectLight || 0)) / 30).toFixed(1), kbPerMin: +((s1.bytes - s0.bytes) / 30 / 1024).toFixed(1), errors: errs.slice(0, 5) };
    await ctx.close();
  }
  // App im Leerlauf: Poll-Last pro Minute (echte Zeit wäre zu lang -> Clock)
  {
    const { ctx, p, errs } = await newPage({ state: st, clock: true });
    await p.goto(BASE);
    await p.clock.runFor(8000);
    const s0 = await p.evaluate(() => ({ ...window.__sbStats }));
    await p.clock.runFor(5 * 60000);
    const s1 = await p.evaluate(() => ({ ...window.__sbStats }));
    R.appIdlePoll = { selectsPerMin: +((s1.select - s0.select) / 5).toFixed(1), kbPerMin: +((s1.bytes - s0.bytes) / 5 / 1024).toFixed(1), tracksPerMin: +((s1.track - s0.track) / 5).toFixed(1), errors: errs.slice(0, 5) };
    await ctx.close();
  }
}

// Inklusive Zeit je Funktion (Name:Zeile) – zeigt, welche Hook-/Render-Funktion die Zeit kostet.
function topInclusive(profile, n) {
  const byId = new Map(profile.nodes.map(x => [x.id, x]));
  const parent = new Map(); profile.nodes.forEach(x => (x.children || []).forEach(c => parent.set(c, x.id)));
  const incl = new Map(); let total = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const dt = profile.timeDeltas[i] || 0; total += dt;
    const seen = new Set();
    for (let id = profile.samples[i]; id; id = parent.get(id)) {
      const cf = byId.get(id).callFrame; if (!cf.functionName) continue;
      const k = cf.functionName + ':' + (cf.lineNumber + 1);
      if (seen.has(k)) continue; seen.add(k); incl.set(k, (incl.get(k) || 0) + dt);
    }
  }
  return [...incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => k + '  ' + (v / 1000).toFixed(1) + 'ms ' + (100 * v / total).toFixed(0) + '%');
}
// PERF_PROFILE=renderAll|mon|key|realtime|tab:<id> [PERF_LINKS=80]: nur dieses Profil ausgeben
async function profileOnly(what) {
  const N = +(process.env.PERF_LINKS || 80);
  if (what.startsWith('ov:')) {   // Overlay im Leerlauf, z. B. PERF_PROFILE='ov:element=links'
    const { ctx, p, cdp } = await newPage({ state: makeState(30), w: 1920, h: 1080 });
    await p.goto(BASE + '?overlay=1&room=PERF01&lang=de&' + what.slice(3)); await p.waitForTimeout(4000);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
    const m0 = await metrics(cdp); await p.waitForTimeout(10000); const m1 = await metrics(cdp);
    const { profile } = await cdp.send('Profiler.stop');
    console.log('TaskDuration ms/s', ((m1.TaskDuration - m0.TaskDuration) * 100).toFixed(2), 'Script ms/s', ((m1.ScriptDuration - m0.ScriptDuration) * 100).toFixed(2), 'Layouts', m1.LayoutCount - m0.LayoutCount, 'Recalc', m1.RecalcStyleCount - m0.RecalcStyleCount);
    console.log(topInclusive(profile, 30).join('\n')); console.log('--- self'); console.log(topSelf(profile, 15).map(x => x.join('  ')).join('\n'));
    await ctx.close(); return;
  }
  const { ctx, p, cdp } = await newPage({ state: makeState(N) });
  await p.goto(BASE); await p.waitForFunction(() => window.__readyAt, null, { timeout: 30000 });
  await p.keyboard.press('Escape'); await p.evaluate(() => nav.showTab('links')); await p.waitForTimeout(1500);
  const mid = 'l' + Math.floor(N / 2);
  if (what.startsWith('trace:')) {   // Style/Layout/Paint-Aufschlüsselung, z. B. PERF_PROFILE=trace:renderAll
    const act = what.slice(6);
    if (act === 'key' || act === 'mon') { await p.evaluate(id => ucOpenEditor(id, '.route-input'), mid); await p.waitForTimeout(300); }
    const events = [];
    cdp.on('Tracing.dataCollected', d => events.push(...d.value));
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,blink,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
    if (act === 'renderAll') await p.evaluate(() => { for (let i = 0; i < 5; i++) { renderAll(); document.body.offsetHeight; } });
    if (act === 'key') { await p.keyboard.type(' Nord', { delay: 80 }); await p.waitForTimeout(1200); }
    if (act === 'mon') { await p.evaluate(() => { const inp = document.querySelector('#linksBody .lrow-editor .ed-side[data-side="p2"] .mon-input'); inp.focus(); inp.value = 'Pikachu'; inp.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500); }
    const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end'); await done;
    const agg = {};
    for (const e of events) if (e.ph === 'X' && ['Layout', 'UpdateLayoutTree', 'Paint', 'PrePaint', 'Layerize', 'ParseHTML', 'FunctionCall', 'EventDispatch', 'TimerFire', 'HitTest', 'ScheduleStyleRecalculation', 'RunTask', 'CommitLoad', 'v8.run'].includes(e.name)) { const a = agg[e.name] || (agg[e.name] = { n: 0, ms: 0, max: 0 }); a.n++; a.ms += (e.dur || 0) / 1000; a.max = Math.max(a.max, (e.dur || 0) / 1000); }
    for (const k in agg) { agg[k].ms = +agg[k].ms.toFixed(1); agg[k].max = +agg[k].max.toFixed(1); }
    console.log(JSON.stringify(agg, null, 1));
    const lay = events.filter(e => e.name === 'Layout' && e.ph === 'X').sort((a, b) => b.dur - a.dur).slice(0, 5);
    lay.forEach(e => console.log('Layout', (e.dur / 1000).toFixed(1) + 'ms', JSON.stringify(e.args && (e.args.beginData || e.args)).slice(0, 300)));
    const st = events.filter(e => e.name === 'UpdateLayoutTree' && e.ph === 'X').sort((a, b) => b.dur - a.dur).slice(0, 5);
    st.forEach(e => console.log('Style', (e.dur / 1000).toFixed(1) + 'ms', JSON.stringify(e.args).slice(0, 300)));
    await ctx.close(); return;
  }
  if (what.startsWith('idle:')) {   // App im Leerlauf auf Tab X: Paints/Layouts pro Sekunde
    await p.evaluate(id => nav.showTab(id), what.slice(5)); await p.waitForTimeout(1500);
    console.log(JSON.stringify(await traceCount(p, cdp, 6000)));
    const anims = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => { const t = a.effect && a.effect.target; return (a.animationName || a.constructor.name) + ' @ ' + (t ? (t.id ? '#' + t.id : '') + '.' + String(t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className).split(' ').slice(0, 2).join('.') : '?') + (a.effect && a.effect.getTiming ? ' ' + a.effect.getTiming().iterations : ''); }));
    console.log('running animations:', anims.length, JSON.stringify(anims.slice(0, 30)));
    await ctx.close(); return;
  }
  if (what.startsWith('eval:')) { const src = what.slice(5); console.log(JSON.stringify(await p.evaluate(fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : src))); await ctx.close(); return; }
  if (what.startsWith('count:')) {   // Aufrufe je renderAll zählen, z. B. PERF_PROFILE=count:rulesAnalyze,routeKeyFor
    const names = what.slice(6).split(',');
    const r = await p.evaluate(async names => {
      const c = {}; names.forEach(n => { const f = window[n]; if (typeof f !== 'function') { c[n] = 'n/a'; return; } c[n] = 0; window[n] = function () { c[n]++; return f.apply(this, arguments); }; });
      renderAll(); await new Promise(r => setTimeout(r, 300)); return c;
    }, names);
    console.log(JSON.stringify(r)); await ctx.close(); return;
  }
  if (what === 'mon' || what === 'key') { await p.evaluate(id => ucOpenEditor(id, '.route-input'), mid); await p.waitForTimeout(300); }
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  if (what === 'renderAll') await p.evaluate(() => { for (let i = 0; i < 10; i++) { renderAll(); document.body.offsetHeight; } });
  if (what === 'mon') { await p.evaluate(() => { const inp = document.querySelector('#linksBody .lrow-editor .ed-side[data-side="p2"] .mon-input'); inp.focus(); inp.value = 'Pikachu'; inp.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500); }
  if (what === 'key') { await p.keyboard.type(' Nord Nord', { delay: 60 }); await p.waitForTimeout(1500); }
  if (what === 'realtime') await p.evaluate(async () => { for (let i = 0; i < 5; i++) { const s = JSON.parse(JSON.stringify(window.__S)); s.rev++; s.links[i].p2.level = String(70 + i); window.__S = s; await rt._onRemoteSaved({ rev: s.rev }); } });
  if (what.startsWith('tab:')) await p.evaluate(async id => { for (let i = 0; i < 5; i++) { nav.showTab('links'); document.body.offsetHeight; nav.showTab(id); document.body.offsetHeight; } }, what.slice(4));
  const { profile } = await cdp.send('Profiler.stop');
  console.log(topInclusive(profile, +(process.env.PERF_TOP || 45)).join('\n'));
  console.log('--- self');
  console.log(topSelf(profile, 15).map(x => x.join('  ')).join('\n'));
  await ctx.close();
}

try {
  if (process.env.PERF_PROFILE) { await profileOnly(process.env.PERF_PROFILE); process.exit(0); }
  if (!only || only === 'app') await benchApp();
  if (!only || only === 'overlay') await benchOverlay();
} finally {
  await browser.close(); server.close();
}
const txt = JSON.stringify(out, null, 1);
if (jsonOut) fs.writeFileSync(jsonOut, txt);
console.log(txt);
