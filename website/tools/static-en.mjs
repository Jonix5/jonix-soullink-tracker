// Setzt den statischen Text aller Seiten auf Englisch (die Website ist englisch-first, Deutsch kommt per JS dazu).
// Aufruf (nach jeder Änderung an englischen Texten in i18n.js oder an Titeln/Beschreibungen):
//   SOULLINK_HARNESS="<Repo>/tools" node website/tools/static-en.mjs
// Warum? Ohne JavaScript, vor dem ersten Skript und in Linkvorschauen (Discord, Reddit, Suchmaschinen lesen nur das
// statische HTML) soll Englisch stehen. assets/site.js tauscht beim Laden für deutsche Browser alles auf Deutsch.
// Was die Datei anfasst (idempotent, nur die betroffenen Stellen, der Rest des HTML bleibt Byte für Byte gleich):
//   <html lang="en">, Inhalte von data-i18n / data-i18n-html, Attribute aus data-i18n-attr, og:/twitter:-Titel und
//   -Beschreibung (aus meta.<seite>.title/desc), og:locale en_US + de_DE, og:image:alt, Theme-Knopf, Sprachknöpfe
//   (EN gedrückt), Download-Knopf-Beschriftung und App-Bilder außerhalb deutscher Blöcke (-de- → -en-).
// tools/check-site.mjs prüft genau diese Punkte – schlägt dort "statisch nicht englisch" fehl, dieses Skript laufen lassen.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { SITE_DIR, loadJsdom, loadI18n } from './build-search-index.mjs';

export const OG_IMAGE_ALT = 'Jonix Soullink Tracker – desktop app for Windows';
const SHOT_DE = /-de(-(?:night|kanto))?-(800|1600)\.webp/g;

export function sitePages(dir = SITE_DIR) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'tools' || e.name === 'node_modules' ? [] : sitePages(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

export function loadConfig(siteDir = SITE_DIR) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(siteDir, 'config.js'), 'utf8'), ctx);
  return ctx.window.JX_CONFIG;
}

// Platzhalter wie in site.js; statisch ist nur {version} sinnvoll (Größe/Datum formatiert erst die Laufzeit)
export const staticText = (str, cfg) => String(str).replace(/\{version\}/g, cfg.version || '');
// & nur escapen, wo es eine Entity beginnen könnte – so bleibt der Stil der Dateien ("Links & graveyard")
const escText = (s) => String(s).replace(/&(?=[#a-zA-Z])/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => escText(s).replace(/"/g, '&quot;');

// Welche englischen Werte statisch stehen müssen: [{ el, kind: 'text'|'html'|'attr', name?, value }]
export function expectedStatic(d, I18N, cfg) {
  const en = I18N.en, out = [];
  const val = (k) => { if (!(k in en)) throw new Error('i18n: EN-Schlüssel fehlt: ' + k); return staticText(en[k], cfg); };
  out.push({ el: d.documentElement, kind: 'attr', name: 'lang', value: 'en' });
  d.querySelectorAll('[data-i18n]').forEach(el => out.push({ el, kind: 'text', value: val(el.getAttribute('data-i18n')) }));
  d.querySelectorAll('[data-i18n-html]').forEach(el => out.push({ el, kind: 'html', value: val(el.getAttribute('data-i18n-html')) }));
  d.querySelectorAll('[data-i18n-attr]').forEach(el => el.getAttribute('data-i18n-attr').split(';').forEach(pair => {
    const p = pair.split(':'); if (p.length < 2) return;
    out.push({ el, kind: 'attr', name: p[0].trim(), value: val(p.slice(1).join(':').trim()) });
  }));
  // Linkvorschau: og:/twitter: werden nie per JS getauscht, also immer Englisch aus meta.<seite>.title/desc
  const tk = d.querySelector('title')?.getAttribute('data-i18n') || '';
  const dk = tk.replace(/\.title$/, '.desc');
  const meta = (sel, value) => { const m = d.querySelector(sel); if (m) out.push({ el: m, kind: 'attr', name: 'content', value }); };
  if (tk in en) { meta('meta[property="og:title"]', val(tk)); meta('meta[name="twitter:title"]', val(tk)); }
  if (dk in en) { meta('meta[property="og:description"]', val(dk)); meta('meta[name="twitter:description"]', val(dk)); }
  meta('meta[property="og:locale"]', 'en_US');
  meta('meta[property="og:locale:alternate"]', 'de_DE');
  meta('meta[property="og:image:alt"]', OG_IMAGE_ALT);
  d.querySelectorAll('[data-theme-toggle]').forEach(el => ['aria-label', 'title'].forEach(name => out.push({ el, kind: 'attr', name, value: val('common.themeToKanto') })));
  d.querySelectorAll('[data-set-lang]').forEach(el => out.push({ el, kind: 'attr', name: 'aria-pressed', value: String(el.getAttribute('data-set-lang') === 'en') }));
  d.querySelectorAll('[data-download] [data-dl-label]').forEach(el => out.push({ el, kind: 'text', value: val(el.closest('[data-download]').getAttribute('data-download') === 'short' ? 'common.downloadShort' : 'common.download') }));
  // App-Bilder außerhalb von data-lang="de": englische Variante (site.js wählt zur Laufzeit Sprache/Theme selbst)
  d.querySelectorAll('img[data-shot]').forEach(img => {
    if (img.closest('[data-lang="de"]')) return;
    for (const name of ['src', 'srcset']) if (img.hasAttribute(name)) out.push({ el: img, kind: 'attr', name, value: img.getAttribute(name).replace(SHOT_DE, '-en$1-$2.webp') });
    const a = img.closest('a[data-lightbox]');
    if (a && a.hasAttribute('href')) out.push({ el: a, kind: 'attr', name: 'href', value: a.getAttribute('href').replace(SHOT_DE, '-en$1-$2.webp') });
  });
  return out;
}

// Ist-Wert eines erwarteten Eintrags (für check-site) – HTML-Werte werden über ein Template normalisiert
export function actualStatic(item) {
  const { el, kind, name } = item;
  if (kind === 'attr') return el.getAttribute(name);
  if (kind === 'text') return el.textContent;
  return el.innerHTML;
}
export function normHtml(d, html) { const t = d.createElement('template'); t.innerHTML = html; return t.innerHTML; }

export function applyStatic(src, I18N, cfg) {
  const { JSDOM } = loadJsdom();
  const dom = new JSDOM(src, { includeNodeLocations: true });
  const d = dom.window.document;
  const edits = [];
  for (const it of expectedStatic(d, I18N, cfg)) {
    const loc = dom.nodeLocation(it.el);
    if (!loc) throw new Error('keine Quellposition für <' + it.el.tagName.toLowerCase() + '>');
    if (it.kind === 'attr') {
      const a = loc.attrs && loc.attrs[it.name];
      if (!a) throw new Error(`Attribut ${it.name} fehlt an <${it.el.tagName.toLowerCase()}> (${it.value})`);
      edits.push({ start: a.startOffset, end: a.endOffset, text: `${it.name}="${escAttr(it.value)}"` });
    } else {
      if (!loc.startTag || !loc.endTag) throw new Error('Start-/End-Tag fehlt an <' + it.el.tagName.toLowerCase() + '>');
      edits.push({ start: loc.startTag.endOffset, end: loc.endTag.startOffset, text: it.kind === 'text' ? escText(it.value) : it.value });
    }
  }
  edits.sort((a, b) => b.start - a.start);
  for (let i = 1; i < edits.length; i++) if (edits[i].end > edits[i - 1].start) throw new Error('überlappende Stellen (data-i18n in data-i18n-html?) bei Offset ' + edits[i].start);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  dom.window.close();
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const I18N = loadI18n(), cfg = loadConfig();
  let changed = 0;
  for (const f of sitePages().sort()) {
    const src = fs.readFileSync(f, 'utf8');
    const out = applyStatic(src, I18N, cfg);
    if (out !== src) { fs.writeFileSync(f, out); changed++; console.log('  ' + path.relative(SITE_DIR, f).split(path.sep).join('/')); }
  }
  console.log(`static-en: ${changed} Seite(n) aktualisiert`);
}
