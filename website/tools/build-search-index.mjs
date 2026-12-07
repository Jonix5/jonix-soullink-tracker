// Erzeugt website/help/search-index.js aus den Hilfe-Artikeln, der Installationsanleitung und Rechtlichem.
// Aufruf (nach jeder Textänderung in einem Artikel):
//   SOULLINK_HARNESS="<Repo>/tools" node website/tools/build-search-index.mjs
// Warum ein generierter Index statt Laufzeit-fetch? Die Suche soll auch per file:// und ohne Netz funktionieren,
// und check-site.mjs kann prüfen, dass der Index zum Inhalt passt (veralteter Index = Testfehler).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SITE_DIR = path.resolve(here, '..');

export function loadJsdom() {
  const candidates = [process.env.SOULLINK_HARNESS, path.resolve(SITE_DIR, '..', 'tools')].filter(Boolean);
  for (const c of candidates) {
    try { return createRequire(path.join(c, '/'))('jsdom'); } catch (e) { /* nächster Kandidat */ }
  }
  throw new Error('jsdom nicht gefunden – SOULLINK_HARNESS auf den tools/-Ordner mit node_modules setzen');
}

// i18n.js in einer Sandbox laden (für Seiten, die data-i18n statt data-lang nutzen)
export function loadI18n(siteDir = SITE_DIR) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(siteDir, 'i18n.js'), 'utf8'), ctx);
  return ctx.window.JX_I18N;
}

// Welche Seiten durchsucht werden: alle Hilfe-Artikel + Download/Installation + Rechtliches
export function indexedPages(siteDir = SITE_DIR) {
  const help = fs.readdirSync(path.join(siteDir, 'help')).filter(f => f.endsWith('.html') && f !== 'index.html').sort().map(f => 'help/' + f);
  return ['download.html', ...help, 'legal.html'];
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Text eines Elements in einer Sprache: fremdsprachige Blöcke entfernen, i18n-Schlüssel auflösen
function textFor(el, lang, I18N) {
  const c = el.cloneNode(true);
  c.querySelectorAll('script,style,svg,.toc').forEach(n => n.remove());
  c.querySelectorAll('[data-lang]').forEach(n => { if (n.getAttribute('data-lang') !== lang) n.remove(); });
  c.querySelectorAll('[data-i18n]').forEach(n => { const v = I18N[lang][n.getAttribute('data-i18n')]; if (v != null) n.textContent = v; });
  c.querySelectorAll('[data-i18n-html]').forEach(n => { const v = I18N[lang][n.getAttribute('data-i18n-html')]; if (v != null) n.innerHTML = v; });
  // Blockelemente mit Leerzeichen trennen, damit Wörter nicht zusammenkleben
  c.querySelectorAll('p,li,h1,h2,h3,h4,td,th,dt,dd,summary,div,figcaption,br').forEach(n => n.append(' '));
  return clean(c.textContent);
}

export function buildIndex(siteDir = SITE_DIR) {
  const { JSDOM } = loadJsdom();
  const I18N = loadI18n(siteDir);
  const entries = [];
  for (const rel of indexedPages(siteDir)) {
    const dom = new JSDOM(fs.readFileSync(path.join(siteDir, rel), 'utf8'));
    const d = dom.window.document;
    const h1 = d.querySelector('h1');
    const lead = d.querySelector('.page-hero .lead');
    const title = { de: textFor(h1, 'de', I18N), en: textFor(h1, 'en', I18N) };
    entries.push({ u: rel, s: '', t: title, h: title, x: { de: lead ? textFor(lead, 'de', I18N) : '', en: lead ? textFor(lead, 'en', I18N) : '' }, k: '' });
    d.querySelectorAll('.prose section[id]').forEach(sec => {
      const h2 = sec.querySelector('h2');
      if (!h2) return;
      // FAQ-Fragen bekommen eigene Einträge, damit die Suche direkt auf die Antwort springt
      const faqs = [...sec.querySelectorAll('details.faq[id]')];
      if (faqs.length) {
        faqs.forEach(dt => {
          const sum = dt.querySelector('summary');
          const body = dt.querySelector('.faq-body');
          entries.push({ u: rel, s: dt.id, t: title, h: { de: textFor(sum, 'de', I18N), en: textFor(sum, 'en', I18N) }, x: { de: textFor(body, 'de', I18N), en: textFor(body, 'en', I18N) }, k: clean(dt.getAttribute('data-keywords')) });
        });
        return;
      }
      const body = sec.cloneNode(true);
      body.querySelector('h2').remove();
      entries.push({
        u: rel, s: sec.id, t: title,
        h: { de: textFor(h2, 'de', I18N), en: textFor(h2, 'en', I18N) },
        x: { de: textFor(body, 'de', I18N), en: textFor(body, 'en', I18N) },
        k: clean(sec.getAttribute('data-keywords'))
      });
    });
  }
  return entries;
}

export function renderIndexFile(entries) {
  return `/* AUTOMATISCH ERZEUGT von website/tools/build-search-index.mjs – nicht von Hand bearbeiten.
   Neu erzeugen nach Textänderungen in help/*.html, download.html oder legal.html:
   SOULLINK_HARNESS="<Repo>/tools" node website/tools/build-search-index.mjs */
window.JX_SEARCH_INDEX = ${JSON.stringify(entries, null, 1)};
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const entries = buildIndex();
  const out = path.join(SITE_DIR, 'help', 'search-index.js');
  fs.writeFileSync(out, renderIndexFile(entries));
  console.log(`search-index.js: ${entries.length} Einträge aus ${indexedPages().length} Seiten`);
}
