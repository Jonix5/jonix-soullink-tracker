# Soullink Bridge v2

Die Bridge verbindet **mGBA** (Lua-Script) mit dem **Soullink-Tracker** im Browser. Sie ist ein reines
Relais: Das Lua-Script meldet Encounter, Fänge und Geschenke an die Bridge, der Tracker holt sie dort ab
und fragt dich „Eintragen?“. Die Bridge braucht **keinen Raumcode, keine Schlüssel und keine Einstellungen**.

```
mGBA + soullink-frlg-ram-test.lua  --POST-->  Bridge (http://127.0.0.1:7777)  <--GET--  Tracker, Tab LIVE
```

## Einrichtung (einmalig)

1. **Node.js installieren**: https://nodejs.org → „LTS“ herunterladen und installieren (Standardoptionen).
   Prüfen: Eingabeaufforderung öffnen, `node --version` eingeben – es sollte z.B. `v22.x` erscheinen.
2. **mGBA 0.10 oder neuer** installieren (https://mgba.io) – ältere Versionen haben kein Lua-Scripting.

## Jedes Mal beim Spielen

1. **Bridge starten**: im Ordner `bridge/` doppelt auf **`start.bat`** klicken.
   Ein Konsolenfenster zeigt `Soullink Bridge v2.0.0 läuft auf http://127.0.0.1:7777/`, und im Browser öffnet
   sich die Statusseite. Das Fenster offen lassen.
   *Ohne Fenster:* `start-hidden.vbs` startet die Bridge unsichtbar im Hintergrund; beenden über den Knopf
   „Bridge beenden“ auf der Statusseite http://127.0.0.1:7777/.
2. **Lua-Script laden**: mGBA → ROM (FeuerRot/BlattGrün) laden → *Tools → Scripting…* → *File → Load script…* →
   `ram-reader-test/soullink-frlg-ram-test.lua`. Auf der Statusseite springt „Lua-Script“ nach ein paar
   Sekunden auf **aktiv**.
3. **Tracker**: Raum öffnen → Tab **LIVE** (Gruppe WERKZEUGE) → **Auto-Tracking** einschalten.
   Die Status-Karte zeigt „Bridge verbunden“, „Lua aktiv“. Neben dem Raumcode leuchtet der **LIVE**-Punkt grün.

Jetzt einfach spielen: Beim ersten wilden Pokémon einer Route erscheint im Tracker
„Ein wildes MAWILE (#303) erscheint! Ort: Route 1 … Eintragen für Jonix?“.

## DS-Spiele (Gen 4/5) mit BizHawk

Für Diamant/Perl/Platin, HeartGold/SoulSilver und Schwarz/Weiß (2) gibt es `lua/soullink-ds.lua` für
**BizHawk (EmuHawk) 2.9+ mit melonDS-Core**. Laden über *Tools → Lua Console → Script → Open Script…*.
Das Skript schickt dieselben Event-Typen an diese Bridge – per HTTP (nur wenn EmuHawk mit
`--url_post=http://127.0.0.1:7777/` gestartet wurde) oder sonst über eine Datei im TEMP-Ordner, die die
Bridge alle 0,5 s liest.

## Endpunkte (für Entwickler)

| Methode | Pfad | Zweck |
|---|---|---|
| `POST` | `/` | vom Lua: `{type:'encounter'\|'caught'\|'static', species, mapBank, mapNumber, level?, flags?}`; `{type:'heartbeat'\|'hello'}` = „Lua lebt“; DS-Spiele (Gen 4/5, `lua/gen4.lua`/`gen5.lua` über `lua/soullink-ds.lua`) zusätzlich `gen, dex, pid, gameCode, edition, lang, zoneId, mapId, placeId, routeKey, location, locationDe, dex2, level2, src, code` (species = National-Dex) – als JSON **oder** als Formular `payload=<json>` (BizHawk `comm.httpPost`), dazu `sid`/`seq`/`t` (nur Dedupe/Alter, nicht im Event) |
| `GET` | `/events?since=<id>` | `{events:[{id, ts, type, species, mapBank?, mapNumber?, level?, …DS-Felder}], serverTime, bootId, lastId, reset}` |
| `GET` | `/status` | `{ok, version, bootId, eventsTotal, lastId, lastEventAt, lastLuaAt, luaConnected, luaSource, luaGame, luaCode, luaVia, serverTime}` (`luaConnected` = letztes Lua-Signal < 15 s; `luaSource` `'mgba'`\|`'bizhawk'`, `luaVia` `'http'`\|`'file'`) |
| `GET` | `/` | Statusseite mit Anleitung |
| `POST` | `/stop` | beendet die Bridge (nur über `bridge.js`, nur von der eigenen Statusseite) |

- Alle Antworten tragen CORS-Header (`Access-Control-Allow-Origin: *`), OPTIONS-Preflights werden beantwortet,
  inklusive `Access-Control-Allow-Private-Network: true` (Chrome erlaubt https-Seiten den Zugriff auf 127.0.0.1 sonst nicht).
- Die Bridge lauscht **nur auf 127.0.0.1** (nicht im Heimnetz erreichbar).
- Schreibende Aufrufe (`POST /`, `POST /stop`) werden abgelehnt, wenn sie von einer fremden Webseite kommen
  (Origin-Header) – so kann keine Webseite falsche Encounter einschleusen.
- Ringpuffer: die letzten 200 Events. `id` zählt ab 1 pro Start; `bootId` wechselt bei jedem Start, daran erkennt
  der Tracker einen Neustart.
- `species` ist beim mGBA-Script der **interne Gen-3-Artindex** (ab Hoenn ≠ National-Dex); der Tracker rechnet um.
  DS-Events tragen `gen: 4|5`; dort sind `species` und `dex` schon die National-Dex-Nummer, der Tracker rechnet
  dann **nicht** um (`liveDexNational`).
- DS-Datei-Warteschlange: `createRelayServer({dsQueueDirs})` (Standard `[os.tmpdir()]`, `[]` = aus) liest
  `soullink-ds-queue.jsonl` (Zeilen älter als 30 min werden ignoriert) und `soullink-ds-alive.json`
  (Lebenszeichen, max. 20 s alt). Doppelte (gleiches `sid`+`seq` per HTTP und Datei) zählen einmal.

### Als Modul (z.B. für eine Desktop-App)

```js
const { createRelayServer } = require('./relay');
const relay = createRelayServer({ port: 7777, host: '127.0.0.1', log: console.log, onEvent: ev => {} });
await relay.ready;          // {port, host}
relay.stats();              // wie GET /status
await relay.close();
```

`relay.js` hat keine Abhängigkeiten außer Node selbst. Test: `node tools/tests/bridge.mjs`,
DS-Teil: `node tools/tests/ds-bridge.mjs soullink-tracker.html`.

## Probleme?

| Symptom | Lösung |
|---|---|
| `start.bat` schließt sich sofort / „node“ nicht gefunden | Node.js installieren (siehe oben), danach PC neu anmelden. |
| „Port 7777 ist schon belegt“ | Die Bridge läuft schon (z.B. über `start-hidden.vbs`). http://127.0.0.1:7777/ öffnen. |
| Tracker: „Bridge nicht erreichbar“ | Läuft die Bridge? Chrome/Edge fragen evtl. nach „Zugriff auf Geräte im lokalen Netzwerk“ → erlauben. Safari blockiert solche Verbindungen – Chrome, Edge oder Firefox nehmen. |
| „Lua: kein Signal“ | Script in mGBA geladen? Läuft das Spiel (nicht pausiert)? Im Script-Fenster steht, ob die Bridge erreichbar ist. |
| Encounter kommt nicht | Das Script meldet pro Route nur den **ersten** Wild-Kampf je Sitzung; Trainer-, Tutorial- und Geisterkämpfe zählen nicht. `DEBUG = true` im Script zeigt Details im Log. |

Die alte `config.json` (Raumcode/Spieler) wird nicht mehr gebraucht.
