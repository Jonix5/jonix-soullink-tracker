// Soullink-Tracker Bridge v2 – Relais-Kern (CommonJS, keine Abhängigkeiten).
//
// Warum ein reines Relais? Früher hat die Bridge selbst in den Supabase-Raum geschrieben
// (Raumcode + Spieler in config.json, blinder Read-modify-write des ganzen States). Das war
// fehleranfällig (Überschreiben gleichzeitiger Änderungen) und brauchte Konfiguration.
// Jetzt nimmt die Bridge nur noch die Events des mGBA-Lua-Scripts entgegen und hält sie in
// einem Ringpuffer bereit. Der Tracker im Browser holt sie sich per GET /events?since=<id>
// ab, fragt den Spieler ("Eintragen?") und speichert über den normalen, rev-sicheren Weg.
//
// Eigenständiges Modul, damit eine spätere Desktop-App (Electron) denselben Server intern
// starten kann:  const { createRelayServer } = require('./relay');
//                const relay = createRelayServer({ port: 7777 });  await relay.ready;
//
// Zwei Quellen (Emulatoren), gleiches Event-Format:
//   * mGBA (GBA, FRLG): ram-reader-test/soullink-frlg-ram-test.lua -> POST / mit JSON (eigener TCP-Socket)
//   * BizHawk (NDS, Gen 4/5): lua/soullink-ds.lua -> POST / als Formular "payload=<json>" (comm.httpPost,
//     nur mit EmuHawk --url_post) ODER Datei-Warteschlange im TEMP-Ordner, die hier alle 0,5 s gelesen wird
//     (soullink-ds-queue.jsonl / soullink-ds-alive.json).
//
// Endpunkte (alle mit CORS-Headern, OPTIONS-Preflight wird beantwortet):
//   POST /            vom Lua: {type:'encounter'|'caught'|'static', species, mapBank, mapNumber, level?, …}
//                     DS: {type, dex, level?, mapId?, route?, game, code, src:'bizhawk', sid, seq, t}
//                     oder {type:'heartbeat'|'hello'} (nur "Lua lebt", landet nicht im Puffer)
//   GET  /events?since=<id>   {events:[…], serverTime, bootId, lastId, reset}
//   GET  /status              {ok, version, eventsTotal, lastEventAt, lastLuaAt, luaConnected, bootId, lastId}
//   GET  /                    schlichte Statusseite mit Anleitung
//   POST /stop                beendet die Bridge (nur wenn der Starter onStop übergibt)

"use strict";

const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const pathMod = require("node:path");

const VERSION = "2.1.0";
const EVENT_TYPES = ["encounter", "caught", "static"];
const ALIVE_TYPES = ["heartbeat", "hello"];
// Nur diese Felder werden aus dem Lua-JSON übernommen (primitive Werte) – so bleibt ein Event klein
// und niemand kann über die Bridge beliebige Objekte an den Tracker durchreichen.
// species: mGBA/FRLG = interner Gen-3-Index; DS (gen >= 4, lua/gen4.lua + lua/gen5.lua) = National-Dex (dort auch
// als dex). Der Ort kommt bei DS als routeKey (Feature 11) bzw. Ortsname statt Bank/Nummer.
// src/code = Emulator ("bizhawk") bzw. ROM-Game-Code des DS-Hauptskripts lua/soullink-ds.lua.
const EVENT_FIELDS = ["species", "mapBank", "mapNumber", "level", "flags", "slot", "game",
	"gen", "dex", "pid", "gameCode", "edition", "lang", "zoneId", "mapId", "placeId", "routeKey", "location", "locationDe",
	"dex2", "level2", "src", "code", "unsureWild", "confirm"];
const MAX_BODY = 16 * 1024;
// DS-Datei-Warteschlange (lua/ds_transport.lua schreibt, hier wird gelesen)
const DS_QUEUE_FILE = "soullink-ds-queue.jsonl";
const DS_ALIVE_FILE = "soullink-ds-alive.json";
const DS_QUEUE_MAX_READ = 256 * 1024;
const DS_QUEUE_MAX_AGE_MS = 30 * 60 * 1000; // ältere Zeilen (voriger Spieltag, alte Sitzung) werden ignoriert
const DS_ALIVE_MAX_AGE_MS = 20 * 1000;
// Schon ausgelieferte DS-Events (sid:seq) überleben einen Neustart der Bridge/Desktop-App: sonst würde die noch
// liegende Warteschlange (bis 30 min) nach jedem Neustart erneut als "Eintragen?" im Tracker landen.
const DS_SEEN_FILE = "soullink-ds-seen.json";
const DS_SEEN_KEEP = 1000;
const DS_SEEN_MAX_READ = 128 * 1024;
function defaultDsQueueDirs() { return [os.tmpdir()]; }

// Body eines Lua-POSTs lesen: JSON (mGBA) oder Formular "payload=<json>" (BizHawk comm.httpPost).
function parseLuaBody(body, contentType) {
	const raw = String(body || "");
	const ct = String(contentType || "").toLowerCase();
	let text = raw;
	if (ct.includes("application/x-www-form-urlencoded") || /^payload=/.test(raw)) {
		try { text = new URLSearchParams(raw).get("payload") || ""; } catch (e) { text = ""; }
	}
	return JSON.parse(text);
}

function createRelayServer(opts) {
	opts = opts || {};
	const port = opts.port === undefined ? 7777 : opts.port;
	const host = opts.host || "127.0.0.1";
	const log = typeof opts.log === "function" ? opts.log : () => {};
	const bufferSize = opts.bufferSize || 200;
	const luaTimeoutMs = opts.luaTimeoutMs || 15000;
	const onStop = typeof opts.onStop === "function" ? opts.onStop : null;
	const onEvent = typeof opts.onEvent === "function" ? opts.onEvent : null;
	// Ordner der DS-Datei-Warteschlange; Standard: TEMP-Ordner (dort schreibt das BizHawk-Script). [] = aus.
	const dsQueueDirs = (Array.isArray(opts.dsQueueDirs) ? opts.dsQueueDirs : defaultDsQueueDirs()).filter((d) => typeof d === "string" && d);
	const dsPollMs = opts.dsPollMs || 500;
	// Datei für die gesehenen (sid, seq): Standard neben der Warteschlange (erster Ordner), null = nur im Speicher.
	const dsSeenFile = opts.dsSeenFile !== undefined
		? (typeof opts.dsSeenFile === "string" && opts.dsSeenFile ? opts.dsSeenFile : null)
		: (dsQueueDirs.length ? pathMod.join(dsQueueDirs[0], DS_SEEN_FILE) : null);

	// bootId: ändert sich bei jedem Start. Der Tracker merkt daran, dass die laufenden Nummern
	// neu bei 1 beginnen (sonst würde er nach einem Neustart der Bridge nie wieder etwas sehen).
	const bootId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
	const events = [];
	let nextId = 1;
	let eventsTotal = 0;
	let lastEventAt = 0;
	let lastLuaAt = 0;
	let boundPort = port;
	// Wer hat sich zuletzt gemeldet? (Status für Tracker/Desktop: "BizHawk · CPUD")
	let luaSource = null, luaGame = null, luaCode = null, luaVia = null;
	// Doppelte vermeiden: DS-Events tragen (sid, seq); kommt dasselbe Event per HTTP und per Datei, zählt es einmal.
	const seenKeys = new Set();
	let seenDirty = false;
	function seenBefore(data) {
		if (typeof data.sid !== "string" || typeof data.seq !== "number") return false;
		const key = data.sid.slice(0, 40) + ":" + data.seq;
		if (seenKeys.has(key)) return true;
		seenKeys.add(key);
		if (seenKeys.size > 5000) seenKeys.delete(seenKeys.values().next().value);
		seenDirty = true;
		return false;
	}
	// Beim Start: gesehene Schlüssel der vorigen Instanz laden (kaputt/fehlend/zu groß -> leer starten)
	function loadSeen() {
		if (!dsSeenFile) return;
		try {
			const obj = JSON.parse(readRegularFile(dsSeenFile, DS_SEEN_MAX_READ, true).text);
			const keys = obj && Array.isArray(obj.keys) ? obj.keys : [];
			for (const k of keys.slice(-DS_SEEN_KEEP)) if (typeof k === "string" && k.length <= 60) seenKeys.add(k);
		} catch (e) { if (e.code !== "ENOENT") log("DS-Gesehen-Liste (" + dsSeenFile + ") nicht lesbar: " + e.message); }
	}
	// Nur schreiben, wenn wirklich ein neues DS-Event dazukam (selten). Atomar: temporäre Datei + rename.
	function saveSeen() {
		if (!dsSeenFile || !seenDirty) return;
		seenDirty = false;
		const tmp = dsSeenFile + "." + process.pid + ".tmp";
		try {
			try { fs.unlinkSync(tmp); } catch (e) {}
			// "wx": legt neu an und folgt keinem vorher hingelegten Symlink
			fs.writeFileSync(tmp, JSON.stringify({ v: 1, keys: Array.from(seenKeys).slice(-DS_SEEN_KEEP) }), { flag: "wx" });
			fs.renameSync(tmp, dsSeenFile);
		} catch (e) {
			log("DS-Gesehen-Liste nicht gespeichert: " + e.message);
			try { fs.unlinkSync(tmp); } catch (e2) {}
		}
	}
	loadSeen();

	function stats() {
		const now = Date.now();
		return {
			ok: true,
			version: VERSION,
			bootId,
			eventsTotal,
			lastId: nextId - 1,
			lastEventAt: lastEventAt || null,
			lastLuaAt: lastLuaAt || null,
			luaConnected: !!lastLuaAt && now - lastLuaAt < luaTimeoutMs,
			luaSource,                 // "mgba" | "bizhawk" | null (noch nichts gehört)
			luaGame,                   // Tracker-Spiel-ID, z.B. "platinum" (nur DS)
			luaCode,                   // ROM-Game-Code, z.B. "CPUD" (nur DS)
			luaVia,                    // "http" | "file"
			serverTime: now,
		};
	}

	function pushEvent(raw, via) {
		// Datei-Events: Zeitpunkt aus dem Lua (t, Unix-Sekunden) statt Empfangszeit – so erkennt der Tracker nach einem
		// Neustart der Bridge ältere Zeilen der Warteschlange als veraltet (LIVE_STALE_MS). freshT ist hier schon geprüft.
		const ts = via === "file" && typeof raw.t === "number" && isFinite(raw.t) ? Math.min(Date.now(), Math.round(raw.t * 1000)) : Date.now();
		const ev = { id: nextId++, ts, type: raw.type };
		for (const f of EVENT_FIELDS) {
			const v = raw[f];
			if (typeof v === "number" && isFinite(v)) ev[f] = v;
			else if (typeof v === "string" && v.length <= 40) ev[f] = v;
		}
		events.push(ev);
		while (events.length > bufferSize) events.shift();
		eventsTotal++;
		lastEventAt = ev.ts;
		if (onEvent) {
			try { onEvent(ev); } catch (e) { log("onEvent-Fehler: " + e.message); }
		}
		return ev;
	}

	// Eine Lua-Meldung verarbeiten (egal ob per POST oder aus der Datei-Warteschlange).
	// Rückgabe {status, body} für die HTTP-Antwort.
	function acceptLua(data, via) {
		if (!data || typeof data.type !== "string") return { status: 400, body: { error: "missing type" } };
		const isAlive = ALIVE_TYPES.includes(data.type);
		if (!isAlive && !EVENT_TYPES.includes(data.type)) return { status: 400, body: { error: "unknown type: " + data.type } };
		lastLuaAt = Date.now();
		luaVia = via;
		// Das mGBA-Script schickt kein src -> "mgba"; das DS-Script immer src:"bizhawk"
		const src = typeof data.src === "string" ? data.src.slice(0, 20) : "mgba";
		luaSource = src;
		luaGame = typeof data.game === "string" ? data.game.slice(0, 20) : (src === "mgba" ? null : luaGame);
		luaCode = typeof data.code === "string" ? data.code.slice(0, 8) : (src === "mgba" ? null : luaCode);
		if (isAlive) {
			if (data.type === "hello") log("Lua-Script hat sich gemeldet (" + src + (luaCode ? ", " + luaCode : "") + ", " + via + ").");
			return { status: 200, body: { ok: true } };
		}
		if (seenBefore(data)) return { status: 200, body: { ok: true, duplicate: true } };
		const ev = pushEvent(data, via);
		log(describe(ev) + (via === "file" ? " [Datei]" : ""));
		return { status: 200, body: { ok: true, id: ev.id } };
	}

	// ---- DS-Datei-Warteschlange: alle dsPollMs prüfen, geänderte Dateien komplett (max. 256 KB) auswerten ----
	const dsState = new Map(); // Ordner -> {q: Signatur Warteschlange, a: Signatur Lebenszeichen, qErr/aErr: zuletzt geloggter Fehler}
	// Nur reguläre Dateien: lstat (kein Symlink), sonst würde z. B. eine Named Pipe (FIFO) unter dem Dateinamen
	// openSync/readSync und damit die ganze Bridge (Event-Loop) blockieren.
	function statFile(file) {
		const st = fs.lstatSync(file);
		if (!st.isFile()) throw notRegular();
		return { sig: st.size + ":" + st.mtimeMs, read: () => readRegularFile(file, DS_QUEUE_MAX_READ, false).text };
	}
	function logOnce(state, key, msg) {
		if (state[key] === msg) return;
		state[key] = msg;
		log(msg);
	}
	// t = os.time() des Lua (Unix-Sekunden): zu alt -> ignorieren (Datei von gestern), weit in der Zukunft -> kaputt
	function freshT(obj, maxAgeMs) {
		const now = Date.now();
		return !!obj && typeof obj.t === "number" && isFinite(obj.t) && obj.t * 1000 >= now - maxAgeMs && obj.t * 1000 <= now + 5 * 60 * 1000;
	}
	function pollDsQueue() {
		for (const dir of dsQueueDirs) {
			const state = dsState.get(dir) || { q: "", a: "" };
			dsState.set(dir, state);
			try {
				const f = statFile(pathMod.join(dir, DS_QUEUE_FILE));
				if (f.sig !== state.q) {
					// Signatur erst nach erfolgreichem Lesen merken: scheitert das Lesen (gesperrt o. Ä.), beim nächsten Mal erneut
					const text = f.read();
					state.q = f.sig; state.qErr = "";
					for (const line of text.split(/\r?\n/)) {
						if (!line.trim()) continue;
						let obj; try { obj = JSON.parse(line); } catch (e) { continue; }
						if (!obj || typeof obj !== "object" || !freshT(obj, DS_QUEUE_MAX_AGE_MS)) continue;
						if (ALIVE_TYPES.includes(obj.type) && !freshT(obj, DS_ALIVE_MAX_AGE_MS)) continue;
						acceptLua(obj, "file");
					}
				}
			} catch (e) { if (e.code !== "ENOENT") logOnce(state, "qErr", "DS-Warteschlange (" + dir + "): " + e.message); }
			try {
				const f = statFile(pathMod.join(dir, DS_ALIVE_FILE));
				if (f.sig !== state.a) {
					const text = f.read();
					state.a = f.sig; state.aErr = "";
					let obj = null; try { obj = JSON.parse(text.trim()); } catch (e) {}
					if (obj && ALIVE_TYPES.includes(obj.type) && freshT(obj, DS_ALIVE_MAX_AGE_MS)) acceptLua(obj, "file");
				}
			} catch (e) { if (e.code !== "ENOENT") logOnce(state, "aErr", "DS-Lebenszeichen (" + dir + "): " + e.message); }
		}
		saveSeen();
	}
	let dsTimer = null;
	if (dsQueueDirs.length) {
		dsTimer = setInterval(pollDsQueue, dsPollMs);
		if (dsTimer.unref) dsTimer.unref();
	}

	function corsHeaders(extra) {
		return Object.assign(
			{
				"Access-Control-Allow-Origin": "*",
				"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
				"Access-Control-Allow-Headers": "Content-Type",
				// Chrome "Private Network Access": https-Seiten dürfen 127.0.0.1 nur ansprechen, wenn der
				// lokale Server das im Preflight ausdrücklich erlaubt.
				"Access-Control-Allow-Private-Network": "true",
				"Access-Control-Max-Age": "600",
				"Cache-Control": "no-store",
			},
			extra || {}
		);
	}

	function sendJson(res, status, obj) {
		res.writeHead(status, corsHeaders({ "Content-Type": "application/json; charset=utf-8" }));
		res.end(JSON.stringify(obj));
	}

	// Schreibende Aufrufe nur ohne Origin (Lua/Node schicken keinen) oder von der eigenen Statusseite.
	// Sonst könnte jede beliebige Webseite im Browser falsche Encounter einschleusen oder die Bridge beenden.
	function writeAllowed(req) {
		const origin = req.headers.origin;
		if (!origin) return true;
		return origin === "http://127.0.0.1:" + boundPort || origin === "http://localhost:" + boundPort;
	}

	function readBody(req, cb) {
		let body = "";
		let tooBig = false;
		req.on("data", (chunk) => {
			if (tooBig) return;
			body += chunk;
			if (body.length > MAX_BODY) tooBig = true;
		});
		req.on("end", () => cb(tooBig ? null : body, tooBig));
		req.on("error", () => cb(null, false));
	}

	const server = http.createServer((req, res) => {
		res.on("error", () => {}); // Lua schließt die Verbindung oft sofort nach dem Senden
		let url;
		try { url = new URL(req.url, "http://127.0.0.1"); } catch (e) { return sendJson(res, 400, { error: "bad url" }); }
		const path = url.pathname;

		if (req.method === "OPTIONS") {
			res.writeHead(204, corsHeaders());
			return res.end();
		}

		if (req.method === "GET" && path === "/status") return sendJson(res, 200, stats());

		if (req.method === "GET" && path === "/events") {
			const since = Math.max(0, parseInt(url.searchParams.get("since"), 10) || 0);
			const lastId = nextId - 1;
			// since > lastId: der Client kennt eine ältere Bridge-Instanz -> alles Vorhandene liefern
			const reset = since > lastId;
			const from = reset ? 0 : since;
			const list = events.filter((e) => e.id > from).slice(0, 100);
			return sendJson(res, 200, { events: list, serverTime: Date.now(), bootId, lastId, reset });
		}

		if (req.method === "GET" && (path === "/" || path === "/index.html")) {
			res.writeHead(200, corsHeaders({ "Content-Type": "text/html; charset=utf-8" }));
			return res.end(renderPage(!!onStop));
		}

		if (req.method === "POST" && path === "/stop") {
			if (!onStop) return sendJson(res, 404, { error: "not available" });
			if (!writeAllowed(req)) return sendJson(res, 403, { error: "forbidden origin" });
			sendJson(res, 200, { ok: true, stopping: true });
			res.on("finish", () => { try { onStop(); } catch (e) {} });
			return;
		}

		if (req.method === "POST" && path === "/") {
			if (!writeAllowed(req)) return sendJson(res, 403, { error: "forbidden origin" });
			return readBody(req, (body, tooBig) => {
				if (tooBig) return sendJson(res, 413, { error: "body too large" });
				let data;
				try { data = parseLuaBody(body, req.headers["content-type"]); } catch (e) { return sendJson(res, 400, { error: "invalid json" }); }
				const r = acceptLua(data, "http");
				saveSeen();
				return sendJson(res, r.status, r.body);
			});
		}

		sendJson(res, 404, { error: "not found" });
	});

	const ready = new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, host, () => {
			server.removeListener("error", reject);
			boundPort = server.address().port;
			resolve({ port: boundPort, host });
		});
	});
	// Unbehandelte Ablehnung vermeiden, falls der Aufrufer ready nicht abfragt (Fehler landet im Log)
	ready.catch((e) => log("Bridge konnte nicht starten: " + e.message));

	function close() {
		if (dsTimer) { clearInterval(dsTimer); dsTimer = null; }
		saveSeen();
		return new Promise((resolve) => {
			try { server.close(() => resolve()); } catch (e) { resolve(); }
			if (typeof server.closeAllConnections === "function") server.closeAllConnections();
		});
	}

	return { server, ready, close, stats, port: () => boundPort, events: () => events.slice(), pollDsQueue, dsQueueDirs: () => dsQueueDirs.slice() };
}

function notRegular() {
	const e = new Error("keine reguläre Datei (Symlink, Pipe oder Ordner) – wird ignoriert");
	e.code = "ENOTREG";
	return e;
}
// Letzte maxBytes einer regulären Datei lesen (whole=true: ganze Datei, sonst ENOTREG/EFBIG). Öffnet ohne Blockieren
// und ohne Symlinks zu folgen (soweit das System es kann) und prüft den Typ am offenen Handle (kein Tausch dazwischen).
function readRegularFile(file, maxBytes, whole) {
	const C = fs.constants;
	const fd = fs.openSync(file, C.O_RDONLY | (C.O_NONBLOCK || 0) | (C.O_NOFOLLOW || 0));
	try {
		const st = fs.fstatSync(fd);
		if (!st.isFile()) throw notRegular();
		if (whole && st.size > maxBytes) { const e = new Error("Datei zu groß (" + st.size + " Bytes)"); e.code = "EFBIG"; throw e; }
		const len = Math.min(st.size, maxBytes);
		const buf = Buffer.alloc(len);
		const n = len ? fs.readSync(fd, buf, 0, len, st.size - len) : 0;
		return { text: buf.toString("utf8", 0, n) };
	} finally { fs.closeSync(fd); }
}

function describe(ev) {
	let map = "";
	if (ev.mapBank !== undefined) map = " auf Map " + ev.mapBank + "-" + ev.mapNumber;
	else if (ev.locationDe || ev.location) map = " in " + (ev.locationDe || ev.location);
	else if (ev.mapId !== undefined) map = " auf Map " + ev.mapId;
	const lv = ev.level ? " (Lv. " + ev.level + ")" : "";
	const art = ev.dex !== undefined ? "Dex #" + ev.dex : "Art " + ev.species;
	return "#" + ev.id + " " + ev.type + ": " + art + lv + map + (ev.code ? " [" + ev.code + "]" : "");
}

function renderPage(canStop) {
	return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Soullink Bridge v2</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{font-family:system-ui,sans-serif;background:#15131f;color:#eee;padding:24px 16px;max-width:680px;margin:auto;line-height:1.45}
h1{font-size:20px;margin:0 0 4px} .sub{color:#999;margin:0 0 18px;font-size:14px}
.box{background:#211d33;padding:12px 16px;border-radius:8px;margin-bottom:16px;border:1px solid #2f2a48}
.row{display:flex;gap:10px;align-items:center;margin:4px 0}
.dot{width:12px;height:12px;border-radius:50%;background:#555;flex:none}
.dot.ok{background:#2fa84f;box-shadow:0 0 8px #2fa84f}.dot.warn{background:#eab308}
ol{padding-left:20px;margin:6px 0} li{margin:4px 0} code{background:#0d0b16;padding:1px 5px;border-radius:3px}
.ev{padding:4px 0;font-size:13px;border-bottom:1px solid #2f2a48;font-family:ui-monospace,monospace}
.muted{color:#777} button{background:#d6304a;color:#fff;border:none;padding:8px 14px;border-radius:4px;cursor:pointer}
</style></head><body>
<h1>Soullink Bridge v2</h1>
<p class="sub">Relais zwischen Emulator (mGBA bzw. BizHawk, Lua) und dem Soullink-Tracker. Keine Einstellungen nötig.</p>
<div class="box">
  <div class="row"><span class="dot ok"></span><span>Bridge läuft auf <code>http://127.0.0.1:7777</code></span></div>
  <div class="row"><span class="dot" id="luaDot"></span><span id="luaTxt">Lua-Script: wird geprüft …</span></div>
  <div class="row"><span class="dot" id="evDot"></span><span id="evTxt">Events: –</span></div>
</div>
<div class="box">
  <b>So geht's</b>
  <ol>
    <li>Dieses Fenster offen lassen (bzw. <code>start-hidden.vbs</code> benutzen).</li>
    <li>GBA: mGBA → <i>Tools → Scripting → File → Load script</i> → <code>soullink-frlg-ram-test.lua</code>.<br>
      DS: BizHawk → <i>Tools → Lua Console → Script → Open Script</i> → <code>lua/soullink-ds.lua</code>.</li>
    <li>Im Tracker den Tab <b>LIVE</b> öffnen und <b>Auto-Tracking</b> einschalten.</li>
  </ol>
  <span class="muted">Encounter erscheinen dann im Tracker als Dialog „Eintragen?“.</span>
</div>
<div class="box"><b>Letzte Events</b><div id="events"><div class="ev muted">Noch keine Events.</div></div></div>
${canStop ? '<button id="stopBtn">Bridge beenden</button>' : ""}
<script>
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function tick(){
  fetch('/status').then(function(r){return r.json();}).then(function(s){
    document.getElementById('luaDot').className='dot '+(s.luaConnected?'ok':'warn');
    var who=s.luaSource==='bizhawk'?' (BizHawk'+(s.luaCode?' · '+s.luaCode:'')+')':(s.luaSource==='mgba'?' (mGBA)':'');
    document.getElementById('luaTxt').textContent='Lua-Script: '+(s.luaConnected?'aktiv'+who:'nicht verbunden (Script im Emulator laden)');
    document.getElementById('evDot').className='dot '+(s.eventsTotal?'ok':'');
    document.getElementById('evTxt').textContent='Events seit Start: '+s.eventsTotal;
  }).catch(function(){});
  fetch('/events?since=0').then(function(r){return r.json();}).then(function(d){
    var list=d.events.slice(-20).reverse();
    document.getElementById('events').innerHTML=list.length?list.map(function(e){
      var map=e.mapBank!==undefined?(' · Map '+e.mapBank+'-'+e.mapNumber):((e.locationDe||e.location)?(' · '+esc(e.locationDe||e.location)):'');
      var art=(e.gen>=4||e.dex!==undefined)?(' · Dex #'+esc(e.dex!==undefined?e.dex:e.species)):(' · Art '+esc(e.species));
      return '<div class="ev">#'+e.id+' '+new Date(e.ts).toLocaleTimeString()+' · '+esc(e.type)+art+(e.level?(' · Lv. '+esc(e.level)):'')+map+'</div>';
    }).join(''):'<div class="ev muted">Noch keine Events.</div>';
  }).catch(function(){});
}
tick(); setInterval(tick,2000);
var sb=document.getElementById('stopBtn');
if(sb) sb.onclick=function(){ if(!window.confirm('Bridge wirklich beenden?')) return; fetch('/stop',{method:'POST'}).then(function(){document.body.innerHTML='<p>Bridge beendet. Fenster kann geschlossen werden.</p>';}); };
</script>
</body></html>`;
}

module.exports = { createRelayServer, VERSION, parseLuaBody, defaultDsQueueDirs, DS_QUEUE_FILE, DS_ALIVE_FILE, DS_SEEN_FILE };
