#!/usr/bin/env node
// Erzeugt die echten App-Bilder der Website (website/img/shots/*.webp) und das OG-Bild (website/img/og-image.png).
//
//   NODE_PATH="$(npm root -g)" node website/tools/make-screenshots.mjs --html ../soullink-tracker.html
//
// Optionen:
//   --html <datei>     Quelle der App (Standard: soullink-tracker.html im Repo). Relativ zum aktuellen Ordner
//                      oder – falls dort nicht vorhanden – relativ zu website/.
//   --only a,b         nur diese Bild-IDs (z. B. links,ov-duo-clean,og)
//   --lang de|en       nur eine Sprache       --theme night|kanto  nur ein Theme
//   --png <ordner>     zusätzlich die ungeschrumpften PNG-Aufnahmen ablegen (zum Prüfen)
//   --port <n>         Wunsch-Port für den lokalen Server (Standard 8791, sonst der nächste freie)
//
// Braucht Playwright + Chromium (NODE_PATH bzw. `npm root -g`). Läuft auch hinter einem Proxy (HTTPS_PROXY),
// Sprites kommen von raw.githubusercontent.com. Supabase wird komplett gemockt, die Daten stehen in demo-state.mjs.
// Ausgabe: WebP über die Encoder des Browsers (Canvas), kein sharp/cwebp nötig.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoState, demoBridge, DEMO_NOW, DEMO_ROOM } from './demo-state.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '..');
const REPO = path.resolve(SITE, '..');
const OUT = path.join(SITE, 'img', 'shots');

// ---------- Argumente ----------
const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
function resolveHtml(p) {
  if (!p) return path.join(REPO, 'soullink-tracker.html');
  for (const base of [process.cwd(), SITE, REPO]) { const f = path.resolve(base, p); if (fs.existsSync(f)) return f; }
  throw new Error('--html nicht gefunden: ' + p);
}
const HTML = resolveHtml(opt('html'));
const ONLY = opt('only') ? opt('only').split(',') : null;
const LANGS = opt('lang') ? [opt('lang')] : ['de', 'en'];
const THEMES = opt('theme') ? [opt('theme')] : ['night', 'kanto'];
const PNG_DIR = opt('png');
const want = id => !ONLY || ONLY.includes(id);
fs.mkdirSync(OUT, { recursive: true });
if (PNG_DIR) fs.mkdirSync(PNG_DIR, { recursive: true });

// ---------- Playwright laden ----------
function loadPlaywright() {
  const roots = [process.env.NODE_PATH, (() => { try { return execSync('npm root -g').toString().trim(); } catch (e) { return null; } })(), path.join(REPO, 'tools', 'node_modules')].filter(Boolean);
  for (const r of roots) { try { return createRequire(path.join(r.split(path.delimiter)[0], 'x.js'))('playwright'); } catch (e) {} }
  throw new Error('playwright nicht gefunden (NODE_PATH="$(npm root -g)" setzen)');
}
const pw = loadPlaywright();

// ---------- Lokaler Server: /app/ = Ordner der HTML-Datei, /site/ = website/ ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.lua': 'text/plain' };
const ROOTS = { app: path.dirname(HTML), site: SITE };
const extraPages = new Map();   // vom Skript erzeugte Seiten (Alert-Komposition, OG-Vorlage)
function serve(req, res) {
  const u = new URL(req.url, 'http://x');
  if (extraPages.has(u.pathname)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(extraPages.get(u.pathname)); }
  const m = u.pathname.match(/^\/(app|site)\/(.*)$/);
  if (!m) { res.writeHead(404); return res.end('404'); }
  const root = ROOTS[m[1]];
  const f = path.resolve(root, decodeURIComponent(m[2]) || 'index.html');
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}
const portFree = p => new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); });
async function startServer() {
  let port = parseInt(opt('port') || '8791', 10);
  while (!(await portFree(port))) port++;
  const srv = http.createServer(serve);
  await new Promise((ok, bad) => { srv.once('error', bad); srv.listen(port, '127.0.0.1', ok); });
  // Gegenprobe: liefert genau dieser Server die erwartete Datei aus (und kein anderer Prozess auf dem Port)?
  const base = `http://127.0.0.1:${port}`;
  const probe = async (url, file) => {
    const r = await fetch(base + url); const body = Buffer.from(await r.arrayBuffer());
    if (r.status !== 200 || !body.equals(fs.readFileSync(file))) throw new Error(`Server-Prüfung fehlgeschlagen für ${url} (Status ${r.status}) – falsche Wurzel oder Port belegt?`);
  };
  await probe('/app/' + encodeURIComponent(path.basename(HTML)), HTML);
  await probe('/site/index.html', path.join(SITE, 'index.html'));
  return { srv, base };
}

// ---------- Supabase-Mock ----------
const mockFor = st => `window.__S=${JSON.stringify(st)};(function(){const pres={maze:[{clientId:'maze-1',slot:'p2',name:'Maze',tab:'links',lang:'de',ts:${DEMO_NOW}}]};
window.supabase={createClient:()=>{const q=()=>{const o={eq(){return o},is(){return o},select(){return o},order(){return o},limit(){return o},single:async()=>({data:{state:JSON.parse(JSON.stringify(window.__S))},error:null}),maybeSingle:async()=>({data:{state:JSON.parse(JSON.stringify(window.__S))},error:null}),then(r){return Promise.resolve({data:[],error:null}).then(r)}};return o};
return {from:()=>({select:()=>q(),update:()=>{const u={eq(){return u},is(){return u},select:async()=>({data:[{id:'x'}],error:null})};return u},upsert:async()=>({error:null}),insert:async()=>({error:null})}),
rpc:async()=>({data:null,error:null}),
channel:()=>{const cbs=[];const ch={on(t,f,cb){if(t==='presence')cbs.push(cb);return ch},subscribe(cb){setTimeout(()=>{try{cb&&cb('SUBSCRIBED')}catch(e){};cbs.forEach(c=>{try{c()}catch(e){}})},50);return ch},send:async()=>'ok',track:async()=>{},presenceState:()=>pres,untrack:async()=>{}};return ch},removeChannel(){}}}};})();`;

// ---------- Bild-Katalog ----------
// app-*: 1600×1000 (16:10), je Sprache × Theme, Ausgabe 1600 + 800. ov-*: 1920×1080, je Sprache, Ausgabe 1600 + 800.
// Die Feature-Abschnitte der Startseite zeigen per CSS einen Ausschnitt der 1600er-Bilder (keine eigenen Dateien, spart Budget).
const APP_W = 1600, APP_H = 1000;
const APP_SHOTS = [
  { id: 'cockpit', tab: 'cockpit' },
  { id: 'links', tab: 'links', prep: async p => { await p.evaluate(() => { ucOpenEditor('l3'); }); await p.waitForTimeout(700);
      await p.evaluate(() => { scrollTo(0, 0); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }); } },
  { id: 'graveyard', tab: 'graveyard' },
  { id: 'team', tab: 'team' },
  { id: 'briefing', tab: 'briefing' },
  { id: 'routes', tab: 'routes', prep: async p => {
      await p.evaluate(() => { const b = [...document.querySelectorAll('[data-rdb-k]')].find(x => /Vertania-Wald|Viridian Forest/.test(x.textContent)); if (b) b.click(); });
      await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 0)); } },
  // Die OBS-Adresse zeigt sonst den Skript-Server – im Bild steht die Adresse der Desktop-App (Port 7788).
  { id: 'stream', tab: 'streaming', wait: 2500, prep: async (p, ctx) => {
      await p.evaluate(from => {
        const to = 'http://127.0.0.1:7788/';
        document.querySelectorAll('input, textarea').forEach(i => { if (i.value && i.value.includes(from)) i.value = i.value.split(from).join(to); });
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = w.nextNode());) if (n.nodeValue.includes(from)) n.nodeValue = n.nodeValue.split(from).join(to);
      }, ctx.appDir); } },
  { id: 'settings', tab: 'settings' },
  { id: 'live', tab: 'live', live: true, wait: 1200 }
];
const OV = (qs) => `?overlay=1&room=${DEMO_ROOM}&preview=1&` + qs;
const OV_SHOTS = [
  { id: 'ov-duo-clean', qs: 'layout=duo&style=clean' },
  { id: 'ov-duo-pixel', qs: 'layout=duo&style=pixel' },
  { id: 'ov-solo-minimal', qs: 'layout=solo&style=minimal' },
  { id: 'ov-alert-death', alert: 'death', qs: 'layout=duo&style=clean' }
];

// ---------- Browser ----------
const { srv, base } = await startServer();
const APP_URL = base + '/app/' + encodeURIComponent(path.basename(HTML));
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await pw.chromium.launch({ proxy: proxy ? { server: proxy, bypass: '127.0.0.1,localhost' } : undefined, args: ['--ignore-certificate-errors'] });
const encPage = await (await browser.newContext()).newPage();
// Der Proxy nimmt 127.0.0.1 trotz "bypass" an und antwortet 405 – lokale Anfragen deshalb selbst beim eigenen Server holen.
const BASE_RE = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/');
async function newContext(o) {
  const ctx = await browser.newContext(o);
  await ctx.route(BASE_RE, async r => {
    try { const res = await fetch(r.request().url()); return r.fulfill({ status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream' }, body: Buffer.from(await res.arrayBuffer()) }); }
    catch (e) { return r.fulfill({ status: 502, body: String(e) }); }
  });
  await ctx.route(/cloudflareinsights/, r => r.abort());
  return ctx;
}
const written = [];
const problems = [];

async function encode(png, outs) {
  const res = await encPage.evaluate(async ({ b64, outs }) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const r = [];
    for (const o of outs) {
      const c = new OffscreenCanvas(o.w, o.h); const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const s = o.src || { x: 0, y: 0, w: bmp.width, h: bmp.height };
      g.drawImage(bmp, s.x, s.y, s.w, s.h, 0, 0, o.w, o.h);
      const blob = await c.convertToBlob({ type: o.type || 'image/webp', quality: o.q });
      const buf = new Uint8Array(await blob.arrayBuffer()); let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      r.push({ type: blob.type, b64: btoa(bin) });
    }
    return r;
  }, { b64: png.toString('base64'), outs });
  res.forEach((r, i) => {
    if (r.type !== (outs[i].type || 'image/webp')) throw new Error('Browser kann ' + outs[i].type + ' nicht kodieren');
    const file = outs[i].file; fs.writeFileSync(file, Buffer.from(r.b64, 'base64'));
    written.push({ file: path.relative(SITE, file), bytes: fs.statSync(file).size });
  });
}
const GOTO = { waitUntil: 'domcontentloaded', timeout: 60000 };
const Q_BIG = 0.7, Q_SMALL = 0.76;   // WebP-Qualität: 1600er fürs Vollbild, 800er für Galerie/Hilfe (Budget ~4 MB gesamt)
async function emit(png, name, w, h) {
  if (PNG_DIR) fs.writeFileSync(path.join(PNG_DIR, name + '.png'), png);
  const W = 1600, Hh = Math.round(W * h / w);
  await encode(png, [
    { w: W, h: Hh, q: Q_BIG, file: path.join(OUT, `${name}-1600.webp`) },
    { w: W / 2, h: Hh / 2, q: Q_SMALL, file: path.join(OUT, `${name}-800.webp`) }
  ]);
}

function watch(p, tag) {
  p.on('pageerror', e => problems.push(`${tag}: pageerror ${e.message}`));
  p.on('response', r => { if (r.status() >= 400 && !/cloudflareinsights|favicon/.test(r.url())) problems.push(`${tag}: HTTP ${r.status()} ${r.url().slice(0, 120)}`); });
}
async function settle(p) {
  for (const f of p.frames()) { try { await f.waitForFunction(() => [...document.images].filter(i => i.offsetParent || i.closest('body')).every(i => i.complete), null, { timeout: 8000 }); } catch (e) {} }
  await p.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
}

async function appContext({ lang, theme, live, w = APP_W, h = APP_H }) {
  const ctx = await newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: lang === 'en' ? 'en-US' : 'de-DE' });
  await ctx.clock.setFixedTime(DEMO_NOW);
  await ctx.addInitScript(([lang, theme, room, live]) => {
    try {
      localStorage.setItem('soullink_lang', lang); localStorage.setItem('soullink_room', room);
      localStorage.setItem('soullinkWho_' + room, 'p1'); localStorage.setItem('soullinkIdpAsked_' + room, '1');
      localStorage.setItem('soullinkTrackerTheme', theme); localStorage.setItem('soullinkNameLang', lang);
      localStorage.setItem('soullinkLive', '1'); localStorage.setItem('soullinkLiveTarget', 'me');   // LIVE an, Bridge gemockt
      sessionStorage.setItem('soullinkBootedAt', String(Date.now()));
    } catch (e) {}
  }, [lang, theme, DEMO_ROOM, !!live]);
  await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'application/javascript', body: mockFor(demoState(lang)) }));
  await ctx.route(/cloudflareinsights/, r => r.abort());
  const br = demoBridge(!!live);
  await ctx.route(/^http:\/\/127\.0\.0\.1:7777\//, r => {
    const u = r.request().url();
    const body = /\/status/.test(u) ? br.status : /\/events/.test(u) ? br.events : { ok: true };
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  return ctx;
}
async function showTab(p, id, wait) {
  await p.evaluate(i => { nav.showTab(i); scrollTo(0, 0); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }, id);
  await p.waitForTimeout(wait || 900);
}

async function runApp(lang, theme) {
  const shots = APP_SHOTS.filter(s => want(s.id));
  const normal = shots.filter(s => !s.live), liveShots = shots.filter(s => s.live);
  for (const group of [normal, liveShots]) {
    if (!group.length) continue;
    const ctx = await appContext({ lang, theme, live: group === liveShots });
    const p = await ctx.newPage(); watch(p, `${lang}-${theme}`);
    p.on('console', m => { if (m.type() === 'error' && process.env.SHOT_DEBUG) console.log('   console:', m.text().slice(0, 200)); });
    await p.goto(APP_URL, GOTO); await p.waitForTimeout(3500);
    if (!(await p.evaluate(() => typeof nav !== 'undefined'))) throw new Error('App nicht geladen (nav fehlt) – SHOT_DEBUG=1 zeigt Konsolenfehler');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    for (const s of group) {
      await showTab(p, s.tab, s.wait);
      if (s.prep) await s.prep(p, { appDir: base + '/app/' });
      await p.mouse.move(APP_W - 2, APP_H - 2);
      await settle(p); await p.waitForTimeout(250);
      const png = await p.screenshot();
      const name = `app-${s.id}-${lang}-${theme}`;
      await emit(png, name, APP_W, APP_H);
      console.log('  ' + name);
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    }
    await ctx.close();
  }
}

async function ovContext(lang) {
  const ctx = await newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await ctx.clock.setFixedTime(DEMO_NOW);
  await ctx.addInitScript(([lang, room]) => { try { localStorage.setItem('soullink_lang', lang); localStorage.setItem('soullink_room', room); localStorage.setItem('soullinkNameLang', lang); } catch (e) {} }, [lang, DEMO_ROOM]);
  await ctx.route(/cloudflareinsights/, r => r.abort());
  await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'application/javascript', body: mockFor(demoState(lang)) }));
  return ctx;
}
async function runOverlay(s, lang) {
  const ctx = await ovContext(lang); const p = await ctx.newPage(); watch(p, `${s.id}-${lang}`);
  const src = APP_URL + OV(s.qs + '&lang=' + lang);
  if (!s.alert) {
    await p.goto(src, GOTO); await p.waitForTimeout(3500);
  } else {
    const page = '/_alert-' + lang + '.html';
    extraPages.set(page, '<!doctype html><html><body style="margin:0;width:1920px;height:1080px;overflow:hidden;background:#000">' +
      `<iframe src="${src}" style="position:absolute;inset:0;width:1920px;height:1080px;border:0"></iframe>` +
      `<iframe src="${APP_URL}?overlay=1&room=${DEMO_ROOM}&lang=${lang}&element=alerts&dur=8&${s.qs}" style="position:absolute;inset:0;width:1920px;height:1080px;border:0;background:transparent" allowtransparency="true"></iframe></body></html>`);
    await p.goto(base + page, GOTO); await p.waitForTimeout(3500);
    const fr = p.frames().find(x => /element=alerts/.test(x.url()));
    await fr.evaluate(k => window.s8AlertsTest(k), s.alert);
    await p.waitForTimeout(1600);
    // Test-Alerts tragen ein "TEST"-Schild – fürs Werbebild ausblenden, sonst ist es der echte Alert.
    await fr.evaluate(() => { for (const e of document.querySelectorAll('body *')) if (!e.children.length && e.textContent.trim() === 'TEST') e.style.visibility = 'hidden'; });
  }
  await settle(p);
  const png = await p.screenshot();
  await emit(png, `${s.id}-${lang}`, 1920, 1080);
  console.log('  ' + s.id + '-' + lang);
  await ctx.close();
}

// OG-Bild 1200×630 aus website/tools/og-image.html – die Vorlage bindet einen echten Screenshot ein.
async function runOg() {
  const ctx = await newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); watch(p, 'og');
  await p.goto(base + '/site/tools/og-image.html', GOTO); await settle(p); await p.waitForTimeout(500);
  const png = await p.screenshot();
  const file = path.join(SITE, 'img', 'og-image.png');
  fs.writeFileSync(file, png); written.push({ file: path.relative(SITE, file), bytes: png.length });
  console.log('  og-image.png');
  await ctx.close();
}

try {
  console.log('Quelle: ' + HTML + '\nServer: ' + base);
  for (const lang of LANGS) for (const theme of THEMES) await runApp(lang, theme);
  for (const lang of LANGS) for (const s of OV_SHOTS) if (want(s.id)) await runOverlay(s, lang);
  if (want('og')) await runOg();
} finally {
  await browser.close(); srv.close();
}
const total = fs.readdirSync(OUT).reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`\n${written.length} Dateien geschrieben, img/shots gesamt ${(total / 1024 / 1024).toFixed(2)} MB`);
for (const w of written) console.log(`  ${(w.bytes / 1024).toFixed(0).padStart(5)} KB  ${w.file}`);
if (problems.length) { console.log('\nHinweise aus dem Browser:'); [...new Set(problems)].slice(0, 40).forEach(x => console.log('  ' + x)); }
