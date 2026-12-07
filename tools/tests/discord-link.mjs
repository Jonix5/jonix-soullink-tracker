// Discord-Einladung im Tracker (2.0.0-beta.3): kompakter Eintrag in der Seitenleiste (Link, KEIN Tab) und
// Hinweis + Knopf im Panel "Bug melden". Seit 2.0.0-beta.4 zusätzlich "Noch keinen Partner?" im Startmenü und
// im Schritt "Partner einladen" der Ersten Schritte (der baut seinen Link aus #uiNavDiscord).
// Beide öffnen https://discord.gg/… extern – genau wie Buy me a coffee:
// <a target="_blank" rel="noopener">, in der Desktop-App fängt main.js (setWindowOpenHandler) das ab und gibt die
// URL an shell.openExternal (Standardbrowser). Der gepackte Selbsttest (desktop/lib/selftest.js) klickt den Link echt.
// Prüft: URL an beiden Stellen, target/rel wie beim Kaffee-Link, i18n-Schlüssel de+en, Pixel-Icon, Sprachwechsel,
// Desktop-Weiterleitung (main.js ohne Domain-Sperrliste) und dass kein Emoji/Symbol im Spiel ist.
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/discord-link.mjs soullink-tracker.html
import fs from 'node:fs';
import path from 'node:path';
import { makeDom, ROOM } from './cockpit-extras.mjs';
let failed = 0, passed = 0;
function ok(cond, label, extra) { if (cond) { passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const file = process.argv[2] || 'soullink-tracker.html';
const html = fs.readFileSync(file, 'utf8');
const repo = path.dirname(path.resolve(file));
const INVITE = 'https://discord.gg/UNgnDh2gf7';
const KEYS = ['uiDiscordJoin', 'uiDiscordTitle', 'bugReportDiscordHint', 'bugReportDiscordBtn', 'startPartnerHint', 'startPartnerBtn', 'obStep3Discord'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

try {
  console.log('[1] Statisches HTML');
  ok(html.split(INVITE).length - 1 === 3, 'Einladungslink steht genau 3x im HTML (Seitenleiste + Bug melden + Startmenü)', html.split(INVITE).length - 1);
  ok(!/discord\.gg\/(?!UNgnDh2gf7\b)\w+/.test(html), 'kein anderer (alter/widerrufener) discord.gg-Link');

  const S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
  const { doc, G, window } = S;
  const nav = doc.getElementById('uiNavDiscord');
  const bug = doc.getElementById('bugReportDiscordBtn');
  const bmc = doc.getElementById('bmcWrap');
  const start = doc.getElementById('startPartnerLink');

  console.log('[2] Seitenleiste: Eintrag "Discord beitreten"');
  ok(nav && nav.tagName === 'A' && nav.closest('#uiNav'), '#uiNavDiscord ist ein Link in der Seitenleiste');
  ok(nav && nav.getAttribute('href') === INVITE, 'href = Einladungslink', nav && nav.getAttribute('href'));
  ok(nav && !nav.closest('#uiNavList') && !nav.hasAttribute('data-tab') && !nav.closest('.tabs') && !doc.querySelector('.tab[data-tab*="discord"]'), 'kein Tab (steht außerhalb der Tab-Liste, kein data-tab)');
  const foot = doc.querySelector('#uiNav .ui-nav-foot');
  ok(nav && foot && nav.nextElementSibling === foot, 'steht unten, direkt über der Fußzeile (Kürzel / Kaffee)');
  ok(nav && nav.querySelector('svg.px-ic-discord') && !nav.querySelector('[data-px]'), 'Pixel-Icon "discord" gerendert');

  console.log('[3] Bug melden: Hinweis + Knopf');
  const panel = doc.getElementById('panel-bugreport');
  ok(bug && bug.tagName === 'A' && bug.closest('#panel-bugreport'), '#bugReportDiscordBtn steht im Panel "Bug melden"');
  ok(bug && bug.getAttribute('href') === INVITE, 'href = Einladungslink', bug && bug.getAttribute('href'));
  ok(bug && bug.classList.contains('btn') && bug.querySelector('svg.px-ic-discord'), 'als Knopf (.btn) mit Pixel-Icon');
  const hint = panel && panel.querySelector('[data-i18n="bugReportDiscordHint"]');
  ok(hint && hint.closest('#bugReportDiscord') === bug.closest('#bugReportDiscord'), 'Hinweistext und Knopf in derselben Zeile');

  console.log('[3b] Startmenü: "Noch keinen Partner?"');
  ok(start && start.tagName === 'A' && start.closest('#startMenuScreen') && !start.closest('[data-gate-nav]'), '#startPartnerLink steht im Startmenü, außerhalb der Pfeiltasten-Optionen');
  ok(start && start.getAttribute('href') === INVITE, 'href = Einladungslink', start && start.getAttribute('href'));
  ok(start && start.querySelector('svg.px-ic-discord') && !start.querySelector('[data-px]'), 'Pixel-Icon "discord" gerendert');
  const startHint = () => doc.getElementById('startPartnerHint').textContent, startLbl = () => doc.getElementById('startPartnerLabel').textContent;
  ok(start && start.previousElementSibling && start.previousElementSibling.id === 'startPartnerHint', 'Frage steht direkt vor dem Link');

  console.log('[4] Externes Öffnen wie Buy me a coffee');
  for (const [name, a] of [['Seitenleiste', nav], ['Bug melden', bug], ['Startmenü', start]]) {
    ok(a && a.getAttribute('target') === '_blank', name + ': target=_blank', a && a.getAttribute('target'));
    ok(a && /(^|\s)noopener(\s|$)/.test(a.getAttribute('rel') || ''), name + ': rel=noopener', a && a.getAttribute('rel'));
    ok(a && bmc && a.getAttribute('target') === bmc.getAttribute('target') && a.getAttribute('rel') === bmc.getAttribute('rel'), name + ': gleiche target/rel wie #bmcWrap');
    ok(a && !a.getAttribute('onclick'), name + ': kein eigener Klick-Handler im Markup');
  }
  const mainJs = path.join(repo, 'desktop', 'main.js');
  if (fs.existsSync(mainJs)) {
    const m = fs.readFileSync(mainJs, 'utf8');
    const handler = (m.match(/setWindowOpenHandler\(\(\{ url \}\) => \{([\s\S]*?)\n  \}\);/) || [])[1] || '';
    ok(/openExternalSafe\(url\)/.test(handler) && /action: 'deny'/.test(handler), 'main.js: neue Fenster mit fremder URL -> openExternalSafe + deny');
    const safe = (m.match(/function openExternalSafe\(u\) \{([\s\S]*?)\n\}/) || [])[1] || '';
    ok(/isHttpUrl\(u\)/.test(safe) && /shell\.openExternal\(u\)/.test(safe) && !/discord|buymeacoffee|allow/i.test(safe), 'main.js: openExternalSafe erlaubt jede https-URL (keine Domain-Liste, die discord.gg sperren würde)');
    const st = path.join(repo, 'desktop', 'lib', 'selftest.js');
    ok(fs.existsSync(st) && /getElementById\("uiNavDiscord"\)[\s\S]{0,80}a\.click\(\)/.test(fs.readFileSync(st, 'utf8')), 'Desktop-Selbsttest klickt den Seitenleisten-Link echt');
  } else ok(true, 'desktop/main.js nicht neben der HTML-Datei – Desktop-Prüfung übersprungen');

  console.log('[5] i18n de + en');
  const I = G('I18N');
  for (const k of KEYS) ok(I.de[k] && I.en[k] && String(I.de[k]).trim() && String(I.en[k]).trim(), 'Schlüssel ' + k + ' in de + en', [I.de[k], I.en[k]]);
  ok(I.de.bugReportDiscordHint !== I.en.bugReportDiscordHint && I.de.uiDiscordJoin !== I.en.uiDiscordJoin, 'de und en sind wirklich übersetzt');
  ok(/^Lieber im Chat\?/.test(I.de.bugReportDiscordHint) && /Soullink-Partner/.test(I.de.bugReportDiscordHint), 'DE-Hinweis', I.de.bugReportDiscordHint);
  ok(/^Prefer chatting\?/.test(I.en.bugReportDiscordHint) && /soullink partners/.test(I.en.bugReportDiscordHint), 'EN-Hinweis', I.en.bugReportDiscordHint);

  console.log('[6] Sprachwechsel');
  const label = () => nav.querySelector('[data-i18n="uiDiscordJoin"]').textContent;
  const btnLabel = () => bug.querySelector('[data-i18n="bugReportDiscordBtn"]').textContent;
  ok(label() === 'Discord beitreten' && btnLabel() === 'Discord öffnen' && hint.textContent === I.de.bugReportDiscordHint && nav.title === I.de.uiDiscordTitle, 'DE: Texte + Tooltip', [label(), btnLabel(), nav.title]);
  ok(startHint() === 'Noch keinen Partner?' && startLbl() === 'Im Discord einen finden', 'DE: Startmenü', [startHint(), startLbl()]);
  G("showLangScreen('switch'); selectLanguage('en')"); await sleep(60);
  ok(label() === 'Join the Discord' && btnLabel() === 'Open Discord' && hint.textContent === I.en.bugReportDiscordHint, 'EN: "Join the Discord" / "Open Discord" / Hinweis', [label(), btnLabel(), hint.textContent]);
  ok(nav.title === I.en.uiDiscordTitle && bug.title === I.en.uiDiscordTitle, 'EN: Tooltip englisch', nav.title);
  ok(nav.querySelector('svg.px-ic-discord') && bug.querySelector('svg.px-ic-discord'), 'Icons bleiben nach dem Sprachwechsel erhalten');
  ok(nav.getAttribute('href') === INVITE && bug.getAttribute('href') === INVITE && start.getAttribute('href') === INVITE, 'Links bleiben unverändert');
  ok(startHint() === 'No partner yet?' && startLbl() === 'Find one on our Discord' && start.querySelector('svg.px-ic-discord'), 'EN: Startmenü "No partner yet? Find one on our Discord"', [startHint(), startLbl()]);
  G("showLangScreen('switch'); selectLanguage('de')"); await sleep(60);
  ok(label() === 'Discord beitreten', 'zurück auf DE');

  console.log('[7] Bug-Panel öffnen');
  doc.querySelector('.tab[data-tab="bugreport"]').click(); await sleep(30);
  ok(panel.classList.contains('active') && panel.contains(bug), 'Panel "Bug melden" aktiv, Discord-Knopf drin');
  ok(!doc.querySelector('#uiNavList [data-tab="discord"]'), 'Navigation ohne Discord-Tab');

  console.log('[8] Optik-Regeln');
  ok(/\.ui-nav-discord\{[^}]*\}/.test(html) && /@media \(max-width: 1199px\)\{[\s\S]*?\.ui-nav-discord span\{ display:none; \}/.test(html), 'CSS: Icon-Leiste (<1200 px) zeigt nur das Icon');
  ok(/body\.ui-nav-open \.ui-nav-discord span\{ display:block; \}/.test(html), 'CSS: ausgeklapptes Menü (<700 px) zeigt den Text');
  ok(html.includes('.ui-gate-partner a:focus-visible{') && html.includes('.ob-partner:focus-visible{'), 'CSS: sichtbarer Tastatur-Fokus für die beiden Partner-Links');
  const blocks = html.match(/<a href="https:\/\/discord\.gg\/[^>]*>[\s\S]*?<\/a>/g) || [];
  ok(blocks.length === 3 && blocks.every(b => !/[\u{1F000}-\u{1FAFF}☀-➿]/u.test(b)), 'keine Emojis in den Discord-Elementen');

  const errs = S.errors.filter(e => !/Not implemented|scrollIntoView/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler', errs.slice(0, 3));
  window.close();
} catch (e) {
  failed++; console.log('  FAIL Ausnahme: ' + (e.stack || e));
}
console.log('\n' + (failed ? 'FEHLER' : 'OK') + ': ' + passed + ' ok, ' + failed + ' fehlgeschlagen');
process.exit(failed ? 1 : 0);
