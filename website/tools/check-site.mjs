// Prüft die statische Website (website/) vor jedem Commit/Deploy.
// Aufruf:  SOULLINK_HARNESS="<Repo>/tools" node website/tools/check-site.mjs
// Prüft: interne Links + Anker, title/description/lang/canonical/OG pro Seite, doppelte IDs, externe Skripte,
// i18n-Vollständigkeit (DE = EN), englisch-first (statisches HTML = EN-Texte, Linkvorschau englisch, ohne JS Englisch),
// Sprachblöcke der Artikel, Suchindex aktuell + Treffer, JSON-LD, sitemap/robots, Weiterleitungen alter deutscher Pfade,
// und im jsdom-Laufzeittest: Download-Knopf (Platzhalter/echt), Sprach- & Theme-Umschalter, Videos per Klick,
// Changelog, Hilfe-Suche, "War das hilfreich?", Hinweis für alte Tracker-Links, SmartScreen-Nachbau.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SITE_DIR, loadJsdom, loadI18n, buildIndex, renderIndexFile, indexedPages } from './build-search-index.mjs';
import { expectedStatic, actualStatic, normHtml, OG_IMAGE_ALT } from './static-en.mjs';

const { JSDOM, VirtualConsole, ResourceLoader } = loadJsdom();
const SITE = 'https://jonix-soullinktracker.com';
const BEACON_TOKEN = 'f633adc09846418798ad3b5c93a68918';
const fails = [];
const warns = [];
let passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else fails.push(msg); return !!cond; };
const warn = (msg) => warns.push(msg);
const rel = (f) => path.relative(SITE_DIR, f).split(path.sep).join('/');

setTimeout(() => { console.log('TIMEOUT: check-site nicht in 60 s fertig'); process.exit(2); }, 60000).unref();

// ---------- Seiten einsammeln ----------
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'tools' || e.name === 'node_modules' ? [] : walk(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}
const pages = walk(SITE_DIR).sort();
const docs = new Map(); // rel -> document
for (const f of pages) docs.set(rel(f), new JSDOM(fs.readFileSync(f, 'utf8')).window.document);
ok(pages.length >= 17, `erwartet mindestens 17 Seiten, gefunden ${pages.length}`);

const cfgCtx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(SITE_DIR, 'config.js'), 'utf8'), cfgCtx);
const CFG = cfgCtx.window.JX_CONFIG;
const I18N = loadI18n();

const canonicalFor = (r) => r === 'index.html' ? SITE + '/' : r.endsWith('/index.html') ? SITE + '/' + r.slice(0, -10) : SITE + '/' + r.replace(/\.html$/, '');

// ---------- 1) Meta, Überschriften, IDs, externe Ressourcen ----------
for (const [r, d] of docs) {
  const is404 = r === '404.html';
  // Englisch-first: statisch lang="en" (boot.js stellt für deutsche Browser vor dem ersten Zeichnen auf "de" um)
  ok(d.documentElement.getAttribute('lang') === 'en', `${r}: <html lang="en"> fehlt`);
  const title = d.querySelector('title');
  ok(title && title.textContent.trim().length >= 10, `${r}: <title> fehlt/zu kurz`);
  ok(title && title.hasAttribute('data-i18n'), `${r}: <title> ohne data-i18n (kein EN-Titel)`);
  const desc = d.querySelector('meta[name="description"]');
  ok(desc && desc.content.length >= 50 && desc.content.length <= 300, `${r}: meta description fehlt oder Länge ${desc && desc.content.length}`);
  ok(d.querySelector('meta[name="viewport"]'), `${r}: viewport fehlt`);
  ok(d.querySelector('link[rel="icon"][href$="favicon.svg"]'), `${r}: Favicon fehlt`);
  if (!is404) {
    const can = d.querySelector('link[rel="canonical"]');
    ok(can && can.href === canonicalFor(r), `${r}: canonical ${can && can.href} != ${canonicalFor(r)}`);
    ok(d.querySelector('meta[property="og:url"]')?.content === canonicalFor(r), `${r}: og:url passt nicht`);
  } else {
    ok(d.querySelector('meta[name="robots"][content*="noindex"]'), '404.html: noindex fehlt');
  }
  for (const p of ['og:title', 'og:description', 'og:image', 'og:type']) ok(d.querySelector(`meta[property="${p}"]`)?.content, `${r}: ${p} fehlt`);
  for (const n of ['twitter:card', 'twitter:title', 'twitter:description']) ok(d.querySelector(`meta[name="${n}"]`)?.content, `${r}: ${n} fehlt`);
  ok(d.querySelectorAll('h1').length === 1, `${r}: genau eine <h1> erwartet, gefunden ${d.querySelectorAll('h1').length}`);
  ok(d.querySelector('main#main'), `${r}: <main id="main"> fehlt (Skip-Link-Ziel)`);
  // Überschriften-Hierarchie: keine h3 vor der ersten h2 im Hauptinhalt (Ausnahme: Kartenraster ohne h2 gibt es nicht)
  const heads = [...d.querySelectorAll('main h1, main h2, main h3, main h4')].map(h => +h.tagName[1]);
  let prev = 1, jump = false;
  heads.forEach(l => { if (l > prev + 1) jump = true; prev = l; });
  ok(!jump, `${r}: Überschriften springen eine Ebene über (${heads.join(',')})`);
  // doppelte IDs
  const ids = [...d.querySelectorAll('[id]')].map(e => e.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  ok(!dup.length, `${r}: doppelte IDs ${[...new Set(dup)].join(', ')}`);
  // externe Skripte/Stylesheets: nur Cloudflare-Beacon bzw. Google Fonts
  d.querySelectorAll('script[src]').forEach(s => {
    const src = s.getAttribute('src');
    if (/^https?:/.test(src)) ok(src.startsWith('https://static.cloudflareinsights.com/'), `${r}: fremdes Skript ${src}`);
  });
  d.querySelectorAll('link[rel="stylesheet"]').forEach(s => {
    const h = s.getAttribute('href');
    // Schriften und Styles liegen lokal (Datenschutz: keine Anfrage an Google Fonts o. Ä.)
    ok(!/^(https?:)?\/\//.test(h), `${r}: externes Stylesheet ${h}`);
  });
  ok(d.querySelectorAll('script:not([src]):not([type="application/ld+json"])').length === 0, `${r}: Inline-Skript gefunden (CSP erlaubt nur Dateien)`);
  const beacon = d.querySelector('script[src*="cloudflareinsights"]');
  ok(beacon && (beacon.getAttribute('data-cf-beacon') || '').includes(BEACON_TOKEN), `${r}: Cloudflare-Beacon mit Token fehlt`);
  d.querySelectorAll('img').forEach(i => ok(i.hasAttribute('alt'), `${r}: <img> ohne alt`));
  // Echte App-Bilder (img/shots, tools/make-screenshots.mjs): Maße gegen Layout-Sprünge, lazy, Alt-Text, alle Varianten da
  d.querySelectorAll('img[data-shot]').forEach(i => {
    const src = i.getAttribute('src');
    ok(+i.getAttribute('width') > 0 && +i.getAttribute('height') > 0, `${r}: Bild ${src} ohne width/height`);
    ok(i.getAttribute('loading') === 'lazy', `${r}: Bild ${src} ohne loading="lazy"`);
    ok((i.getAttribute('alt') || '').trim().length >= 20, `${r}: Bild ${src} ohne aussagekräftigen alt-Text`);
    shotVariants(src, `${r}: ${src}`).forEach(v => ok(fs.existsSync(path.resolve(path.dirname(path.join(SITE_DIR, r)), v)), `${r}: Bildvariante ${v} fehlt`));
  });
  d.querySelectorAll('a[target="_blank"]').forEach(a => ok(/noopener/.test(a.rel), `${r}: target=_blank ohne rel=noopener`));
  // Community-Discord: jede Seite hat ihn im Footer (neben "Buy me a coffee"), jeder Discord-Link ist die dauerhafte
  // Einladung aus config.links.discord und öffnet in neuem Tab – nur ein normaler Link, nichts eingebettet
  const fd = d.querySelectorAll('.site-footer .foot-brand a.foot-discord [data-i18n="foot.discord"]');
  ok(fd.length === 1, `${r}: Discord-Knopf im Footer fehlt (a.foot-discord mit foot.discord)`);
  d.querySelectorAll('a[href*="discord."]').forEach(a => ok(a.getAttribute('href') === CFG.links?.discord && a.target === '_blank', `${r}: Discord-Link ${a.getAttribute('href')} ist nicht config.links.discord bzw. ohne target=_blank`));
  ok(!d.querySelector('iframe[src*="discord"], script[src*="discord"], img[src*="discord"]'), `${r}: Discord eingebettet (Datenschutz sagt: nur Links)`);
  // Keine Nintendo-/offiziellen Logos einbinden
  d.querySelectorAll('img[src]').forEach(i => ok(!/nintendo|pokemon-logo|official/i.test(i.getAttribute('src')), `${r}: verdächtiges Bild ${i.getAttribute('src')}`));
}

// Varianten eines Bildes aus img/shots: app-<ansicht>-<de|en>-<night|kanto>-<800|1600>.webp bzw. ov-<name>-<de|en>-<800|1600>.webp
function shotVariants(src, where) {
  const m = String(src).match(/^(.*)-(de|en)(-(night|kanto))?-(800|1600)\.webp$/);
  ok(!!m, `${where}: Bildname passt nicht zum Schema <name>-<de|en>[-<night|kanto>]-<800|1600>.webp`);
  if (!m) return [];
  const out = [];
  for (const l of ['de', 'en']) for (const th of (m[3] ? ['night', 'kanto'] : [''])) for (const w of [800, 1600]) out.push(`${m[1]}-${l}${th ? '-' + th : ''}-${w}.webp`);
  return out;
}

// ---------- 2) Interne Links + Anker ----------
function resolveTarget(fromRel, href) {
  if (!href || /^(https?:|mailto:|data:|tel:)/.test(href)) return null;
  if (/^javascript:/i.test(href)) return { error: 'javascript:-Link' };
  const [pathPart, hash = ''] = href.split('#');
  const clean = pathPart.split('?')[0];
  let target;
  if (!clean) target = fromRel;
  else if (clean.startsWith('/')) target = clean.slice(1);
  else target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), clean));
  if (target === '' || target.endsWith('/')) target += 'index.html';
  if (!path.posix.extname(target) && fs.existsSync(path.join(SITE_DIR, target + '.html'))) target += '.html';
  return { target, hash: decodeURIComponent(hash) };
}
function checkLink(fromRel, href, where) {
  const t = resolveTarget(fromRel, href);
  if (!t) return;
  if (t.error) return ok(false, `${fromRel}: ${t.error} (${where})`);
  const file = path.join(SITE_DIR, t.target);
  if (!ok(fs.existsSync(file), `${fromRel}: Link-Ziel fehlt ${href} → ${t.target} (${where})`)) return;
  if (t.hash && t.target.endsWith('.html')) {
    const td = docs.get(t.target);
    ok(td && (td.getElementById(t.hash) || td.querySelector(`[name="${t.hash}"]`)), `${fromRel}: Anker fehlt ${href} (${where})`);
  }
}
let linkCount = 0;
for (const [r, d] of docs) {
  d.querySelectorAll('a[href], link[href], script[src], img[src], form[action]').forEach(el => {
    const h = el.getAttribute('href') ?? el.getAttribute('src') ?? el.getAttribute('action');
    if (el.tagName === 'LINK' && /^https?:/.test(h)) return;
    linkCount++;
    checkLink(r, h, el.tagName.toLowerCase());
  });
  // Links in übersetzten HTML-Texten (beide Sprachen) relativ zu dieser Seite
  d.querySelectorAll('[data-i18n-html]').forEach(el => {
    const k = el.getAttribute('data-i18n-html');
    for (const lang of ['de', 'en']) {
      const html = I18N[lang][k] || '';
      for (const m of html.matchAll(/href="([^"]+)"/g)) { linkCount++; checkLink(r, m[1], `i18n ${lang}:${k}`); }
    }
  });
}
// Links aus config.js (Video → Hilfe-Artikel) gelten relativ zu videos.html
(CFG.videos || []).forEach(v => { if (v.help) { linkCount++; checkLink('videos.html', v.help, `config.videos ${v.id}`); } });
if (CFG.heroScreenshot) checkLink('index.html', CFG.heroScreenshot, 'config.heroScreenshot');
ok(linkCount > 400, `nur ${linkCount} Links geprüft – Parser kaputt?`);

// ---------- 3) i18n ----------
const deKeys = Object.keys(I18N.de), enKeys = Object.keys(I18N.en);
deKeys.forEach(k => ok(k in I18N.en, `i18n: Schlüssel ${k} fehlt in EN`));
enKeys.forEach(k => ok(k in I18N.de, `i18n: Schlüssel ${k} fehlt in DE`));
for (const lang of ['de', 'en']) for (const [k, v] of Object.entries(I18N[lang])) ok(typeof v === 'string' && v.trim(), `i18n: ${lang}.${k} ist leer`);
deKeys.forEach(k => {
  const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  if (k in I18N.en) ok(ph(I18N.de[k]) === ph(I18N.en[k]), `i18n: Platzhalter in ${k} unterschiedlich`);
});
const used = new Set();
for (const [r, d] of docs) {
  d.querySelectorAll('[data-i18n]').forEach(e => used.add(e.getAttribute('data-i18n')));
  d.querySelectorAll('[data-i18n-html]').forEach(e => used.add(e.getAttribute('data-i18n-html')));
  d.querySelectorAll('[data-i18n-attr]').forEach(e => e.getAttribute('data-i18n-attr').split(';').forEach(p => { const k = p.split(':').slice(1).join(':').trim(); if (k) used.add(k); }));
}
for (const f of ['assets/site.js', 'assets/help.js']) {
  const src = fs.readFileSync(path.join(SITE_DIR, f), 'utf8');
  for (const m of src.matchAll(/\bt\('([\w.]+)'\)/g)) used.add(m[1]);
  for (const m of src.matchAll(/'((?:help|common|idx|vid|log)\.[\w.]+)'/g)) used.add(m[1]);
}
used.forEach(k => ok(k in I18N.de && k in I18N.en, `i18n: benutzter Schlüssel ${k} fehlt`));
const unused = deKeys.filter(k => !used.has(k));
if (unused.length) warn(`i18n: ${unused.length} ungenutzte Schlüssel (${unused.slice(0, 8).join(', ')}${unused.length > 8 ? ' …' : ''})`);
// Texte der Seiten ohne data-lang-Blöcke: jedes sichtbare Textstück sollte übersetzbar sein (Stichprobe: h1/h2/p/summary)
for (const r of ['index.html', 'videos.html', 'changelog.html', 'help/index.html', '404.html']) {
  const d = docs.get(r);
  d.querySelectorAll('main h1, main h2, main h3, main p, main summary, main label').forEach(el => {
    if (el.closest('[data-i18n],[data-i18n-html],[data-lang],noscript,[data-dl-meta],.app,.device')) return;
    if (el.querySelector('[data-i18n],[data-i18n-html],[data-lang]')) return;
    if (!el.textContent.trim()) return;
    ok(false, `${r}: Text ohne Übersetzung: "${el.textContent.trim().slice(0, 50)}"`);
  });
}

// ---------- 3b) Englisch-first: das statische HTML ist Englisch ----------
// Ohne JS, vor dem ersten Skript, für Suchmaschinen und in Linkvorschauen (Discord/Reddit lesen nur das statische
// og:/twitter:) muss Englisch stehen. Deutsch kommt nur per site.js. Reparieren: node website/tools/static-en.mjs
{
  const ogImages = new Set(), twImages = new Set();
  for (const [r, d] of docs) {
    let bad = 0;
    for (const it of expectedStatic(d, I18N, CFG)) {
      const act = actualStatic(it);
      const same = it.kind === 'html' ? normHtml(d, it.value) === act : it.value === act;
      if (!same && bad++ < 5) {
        const what = it.kind === 'attr' ? `${it.name}=` : it.kind === 'html' ? 'HTML ' : 'Text ';
        const key = it.el.getAttribute('data-i18n') || it.el.getAttribute('data-i18n-html') || it.el.getAttribute('property') || it.el.getAttribute('name') || it.el.tagName.toLowerCase();
        fails.push(`${r}: statisch nicht englisch – <${it.el.tagName.toLowerCase()}> ${key}: ${what}"${String(act).slice(0, 60)}" statt "${String(it.value).slice(0, 60)}" (node website/tools/static-en.mjs)`);
      } else if (same) passes++;
    }
    if (bad > 5) fails.push(`${r}: … und ${bad - 5} weitere nicht englische Stellen (node website/tools/static-en.mjs)`);
    // Linkvorschau ausdrücklich: Locale, Bild-Alt, keine deutschen Umlaute in Titel/Beschreibung
    ok(d.querySelector('meta[property="og:locale"]')?.content === 'en_US', `${r}: og:locale muss en_US sein`);
    ok(d.querySelector('meta[property="og:locale:alternate"]')?.content === 'de_DE', `${r}: og:locale:alternate muss de_DE sein`);
    ok(d.querySelector('meta[property="og:image:alt"]')?.content === OG_IMAGE_ALT || !d.querySelector('meta[property="og:image:alt"]'), `${r}: og:image:alt nicht englisch`);
    for (const sel of ['title', 'meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[name="twitter:title"]', 'meta[name="twitter:description"]']) {
      const el = d.querySelector(sel), v = el ? (el.tagName === 'TITLE' ? el.textContent : el.content) : '';
      ok(v && !/[äöüÄÖÜß]/.test(v), `${r}: ${sel} fehlt oder ist nicht englisch ("${v.slice(0, 60)}")`);
    }
    const tk = d.querySelector('title')?.getAttribute('data-i18n') || '';
    ok(/^meta\.[\w]+\.title$/.test(tk) && tk.replace(/\.title$/, '.desc') in I18N.en && d.querySelector('meta[name="description"]')?.getAttribute('data-i18n-attr') === 'content:' + tk.replace(/\.title$/, '.desc'), `${r}: <title>/description ohne passende Schlüssel meta.<seite>.title/desc`);
    ogImages.add(d.querySelector('meta[property="og:image"]')?.content);
    twImages.add(d.querySelector('meta[name="twitter:image"]')?.content);
    // JSON-LD: Grundsprache Englisch, Namen/Beschreibungen ohne deutsche Wörter
    d.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      let j; try { j = JSON.parse(s.textContent); } catch (e) { return; }
      if (j.inLanguage) ok((Array.isArray(j.inLanguage) ? j.inLanguage[0] : j.inLanguage) === 'en', `${r}: JSON-LD ${j['@type']} inLanguage beginnt nicht mit "en"`);
      const texts = [];
      (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if ((k === 'name' || k === 'description') && typeof v === 'string') texts.push(v); else walk(v); } })(j);
      texts.forEach(x => ok(!/[äöüß]|\b(für|und|mit|herunterladen|installieren|wählen|erstellen)\b/i.test(x), `${r}: JSON-LD-Text nicht englisch: "${x.slice(0, 60)}"`));
    });
  }
  // Alle Seiten teilen ein Vorschaubild (mit ?v=…, damit Discord/Reddit nach einem neuen Bild nicht das alte aus dem Cache zeigen)
  ok(ogImages.size === 1 && /^https:\/\/jonix-soullinktracker\.com\/img\/og-image\.png(\?v=\w+)?$/.test([...ogImages][0]), `og:image nicht auf allen Seiten gleich: ${[...ogImages].join(', ')}`);
  ok(twImages.size === 1 && [...twImages][0] === [...ogImages][0], `twitter:image weicht von og:image ab: ${[...twImages].join(', ')}`);
  // Das Vorschaubild selbst ist englisch (Vorlage tools/og-image.html)
  const ogTpl = fs.readFileSync(path.join(SITE_DIR, 'tools', 'og-image.html'), 'utf8');
  ok(/<html lang="en">/.test(ogTpl) && /app-links-en-night-1600\.webp/.test(ogTpl) && !/mitspielt|KOSTENLOS/.test(ogTpl), 'tools/og-image.html: Vorlage für das Vorschaubild ist nicht englisch');
  // Fallbacks in den Skripten zeigen auf Englisch (alles außer "de" ist Englisch)
  const css = fs.readFileSync(path.join(SITE_DIR, 'assets', 'site.css'), 'utf8');
  ok(css.includes('html[lang="de"] [data-lang="en"], html:not([lang="de"]) [data-lang="de"]{ display:none!important; }'), 'site.css: Sprachblöcke nicht englisch-first (ohne JS muss EN sichtbar sein)');
  ok(/navigator\.language \|\| 'en'/.test(fs.readFileSync(path.join(SITE_DIR, 'assets', 'boot.js'), 'utf8')), 'boot.js: Rückfallsprache ist nicht Englisch');
}
// Config-Texte zweisprachig
(CFG.screenshots || []).forEach(x => ['title', 'caption', 'alt'].forEach(f => ok(x[f]?.de && x[f]?.en, `config.screenshots ${x.id}.${f}: DE/EN fehlt`)));
(CFG.screenshots || []).forEach(x => { if (x.src) ok(fs.existsSync(path.join(SITE_DIR, x.src)), `config.screenshots ${x.id}: Datei ${x.src} fehlt`); });
// Galerie- und Hero-Bilder: jede Sprach-/Theme-Variante in 800 und 1600 muss existieren (site.js schaltet um)
[...(CFG.screenshots || []).map(x => x.src).filter(Boolean), CFG.heroScreenshot].filter(Boolean).forEach(src =>
  shotVariants(src, 'config ' + src).forEach(v => ok(fs.existsSync(path.join(SITE_DIR, v)), `config: Bildvariante ${v} fehlt`)));
if (CFG.heroCrop) ok(Array.isArray(CFG.heroCrop) && CFG.heroCrop.length === 4 && CFG.heroCrop[0] + CFG.heroCrop[2] <= 1600 && CFG.heroCrop[1] + CFG.heroCrop[3] <= 1000, 'config.heroCrop: [x, y, Breite, Höhe] innerhalb von 1600×1000');
{ // Budget für img/shots (Ladezeit, Repo-Größe)
  const dir = path.join(SITE_DIR, 'img', 'shots');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const bytes = files.reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
  ok(bytes < 4.6 * 1024 * 1024, `img/shots ist ${(bytes / 1048576).toFixed(2)} MB groß (Budget ca. 4 MB) – Qualität in make-screenshots.mjs senken`);
  files.forEach(f => ok(/^(app|ov)-[a-z0-9-]+\.webp$/.test(f), `img/shots: unerwartete Datei ${f}`));
}
if (CFG.trailer) ok(CFG.trailer.title?.de && CFG.trailer.title?.en && (CFG.trailer.youtubeId === null || /^[\w-]{11}$/.test(CFG.trailer.youtubeId)), 'config.trailer: Titel DE/EN oder youtubeId ungültig');
(CFG.videos || []).forEach(v => ['title', 'description'].forEach(f => ok(v[f]?.de && v[f]?.en, `config.videos ${v.id}.${f}: DE/EN fehlt`)));
(CFG.changelog || []).forEach(c => {
  ok(c.title?.de && c.title?.en, `config.changelog ${c.version}: Titel DE/EN fehlt`);
  ok(c.highlights?.de?.length && c.highlights.de.length === c.highlights?.en?.length, `config.changelog ${c.version}: Highlights DE/EN ungleich`);
});

// ---------- 4) Sprachblöcke der Artikel, Inhaltsverzeichnis, Feedback ----------
const articlePages = [...docs.keys()].filter(r => docs.get(r).querySelector('.prose[data-article]'));
ok(articlePages.length >= 12, `erwartet ≥12 Artikelseiten, gefunden ${articlePages.length}`);
for (const r of articlePages) {
  const d = docs.get(r);
  const h1 = d.querySelector('h1');
  ok(h1.querySelector('[data-lang="de"]') && h1.querySelector('[data-lang="en"]'), `${r}: <h1> ohne DE/EN`);
  const secs = [...d.querySelectorAll('.prose section[id]')];
  ok(secs.length >= 3, `${r}: weniger als 3 Abschnitte`);
  secs.forEach(s => {
    const h2 = s.querySelector('h2');
    ok(h2 && h2.querySelector('[data-lang="de"]') && h2.querySelector('[data-lang="en"]'), `${r}#${s.id}: <h2> ohne DE/EN`);
    const deT = [...s.querySelectorAll('[data-lang="de"]')].map(e => e.textContent).join('').trim();
    const enT = [...s.querySelectorAll('[data-lang="en"]')].map(e => e.textContent).join('').trim();
    ok(deT.length > 20 && enT.length > 20, `${r}#${s.id}: DE- oder EN-Inhalt fehlt`);
    // Grobe Plausibilität: Längen nicht völlig auseinander (vergessene Übersetzung)
    ok(enT.length > deT.length * 0.55 && enT.length < deT.length * 1.6, `${r}#${s.id}: DE/EN-Länge weicht stark ab (${deT.length}/${enT.length})`);
  });
  const toc = [...d.querySelectorAll('#tocList a')].map(a => a.getAttribute('href').slice(1));
  ok(JSON.stringify(toc) === JSON.stringify(secs.map(s => s.id)), `${r}: Inhaltsverzeichnis passt nicht zu den Abschnitten`);
  if (r !== 'legal.html') ok(d.querySelector('[data-helpful] button[data-vote="yes"]') && d.querySelector('[data-helpful] button[data-vote="no"]'), `${r}: "War das hilfreich?" fehlt`);
  ok(d.querySelectorAll('.related a').length >= 2, `${r}: weniger als 2 verwandte Artikel`);
}
// Hilfe-Startseite verlinkt jeden Hilfe-Artikel
const hubLinks = new Set([...docs.get('help/index.html').querySelectorAll('#helpCategories a')].map(a => resolveTarget('help/index.html', a.getAttribute('href')).target));
for (const r of docs.keys()) if (r.startsWith('help/') && r !== 'help/index.html') ok(hubLinks.has(r), `help/index.html verlinkt ${r} nicht`);
ok(hubLinks.has('download.html'), 'help/index.html verlinkt die Installationsanleitung nicht');
// Pflicht-Artikel aus der Aufgabe
for (const r of ['help/ds-auto-tracking.html', 'help/encounters-per-route.html', 'help/badges-battle-lists.html', 'help/getting-started.html', 'help/links-graveyard.html', 'help/team-caps-briefing.html', 'help/auto-tracking-mgba.html', 'help/obs-overlay.html', 'help/shortcuts.html', 'help/settings.html', 'help/troubleshooting.html', 'help/privacy.html', 'help/faq.html'])
  ok(docs.has(r), `Pflicht-Artikel fehlt: ${r}`);
const dl = docs.get('download.html');
for (const id of ['herunterladen', 'smartscreen', 'installieren', 'erster-start', 'updates', 'deinstallieren', 'umstieg']) ok(dl.getElementById(id), `download.html: Abschnitt #${id} fehlt`);
ok(/Der Computer wurde durch Windows geschützt/.test(dl.body.textContent) && /Trotzdem ausführen/.test(dl.body.textContent) && /Weitere Informationen/.test(dl.body.textContent), 'download.html: SmartScreen-Texte fehlen');
ok(/Windows protected your PC/.test(dl.body.textContent) && /Run anyway/.test(dl.body.textContent), 'download.html: englische SmartScreen-Texte fehlen');
ok(/Tools › Scripting/.test(docs.get('help/auto-tracking-mgba.html').body.textContent), 'mGBA-Artikel: Menüpfad fehlt');
// DS-Auto-Tracking (BizHawk): ehrlich als Beta, Rückfrage bei deutschen S/W-ROMs, Skript-Ordner in %APPDATA%
{
  const dsTxt = docs.get('help/ds-auto-tracking.html')?.body.textContent || '';
  ok(/Beta/.test(dsTxt) && /BizHawk/.test(dsTxt) && /2\.9/.test(dsTxt) && /melonDS/.test(dsTxt), 'DS-Artikel: Beta/BizHawk 2.9/melonDS fehlt');
  ok(/Tools › Lua Console/.test(dsTxt) && /soullink-ds\.lua/.test(dsTxt), 'DS-Artikel: Menüpfad oder Skriptname fehlt');
  ok(/%APPDATA%\\Jonix Soullink Tracker\\bizhawk/.test(dsTxt), 'DS-Artikel: Skript-Ordner in %APPDATA% fehlt');
  ok(/Wild oder Trainer/i.test(dsTxt) && /jedem/.test(dsTxt), 'DS-Artikel: Rückfrage bei deutschen Schwarz/Weiß-ROMs fehlt');
  const idxTxt = docs.get('index.html').body.textContent;
  // Statisch steht die englische Fassung, die deutsche kommt aus i18n.js – beide müssen ehrlich "Beta" + Rückfrage sagen
  ok(/\bbeta\b/i.test(idxTxt) && /BizHawk/.test(idxTxt) && /asks at every battle/.test(idxTxt), 'Startseite: DS-Tracking nicht als Beta gekennzeichnet (EN)');
  ok(/Beta/.test(I18N.de['idx.sp2honest'] || '') && /nach/.test(I18N.de['idx.sp2honest'] || ''), 'Startseite: DS-Tracking nicht als Beta gekennzeichnet (DE, idx.sp2honest)');
}
// Entfernte App-Funktionen dürfen nirgends mehr beschrieben werden
for (const [r, d] of docs) {
  const t = d.body.textContent;
  const hit = t.match(/Strafen-?Rad|Glücksrad|Penalty wheel|Share-Karte|Share card|Soul-?Card|Discord-Webhook|Twitch|Zuschauer-Link|spectator link|Welcome[ -]Back|Willkommen zurück|Befehlspalette|command palette|Quick-Log/i);
  ok(!hit, `${r}: entfernte Funktion erwähnt ("${hit && hit[0]}")`);
}
// Hauptnavigation: Start, Download, Hilfe, Videos + Discord (Discord seit 2026-10-29, öffnet extern)
for (const [r, d] of docs) {
  const nav = [...d.querySelectorAll('#siteNav a')].map(a => a.querySelector('[data-i18n]')?.getAttribute('data-i18n'));
  ok(JSON.stringify(nav) === JSON.stringify(['nav.home', 'nav.download', 'nav.help', 'nav.videos', 'nav.discord']), `${r}: Hauptnavigation ${nav.join(',')}`);
}
// Keine Emojis/Symbole (gleiche Zeichenklassen wie tools/tests/no-emoji.mjs; ♀/♂ erlaubt). Kommentare zählen mit.
{
  const BAD = /[←-⇿⌀-⏿■-➿⬀-⯿\u{1F000}-\u{1FAFF}«»™\uFE0F]/u;
  const ENT = /&(rarr|larr|uarr|darr|harr|rArr|lArr|hArr|raquo|laquo|trade|hearts|spades|clubs|diams|check|cross|star|starf|squ|square|blacksquare);|&#(9[0-9]{3}|1[0-2][0-9]{3}|x2[1-7][0-9a-fA-F]{2}|x1F[0-9a-fA-F]{3});/;
  const files = [...pages, ...['assets/site.css', 'assets/site.js', 'assets/help.js', 'assets/search.js', 'assets/boot.js', 'i18n.js', 'config.js', 'help/search-index.js'].map(f => path.join(SITE_DIR, f))];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const x = l.replace(/[♀♂]/g, '');
      ok(!BAD.test(x) && !ENT.test(x), `${rel(f)}:${i + 1}: Emoji/Symbol "${(x.match(BAD) || x.match(ENT) || [''])[0]}" – Pixel-Icon (Inline-SVG) nehmen, Menüpfade mit ›`);
    });
  }
}
// Schriften lokal: jede @font-face-Datei existiert, OFL-Lizenzen liegen daneben, nirgends Google Fonts
{
  const css = fs.readFileSync(path.join(SITE_DIR, 'assets', 'site.css'), 'utf8');
  const urls = [...css.matchAll(/@font-face\{[^}]*url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, ''));
  ok(urls.length >= 6, `site.css: nur ${urls.length} @font-face-Regeln`);
  urls.forEach(u => ok(!/^https?:/.test(u) && fs.existsSync(path.join(SITE_DIR, 'assets', u)), `site.css: Schrift fehlt lokal ${u}`));
  for (const lic of ['OFL-press-start-2p.txt', 'OFL-vt323.txt', 'OFL-pixelify-sans.txt']) ok(fs.existsSync(path.join(SITE_DIR, 'assets', 'fonts', lic)), `Lizenz fehlt: assets/fonts/${lic}`);
  const all = pages.map(f => fs.readFileSync(f, 'utf8')).join('\n') + css + fs.readFileSync(path.join(SITE_DIR, '_headers'), 'utf8');
  ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(all), 'Google Fonts wird noch referenziert (Seiten, CSS oder CSP)');
}
ok(/1920/.test(docs.get('help/obs-overlay.html').body.textContent) && /1080/.test(docs.get('help/obs-overlay.html').body.textContent), 'OBS-Artikel: 1920×1080 fehlt');
const keysTxt = docs.get('help/shortcuts.html').body.textContent;
ok(['S', 'N'].every(k => new RegExp('Strg\\s*\\+\\s*Alt\\s*\\+\\s*' + k).test(keysTxt)), 'Tastenkürzel-Artikel: Strg+Alt+S/N fehlen');
ok(!/Strg\s*\+\s*Alt\s*\+\s*K|START-Menü|Quick-Log/.test(keysTxt), 'Tastenkürzel-Artikel: entfernte Befehlspalette/Quick-Log noch erwähnt');
const leg = docs.get('legal.html');
// Seit 2026-10-12 ausgefüllt (Betreiber "Jonix", Kontakt per Weiterleitung) – es darf kein Platzhalter mehr live gehen.
ok(leg.querySelectorAll('mark.todo').length === 0, 'legal.html: offene [BITTE AUSFÜLLEN]-Platzhalter');
ok(leg.querySelector('#impressum a[href="mailto:kontakt@jonix-soullinktracker.com"]'), 'legal.html: Kontakt-E-Mail im Impressum fehlt');
ok(/inoffizielles, nicht-kommerzielles Fan-Projekt/.test(leg.body.textContent) && /PokéAPI/.test(leg.body.textContent), 'legal.html: Disclaimer/PokéAPI fehlt');

// ---------- 5) Suchindex ----------
const idxFile = path.join(SITE_DIR, 'help', 'search-index.js');
const fresh = renderIndexFile(buildIndex());
ok(fs.existsSync(idxFile) && fs.readFileSync(idxFile, 'utf8') === fresh, 'Suchindex veraltet – node website/tools/build-search-index.mjs ausführen');
const sctx = { window: {} }; sctx.globalThis = sctx.window;
vm.runInNewContext(fs.readFileSync(path.join(SITE_DIR, 'assets', 'search.js'), 'utf8') + '\n' + fs.readFileSync(idxFile, 'utf8'), sctx);
const S = sctx.window.JXSearch, INDEX = sctx.window.JX_SEARCH_INDEX;
ok(INDEX.length >= 60, `Suchindex zu klein (${INDEX.length})`);
const pagesInIndex = new Set(INDEX.map(e => e.u));
indexedPages().forEach(p => ok(pagesInIndex.has(p), `Suchindex enthält ${p} nicht`));
const expect = { OBS: 'help/obs-overlay.html', SmartScreen: 'download.html#smartscreen', Port: 'help/troubleshooting.html#port-belegt' };
for (const [q, url] of Object.entries(expect)) for (const lang of ['de', 'en']) {
  const res = S.search(INDEX, q, lang, 10);
  ok(res.length > 0, `Suche "${q}" (${lang}) findet nichts`);
  ok(res.slice(0, 3).some(x => x.url.startsWith(url)), `Suche "${q}" (${lang}): ${url} nicht unter den ersten 3 (${res.slice(0, 3).map(x => x.url).join(', ')})`);
  ok(res.every(x => x.snippet.length > 0 && !/<(?!\/?mark>)/.test(x.snippet)), `Suche "${q}" (${lang}): Snippet enthält unerlaubtes HTML`);
}
ok(S.search(INDEX, 'firewall-abfrage', 'de', 5)[0]?.url === 'help/troubleshooting.html#firewall', 'Suche "firewall-abfrage" trifft nicht die Firewall-Hilfe');
ok(S.search(INDEX, 'grösse größe', 'de', 5).length >= 0, 'Suche mit Umlauten wirft');
ok(S.search(INDEX, 'xyzqqq', 'de', 5).length === 0, 'Suche nach Unsinn liefert Treffer');
ok(S.search(INDEX, '<script>', 'de', 5).every(x => !x.snippet.includes('<script>')), 'Suche: HTML wird nicht escaped');

// ---------- 6) JSON-LD, sitemap, robots, Cloudflare-Dateien ----------
let appLdCount = 0;
for (const [r, d] of docs) d.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
  let j = null;
  try { j = JSON.parse(s.textContent); } catch (e) { ok(false, `${r}: JSON-LD ungültig`); return; }
  if (j['@type'] === 'SoftwareApplication') {
    appLdCount++;
    ok(/Windows/.test(j.operatingSystem), `${r}: JSON-LD operatingSystem ohne Windows`);
    ok(j.softwareVersion === CFG.version, `${r}: JSON-LD softwareVersion ${j.softwareVersion} != config ${CFG.version}`);
    ok(j.offers && j.offers.price === '0', `${r}: JSON-LD offers.price fehlt`);
  }
});
ok(appLdCount >= 1 && docs.get('index.html').querySelector('script[type="application/ld+json"]').textContent.includes('SoftwareApplication'), 'index.html: SoftwareApplication-JSON-LD fehlt');
const sitemap = fs.readFileSync(path.join(SITE_DIR, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const expected = [...docs.keys()].filter(r => r !== '404.html').map(canonicalFor);
expected.forEach(u => ok(locs.includes(u), `sitemap.xml: ${u} fehlt`));
locs.forEach(u => ok(expected.includes(u), `sitemap.xml: ${u} gehört zu keiner Seite`));
const robots = fs.readFileSync(path.join(SITE_DIR, 'robots.txt'), 'utf8');
ok(robots.includes(`Sitemap: ${SITE}/sitemap.xml`), 'robots.txt: Sitemap-Zeile fehlt');
ok(fs.existsSync(path.join(SITE_DIR, '_headers')), '_headers fehlt');
ok(fs.existsSync(path.join(SITE_DIR, 'img', 'og-image.png')), 'img/og-image.png fehlt');
ok(fs.readFileSync(path.join(SITE_DIR, 'img', 'favicon.svg'), 'utf8').startsWith('<svg'), 'Favicon ist kein SVG');

// ---------- 7) config.js ----------
// x.y.z oder mit Vorabkennung wie electron-builder/semver sie erlaubt (z. B. 2.0.0-beta.1)
ok(/^\d+\.\d+\.\d+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/.test(CFG.version), `config.version "${CFG.version}" ist keine Versionsnummer`);
ok(CFG.downloadUrl === '<PLATZHALTER>' || /^https:\/\//.test(CFG.downloadUrl), 'config.downloadUrl muss "<PLATZHALTER>" oder eine https-URL sein');
ok(CFG.changelog?.[0]?.version === CFG.version, 'config.changelog[0] ist nicht die aktuelle Version');
// youtubeId/duration: ein Wert für beide Sprachen oder { de, en } (fehlende Sprache = "Video folgt")
const ytOk = id => id === null || id === undefined || /^[\w-]{11}$/.test(id);
ok(Array.isArray(CFG.videos) && CFG.videos.every(v => v.youtubeId && typeof v.youtubeId === 'object' ? ytOk(v.youtubeId.de) && ytOk(v.youtubeId.en) : ytOk(v.youtubeId)), 'config.videos: youtubeId muss null, 11 Zeichen oder { de, en } sein');
// Vorschaubilder (thumb, {lang} = de/en) müssen als Datei existieren – sonst zeigt die Karte ein kaputtes Bild
[CFG.trailer, ...(CFG.videos || [])].filter(v => v && v.thumb).forEach(v => ['de', 'en'].forEach(l => {
  const p = v.thumb.replace('{lang}', l);
  ok(fs.existsSync(path.join(SITE_DIR, p)), `config: Vorschaubild fehlt: ${p}`);
}));
ok(CFG.links?.coffee ==='https://buymeacoffee.com/jonixsoullinktracker', 'config.links.coffee falsch');
ok(CFG.links?.discord === 'https://discord.gg/UNgnDh2gf7', 'config.links.discord falsch');
// Discord-Hinweis auf download.html (Abschnitt "Erster Start", DE und EN) und im Hilfezentrum ("Nicht gefunden?")
['de', 'en'].forEach(l => ok(dl.querySelector(`#erster-start [data-lang="${l}"] .note a[href="${CFG.links?.discord}"]`), `download.html: Discord-Hinweis (${l}) im Abschnitt erster-start fehlt`));
ok(docs.get('help/index.html').querySelector(`.cta-row a[href="${CFG.links?.discord}"] [data-i18n="help.toDiscord"]`), 'help/index.html: Discord-Knopf im Kasten "Nicht gefunden" fehlt');
// Dateiname muss zum electron-builder-"artifactName" passen (desktop/package.json), sonst zeigt die Anleitung
// einen Namen, den es im Download-Ordner nie gibt, und Get-FileHash schlägt fehl.
ok(CFG.fileName === `Jonix-Soullink-Tracker-Setup-${CFG.version}.exe`, `config.fileName "${CFG.fileName}" passt nicht zu artifactName/Version`);
const deskPkg = path.join(SITE_DIR, '..', 'desktop', 'package.json');
if (fs.existsSync(deskPkg)) {
  const pkg = JSON.parse(fs.readFileSync(deskPkg, 'utf8'));
  const art = String(pkg.build?.nsis?.artifactName || pkg.build?.win?.artifactName || pkg.build?.artifactName || '');
  if (art) ok(art.replace('${version}', CFG.version).replace('${ext}', 'exe') === CFG.fileName, `config.fileName passt nicht zu desktop/package.json artifactName (${art})`);
  ok(pkg.version === CFG.version, `config.version ${CFG.version} != desktop/package.json version ${pkg.version}`);
} else warn('desktop/package.json nicht im Repo – Dateiname nur gegen das bekannte Muster geprüft');
// Get-FileHash-Befehl darf den Dateinamen nicht fest enthalten, sondern muss ihn aus config.js beziehen
const hashCodes = [...dl.querySelectorAll('code')].filter(c => /Get-FileHash/.test(c.textContent));
ok(hashCodes.length >= 2, 'download.html: Get-FileHash-Befehl (DE/EN) fehlt');
hashCodes.forEach(c => ok(c.querySelector('[data-cfg="fileName"]'), 'download.html: Get-FileHash ohne data-cfg="fileName"'));
// Redirects für alte Tracker-Adressen (mit und ohne .html)
const redirects = fs.readFileSync(path.join(SITE_DIR, '_redirects'), 'utf8').split(/\r?\n/).map(l => l.trim().split(/\s+/).join(' '));
ok(redirects.includes('/soullink-tracker.html / 301'), '_redirects: /soullink-tracker.html fehlt');
ok(redirects.includes('/soullink-tracker / 301'), '_redirects: /soullink-tracker (ohne .html) fehlt');
// Englisch-first (2026-10-12): Die alten deutschen Pfade müssen dauerhaft auf die neuen zeigen – die Desktop-App,
// YouTube-Beschreibungen, Discord und Suchmaschinen kennen noch /hilfe/… und /rechtliches. Cloudflare nimmt die
// erste passende Regel (genaue Adresse oder Präfix/*), deshalb wird hier genauso gesucht.
{
  const rules = redirects.filter(l => l && !l.startsWith('#')).map(l => l.split(' '));
  rules.forEach(x => ok(x.length === 3 && /^\//.test(x[0]) && /^(\/|https:\/\/)/.test(x[1]) && /^30[12]$/.test(x[2]), `_redirects: Zeile "${x.join(' ')}" nicht im Format "/quelle /ziel 301"`));
  const ruleFor = (p) => rules.find(([src]) => src.endsWith('/*') ? p.startsWith(src.slice(0, -1)) : src === p);
  const OLD = {
    'erste-schritte': 'getting-started', einstellungen: 'settings', fehlerbehebung: 'troubleshooting', datenschutz: 'privacy',
    'encounter-je-route': 'encounters-per-route', 'links-friedhof': 'links-graveyard', 'orden-kampflisten': 'badges-battle-lists',
    tastenkuerzel: 'shortcuts', faq: 'faq', 'obs-overlay': 'obs-overlay', 'auto-tracking-mgba': 'auto-tracking-mgba',
    'ds-auto-tracking': 'ds-auto-tracking', 'team-caps-briefing': 'team-caps-briefing'
  };
  const want = [['/hilfe', '/help/'], ['/hilfe/', '/help/'], ['/hilfe/index.html', '/help/'], ['/rechtliches', '/legal'], ['/rechtliches.html', '/legal'],
    ['/imprint', '/legal#impressum'], ['/privacy', '/legal#datenschutz']];
  for (const [o, n] of Object.entries(OLD)) want.push(['/hilfe/' + o, '/help/' + n], ['/hilfe/' + o + '.html', '/help/' + n]);
  for (const [from, to] of want) {
    const r = ruleFor(from);
    ok(r && r[1] === to && r[2] === '301', `_redirects: ${from} muss per 301 auf ${to} zeigen (gefunden: ${r ? r.slice(1).join(' ') : 'keine Regel'})`);
  }
  // Alle 13 Artikel von damals haben ein Ziel, die deutschen Ordner/Dateien gibt es nicht mehr (neue Artikel brauchen keine Regel)
  Object.values(OLD).forEach(n => ok(docs.has('help/' + n + '.html'), `_redirects/OLD: Ziel help/${n}.html fehlt – Artikel umbenannt? Dann Weiterleitung und OLD-Liste nachziehen`));
  ok(!fs.existsSync(path.join(SITE_DIR, 'hilfe')) && !fs.existsSync(path.join(SITE_DIR, 'rechtliches.html')), 'alte deutsche Pfade (hilfe/, rechtliches.html) liegen noch im Ordner');
  for (const [src, dst] of rules) {
    if (src === '/tools/*') continue;   // absichtlich gesperrt, obwohl der Ordner existiert
    // Eine Regel darf keine echte Seite verdecken (Cloudflare leitet sonst um, statt die Seite zu zeigen – Schleifengefahr)
    if (!src.endsWith('/*')) { const t = resolveTarget('index.html', src); ok(!t || !fs.existsSync(path.join(SITE_DIR, t.target)), `_redirects: ${src} verdeckt die echte Seite ${t && t.target}`); }
    else ok(!fs.existsSync(path.join(SITE_DIR, src.slice(1, -2))), `_redirects: ${src} verdeckt den echten Ordner ${src.slice(1, -2)}`);
    if (dst.includes(':splat') || /^https:/.test(dst)) continue;
    checkLink('index.html', dst, `_redirects ${src}`);
    // Keine Ketten/Schleifen: das Ziel darf selbst nicht wieder umgeleitet werden
    ok(!ruleFor(dst.split('#')[0]), `_redirects: Ziel ${dst} von ${src} wird selbst weitergeleitet (Kette/Schleife)`);
  }
}
// Inhaltliche Fakten zur Desktop-App, damit alte Fehlbeschreibungen nicht zurückkommen
const txt = (r) => docs.get(r).body.textContent;
ok(!/Schließt du das Fenster, läuft/.test(txt('help/settings.html') + txt('help/obs-overlay.html')), 'Hilfe behauptet, das X lasse die App weiterlaufen (closeToTray ist standardmäßig aus)');
ok(/beendet das X die App/.test(txt('help/settings.html')) && /beendet das X die App/.test(txt('help/obs-overlay.html')), 'Hilfe: Hinweis "X beendet die App" fehlt');
ok(['Beim Schließen in den Tray minimieren', 'Mit Windows starten', 'Im Hintergrund starten', 'Logs im Explorer zeigen', 'Port des lokalen Servers'].every(s => txt('help/settings.html').includes(s)), 'help/settings.html: Block DESKTOP-APP unvollständig');
// Seit Feature 12 gibt es den LIVE-Tab (Schalter "Auto-Tracking", Vorschläge). Das mGBA-Skript und der Bridge-Status
// LÄUFT / PORT BELEGT / NICHT DABEI stehen aber weiterhin im Block DESKTOP-APP der Einstellungen, nicht im LIVE-Tab.
ok(/Auto-Tracking/.test(txt('help/auto-tracking-mgba.html')) && /\bLIVE\b/.test(txt('help/auto-tracking-mgba.html')), 'mGBA-Artikel: Schalter "Auto-Tracking" im LIVE-Tab fehlt');
ok(!/Skript[^.]*im LIVE-Tab|LIVE-Tab[^.]*(LÄUFT|PORT BELEGT|NICHT DABEI)/.test(txt('help/auto-tracking-mgba.html') + txt('help/troubleshooting.html')), 'mGBA-Skript/Bridge-Status (LÄUFT/PORT BELEGT) falsch im LIVE-Tab verortet');
ok(/%APPDATA%\\Jonix Soullink Tracker\\mgba/.test(txt('help/auto-tracking-mgba.html')), 'mGBA-Artikel: Skript-Ordner in %APPDATA% fehlt');
ok(!/zweite Instanz des Trackers/.test(txt('help/troubleshooting.html')), 'troubleshooting: "zweite Instanz" als Port-Ursache (App hat Einzelinstanz-Sperre)');
ok(/Raumcode und Sprache einmal neu/.test(txt('help/troubleshooting.html')) && /OBS-Adresse ändert sich/.test(txt('help/troubleshooting.html')), 'troubleshooting: Folgen eines Portwechsels fehlen');
// Seit 2.0.0-beta.1 ist Auto-Update an (GitHub Releases): 8 s nach dem Start, dann alle 6 h, Installation beim Beenden.
// Kein Text darf mehr behaupten, die App suche nicht selbst nach Updates.
ok(/sucht selbst nach Updates/.test(txt('download.html')) && /alle 6 Stunden/.test(txt('download.html')) && /every 6 hours/.test(txt('download.html')) && !/prüft beim Start, ob es eine neue Version gibt/.test(txt('download.html')), 'download.html: Update-Verhalten (Auto-Update seit 2.0.0-beta.1) falsch');
['download.html', 'help/faq.html', 'help/settings.html', 'help/troubleshooting.html', 'help/privacy.html'].forEach(r =>
  ok(!/sucht (noch )?nicht selbst nach Updates|meldet sich noch nicht von selbst|does not look for updates|Automatische Updates sind noch nicht eingerichtet/.test(txt(r)), `${r}: behauptet noch, die App suche nicht selbst nach Updates`));
ok(/Updates: [^.]*fragt die App bei GitHub/.test(txt('help/privacy.html')) && /Updates: [^.]*asks GitHub/.test(txt('help/privacy.html')), 'help/privacy.html: Update-Abfrage bei GitHub fehlt (DE/EN)');
ok(!/fragt beim Start nach/.test(txt('help/privacy.html')) && !/meldet sich beim Start/.test(txt('help/faq.html')), 'Datenschutz/FAQ: falsches Update-Verhalten');
ok(docs.get('help/shortcuts.html').getElementById('aendern') && /Ändern/.test(txt('help/shortcuts.html')), 'help/shortcuts.html: Abschnitt "Kürzel ändern" fehlt');

// ---------- 8) Laufzeittest im jsdom ----------
// Ressourcen im Test: lokale Dateien von der Platte, externe (Fonts, Beacon) leer – kein Netzzugriff.
// config.js kann pro Test überschrieben werden (z. B. echter Download-Link, Video mit youtubeId).
// Seiten laufen unter einer erfundenen http-Origin (http://site.test/), weil file:-URLs in jsdom
// "opaque" sind und dort kein localStorage existiert. Alle Anfragen an site.test werden von der Platte bedient.
const TEST_ORIGIN = 'http://site.test/';
function bodyFor(url, override) {
  if (!url.startsWith(TEST_ORIGIN)) return '';
  let relp = decodeURIComponent(url.slice(TEST_ORIGIN.length).split('#')[0].split('?')[0]);
  if (relp === '' || relp.endsWith('/')) relp += 'index.html';
  const p = path.join(SITE_DIR, relp);
  if (!fs.existsSync(p)) return null;
  let src = fs.readFileSync(p, 'utf8');
  if (override && p.endsWith('config.js')) src += `\nObject.assign(window.JX_CONFIG, ${JSON.stringify(override)});`;
  return src;
}
const jsdomLib = loadJsdom();
function resourcesFor(override) {
  if (jsdomLib.requestInterceptor) { // jsdom ≥ 27
    return {
      interceptors: [jsdomLib.requestInterceptor((request) => {
        const body = bodyFor(request.url, override);
        if (body === null) return new Response('', { status: 404 });
        const type = request.url.includes('.css') ? 'text/css' : 'application/javascript';
        return new Response(body, { headers: { 'Content-Type': type } });
      })]
    };
  }
  // ältere jsdom-Versionen
  class Loader extends ResourceLoader {
    fetch(url, opts) {
      const body = bodyFor(url, override);
      return Promise.resolve(Buffer.from(body || ''));
    }
  }
  return new Loader();
}

async function run(relPath, { query = '', override = null, lang = 'de', storage = {} } = {}) {
  const file = path.join(SITE_DIR, relPath);
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.detail?.stack || e.message || e)));
  vc.on('error', (...a) => errors.push(a.map(String).join(' ')));
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
    url: TEST_ORIGIN + relPath + query,
    runScripts: 'dangerously', resources: resourcesFor(override), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      Object.defineProperty(w.navigator, 'language', { value: lang === 'de' ? 'de-DE' : 'en-US', configurable: true });
      Object.defineProperty(w.navigator, 'languages', { value: [lang === 'de' ? 'de-DE' : 'en-US'], configurable: true });
      w.HTMLElement.prototype.scrollIntoView = function () {};
    }
  });
  await new Promise(res => dom.window.addEventListener('load', res));
  await new Promise(res => setTimeout(res, 150));
  return { w: dom.window, d: dom.window.document, errors, close: () => dom.window.close() };
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
// Seite ohne Skripte, aber mit Stylesheet laden (so sieht sie aus, bevor/ohne dass JS läuft)
async function runNoJs(relPath) {
  const dom = new JSDOM(fs.readFileSync(path.join(SITE_DIR, relPath), 'utf8'), { url: TEST_ORIGIN + relPath, resources: resourcesFor(null), pretendToBeVisual: true });
  await new Promise(res => dom.window.addEventListener('load', res));
  return { w: dom.window, d: dom.window.document, close: () => dom.window.close() };
}

async function runtime() {
  // a) Platzhalter: kein toter Link (immer mit Platzhalter getestet, egal was gerade in config.js steht)
  let t = await run('index.html', { override: { downloadUrl: '<PLATZHALTER>' } });
  let btns = [...t.d.querySelectorAll('[data-download]')];
  ok(btns.length >= 2, 'index: Download-Knöpfe fehlen');
  ok(btns.every(b => !b.hasAttribute('href') && b.getAttribute('aria-disabled') === 'true'), 'index: Platzhalter-Download hat noch href / ist nicht deaktiviert');
  ok(btns.every(b => b.textContent.includes('Bald verfügbar')), 'index: Platzhalter zeigt nicht "Bald verfügbar"');
  ok(btns.every(b => !b.hasAttribute('role') && !b.hasAttribute('tabindex')), 'index: Platzhalter-Download ist fokussierbar oder hat role (Screenreader landen auf totem "Link")');
  ok(t.w.getComputedStyle(t.d.getElementById('overlayBanner')).display === 'none' && !t.d.documentElement.classList.contains('overlay-mode'), 'index: Overlay-Banner/-Modus ohne ?overlay=1 aktiv');
  ok(t.d.body.classList.contains('dl-pending'), 'index: body.dl-pending fehlt');
  ok(t.d.querySelector('[data-dl-meta]').textContent.includes('Version ' + CFG.version), 'index: Versionszeile fehlt');
  ok(t.d.documentElement.lang === 'de', 'index: Sprache nach navigator.language=de nicht de');
  // Deutscher Browser: obwohl das HTML statisch englisch ist, steht nach dem Laden alles auf Deutsch (auch Titel/Meta)
  ok(t.d.title === I18N.de['meta.index.title'] && t.d.querySelector('meta[name="description"]').content === I18N.de['meta.index.desc'], 'index (de): <title>/description nicht deutsch');
  ok(t.d.querySelector('#heroTitle').textContent.includes('mitspielt') && t.d.querySelector('[data-set-lang="de"]').getAttribute('aria-pressed') === 'true', 'index (de): H1 nicht deutsch oder DE-Knopf nicht gedrückt');
  ok(t.d.querySelector('[data-theme-toggle]').getAttribute('aria-label') === I18N.de['common.themeToKanto'], 'index (de): Theme-Knopf nicht deutsch');
  // Galerie: Platzhalter für jeden Screenshot + Trailer (Video erst nach Klick)
  ok(t.d.querySelectorAll('#shotGrid .shot.ph').length === (CFG.screenshots || []).filter(x => !x.src).length, 'index: Screenshot-Platzhalter fehlen');
  ok(!CFG.trailer || t.d.querySelector('#shotGrid .video-poster'), 'index: Trailer-Platzhalter fehlt');
  ok(!t.d.querySelector('#shotGrid iframe'), 'index: Trailer lädt ohne Klick');
  // Sprachwechsel
  click(t.w, t.d.querySelector('[data-set-lang="en"]'));
  ok(t.d.documentElement.lang === 'en', 'Sprachumschalter: lang nicht en');
  ok(t.d.querySelector('#heroTitle').textContent.includes('plays along'), 'Sprachumschalter: H1 nicht englisch');
  ok(t.d.title.includes('for Windows'), 'Sprachumschalter: <title> nicht englisch');
  ok(t.d.querySelector('meta[name="description"]').content.startsWith('Free desktop app'), 'Sprachumschalter: description nicht englisch');
  ok(t.w.localStorage.getItem('soullinkWebLang') === 'en', 'Sprachumschalter: localStorage nicht gesetzt');
  ok([...t.d.querySelectorAll('[data-download]')].every(b => b.textContent.includes('Coming soon')), 'Sprachumschalter: Download-Knopf nicht englisch');
  // und zurück auf Deutsch: alle getauschten Texte/Attribute wieder deutsch
  click(t.w, t.d.querySelector('[data-set-lang="de"]'));
  ok(t.d.documentElement.lang === 'de' && t.w.localStorage.getItem('soullinkWebLang') === 'de', 'Sprachumschalter: zurück auf DE klappt nicht');
  ok(t.d.title === I18N.de['meta.index.title'] && t.d.querySelector('#heroTitle').textContent.includes('mitspielt') && t.d.querySelector('meta[name="description"]').content === I18N.de['meta.index.desc'], 'Sprachumschalter: nach DE nicht wieder deutsch (Titel/H1/description)');
  ok([...t.d.querySelectorAll('[data-download]')].every(b => b.textContent.includes('Bald verfügbar')) && t.d.querySelector('#siteNav').getAttribute('aria-label') === I18N.de['nav.aria'], 'Sprachumschalter: nach DE Knopf/aria-label nicht deutsch');
  click(t.w, t.d.querySelector('[data-set-lang="en"]'));
  ok(t.d.documentElement.lang === 'en' && t.d.title === I18N.en['meta.index.title'], 'Sprachumschalter: zweites Mal EN klappt nicht');
  // Theme
  click(t.w, t.d.querySelector('[data-theme-toggle]'));
  ok(t.d.documentElement.getAttribute('data-theme') === 'kanto' && t.w.localStorage.getItem('soullinkWebTheme') === 'kanto', 'Theme-Umschalter: kanto nicht gesetzt');
  click(t.w, t.d.querySelector('[data-theme-toggle]'));
  ok(!t.d.documentElement.hasAttribute('data-theme'), 'Theme-Umschalter: zurück zu Nacht klappt nicht');
  // Menü mobil
  click(t.w, t.d.querySelector('.nav-toggle'));
  ok(t.d.getElementById('siteNav').classList.contains('open') && t.d.querySelector('.nav-toggle').getAttribute('aria-expanded') === 'true', 'Mobil-Menü öffnet nicht');
  ok(!t.d.getElementById('legacyNotice').classList.contains('show'), 'Alt-Link-Hinweis ohne Grund sichtbar');
  ok(!t.errors.length, 'index: JS-Fehler ' + t.errors.join(' | '));
  t.close();

  // b) Englischer Browser ohne gespeicherte Wahl => EN; gespeicherte Wahl gewinnt
  t = await run('index.html', { lang: 'en' });
  ok(t.d.documentElement.lang === 'en' && t.d.querySelector('#heroTitle').textContent.includes('plays along'), 'navigator.language=en startet nicht auf Englisch');
  ok(t.d.title === I18N.en['meta.index.title'] && t.d.querySelector('[data-set-lang="en"]').getAttribute('aria-pressed') === 'true', 'navigator.language=en: Titel nicht englisch oder EN-Knopf nicht gedrückt');
  ok(!t.errors.length, 'index (en): JS-Fehler ' + t.errors.join(' | '));
  t.close();
  t = await run('index.html', { lang: 'en', storage: { soullinkWebLang: 'de', soullinkWebTheme: 'kanto' } });
  ok(t.d.documentElement.lang === 'de' && t.d.documentElement.getAttribute('data-theme') === 'kanto', 'gespeicherte Sprache/Theme werden ignoriert');
  ok(t.d.title === I18N.de['meta.index.title'] && t.d.querySelector('#heroTitle').textContent.includes('mitspielt'), 'localStorage soullinkWebLang=de: Seite nicht deutsch');
  t.close();
  // Gespeichertes "de" auf einer Artikelseite: deutsche Blöcke sichtbar, englische versteckt (CSS + boot.js)
  t = await run('help/getting-started.html', { lang: 'en', storage: { soullinkWebLang: 'de' } });
  ok(t.d.documentElement.lang === 'de' && t.w.getComputedStyle(t.d.querySelector('h1 [data-lang="de"]')).display !== 'none' && t.w.getComputedStyle(t.d.querySelector('h1 [data-lang="en"]')).display === 'none', 'Artikel mit soullinkWebLang=de: deutscher Block nicht sichtbar');
  ok(t.d.title === I18N.de['meta.hErste.title'], 'Artikel mit soullinkWebLang=de: Titel nicht deutsch');
  t.close();
  t = await run('help/getting-started.html', { lang: 'en' });
  ok(t.d.documentElement.lang === 'en' && t.w.getComputedStyle(t.d.querySelector('h1 [data-lang="en"]')).display !== 'none' && t.w.getComputedStyle(t.d.querySelector('h1 [data-lang="de"]')).display === 'none', 'Artikel (en): englischer Block nicht sichtbar');
  t.close();

  // b2) Ohne JavaScript (und so lesen es Linkvorschauen/Suchmaschinen): Englisch, deutsche Blöcke versteckt
  for (const r of ['index.html', 'help/getting-started.html', 'legal.html', 'download.html']) {
    t = await runNoJs(r);
    const enEl = t.d.querySelector('main [data-lang="en"]'), deEl = t.d.querySelector('main [data-lang="de"]');
    ok(t.d.documentElement.lang === 'en', `${r} ohne JS: lang nicht en`);
    ok(!deEl || t.w.getComputedStyle(deEl).display === 'none', `${r} ohne JS: deutscher Block sichtbar`);
    ok(!enEl || t.w.getComputedStyle(enEl).display !== 'none', `${r} ohne JS: englischer Block versteckt`);
    const tk = t.d.querySelector('title').getAttribute('data-i18n');
    ok(t.d.title === I18N.en[tk] && t.d.querySelector('meta[property="og:title"]').content === I18N.en[tk], `${r} ohne JS: Titel/og:title nicht englisch`);
    t.close();
  }
  t = await runNoJs('index.html');
  ok(t.d.querySelector('#heroTitle').textContent.includes('plays along') && /Download for Windows/.test(t.d.querySelector('[data-download]').textContent), 'index ohne JS: H1/Download-Knopf nicht englisch');
  t.close();

  // c) Echter Download-Link
  t = await run('index.html', { override: { downloadUrl: 'https://example.com/Setup.exe', sizeMb: 85.3, releaseDate: '2026-10-01' } });
  btns = [...t.d.querySelectorAll('[data-download]')];
  ok(btns.every(b => b.getAttribute('href') === 'https://example.com/Setup.exe' && !b.hasAttribute('aria-disabled')), 'echter Download: href fehlt');
  ok(btns.every(b => !b.hasAttribute('role') && !b.hasAttribute('tabindex')), 'echter Download: role/tabindex übrig');
  ok(btns[0].textContent.includes('Für Windows herunterladen'), 'echter Download: Beschriftung falsch');
  ok(/85,3 MB/.test(t.d.querySelector('[data-dl-meta]').textContent) && /Oktober 2026/.test(t.d.querySelector('[data-dl-meta]').textContent), 'echter Download: Größe/Datum fehlen in der Meta-Zeile: ' + t.d.querySelector('[data-dl-meta]').textContent);
  ok(!t.d.body.classList.contains('dl-pending'), 'echter Download: dl-pending noch gesetzt');
  ok(!t.errors.length, 'index (echt): JS-Fehler ' + t.errors.join(' | '));
  t.close();
  // c2) Der Stand aus config.js selbst: echter Link => alle Knöpfe zeigen genau dorthin, nichts sagt "Bald verfügbar"
  if (CFG.downloadUrl !== '<PLATZHALTER>') {
    ok(CFG.downloadUrl.endsWith('/' + CFG.fileName), 'config.downloadUrl endet nicht auf config.fileName');
    for (const r of ['index.html', 'download.html']) {
      t = await run(r);
      btns = [...t.d.querySelectorAll('[data-download]')];
      ok(btns.length >= 1 && btns.every(b => b.getAttribute('href') === CFG.downloadUrl && !b.hasAttribute('aria-disabled') && !/Bald verfügbar/.test(b.textContent)), `${r}: Download-Knöpfe zeigen nicht auf config.downloadUrl`);
      ok(!t.d.body.classList.contains('dl-pending'), `${r}: dl-pending gesetzt, obwohl downloadUrl echt ist`);
      ok(t.d.querySelector('[data-dl-meta]').textContent.includes('Version ' + CFG.version), `${r}: Versionszeile ohne ${CFG.version}`);
      ok(!t.errors.length, `${r} (config): JS-Fehler ` + t.errors.join(' | '));
      t.close();
    }
  }

  // d) Alte Tracker-Links
  // Alte OBS-Quelle: transparent, Seite aus, nur das kleine Banner
  for (const q of ['?overlay=1&room=ABC123&layout=full', '?room=ABC123&element=team1']) {
    t = await run('index.html', { query: q });
    const cs = (el) => t.w.getComputedStyle(el);
    ok(t.d.documentElement.classList.contains('overlay-mode'), `Overlay-Modus (${q}): Klasse overlay-mode fehlt`);
    ok(cs(t.d.querySelector('.site-header')).display === 'none', `Overlay-Modus (${q}): Kopfzeile sichtbar`);
    ok(cs(t.d.getElementById('main')).display === 'none' && cs(t.d.querySelector('.site-footer')).display === 'none', `Overlay-Modus (${q}): Seite (Hero/main/Footer) sichtbar`);
    ok(cs(t.d.getElementById('overlayBanner')).display === 'block' && /OVERLAY-ADRESSE VERALTET/.test(t.d.getElementById('overlayBanner').textContent), `Overlay-Modus (${q}): Banner fehlt`);
    const bgc = cs(t.d.body).backgroundColor, bgi = cs(t.d.body).backgroundImage || '';
    ok(/transparent|rgba\(0, 0, 0, 0\)/.test(bgc) && !/gradient/.test(bgi), `Overlay-Modus (${q}): body-Hintergrund nicht transparent (${bgc} ${bgi})`);
    ok(!t.errors.length, `Overlay-Modus (${q}): JS-Fehler ${t.errors.join(' | ')}`);
    t.close();
  }
  t = await run('index.html', { query: '?overlay=1&room=ABC123', lang: 'en' });
  ok(/OVERLAY ADDRESS OUTDATED/.test(t.d.getElementById('overlayBanner').textContent), 'Overlay-Modus: Banner nicht englisch');
  t.close();
  t = await run('index.html', { query: '?room=ABC123' });
  ok(/alten Raum-Link/.test(t.d.getElementById('legacyNotice').textContent), 'Hinweis für alte Raum-Links fehlt');
  t.close();

  // e) Videos: erst nach Klick laden
  t = await run('videos.html');
  ok(t.d.querySelectorAll('#videoGrid .video').length === CFG.videos.length, 'videos: nicht alle Karten gerendert');
  ok(!t.d.querySelector('iframe'), 'videos: iframe ohne Klick');
  ok([...t.d.querySelectorAll('.video-poster')].every(b => b.disabled === !b.parentNode.getAttribute('data-video')), 'videos: Platzhalter-Videos sind klickbar (oder echte Videos gesperrt)');
  t.close();
  // youtubeId je Sprache: fehlt die englische Fassung, zeigt die EN-Seite "Video folgt" statt des deutschen Videos
  const perLangVideo = { override: { videos: [{ id: 'x', youtubeId: { de: 'dQw4w9WgXcQ', en: null }, duration: { de: '1:00', en: null }, title: { de: 'Test', en: 'Test' }, description: { de: 'Beschreibung', en: 'Description' }, help: 'help/faq.html' }] } };
  t = await run('videos.html', perLangVideo);
  ok(t.d.querySelector('.video-frame').getAttribute('data-video') === 'dQw4w9WgXcQ' && !t.d.querySelector('.video-poster').disabled, 'videos: deutsche youtubeId aus { de, en } nicht übernommen');
  t.close();
  t = await run('videos.html', { ...perLangVideo, lang: 'en' });
  ok(!t.d.querySelector('.video-frame').getAttribute('data-video') && t.d.querySelector('.video-poster').disabled, 'videos: EN ohne englische youtubeId zeigt das deutsche Video');
  t.close();
  // Hilfe-Artikel zeigen ihr Video oben (videos[].help), Abschnitts-Anker landen im Abschnitt, EN ohne ID = kein Video
  const artVideos = { override: { videos: [
    { id: 'a', youtubeId: { de: 'dQw4w9WgXcQ', en: null }, duration: '1:00', title: { de: 'A', en: 'A' }, description: { de: 'x', en: 'x' }, help: 'help/obs-overlay.html' },
    { id: 'b', youtubeId: 'aaaaaaaaaaa', duration: null, title: { de: 'B', en: 'B' }, description: { de: 'x', en: 'x' }, help: 'download.html#umstieg' } ] } };
  // Vorschaubild: echte Karten zeigen es (Pfad relativ zur Seite), ohne vorher YouTube zu laden
  t = await run('videos.html');
  const thumbsOk = [...t.d.querySelectorAll('#videoGrid .video-poster')].every(b => {
    const img = b.querySelector('.vp-thumb');
    return img && b.classList.contains('has-thumb') && /^img\/thumbs\/[a-z-]+-de\.webp$/.test(img.getAttribute('src'));
  });
  ok(thumbsOk, 'videos: Karten ohne Vorschaubild oder falscher Pfad');
  t.close();
  t = await run('help/obs-overlay.html');
  ok(/^\.\.\/img\/thumbs\/obs-de\.webp$/.test(t.d.querySelector('.article-video .vp-thumb')?.getAttribute('src') || ''), 'Hilfe-Artikel: Vorschaubild fehlt oder Pfad ohne ../');
  t.close();
  t = await run('help/obs-overlay.html', artVideos);
  const av = t.d.querySelectorAll('article .article-video');
  ok(av.length === 1 && av[0].querySelector('.video-frame').getAttribute('data-video') === 'dQw4w9WgXcQ' && av[0] === t.d.querySelector('article').firstElementChild, 'Hilfe-Artikel: Video nicht oben im Artikel');
  ok(!t.d.querySelector('iframe'), 'Hilfe-Artikel: iframe vor dem Klick geladen (Datenschutz!)');
  click(t.w, av[0].querySelector('.video-poster'));
  ok(t.d.querySelector('article iframe')?.src.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'Hilfe-Artikel: Klick lädt kein youtube-nocookie-iframe');
  t.close();
  t = await run('help/obs-overlay.html', { ...artVideos, lang: 'en' });
  ok(!t.d.querySelector('.article-video'), 'Hilfe-Artikel: EN ohne englische youtubeId zeigt trotzdem ein Video');
  t.close();
  t = await run('download.html', artVideos);
  ok(t.d.querySelectorAll('.article-video').length === 1 && t.d.querySelector('#umstieg .article-video'), 'download.html: Video mit #umstieg nicht im Abschnitt Umstieg');
  t.close();
  t = await run('videos.html', { override: { videos: [{ id: 'x', youtubeId: 'dQw4w9WgXcQ', duration: '3:33', title: { de: 'Test', en: 'Test' }, description: { de: 'Beschreibung', en: 'Description' }, help: 'help/faq.html' }] } });
  ok(!t.d.querySelector('iframe'), 'videos: iframe vor dem Klick geladen (Datenschutz!)');
  click(t.w, t.d.querySelector('.video-poster'));
  const ifr = t.d.querySelector('iframe');
  ok(ifr && ifr.src.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'videos: Klick lädt kein youtube-nocookie-iframe');
  ok(!t.errors.length, 'videos: JS-Fehler ' + t.errors.join(' | '));
  t.close();

  // f) Changelog
  t = await run('changelog.html');
  const rel0 = t.d.querySelector('#v' + String(CFG.changelog[0].version).replace(/[^\w]+/g, '-'));
  ok(rel0 && rel0.querySelectorAll('li').length === CFG.changelog[0].highlights.de.length, `changelog: Version ${CFG.changelog[0].version} fehlt oder Highlights unvollständig`);
  // Titel des neuesten Eintrags muss angezeigt werden; der Desktop-App-Eintrag (2.0.0-beta.1) bleibt in der Liste.
  ok((rel0?.textContent || '').includes(CFG.changelog[0].title.de), `changelog: Titel "${CFG.changelog[0].title.de}" fehlt`);
  const relApp = t.d.querySelector('#v2-0-0-beta-1');
  ok(/Die Desktop-App/.test(relApp?.textContent || ''), 'changelog: Eintrag "Die Desktop-App" (2.0.0-beta.1) fehlt');
  ok(!t.errors.length, 'changelog: JS-Fehler ' + t.errors.join(' | '));
  t.close();

  // g) Hilfe-Suche
  t = await run('help/index.html', { query: '?q=OBS' });
  const res = [...t.d.querySelectorAll('#searchResults a')];
  ok(res.length > 0 && res[0].getAttribute('href').startsWith('../help/obs-overlay.html'), 'Hilfe-Suche ?q=OBS zeigt keine passenden Treffer');
  ok(t.d.getElementById('helpCategories').hidden, 'Hilfe-Suche: Kategorien bei Treffern nicht ausgeblendet');
  const inp = t.d.getElementById('helpSearch');
  inp.value = 'SmartScreen'; inp.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  ok(t.d.querySelector('#searchResults a')?.getAttribute('href').includes('download.html#smartscreen'), 'Hilfe-Suche live: SmartScreen nicht gefunden');
  inp.value = 'Port'; inp.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  ok(t.d.querySelector('#searchResults a')?.getAttribute('href').includes('../help/troubleshooting.html#port-belegt'), 'Hilfe-Suche live: Port nicht gefunden');
  inp.value = ''; inp.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  ok(!t.d.getElementById('helpCategories').hidden && !t.d.querySelector('#searchResults a'), 'Hilfe-Suche: Leeren stellt Kategorien nicht wieder her');
  ok(!t.errors.length, 'help/index: JS-Fehler ' + t.errors.join(' | '));
  t.close();
  // Englischer Browser: englische Treffer, Links auf die neuen englischen Pfade, jedes Ziel existiert
  t = await run('help/index.html', { query: '?q=troubleshooting', lang: 'en' });
  const resEn = [...t.d.querySelectorAll('#searchResults a')];
  ok(resEn.length > 0 && resEn[0].getAttribute('href').startsWith('../help/troubleshooting.html') && /results?/.test(t.d.getElementById('searchStatus').textContent), 'Hilfe-Suche (en) ?q=troubleshooting: kein englischer Treffer auf help/troubleshooting.html');
  for (const q of ['settings', 'shortcuts', 'graveyard', 'privacy', 'getting started', 'badges', 'encounters']) {
    const hits = S.search(INDEX, q, 'en', 12);
    ok(hits.length > 0 && hits.every(x => /^(help\/[a-z0-9-]+\.html|download\.html|legal\.html)(#[\w-]+)?$/.test(x.url) && fs.existsSync(path.join(SITE_DIR, x.url.split('#')[0]))), `Suche (en) "${q}": keine Treffer oder Treffer auf alte/fehlende Pfade (${hits.slice(0, 3).map(x => x.url).join(', ')})`);
  }
  ok(INDEX.every(e => !/hilfe\/|rechtliches/.test(e.u)), 'Suchindex enthält noch alte deutsche Pfade');
  ok(!t.errors.length, 'help/index (en): JS-Fehler ' + t.errors.join(' | '));
  t.close();

  // h) Artikel: TOC, Feedback, FAQ-Anker, SmartScreen-Nachbau
  t = await run('help/troubleshooting.html');
  ok(t.d.querySelectorAll('#tocList a').length === t.d.querySelectorAll('.prose section[id]').length, 'Artikel: Inhaltsverzeichnis nicht aufgebaut');
  click(t.w, t.d.querySelector('[data-vote="yes"]'));
  ok(t.w.localStorage.getItem('soullinkWebHelpful_hTrouble') === 'yes' && !t.d.querySelector('.helpful .thanks').hidden, 'Feedback: nicht lokal gespeichert oder kein Dank');
  ok(!t.errors.length, 'troubleshooting: JS-Fehler ' + t.errors.join(' | '));
  t.close();
  t = await run('help/faq.html', { query: '#ports' });
  ok(t.d.getElementById('ports').open, 'FAQ: #ports öffnet die Antwort nicht');
  t.close();
  t = await run('download.html');
  const ss = t.d.querySelector('[data-lang="de"] .ss');
  click(t.w, ss.querySelector('.ss-more'));
  ok(ss.classList.contains('expanded'), 'SmartScreen-Nachbau: "Weitere Informationen" klappt nicht auf');
  click(t.w, ss.querySelector('.ss-btn.run'));
  ok(ss.classList.contains('ran'), 'SmartScreen-Nachbau: "Trotzdem ausführen" reagiert nicht');
  const tabs = t.d.querySelectorAll('[data-lang="de"] [data-inst] [role="tab"]');
  ok(tabs.length === 4 && /SPRACHE/.test(tabs[0].textContent) && t.d.querySelectorAll('[data-lang="en"] [data-inst] [role="tab"]').length === 4, 'Installer-Nachbau: Schritt "Sprache" fehlt (multiLanguageInstaller)');
  click(t.w, tabs[2]);
  ok(tabs[2].getAttribute('aria-selected') === 'true' && !t.d.getElementById('inst-de-p3').hidden, 'Installer-Nachbau: Tabs schalten nicht');
  ok([...t.d.querySelectorAll('[data-cfg="fileName"]')].every(e => e.textContent === CFG.fileName), 'download: Dateiname aus config.js nicht eingesetzt');
  ok([...t.d.querySelectorAll('[data-sha]')].every(b => b.hidden === !CFG.sha256), 'download: Prüfsummen-Block passt nicht zu config.sha256 (sichtbar ohne Wert oder versteckt mit Wert)');
  if (CFG.sha256) ok(/^[0-9A-F]{64}$/.test(CFG.sha256) && [...t.d.querySelectorAll('[data-sha-value]')].every(c => c.textContent === CFG.sha256), 'download: sha256 nicht als 64 Großbuchstaben-Hex eingesetzt');
  ok(CFG.sizeMb === null || (typeof CFG.sizeMb === 'number' && CFG.sizeMb > 10 && CFG.sizeMb < 1000), 'config.sizeMb muss null oder eine Zahl in MB sein');
  ok(!t.errors.length, 'download: JS-Fehler ' + t.errors.join(' | '));
  t.close();

  // i) Jede Seite lädt ohne JS-Fehler (DE und EN)
  for (const r of docs.keys()) for (const lang of ['de', 'en']) {
    const x = await run(r, { lang });
    ok(!x.errors.length, `${r} (${lang}): JS-Fehler ${x.errors.join(' | ')}`);
    // nach dem Anwenden der Übersetzung darf kein Schlüsselname als Text stehen bleiben
    const leftover = [...x.d.querySelectorAll('[data-i18n]')].filter(e => /^[a-z0-9]+\.[\w.]+$/i.test(e.textContent.trim()) && e.textContent.trim() === e.getAttribute('data-i18n'));
    ok(!leftover.length, `${r} (${lang}): unübersetzte Schlüssel ${leftover.map(e => e.getAttribute('data-i18n')).join(', ')}`);
    // Browsersprache entscheidet (de → Deutsch, alles andere Englisch); Titel und description folgen der Sprache
    const tk = x.d.querySelector('title').getAttribute('data-i18n');
    ok(x.d.documentElement.lang === lang && x.d.title === I18N[lang][tk] && x.d.querySelector('meta[name="description"]').content === I18N[lang][tk.replace(/\.title$/, '.desc')], `${r} (${lang}): Sprache, <title> oder description passen nicht zur Browsersprache`);
    x.close();
  }
}

await runtime();

// ---------- Ergebnis ----------
warns.forEach(w => console.log('WARN  ' + w));
if (fails.length) {
  fails.forEach(f => console.log('FAIL  ' + f));
  console.log(`\ncheck-site: ${fails.length} Fehler, ${passes} Prüfungen ok (${pages.length} Seiten)`);
  process.exit(1);
}
console.log(`check-site: OK – ${passes} Prüfungen bestanden (${pages.length} Seiten, ${linkCount} Links, ${deKeys.length} i18n-Schlüssel, ${INDEX.length} Suchindex-Einträge)`);
process.exit(0);
