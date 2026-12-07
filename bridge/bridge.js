// Soullink-Tracker Bridge v2 – dünner Starter um den Relais-Kern (relay.js).
//
// Start: Doppelklick auf start.bat (Fenster sichtbar) oder start-hidden.vbs (im Hintergrund),
// alternativ `node bridge.js`. Optionen:
//   --no-open    Statusseite nicht automatisch im Browser öffnen
//   --port=7777  anderer Port (Tracker und Lua-Script erwarten standardmäßig 7777!)
//
// Die Bridge braucht keinen Raumcode und keine Supabase-Schlüssel mehr: Sie reicht die Events
// des mGBA-Lua-Scripts nur an den Tracker im Browser weiter (Tab LIVE). Siehe README.md.

"use strict";

const { exec } = require("node:child_process");
const path = require("node:path");
const { createRelayServer, VERSION, defaultDsQueueDirs } = require("./relay");

const args = process.argv.slice(2);
const portArg = args.find((a) => a.startsWith("--port="));
const PORT = portArg ? parseInt(portArg.split("=")[1], 10) || 7777 : 7777;
const OPEN = !args.includes("--no-open");

function stamp() { return new Date().toLocaleTimeString(); }

const relay = createRelayServer({
	port: PORT,
	host: "127.0.0.1", // nur lokal erreichbar, nie im Heimnetz
	log: (msg) => console.log(stamp() + "  " + msg),
	// DS (BizHawk): Datei-Warteschlange im TEMP-Ordner, Rückfall Script-Ordner lua/
	dsQueueDirs: defaultDsQueueDirs().concat([path.join(__dirname, "..", "lua")]),
	onStop: () => { console.log(stamp() + "  Bridge wird beendet."); relay.close().then(() => process.exit(0)); },
});

relay.ready.then(({ port }) => {
	console.log(`Soullink Bridge v${VERSION} läuft auf http://127.0.0.1:${port}/`);
	console.log("Jetzt das Lua-Script laden (mGBA: ram-reader-test/soullink-frlg-ram-test.lua, BizHawk/DS: lua/soullink-ds.lua)");
	console.log("und im Tracker den Tab LIVE öffnen.");
	if (OPEN && process.platform === "win32") exec(`start "" http://127.0.0.1:${port}/`);
}).catch((e) => {
	if (e && e.code === "EADDRINUSE") {
		console.log(`Port ${PORT} ist schon belegt – läuft die Bridge vielleicht bereits (z.B. über start-hidden.vbs)?`);
		console.log(`Prüfen: http://127.0.0.1:${PORT}/ im Browser öffnen.`);
	} else {
		console.log("Bridge konnte nicht starten: " + (e && e.message));
	}
	process.exitCode = 1;
});
