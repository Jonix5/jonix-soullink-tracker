# Jonix Soullink Tracker – Architektur & Entwickler-Brief

Stand: 2026-09-28 (nach dem Entrümpeln). Dieses Dokument ist die Referenz für alle, die am Tracker arbeiten.
Wer ein Feature baut, liest zuerst dieses Dokument komplett.

## 1. Was das Produkt ist

- Kostenloser, deutsch/englischer **Soullink- & Nuzlocke-Tracker** für 18 Pokémon-Editionen
  (Rot/Blau bis Schwert/Schild), bis zur Desktop-App live unter https://jonix-soullinktracker.com/
  (GitHub Pages mit CNAME-Datei, Cloudflare Web Analytics eingebunden; die alte Seite liegt im Branch
  `legacy-web`). Seit 2026-09-28 ist der Tracker eine Windows-App, die Domain wird zur Website in `website/`.
- Zwei Spieler (Soullink) oder ein Spieler (Nuzlocke) teilen sich einen **Raum** (6-stelliger Code).
  Jeder Raum ist genau eine Zeile in Supabase (`soullink_rooms`: `id text`, `state jsonb`, `updated_at`).
  Aktuell existieren ~200 Räume, die weiter funktionieren müssen (Rückwärtskompatibilität!).
- Zielgruppe: deutschsprachige Nuzlocke-Duos, viele davon Streamer (OBS-Overlay ist ein Kernfeature).
- Design: Retro-GBA/Pokémon-Look, im Umbau zu „Kanto Nacht“.
  Fonts **lokal** unter `overlay-assets/fonts/` (OFL): `Press Start 2P` (`--f-display`, alt `--pixel`), `VT323` (`--f-num`,
  alt `--mono`), `Pixelify Sans` (`--f-ui`), fürs Overlay `Barlow Condensed`/`Inter`. Pixel-Icons über `pxIcon()`,
  App-Shell mit Seitenleiste und Kopfzeile (`ui-shell`), Start-Bildschirm und Onboarding-Gates, 6 Farbthemen (`[data-theme]`, Standard `night` = Kanto Nacht), CRT-Scanlines,
  Partikel, Web-Audio-Piepser. Sprites von PokéAPI (`spriteUrl(id)`). Einzige mitgelieferte
  Spielgrafiken sind die Orden unter `overlay-assets/badges/` (Feature 25, Quelle/Lizenz in `overlay-assets/badges/SOURCES.md`).

## 2. Dateien

| Pfad | Zweck |
|---|---|
| `soullink-tracker.html` | **Die komplette App** – eine Datei, kein Build-Schritt, kein Framework. Einzige externe Skripte: `@supabase/supabase-js@2` (CDN), Cloudflare Beacon. Schriften liegen lokal (`overlay-assets/fonts/`), kein Google-Fonts-Request. |
| `bridge/relay.js` | **Bridge v2, Relais-Kern** (CommonJS, keine Abhängigkeiten): `createRelayServer({port, host, log, onEvent, onStop})` → `{server, ready, close(), stats(), port(), events()}`. Puffert die Lua-Events (Ringpuffer 200) und liefert sie per HTTP an den Tracker (Tab LIVE) aus. **Kein Supabase-Zugriff, keine Raum-/Spieler-Konfiguration.** Die Desktop-App (Feature 23) soll genau dieses Modul intern starten. Details: `bridge/README.md`, §7. |
| `bridge/bridge.js` | Dünner Starter um `relay.js` (Port 7777, nur 127.0.0.1) plus `POST /stop`; `start.bat` / `start-hidden.vbs` starten ihn. Die frühere `bridge/config.json` gibt es nicht mehr. |
| `ram-reader-test/soullink-frlg-ram-test.lua` | mGBA-Lua RAM-Reader für FeuerRot/BlattGrün: erkennt Wild-Encounter (Art + Map-Bank/-Nummer, Trainer-/Tutorialkämpfe über `gBattleTypeFlags` ausgefiltert), Fang (Outcome-Byte 7), Geschenk-/Statik-Pokémon; POSTet `{type:'encounter'|'caught'|'static', species, mapBank, mapNumber, level?}` (+ `heartbeat`) an die Bridge. `species` = interner Gen-3-Index. |
| `ram-reader-test/soullink-silver-ram-test.lua` | Gen-2-Proof-of-Concept (Party + Dex lesen, noch ohne Bridge). |
| `lua/soullink-ds.lua` | **DS-Auto-Tracking (Gen 4/5), Hauptskript für BizHawk + melonDS**: liest den Game-Code, lädt `lua/gen4.lua` bzw. `lua/gen5.lua` (Adress-Module: `newTracker(mem, opts)` / `tracker:tick()`), schickt deren Events über `lua/ds_transport.lua` an die Bridge (HTTP per `comm.httpPost` mit EmuHawk `--url_post`, sonst Datei-Warteschlange im TEMP-Ordner). `lua/ds_core.lua`: Game-Code → Modul, JSON. Tests: `tools/tests/ds-bridge.mjs` (+ `tools/tests/ds-bridge/run-tests.lua`, lua5.4). |
| `overlay-assets/pokeball.png` | Eigenes Pokéball-Asset fürs Overlay. |
| `overlay-assets/fonts/*.woff2` | Gebündelte Schriften (OFL, Lizenzen `OFL-*.txt` daneben), `@font-face` im CSS-Kern. |
| `overlay-assets/trainers/*.png` | Trainer-Sprites (Pokémon Showdown, 80×80) für Feature 26 `trainer-sprites`; Liste in `TS_FILES`, Quellen/Credits in `website/legal.html` (Abschnitt Sprites). |
| `data/encounters/<spiel>.json`, `index.json` | Encounter je Route (Feature 24), aus PokéAPI generiert von `tools/gen-encounters.mjs`, vom Tracker lazy per `fetch` geladen (nicht in die HTML einbetten). |
| `tools/` | Test-Harness (siehe Abschnitt 8), Daten-Generatoren (`gen-encounters.mjs`). |
| `docs/` | Dieses Dokument. |

## 3. Aufbau von `soullink-tracker.html` (Reihenfolge im File)

1. `<head>`: Meta/SEO, frühes Theme-Skript (setzt `data-theme` vor dem ersten Zeichnen), supabase-js, dann `<style>` mit
   - `@font-face` (lokal), Design-Tokens (`:root` = Kanto Tag + Aliase der alten Variablen) und Themen
     (`[data-theme="night|pocket|ember|aqua|electric"]`, `kanto` = `:root`; Standard ohne Speicherung: `night`)
   - Basis-Komponenten: `.gba-box`, `.card`, `.btn(-primary|-danger|-sm)`, `.tabs/.tab`, `.panel`,
     `.status-pill(.status-ok|.status-bad|.status-pending)`, `.type-badge`, `.mon-sprite(-sm|-lg|-xl)`,
     `.team-grid/.team-box`, `.family-row/.mon-chip`, `.room-gate/.room-gate-box` (Vollbild-Gates),
     `.settings-toggle-row`, `.theme-grid`, Overlay-Klassen `.ovl-*`, Start-Bildschirm `.boot-*`, Gates `.room-gate`/`.ui-gate-*`
   - **Feature-CSS** (je Feature ein Abschnitt, siehe Abschnitt 5) direkt vor `</style>`
2. `<body>`: Boot-Screen, Sprach-Gate, Startmenü, Raum-Gate, Spiel-Gate (Edition), Gen-Gate, Banner,
   App-Shell `.ui-app`: Seitenleiste `#uiNav` (Einträge baut Feature 03 aus dem Tab-Register), Kopfzeile `#uiTopbar`
   (Run-Chip + Run-Menü, Cap-Chip + Cap-Popover `#capBar`, LIVE-Pille, Sync-Gruppe, Sprachknopf), Inhalt `#uiMain` mit
   Seitenkopf `#uiPageHead`, dem unsichtbaren Tab-Register `.tabs` (11 Tabs + Feature-Tabs), die Panels `#panel-<tab>` (+ Feature-Panels),
   Einstellungen-Panel (+ Feature-Einstellungen), danach Feature-Modals, `#tooltip`, `#overlayRoot`.
3. `<script>` (ein einziger klassischer Script-Block, kein Modul, alles global):
   - **Hook-API** (`hook`, `runHooks`, `addI18n`) – ganz oben
   - Datensätze: `POKEMON` (`[id, "Name", prevoId]`, #1–905), `CAPTURE_RATE`, `WEIGHT_HG`, `BASE_SPEED`,
     `BST`, `TYPES` (`{id:[Typ,Typ]}`), `TYPE_COLORS`, Typentabellen je Generation, `byId` (`{id,name,prevo}`),
     `children`, `familyRoots`, `familyChain(root)`, `familyRoot(id)`, `typesOf(id)`, `FAIRY_RETYPES`,
     `FORMS_BY_DEX` (Alola/Galar/Mega/…: `{key,label,types,bst,sprite}`), `powerScoreFor(dex)` (1–100)
   - `state` (siehe 4), Kampf-Listen je Spiel (`*_FIGHTS`), `GAMES`, `GAME_ORDER`, `GENERATIONS`, `isDexAllowed(id)`
   - `I18N = {de:{…}, en:{…}}` (~260 Schlüssel), `t(key)`, `applyLanguage(lang)`, `currentLang`,
     statische Texte über `data-i18n`, `data-i18n-placeholder`, `data-i18n-title`
   - Gates/Boot-Flow, Supabase (`sb`, `roomCode`, `loadState`, `scheduleSave`, `sanitizeState`)
   - Render-Funktionen je Tab: `renderLinks`, `renderGraveyard`, `renderDex`, `renderTeam`, `renderCaps`,
     `renderCapBar`, `renderCheats`, `renderTypeGrid`, `renderCatchCalc`, `renderThemeGrid`,
     `renderStreamingTab`; `renderAll()` ruft die wichtigsten davon
   - Tabs-Click-Handler, `startAutoRefresh()` (Poll alle 4 s), `boot()`
   - Themen/Anzeige-Einstellungen (localStorage), Partikel, `playBeep()`
   - Streaming-Overlay (`?overlay=1&room=…&layout=duo|solo|bar&style=clean|pixel|minimal&theme=…&screens=…&lang=…`, oder
     `&element=links|cap|timer|hud|graveyard|badges|name|runinfo|moments|frame|alerts`): `initOverlay`, `renderOverlay`,
     Poll alle 3 s, rein lesend. Darstellung = Overlay 2.0 in Feature 08 (alte URLs gemappt)
   - Bug-Reports (Tabelle `bug_reports`)
   - **Feature-JS** (je Feature ein Abschnitt, siehe Abschnitt 5), dann `startApp()`

## 4. Datenmodell (`state`, wird 1:1 als JSON in `soullink_rooms.state` gespeichert)

```js
state = {
  mode: 'soullink' | 'nuzlocke',      // Nuzlocke nutzt intern trotzdem p1/p2, p2 bleibt leer
  players: ["Name1", "Name2"],        // leer = Platzhalter aus t('player1Default')
  game: 'frlg' | 'rb' | … | null,     // Schlüssel aus GAMES
  generations: [1,2,3],               // erlaubte Dex-Generationen (Randomizer)
  tryCount: 1,                        // Versuch-Nummer
  links: [ { id:'k3j9x1', route:'Route 1',
             p1:{ dex:16, caught:true, level:'12', form?:'alola' },
             p2:{ dex:19, caught:false, level:'' } } ],
  deadLinks: [ /* gleiche Struktur; "Friedhof" */ ],
  team: [linkId|null × 6],            // Team = 6 Link-IDs (gilt für beide Spieler gleichzeitig)
  levelCapIndex: 0,                   // Index in fights
  fights: [ {name:'Rocko (…)', nameEn:'Brock (…)', levels:[14,12]} ],  // editierbar, Kopie aus GAMES[game].fights
  cheats: [ {label:'Rare Candy', code:'82025840 0044'} ],
  timer: { running, startedAt, accMs, try, at, by, autoNew, autoStop }   // Run-Timer (Overlay 2.0, geteilt; Merge: jüngere Aktion gewinnt)
}
```

Regeln:
- `linkComplete(link)` = beide (bzw. im Nuzlocke p1) haben `dex`; `linkCaught(link)` = beide `caught`.
- Ein Link ist "tot", wenn er in `deadLinks` liegt. Status in der Links-Liste: Offen / Aktiv / **Verloren** (komplett
  eingetragen, aber nicht beide gefangen – früher „tot“ genannt); „Tot“ gibt es nur im Friedhof.
- Gefangene Pokémon einer Familie sperren im Pokédex die ganze Evolutionslinie (`familyStatus`).
- **Altlasten entfernter Features** (Entrümpeln 2026-09-28) bleiben in alten Räumen einfach liegen und werden ignoriert:
  `penalties` (16), `posts` (22), `profiles.avatar` (02), `death.epitaphs/candles/legacy/twF` (06/21), Archiv-`avatars` (07),
  Events `roulette`/`candle`/`tw_candle` (Momente/Cockpit blenden sie über `MT_HIDDEN_TYPES` aus). Einzige Ausnahme:
  `sanitizeState()` löscht `integrations` (Discord-Webhook-URL, sonst im öffentlich geteilten Backup-Code).
  Abgesichert durch `tools/tests/legacy-rooms.mjs`.
- **Neue Felder** immer in `afterSanitize` mit Defaults anlegen (alte Räume haben sie nicht!) und
  niemals bestehende Felder umdeuten. Alles, was pro Gerät ist (Theme, Anzeige), gehört in
  `localStorage` (Präfix `soullink`), nicht in `state`.
- `sanitizeState()` läuft nach jedem Laden; `scheduleSave()` (400 ms Debounce) schreibt den ganzen
  `state` per Upsert. Beim Auto-Refresh wird nicht gerendert, solange ein Input fokussiert ist.
- Bekannte Schwäche: Read-modify-write des ganzen `state` – gleichzeitige Änderungen beider Spieler
  können sich überschreiben (gemildert durch rev-sicheres Speichern + 3-Wege-Merge, siehe §10). Die Bridge
  schreibt seit v2 nicht mehr selbst in den Raum – Einträge entstehen nur im Tracker (Tab LIVE).

## 5. Features & Hook-API

Jedes Feature hat eine Nummer (01–26) und in jedem Bereich einen eigenen Abschnitt (Überschrift meist `Feature NN`):

| Bereich | Was dort hinkommt |
|---|---|
| CSS (vor `</style>`) | alle Styles des Features, Klassen mit Feature-Präfix |
| Tab-Leiste | optional `<div class="tab" data-tab="…" data-i18n="…">` |
| Panels | optional `<div id="panel-…" class="panel">…</div>` |
| Einstellungen | optional eigener Einstellungs-Block |
| Modals | Overlays/Dialoge außerhalb der Konsole |
| JS (vor `startApp`) | gesamter Feature-Code |

Entfernte Features hinterlassen freie Nummern; ein neues Feature darf eine davon übernehmen.

Hooks (alle in `hook(name, fn)` registrierbar, Fehler in Hooks werden abgefangen und geloggt):

| Hook | Wann | Typischer Zweck |
|---|---|---|
| `afterSanitize()` | Ende `sanitizeState()` | eigene `state`-Felder mit Defaults anlegen/migrieren |
| `afterLoadState(changed)` | nach jedem `loadState` | auf Fremdänderungen reagieren |
| `afterRenderAll()` | Ende `renderAll()` | eigene Ansichten (mit)rendern |
| `beforeSave()` / `afterSave()` | um den Upsert herum | Metadaten setzen, Broadcast senden |
| `afterBoot()` | Ende des **ersten** `boot()` (einmalig pro Seitenaufruf) | Timer/Listener starten, DOM initialisieren |
| `afterRoomChange(code)` | Ende jedes **weiteren** `boot()` (Hauptmenü → neuer Raum/Beitritt, Raumwechsel) | pro-Raum-Arbeit wiederholen (z. B. "Wer bist du?" für den neuen Raum, Startseite); **keine** Timer/Listener neu anlegen |
| `languageChanged(lang)` | nach jedem `applyLanguage()` (Sprachwechsel über den DE/EN-Knopf, die Einstellungen oder das Sprach-Gate, auch beim Öffnen des Start-Menüs) | eigene, per JS gesetzte Texte neu setzen, die nicht über `renderAll()`/`afterRenderAll` oder `data-i18n` laufen |
| `onTab(tabId)` | nach Tab-Wechsel | eigenen Tab rendern (`if(tabId==='meinTab')`) |
| `beforeNewAttempt()` / `afterNewAttempt()` | "Neuer Versuch" | z. B. Run archivieren |
| `onFreshState(state, mode)` | neuer Raum | Defaults ergänzen |
| `overlayInit(params, root)` / `afterOverlayRender(layout)` | Streaming-Overlay | Overlay erweitern |

Boot & Sprache (seit Feature 19, `fix-i18n-ux`):
- `boot()` läuft bei jedem Raumwechsel erneut. Bis Feature 19 feuerte dabei jedes Mal `afterBoot` – Timer und
  Listener verdoppelten sich. Jetzt schützt der Kern-Guard `bootedOnce`: `afterBoot` genau einmal, danach
  `afterRoomChange(roomCode)`. Wer Arbeit hat, die für **jeden** Raum nötig ist, registriert sie für beide:
  `hook('afterBoot', f); hook('afterRoomChange', f);` (Timer/Listener nur in `afterBoot`). Für die ersten Features (01–04) wiederholt eine Kompatibilitätsbrücke in Feature 19 deren pro-Raum-Teile bei `afterRoomChange`.
  03 ("neu seit letztem Besuch"), 05 (Momente-Reset), 07 ("Geschafft!"-Merker),
  18 (Kampflisten-Hinweis) und 23 (Desktop-Kontext) registrieren ihre pro-Raum-Arbeit selbst für beide Hooks.
  Abgesichert durch `tools/tests/room-change.mjs`.
- Sprachwechsel: `applyLanguage()` rendert bei `appReady` bereits `renderAll()` (also auch `afterRenderAll`) neu;
  Feature 19 ergänzt Streaming-Tab (falls sichtbar), Datalist, "Kämpfe bearbeiten"-Button, offenes Editions-Gate und
  feuert danach `languageChanged(lang)`. Feature-Texte, die nur beim Tab-Öffnen gerendert werden, hängen sich dort an.
- `tools/tests/i18n.mjs` prüft dauerhaft: jeder de-Schlüssel hat einen en-Schlüssel (und umgekehrt, inkl.
  `addI18n`), alle `data-i18n*`-Attribute und `t('…')`/`nameKey`-Literale existieren in beiden Sprachen.

Weitere Regeln:
- **Kernfunktionen nicht umschreiben.** Wenn ein Feature wirklich eine Kernstelle ändern muss
  (z. B. eine Zelle in `renderLinks`), dann minimal, sauber kommentiert. Alternativ per Hook nachträglich ins DOM eingreifen.
- **Namensräume:** Alle globalen Namen eines Features tragen ein eindeutiges Präfix (`rt_`, `nick_`, …)
  oder das Feature kapselt sich in einer IIFE. Keine zweite Deklaration existierender Namen
  (der Test-Harness bricht bei doppelten Top-Level-Deklarationen ab).
- **Übersetzungen:** neue Texte über `addI18n({de:{…}, en:{…}})`, im HTML `data-i18n="key"`,
  im JS `t('key')`. Beide Sprachen sind Pflicht.
- **Optik / Token-Pflicht (seit UI-Fundament):** neue Oberfläche benutzt nur die
  Design-Tokens (`--s-*`, `--fs-*`, `--f-*`, `--surface*`, `--text*`, `--line*`, `--brand`, `--blue`, `--ok/--warn/--danger`, …),
  **keine Hex-Werte**, neue Kern-Klassen mit Präfix `ui-`. Die alten Variablen (`--panel`, `--text-dim`, …) sind nur noch
  Aliase für Bestandsansichten. Bisher galt:
  nur CSS-Variablen (`var(--panel)` usw.) verwenden, damit alle 6 Themen funktionieren;
  Pixel-Font (`--pixel`) für Labels/Überschriften (10–15 px), Mono-Font (`--mono`) für Fließtext.
  Bestehende Klassen (`.btn`, `.card`, `.status-pill`, `.type-badge`, …) wiederverwenden.
  Animationen nur unter `body.motion-on` abspielen (Einstellung "Animationen"; Klassen `crt-on`, `compact-on`, `motion-on`, `sound-on` kommen aus `DISPLAY_TOGGLES`); Sounds über
  `playBeep()` (respektiert die Sound-Einstellung).
- **Kompatibilität:** Überlay-Modus (`?overlay=1`) darf durch Features nicht kaputtgehen (dort ist
  die App-UI ausgeblendet, `boot()` läuft nicht, Hooks `afterBoot`/`onTab` feuern nicht).
  Nuzlocke-Modus (`state.mode==='nuzlocke'`, `body.mode-nuzlocke`, `.p2-only` wird ausgeblendet) beachten.
- **Kein Framework, kein Build, keine weiteren CDN-Skripte** ohne sehr guten Grund. Vanilla JS (ES2020
  reicht; keine Top-Level-`await`, keine Module).
- Kommentare auf Deutsch, so wie im restlichen File (erklären das *Warum*).

## 6. Supabase / Realtime

- Projekt `rgcvkaqztcwohrzqyqbq`, Anon-Key steht im File (bewusst öffentlich; Raumcode = Geheimnis).
- Tabellen: `soullink_rooms(id, state, updated_at)`, `bug_reports(…)`. Weitere Tabellen können wir
  **nicht** anlegen (kein Dashboard-Zugriff) – Features müssen mit diesen auskommen
  bzw. neue Daten in `state` ablegen.
- **Supabase Realtime funktioniert ohne DB-Änderung** (getestet am 2026-09-12): Broadcast-Channels
  (`sb.channel('room:'+code).on('broadcast',{event:'x'},…)`, `channel.send({type:'broadcast',…})`)
  und Presence (`channel.track({...})`, `channel.presenceState()`) arbeiten mit dem Anon-Key.
  `postgres_changes` auf `soullink_rooms` abonniert zwar, ob die Tabelle in der Publikation ist, ist
  ungeprüft – daher **Broadcast bevorzugen** (Sender schickt "ich habe gespeichert", Empfänger lädt).

## 7. Bridge & Lua (Auto-Tracking, Feature 12 „live-bridge“, Bridge v2)

```
mGBA + Lua  --POST /-->  bridge/relay.js (http://127.0.0.1:7777)  <--GET /events?since=<id>--  Tracker (Tab LIVE)
```

- **Lua** (`ram-reader-test/soullink-frlg-ram-test.lua`) läuft in mGBA (Tools → Scripting), liest RAM jede Frame,
  erkennt neue Wild-Kämpfe über die Persönlichkeits-ID des Gegners (Settle + Checksum-Prüfung), filtert Trainer-,
  Tutorial- und Geisterkämpfe über `gBattleTypeFlags`, Route = Map-Bank/-Nummer. Geschenke (`static`) werden nur
  gemeldet, wenn das Caught-Dex-Bit der Art gerade neu gesetzt wurde (Box-Tausch löst nichts aus). Heartbeat ~5 s.
- **Bridge v2 = reines Relais** (`bridge/relay.js`, gestartet von `bridge/bridge.js` bzw. künftig von der
  Desktop-App über `createRelayServer({port, host, log, onEvent})`): **kein Supabase, keine Konfiguration,
  keine `config.json`.** Endpunkte: `POST /` (Lua-Event → `{id, ts, …}` in Ringpuffer 200),
  `GET /events?since=<id>` → `{events, serverTime, bootId, lastId, reset}`, `GET /status` → `{ok, version, bootId,
  eventsTotal, lastId, lastEventAt, lastLuaAt, luaConnected, serverTime}`, `GET /` (Statusseite), `POST /stop` (nur
  `bridge.js`). CORS `*` + OPTIONS-Preflight (inkl. Private-Network-Header); schreibende Aufrufe mit fremdem
  `Origin` werden abgelehnt; lauscht nur auf 127.0.0.1. Vollständig beschrieben in `bridge/README.md`,
  getestet in `tools/tests/bridge.mjs`.
- **Tracker** (Tab LIVE) pollt `/status` (3 s) und `/events` (2 s) nur bei eingeschaltetem Auto-Tracking,
  macht aus Events Vorschläge (GBA-Dialog) und schreibt über den normalen Kern-Weg (`scheduleSave` → rev-sicher +
  Broadcast). Map → Ortsname über Feature 11 (`routeLabel`) bzw. die eingebettete FRLG-Tabelle; Links bekommen
  `routeKey = "bank-num"`.

## 8. Testen (vor jedem Commit)

```bash
node tools/check.mjs soullink-tracker.html
```

macht: Syntax-Check des Inline-Scripts (`node --check`), Prüfung auf doppelte Top-Level-Deklarationen,
jsdom-Smoke-Test (`tools/smoke.mjs`): lädt die Seite mit gestubbtem Supabase, bootet einen Raum mit
Beispiel-Stand, klickt alle Tabs (auch neue!), meldet jeden JS-Fehler. Der Harness braucht `jsdom`
(einmalig `cd tools && npm install`, `tools/node_modules` ist gitignored). Feature-Tests liegen in
`tools/tests/<key>.mjs` und laden jsdom per `createRequire` aus `SOULLINK_HARNESS` (Pfad zu `tools/`) –
Vorlage: `tools/tests/identity-presence.mjs`.

Manuell testen: `python -m http.server 8791` im Projektordner, dann http://localhost:8791/soullink-tracker.html
(Raum anlegen → Edition wählen → Generationen wählen). Overlay: gleiche URL mit `?overlay=1&room=CODE`.

## 9. Git-Workflow

- `main` = integrierter Stand. Größere Features entstehen auf eigenen Branches und werden nach `main` gemerged.
- Commit-Nachrichten: Deutsch oder Englisch, erste Zeile ≤ 72 Zeichen, was & warum.

## 10. Kern-Verträge (seit 2026-09-12, verbindlich für alle Features)

Alle folgenden Funktionen sind global im Script definiert (Abschnitt "Kern-Verträge" direkt nach der Hook-API)
und werden von Features **benutzt, nicht neu implementiert**.

| Vertrag | Signatur / Form | Verhalten |
|---|---|---|
| Client-ID | `CLIENT_ID` (string) | eindeutig pro Browser-Tab (sessionStorage), Absender bei Realtime, `state.updatedBy` |
| Spieler-Identität | `whoAmI()` → `'p1'\|'p2'\|null`, `setWhoAmI(slot)`, `whoAmIIndex()` | pro Raum in `localStorage['soullinkWho_<CODE>']`; Nuzlocke ⇒ immer `'p1'`; Hook `identityChanged(slot)` |
| Toast | `jxToast(text, {kind:'info'\|'ok'\|'danger'\|'sync', ms})` | GBA-Textbox unten rechts (`#jxToastWrap`, `.jx-toast`), max. 4 gleichzeitig |
| Bestätigung/Eingabe | `await jxConfirm(text)`, `await jxPrompt(text, default)` | Standard = Browser-Dialoge; Feature 01 weist sie auf die GBA-Textbox `jxModal` um (ohne Tipp-Effekt). **Kein `alert()/confirm()` mehr in neuem Code.** |
| Event-Log | `state.events[]`, `logEvent(type, data)` → Eintrag, `EVENT_LOG_MAX = 400` | Eintrag `{id, ts(ISO), try, type, by, …data}`; Hook `event(ev)`; Kern-Typen: `encounter, catch, uncatch, death, revive, evolve, cap, attempt_end, attempt_start` (Felder siehe Code-Kommentar). Features loggen eigene Typen. Beim Merge werden Events per `id` vereinigt. |
| Tod | `killLink(link, death)`; Hook `beforeKill(ctx)` mit `ctx={link, idx, handled}` | setzt `link.death = {at, by, …death}`, hält Team-Slots stabil (null), loggt `death`, rendert, speichert. Ein Dialog-Feature setzt `ctx.handled=true` und ruft später selbst `killLink`. Zwei Formate von `death`: **Altformat/frei** `{cause:'Freitext', killer, level:'12'}` und **Todes-Dialog (06)** `{victim, cause, killer, levels:{p1,p2}, fightIndex}` mit `victim` = `p1`/`p2`/`both` und `cause` = Schlüssel aus `DC_CAUSES` (z. B. `crit`). Alte Räume enthalten zusätzlich `epitaph(s)`, `candles`, `legacy`, `twF` – niemand liest sie mehr. |
| Todesdaten lesen | `deathCauseText(d)`, `deathLevelText(d, side?)` | **Pflicht für alle Leser** (Momente, Friedhof, Archiv, Overlay-Alerts; das Archiv 07 behält `levels` – und Altdaten – sowie `routeKey`): verstehen beide Formate; Ursache wird per `dcCauseLabel` übersetzt (Freitext bleibt), ohne `side` gilt das Opfer, bei `both` beide Seiten (gleiche Werte einmal, sonst `a / b`). Nie `d.cause`/`d.level` direkt anzeigen. (`deathEpitaphText` ist mit dem Epitaph entfallen.) |
| Typ-Chips | `uiTypeChip(type, {sm, cls, title})`, `uiTypeChips(types)`, `uiTypeName(type)` | deutsche Kurznamen (UI-Sprache), dunkle Schrift auf `--ty-<typ>`; Daten bleiben englisch. Ersetzt `.type-badge` in neuen Ansichten |
| Pixel-Icons | `pxIcon(name, {size, cls, label, title})`, `pxIconEl`, `pxIconMaskCss`, `pxIconNames`, `monNameHtml(name)` | 70 Icons 16×16 + 16 Icons 12×12, `currentColor`, crisp; ohne `label` `aria-hidden`. **Keine Emojis/Unicode-Symbole in UI-Strings** (★ ☠ ✓ ✕ ▶ ▾ → « » …) – Wächter `tools/tests/no-emoji.mjs` (Obergrenze, nur senken). I18N-Texte bleiben reiner Text, das Icon setzt der Code. |
| Themen | `THEMES`, `applyTheme(id)`, `currentTheme()`, `uiResolveTheme(v)` | `data-theme` immer gesetzt; ohne Speicherung `night`, `twilight`/unbekannt ⇒ `night`; Kontraste: `tools/tests/theme-contrast.mjs` |
| HTML escapen | `escapeHtml(s)` | für jeden Nutzertext (Spielernamen, Routen, Kampfnamen, Level, Notizen) vor `innerHTML` – auch im Overlay |
| Links-Zeilen | `.lrow[data-link-id]` (Grid-Zeile, `role=row`) mit Zell-Slots `.c-route`, `.c-mon[data-side]`, `.c-lv[data-side]`, `.c-status`, `.c-act`; darunter höchstens ein Inline-Editor `.lrow-editor[data-link-id]` mit `.ed-side[data-side]` und Einhängepunkten `.ed-slot[data-slot="nick\|lv\|marks"]`; Hook `afterRenderLinks(body)` (`#linksBody`); `ucOpenEditor(id, sel?)`/`ucCloseEditor()`; Team-Boxen `.team-box[data-slot][data-link-id]` | Features hängen Anzeigen an die Zell-Slots und Bedienelemente an die Editor-Slots, statt `renderLinks` zu ändern. (bis Paket B: `tr[data-link-id]`) |
| Realtime | `rt.status`, `rt.peers`, `rt.send(type, payload)`, `rt.track(extraMeta)`, `rt.meta` | ein Kanal `room:<CODE>` (Broadcast-Event `msg`, `payload.type`), Presence-Key = `CLIENT_ID`, Presence-Meta `{clientId, slot, name, tab, lang, ts, …rt.meta}`; Hooks `rtStatus(status)`, `rtPresence(peers)`, `rtMessage(type, payload)`. Kern-Nachricht `saved {rev}` ⇒ Empfänger lädt sofort. Im Overlay-Modus verbunden, aber ohne Presence-Track. Presence max. 1×/s. |
| Speichern | `scheduleSave()` (400 ms Debounce) → `persistState()`; `state.rev`, `state.updatedBy` | bedingtes Update auf `state->>rev`; bei Konflikt 3-Wege-Merge `mergeStates(base, local, remote)` (Link-IDs, Events-Union, Feld-weise "nur ich habe geändert ⇒ meins, sonst remote"; **Tod ist endgültig**: stirbt ein Link auf einer Seite, während die andere ihn nur bearbeitet, bleibt er im Friedhof, Feldänderungen beider Seiten werden feldweise (rekursiv, innerer Helfer `mergeLinkFields`) zusammengeführt, `death` kommt von der begrabenden Seite; Team-Slots toter Links werden geleert) + Toast + Hook `afterMerge`; `baseState` = letzter Lade-/Speicherstand; neue Räume per Upsert |
| Laden | `loadState()` → `true` nur bei echtem Fremdstand; `applyRemoteChanges()` | wird von Poll (`AUTO_REFRESH_MS`: 4 s, 15 s mit Live-Kanal) und Realtime genutzt; blockiert bei fokussiertem Input/Select oder laufendem Save |
| Raumwechsel | `resetRoomSession()` in `boot()` | verwirft Timer/Basis/Kanal; Beitritt setzt vorher `freshState('soullink')`; am Ende Hook `afterRoomChange(code)` statt `afterBoot` (Guard `bootedOnce`, Feature 19) |
| Tabs | `data-group="run\|plan\|tools\|history\|connect\|system"` auf jedem Tab, `currentTabId` | Feature-Tabs setzen `data-group`; die Seitenleiste ordnet bekannte Seiten fest ein (`NC_TABS`), alte Werte werden umgeschrieben (`stream` -> `connect`), unbekannte landen bei `tools`. `nav.showTab(id)`, `nav.cycle(dir)`, `nav.label(id)` |
| Seitenleiste | Hook `navCounts(counts)` | vor jedem Zeichnen: `counts[tabId] = Zahl \| {n, cls:'warn'\|'danger'\|'live', title}`; der Kern setzt `links`, `graveyard`, `team` |
| Seitenkopf | Hook `pageHead(ctx)` mit `ctx={tab, sub, act}` | Unterzeile (`ctx.sub`) und Knöpfe (`ctx.act`) für Seiten ohne eigenen Kopf; ein Panel mit eigenem `.ui-page-head` blendet den Shell-Kopf aus |
| Kämpfe bearbeiten | `openFightsEditor(index?)` → Promise | Dialog (jxModal mit Knoten) um den Kern-Editor `#capEditWrap`/`#fightsListWrap`; `jxModal({node, cls})` hängt vorhandene DOM-Knoten samt Listenern ein |
| Cap-Anzeige | `#capBar` = Cap-Popover, `#capBarFightName`, `#capBarTeams` (echte Gegner-Level), `#capBarPrev`/`#capBarNext` | `renderCapBar()` füllt Popover **und** Cap-Chip (`#uiCapLv`, `#uiCapName`, `#uiCapSub`); Features hängen sich weiter per Neuzuweisung an (Orden 25: `#uiCapBadges`, Trainer 26: `#uiCapTrainer`) |
| Overlay-URLs | Hook `overlayUrlParams(url, 'full'\|'element')` | Features hängen eigene Query-Parameter an |
| Warmstart | `sessionStorage['soullinkBootedAt']`, `.boot-screen.boot-quick` | Reload innerhalb 30 min ⇒ 0,65 s Kurz-Boot |

Tastenkürzel-Sperre: `kbBlocked()` (Feature 10) gilt im Overlay, vor dem Boot, bei offenem `jxModal` (Klasse
`body.jx-modal-active`, dazu zählt auch die "Geschafft!"-Textbox aus 07) und bei offenen Vollbild-Gates. Der globale
Desktop-Hotkey `newRoute` nutzt dieselbe Sperre; `[`/`]` der Navigation sperrt ebenfalls hinter `jx-modal-active`.
(Der Zuschauer-Modus mit `window.SPECTATOR` ist entfernt.)

Regeln: neue `state`-Felder in `afterSanitize` mit Defaults anlegen; `rev`/`updatedBy` nie anfassen; keine
zweiten Realtime-Kanäle; Presence-/Broadcast-Nachrichten drosseln (Realtime-Kontingent); alles, was nur
dieses Gerät betrifft, in `localStorage` (Präfix `soullink`).

## 11. Desktop-App (seit 2026-09-28, Feature 23)

Der Tracker wird als **Windows-Programm** ausgeliefert (Electron, Ordner `desktop/`). Eine Browser-Version gibt es
nicht mehr. Die Website ist nur noch Startseite, Download und Hilfezentrum.

- Die App startet einen lokalen Webserver auf **`http://127.0.0.1:7788`** (Port in `settings.json` änderbar,
  kein automatischer Ausweich-Port, weil der localStorage am Origin hängt). Sie lädt dort **dieselbe**
  `soullink-tracker.html`. Supabase, Realtime und alle Features laufen unverändert.
- Das OBS-Overlay kommt über denselben Server (`…:7788/soullink-tracker.html?overlay=1&room=…`). `buildOverlayUrl()`
  nutzt `location`, deshalb stimmen die URLs aus dem STREAM-Tab automatisch.
- Die mGBA-Bridge läuft als Relais **in** der App: `bridge/relay.js` mit dem Vertrag
  `createRelayServer({port:7777, host, log}) -> {server, close(), stats()}`. Fehlt das Modul oder ist 7777
  belegt, läuft die App ohne Bridge weiter und zeigt einen Toast.
- `npm run stage` kopiert `soullink-tracker.html`, `data/`, `overlay-assets/`, `bridge/relay.js` und das
  FRLG-Lua-Skript nach `desktop/app-web/`. **Neue Dateien, die der Tracker zur Laufzeit lädt, müssen unter
  `data/` oder `overlay-assets/` liegen.** Nur diese Pfade liefert der Server aus (Whitelist). Sonst
  `desktop/lib/server.js` und `desktop/scripts/stage.js` erweitern.
- Im Tracker gibt es `window.jonixDesktop` (Preload) **nur in der App**. Feature-Code muss ohne es
  funktionieren (Harness/jsdom!) und es mit `typeof`/Optional-Check abfragen. Feature 23 setzt `body.is-desktop`.
  Darauf können Features per CSS reagieren, z. B. Web-only-Dinge ausblenden.
- Globale Tastenkürzel der App schicken Aktionen an den Tracker: `'toggle'` (nur Fenster, im Tracker nur protokolliert),
  `'newRoute'` (→ `kbNewRoute()` aus Feature 10, gesperrt über `kbBlocked()`) und `'timerToggle'` (Strg+Alt+P, Run-Timer
  Pause/Weiter über `ov2HotkeyTimer()`, ohne das Fenster nach vorn zu holen). Die frühere Aktion `'palette'`
  (Befehlspalette) ist entfernt; `desktop/lib/settings.js` ignoriert alte Einträge.
- Während der Tracker eine Tastenkombination aufnimmt, gehen alle Tasten (auch F5/F12) an die Seite. Die
  Aufnahme endet bei Esc, Fokusverlust, Tab-Wechsel, nach 15 s oder beim Neuladen (Hauptprozess).
- Externe Links (`target=_blank`, `window.open`, Navigation auf fremde Seiten) öffnen im Standardbrowser.
  `alert/confirm/prompt` funktionieren in Electron, sollen aber ohnehin über `jxConfirm/jxPrompt` laufen.
- Tests der App: `cd desktop && npm run smoke` (Electron-Selbsttest). Bauen: `npm run dist` erzeugt einen
  unsignierten NSIS-Installer in `desktop/dist/`.
