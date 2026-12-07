// UI-Fundament (Phase 0): pxIcon()-API, monNameHtml(), lokale Schriften, Theme-Standard + Migration (auch im Overlay).
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/ui-foundation.mjs soullink-tracker.html
import fs from 'node:fs';
import path from 'node:path';
import { makeDom, ROOM } from './cockpit-extras.mjs';
let failed = 0, passed = 0;
function ok(cond, label, extra) { if (cond) { passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const file = process.argv[2] || 'soullink-tracker.html';
const html = fs.readFileSync(file, 'utf8');
const repo = path.dirname(path.resolve(file));

try {
  console.log('[1] Schriften lokal');
  ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'kein Google-Fonts-Request mehr');
  const urls = [...html.matchAll(/@font-face\{[^}]*url\(([^)]+)\)/g)].map(m => m[1]);
  ok(urls.length >= 5, '@font-face-Regeln vorhanden', urls.length);
  const missing = urls.filter(u => !fs.existsSync(path.join(repo, u)));
  ok(!missing.length, 'alle Schriftdateien liegen im Repo', missing);
  ok(urls.every(u => u.startsWith('overlay-assets/fonts/')), 'Schriften unter overlay-assets/fonts/ (Desktop-Stage + Server-Whitelist)');
  for (const f of ['press-start-2p', 'vt323', 'pixelify-sans', 'barlow-condensed', 'inter', 'silkscreen'])
    ok(fs.existsSync(path.join(repo, 'overlay-assets/fonts/OFL-' + f + '.txt')), 'Lizenz OFL-' + f + '.txt');

  console.log('[2] Theme: Standard "night" für Geräte ohne gespeichertes Theme');
  let S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
  ok(S.doc.documentElement.getAttribute('data-theme') === 'night', 'data-theme=night', S.doc.documentElement.getAttribute('data-theme'));
  ok(S.window.localStorage.getItem('soullinkTrackerTheme') === null, 'nichts gespeichert (Standard bleibt Standard)');
  ok(S.G('currentTheme()') === 'night', 'currentTheme() = night');

  console.log('[3] pxIcon-API');
  const G = S.G;
  const names16 = G('pxIconNames(16)'), names12 = G('pxIconNames(12)');
  ok(names16.length === 71 && names12.length === 16, '71 Icons 16x16 + 16 Icons 12x12', [names16.length, names12.length]);
  for (const n of ['skull', 'star', 'check', 'close', 'chev-down', 'pokeball', 'globe', 'live', 'trash', 'male', 'female', 'discord'])
    ok(names16.includes(n), 'Icon ' + n);
  const s16 = G("pxIcon('skull')");
  ok(/^<svg class="px-ic px-ic-skull" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges" focusable="false" aria-hidden="true"><path fill="currentColor" d="M/.test(s16), 'Standard: 16 px, crisp, currentColor, aria-hidden', s16.slice(0, 200));
  ok(/viewBox="0 0 12 12"/.test(G("pxIcon('skull',{size:12})")), 'size 12 nimmt die 12er-Variante');
  ok(/width="24".*viewBox="0 0 12 12"/.test(G("pxIcon('star',{size:24})")), 'size 24 = 12er-Raster x2');
  ok(/width="32".*viewBox="0 0 16 16"/.test(G("pxIcon('star',{size:32})")), 'size 32 = 16er-Raster x2');
  ok(/width="12".*viewBox="0 0 16 16"/.test(G("pxIcon('globe',{size:12})")), 'ohne 12er-Variante: 16er-Raster skaliert');
  const lab = G(`pxIcon('trash',{label:'Löschen "x" <b>', cls:'ui-danger', title:'Tip & Trick'})`);
  ok(/role="img" aria-label="Löschen &quot;x&quot; &lt;b&gt;"/.test(lab) && !/aria-hidden/.test(lab), 'label => role=img + escaptes aria-label', lab.slice(0, 220));
  ok(/class="px-ic px-ic-trash ui-danger"/.test(lab) && /<title>Tip &amp; Trick<\/title>/.test(lab), 'cls + title (escaped)');
  ok(G("pxIcon('gibtsnicht')") === '' && G("pxIconEl('gibtsnicht')") === null, 'unbekanntes Icon => leer');
  const el = G("pxIconEl('check',{size:12})");
  ok(el && el.tagName.toLowerCase() === 'svg' && el.getAttribute('viewBox') === '0 0 12 12', 'pxIconEl liefert SVGElement');
  const mask = G("pxIconMaskCss('chev-down',12)");
  ok(/^url\("data:image\/svg\+xml,%3Csvg/.test(mask) && !/[<>"#\s]/.test(mask.slice(5, -2)), 'pxIconMaskCss: kodierte Data-URI', mask.slice(0, 80));
  ok(G("pxIconMaskCss('nix')") === 'none', 'pxIconMaskCss unbekannt => none');
  // Jedes Pfad-Rechteck liegt im Raster (keine halben Pixel, nichts außerhalb)
  const bad = G(`(function(){ const out=[]; for(const [tab,n] of [[PX_ICONS_16,16],[PX_ICONS_12,12]]) for(const k in tab){ for(const m of tab[k].matchAll(/M(\\d+) (\\d+)h(\\d+)v1h-\\3z/g)){ const x=+m[1],y=+m[2],w=+m[3]; if(x<0||y<0||x+w>n||y>=n) out.push(k); } if(!/^(M\\d+ \\d+h\\d+v1h-\\d+z)+$/.test(tab[k])) out.push(k+'(Form)'); } return out; })()`);
  ok(!bad.length, 'alle Icons: ganzzahlige Pixel-Rechtecke innerhalb des Rasters', bad);

  console.log('[4] monNameHtml');
  const mn = G(`monNameHtml('Nidoran\\u2640 <x>')`);
  ok(/^Nidoran<svg class="px-ic px-ic-female px-ic-gender" width="12"/.test(mn) && /aria-label="weiblich"/.test(mn) && /&lt;x&gt;$/.test(mn), '♀ => Icon, Rest escaped', mn.slice(0, 160));
  ok(/px-ic-male/.test(G(`monNameHtml('Nidoran\\u2642')`)) && G(`monNameHtml('Pikachu')`) === 'Pikachu' && G('monNameHtml(null)') === '', '♂, normale Namen, null');

  console.log('[5] Theme-Umschaltung');
  G("applyTheme('kanto')");
  ok(S.doc.documentElement.getAttribute('data-theme') === 'kanto' && S.window.localStorage.getItem('soullinkTrackerTheme') === 'kanto', 'kanto wird gesetzt und gespeichert');
  G("applyTheme('twilight')");
  ok(S.doc.documentElement.getAttribute('data-theme') === 'night', 'applyTheme(twilight) => night');
  G("applyTheme('night')");
  const grid = S.doc.getElementById('themeGrid');
  if (grid) { G('renderThemeGrid()'); ok(grid.querySelectorAll('.theme-swatch').length === 6 && grid.querySelector('.theme-swatch.checked .px-ic-check'), 'Theme-Kacheln: 6, aktive mit Häkchen-Icon'); }
  S.window.close();

  console.log('[6] Migration gespeicherter Themen');
  for (const [stored, want, persisted] of [['kanto', 'kanto', 'kanto'], ['twilight', 'night', 'night'], ['ember', 'ember', 'ember'], ['quatsch', 'night', 'night']]) {
    const T = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1', soullinkTrackerTheme: stored } });
    ok(T.doc.documentElement.getAttribute('data-theme') === want && T.window.localStorage.getItem('soullinkTrackerTheme') === persisted,
      'gespeichert "' + stored + '" => ' + want + ' (gespeichert: ' + persisted + ')', [T.doc.documentElement.getAttribute('data-theme'), T.window.localStorage.getItem('soullinkTrackerTheme')]);
    T.window.close();
  }

  console.log('[7] Overlay: theme= aus der URL, alte URLs laufen weiter');
  for (const [q, want] of [['', 'kanto'], ['&theme=twilight', 'night'], ['&theme=night', 'night'], ['&theme=aqua', 'aqua']]) {
    const O = await makeDom({ TESTROOM: ROOM() }, { query: '?overlay=1&room=TESTROOM' + q, ls: { soullinkTrackerTheme: 'ember' } });
    ok(O.doc.documentElement.getAttribute('data-theme') === want, 'Overlay ' + (q || '(ohne theme)') + ' => ' + want, O.doc.documentElement.getAttribute('data-theme'));
    if (!q) ok(typeof O.G('pxIcon') === 'function' && O.G("pxIcon('skull')").startsWith('<svg'), 'pxIcon im Overlay-Modus verfügbar');
    O.window.close();
  }

  console.log('[8] Schrift-Stil Pixel | Klar (Einstellungen > Aussehen, pro Gerät)');
  {
    const P = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
    const seg = P.doc.getElementById('uiFontSeg');
    ok(seg && seg.closest('#panel-settings') && seg.closest('.ui-set-sec, div') && P.doc.getElementById('themeGrid').parentNode.contains(seg), 'Segment "Schrift" steht im Abschnitt Aussehen');
    ok(!P.doc.body.classList.contains('font-clear') && seg.querySelector('[data-font="pixel"]').getAttribute('aria-pressed') === 'true', 'Standard: Pixel (keine Body-Klasse, Pixel gedrückt)');
    seg.querySelector('[data-font="clear"]').click();
    ok(P.doc.body.classList.contains('font-clear') && P.window.localStorage.getItem('soullinkFontStyle') === 'clear' && seg.querySelector('[data-font="clear"]').getAttribute('aria-pressed') === 'true', 'Klick "Klar": Body-Klasse font-clear + gespeichert + aria-pressed');
    seg.querySelector('[data-font="pixel"]').click();
    ok(!P.doc.body.classList.contains('font-clear') && P.window.localStorage.getItem('soullinkFontStyle') === null, 'zurück auf Pixel: Klasse weg, Schlüssel entfernt');
    ok(/body\.font-clear\{[^}]*--f-display:'Klar Display'[^}]*--f-num:'Klar Num'[^}]*--pixel:var\(--f-display\)[^}]*--mono:var\(--f-num\)/.test(html), 'CSS: font-clear stellt --f-display/--f-num und die Aliase --pixel/--mono um');
    ok(/font-family:'Klar Display';[^}]*size-adjust:\d+%/.test(html) && /font-family:'Klar Num';[^}]*size-adjust:\d+%/.test(html), 'Klar-Schriften mit size-adjust (gleiche font-size-Werte, keine Layout-Sprünge)');
    P.doc.getElementById('uiFontSeg').querySelector('[data-font="clear"]').click();
    P.window.close();
    const Q = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1', soullinkFontStyle: 'clear' } });
    ok(Q.doc.body.classList.contains('font-clear'), 'gespeichertes "clear" gilt nach dem Neuladen');
    Q.window.close();
    const O = await makeDom({ TESTROOM: ROOM() }, { query: '?overlay=1&room=TESTROOM', ls: { soullinkFontStyle: 'clear' } });
    ok(!O.doc.body.classList.contains('font-clear'), 'Overlay ignoriert den App-Schrift-Stil');
    O.window.close();
    ok(/\.ui-nav-item:hover kbd, \.ui-nav-item:focus-visible kbd\{ display:inline-block; \}/.test(html) && /\.ui-nav-item kbd\{ display:none;/.test(html), 'Seitenleiste: Tasten-Hinweis nur bei Hover/Fokus (nicht mit Zählern verwechselbar)');
    ok(!/font-size:[4-7]px/.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'keine Schrift unter 8 px (Pixel-Labels)');
    ok(/html\{ font-variant-ligatures:none; \}/.test(html), 'Ligaturen global aus (kein "fi")');
  }
} catch (e) {
  failed++; console.log('  FAIL Ausnahme: ' + (e.stack || e));
}
console.log('\n' + (failed ? 'FEHLER' : 'OK') + ': ' + passed + ' ok, ' + failed + ' fehlgeschlagen');
process.exit(failed ? 1 : 0);
