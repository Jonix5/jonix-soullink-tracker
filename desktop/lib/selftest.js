'use strict';
// Selbsttest der gebauten App (JONIX_SMOKE=1, gestartet über "npm run smoke").
// Prüft echt im Electron-Fenster: Tracker geladen, Desktop-Brücke da, lokaler Server liefert
// Overlay + Daten, blockt Path-Traversal/Listing/POST, Relais-Status, Hotkey-IPC, Einstellungen,
// Cloudflare-Block, externe Links. Ergebnis als eine Zeile "SMOKE-RESULT {json}", Exit-Code 0/1.
const http = require('node:http');

function rawGet(port, p, opts) {
  opts = opts || {};
  return new Promise(resolve => {
    const req = http.request({
      host: '127.0.0.1', port, path: p, method: opts.method || 'GET',
      headers: { Host: opts.host || ('127.0.0.1:' + port) }
    }, res => { res.resume(); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers })); });
    req.on('error', e => resolve({ status: 0, error: e.message }));
    req.end();
  });
}

async function run({ app, win, log, port, relay, hotkeyStatus, hotkeysSuspended, context, copyOverlayUrl }) {
  const checks = [];
  const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : detail }); };
  const expectRelay = process.env.JONIX_SMOKE_EXPECT_RELAY || '';
  const timer = setTimeout(() => finish('Zeitüberschreitung (60 s)'), 60000);

  function finish(fatal) {
    clearTimeout(timer);
    if (fatal) add('fatal', false, fatal);
    const ok = checks.length > 0 && checks.every(c => c.ok);
    console.log('SMOKE-RESULT ' + JSON.stringify({ ok, checks }));
    log('Smoke-Ergebnis:', ok ? 'OK' : 'FEHLER', JSON.stringify(checks));
    setTimeout(() => app.exit(ok ? 0 : 1), 100);
  }
  const js = code => win().webContents.executeJavaScript(code, true);

  try {
    // 1) Warten, bis der Tracker geladen ist und die Brücke existiert.
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      await new Promise(r => setTimeout(r, 250));
      try { ready = await js('typeof state === "object" && !!window.jonixDesktop && document.readyState === "complete"'); } catch (e) {}
    }
    add('tracker geladen (typeof state === "object")', ready);
    if (!ready) return finish();

    const title = await js('document.title');
    add('document.title', /soullink/i.test(title), title);
    const ver = await js('window.jonixDesktop.version');
    add('jonixDesktop.version', ver === app.getVersion(), ver);
    add('body.is-desktop', await js('document.body.classList.contains("is-desktop")'));
    add('Einstellungs-Block DESKTOP-APP', await js('!!document.getElementById("jdSettings") && getComputedStyle(document.getElementById("jdSettings")).display !== "none"'));
    add('overlayBase', (await js('window.jonixDesktop.overlayBase')) === 'http://127.0.0.1:' + port());
    add('kein Node im Renderer', await js('typeof require === "undefined" && typeof process === "undefined"'));

    // 2) Lokaler Server aus Sicht des Trackers (fetch).
    const ov = await js('fetch(location.origin + "/soullink-tracker.html?overlay=1&room=SMOKE1").then(r => [r.status, r.headers.get("content-type"), r.headers.get("cache-control")])');
    add('Overlay-URL 200', ov[0] === 200 && /text\/html/.test(ov[1]) && /no-cache/.test(ov[2]), ov.join(' | '));
    const data = await js('fetch("/data/frlg-map-names.js").then(r => [r.status, r.headers.get("content-type")])');
    add('data/*.js 200 + MIME', data[0] === 200 && /javascript/.test(data[1]), data.join(' | '));
    const png = await js('fetch("/overlay-assets/pokeball.png").then(r => [r.status, r.headers.get("content-type")])');
    add('overlay-assets/*.png 200 + MIME', png[0] === 200 && png[1] === 'image/png', png.join(' | '));
    const trav = await js('fetch("/../package.json").then(r => r.status)');
    add('fetch /../package.json -> 403/404', trav === 403 || trav === 404, trav);

    // 3) Rohe Requests (ohne Browser-Normalisierung).
    const p = port();
    const r1 = await rawGet(p, '/../package.json');
    add('GET /../package.json -> 403/404', r1.status === 403 || r1.status === 404, r1.status);
    const r2 = await rawGet(p, '/%2e%2e/%2e%2e/desktop/package.json');
    add('GET /%2e%2e/… -> 403', r2.status === 403, r2.status);
    const r3 = await rawGet(p, '/data/..%2f..%2fdesktop%2fpackage.json');
    add('GET /data/..%2f… -> 403', r3.status === 403, r3.status);
    const r4 = await rawGet(p, '/data/');
    add('kein Verzeichnis-Listing /data/ -> 404', r4.status === 404, r4.status);
    const r5 = await rawGet(p, '/', { method: 'POST' });
    add('POST -> 405', r5.status === 405, r5.status);
    const r6 = await rawGet(p, '/soullink-tracker.html', { host: 'evil.example:' + p });
    add('fremder Host-Header -> 403', r6.status === 403, r6.status);
    const r7 = await rawGet(p, '/?overlay=1&room=ABC');
    add('/ -> 302 /soullink-tracker.html', r7.status === 302 && r7.headers.location === '/soullink-tracker.html?overlay=1&room=ABC', r7.status + ' ' + r7.headers.location);
    const r8 = await rawGet(p, '/relay.js');
    add('nicht gelistete Datei -> 404', r8.status === 404, r8.status);
    const r9 = await rawGet(p, '/soullink-tracker.html', { method: 'HEAD' });
    add('HEAD 200', r9.status === 200, r9.status);

    // 4) Relais-Status (über die Brücke, wie der Tracker ihn sieht).
    let rs = null;
    for (let i = 0; i < 20; i++) { rs = relay(); if (rs) break; await new Promise(r => setTimeout(r, 250)); }
    const st = await js('window.jonixDesktop.relayStatus()');
    const relayOk = st && typeof st.running === 'boolean' && (
      !expectRelay ||
      (expectRelay === 'running' && st.running) ||
      (expectRelay === 'busy' && st.error === 'busy') ||
      (expectRelay === 'missing' && st.error === 'missing'));
    add('Relais-Status' + (expectRelay ? ' = ' + expectRelay : ''), relayOk, JSON.stringify(st));
    if (expectRelay === 'running') {
      const r = await new Promise(resolve => {
        const req = http.request({ host: '127.0.0.1', port: st.port, path: '/', method: 'POST', headers: { 'Content-Type': 'application/json' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
        req.on('error', () => resolve(0)); req.end('{"type":"ping"}');
      });
      add('Relais antwortet auf POST', r >= 200 && r < 500, r);
    }
    if (expectRelay === 'busy') {
      await new Promise(r => setTimeout(r, 800));
      const got = await js('(window.jd && jd.noticeLog || []).map(n => n.code)');
      add('Hinweis "relay-busy" im Tracker angekommen', got.includes('relay-busy'), got.join(','));
    }

    // 5) Hotkey-IPC -> Tracker (Aktion kommt an, ohne Raum passiert nichts Schlimmes).
    win().webContents.send('hotkey', 'toggle');
    await new Promise(r => setTimeout(r, 300));
    win().webContents.send('hotkey', 'newRoute');
    await new Promise(r => setTimeout(r, 400));
    const hk = await js('window.jd ? jd.hotkeyLog.slice(-2).join(",") : ""');
    add('Hotkey-IPC erreicht Tracker', hk === 'toggle,newRoute', hk);
    const hs = hotkeyStatus();
    add('Tastenkürzel registriert/gemeldet', Object.keys(hs).length === 3 && Object.values(hs).every(h => typeof h.ok === 'boolean'), JSON.stringify(hs));

    // 6) Einstellungen hin und zurück.
    const s1 = await js('window.jonixDesktop.setSettings({closeToTray:true}).then(r => r.settings.closeToTray)');
    const s2 = await js('window.jonixDesktop.setSettings({closeToTray:false, port: 80}).then(r => [r.settings.closeToTray, r.settings.port])');
    add('setSettings Roundtrip + Validierung', s1 === true && s2[0] === false && s2[1] === port(), JSON.stringify([s1, s2]));

    // 7) Externe Links -> Standardbrowser (im Test nur protokolliert). Der Tracker enthält keine Besucherstatistik
    //    mehr; der Block in main.js bleibt als Sicherung und zählt jeden Versuch. Supabase kommt aus der App selbst.
    await js('window.open("https://buymeacoffee.com/jonixsoullinktracker", "_blank"); true');
    // Discord-Einladung in der Seitenleiste: echter Klick auf den Link (target=_blank) -> ebenfalls Standardbrowser,
    // kein App-Fenster (setWindowOpenHandler antwortet "deny").
    const dcHref = await js('(function(){ var a = document.getElementById("uiNavDiscord"); if (!a) return ""; a.click(); return a.href; })()');
    await new Promise(r => setTimeout(r, 300));
    const si = await js('window.jonixDesktop.smokeInfo()');
    add('externer Link -> openExternal', si.external.some(u => u.includes('buymeacoffee.com')), si.external.join(','));
    add('Discord-Link (Seitenleiste) -> openExternal', /^https:\/\/discord\.gg\/\w+$/.test(dcHref) && si.external.some(u => u === dcHref), dcHref);
    add('keine Cloudflare-Analytics-Anfrage', si.blocked === 0, si.blocked);
    const sbSrc = await js('[...document.scripts].map(s => s.src).filter(s => /supabase/i.test(s)).join(",") + "|" + (window.supabase && typeof window.supabase.createClient)');
    add('Supabase-Bibliothek lokal geladen', /^http:\/\/127\.0\.0\.1:\d+\/data\/vendor\/supabase-js-[\d.]+\.js\|function$/.test(sbSrc), sbSrc);
    const lua = await js('window.jonixDesktop.luaPath()');
    add('mGBA-Skript auffindbar (gepackt: nach userData/mgba kopiert)', !!lua && require('node:fs').existsSync(lua) && /\.lua$/.test(lua), lua);
    const dsLua = await js('window.jonixDesktop.dsLuaPath ? window.jonixDesktop.dsLuaPath() : null');
    const dsDir = dsLua ? require('node:path').dirname(dsLua) : '';
    add('DS-Skript (BizHawk) auffindbar, mit ds_core/ds_transport/gen4/gen4_maps/gen5 (gepackt: nach userData/bizhawk kopiert)',
      !!dsLua && require('node:fs').existsSync(dsLua)
      && ['ds_core.lua', 'ds_transport.lua', 'gen4.lua', 'gen4_maps.lua', 'gen5.lua'].every(f => require('node:fs').existsSync(require('node:path').join(dsDir, f))), dsLua);
    const dsDiag = await js('window.jonixDesktop.dsDiagPath ? window.jonixDesktop.dsDiagPath() : null');
    add('DS-Diagnose-Skript auffindbar, im selben Ordner wie das DS-Skript', !!dsDiag && require('node:fs').existsSync(dsDiag)
      && require('node:path').dirname(dsDiag) === dsDir && /soullink-ds-diagnose\.lua$/.test(dsDiag), dsDiag);
    const ui = await js('!!document.getElementById("jdVersion") && document.getElementById("jdVersion").textContent');
    add('Desktop-Block zeigt Version', ui === app.getVersion(), ui);
    // JS-Fehler der Seite nur berichten (Supabase/Sprites offline sind kein App-Fehler).
    add('Konsolen-Fehler (Info)', true, si.consoleErrors.length + (si.consoleErrors.length ? ': ' + si.consoleErrors.slice(0, 3).join(' || ') : ''));

    // 8) Overlay-URL kopieren (Tray): Meldung hängt an der WIRKLICH kopierten URL, nicht an ctx.room.
    const c1 = await copyOverlayUrl();
    add('Overlay kopieren ohne Raum -> "ohne Raum"-Meldung', c1.key === 'overlayCopiedNoRoom' && !/[?&]room=/.test(c1.url), c1.key + ' ' + c1.url);
    await js('roomCode = "SMOKE1"; jdSendContext(); true');
    await new Promise(r => setTimeout(r, 200));
    add('Raumwechsel kommt bei der App an (ctx.room)', context().room === 'SMOKE1', JSON.stringify(context()));
    const c2 = await copyOverlayUrl();
    add('Overlay kopieren mit Raum -> URL enthält room', c2.key === 'overlayCopied' && /[?&]room=SMOKE1/.test(c2.url), c2.key + ' ' + c2.url);
    await js('roomCode = ""; jdSendContext(); true');
    await new Promise(r => setTimeout(r, 200));
    const c3 = await copyOverlayUrl();
    add('Raum verlassen -> kein veralteter Raum in der URL', c3.key === 'overlayCopiedNoRoom' && context().room === '', c3.url);
    const dupLabel = await js('jdActionLabel("toggle")');
    add('Konflikt-Toast zeigt übersetzte Aktion', dupLabel && dupLabel !== 'toggle', dupLabel);

    // 9) Tastenkürzel-Aufnahme darf nie hängen bleiben.
    const okAll = () => { const h = hotkeyStatus(); return Object.keys(h).length === 3 && Object.values(h).every(x => x.ok); };
    // a) Fokusverlust bricht ab
    await js('jdStartRecording("newRoute")');
    const recOn = hotkeysSuspended() && (await js('jd.recording')) === 'newRoute';
    await js('window.dispatchEvent(new Event("blur")); true');
    await new Promise(r => setTimeout(r, 300));
    add('Aufnahme: Fensterfokus weg -> abgebrochen, Kürzel wieder aktiv', recOn && !(await js('jd.recording')) && !hotkeysSuspended() && okAll(), JSON.stringify(hotkeyStatus()));
    // b) Tab-Wechsel bricht ab
    await js('jdStartRecording("newRoute")');
    await js('runHooks("onTab", "links"); true');
    await new Promise(r => setTimeout(r, 300));
    add('Aufnahme: Tab-Wechsel -> abgebrochen', !(await js('jd.recording')) && !hotkeysSuspended() && okAll());
    // c) Während der Aufnahme gehört F5 der Seite (kein Neuladen durch den Hauptprozess)
    await js('jdStartRecording("toggle")');
    await js('window.__jdMark = 1; true');
    win().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F5' });
    win().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F5' });
    await new Promise(r => setTimeout(r, 500));
    let mark = null; try { mark = await js('window.__jdMark === 1'); } catch (e) {}
    add('Aufnahme: F5 lädt nicht neu (Taste kommt beim Tracker an)', mark === true, String(mark));
    // Aufgenommenes F5 wieder zurücksetzen, ohne F5 dauerhaft global zu belegen.
    await js('jdStopRecording(true)');
    await js('window.jonixDesktop.setSettings({hotkeys: {toggle: "Ctrl+Alt+Shift+F9"}}).then(() => true)');
    // d) Aufnahme aktiv + Neuladen (F5/Strg+R/Absturz) -> Hauptprozess gibt Kürzel selbst wieder frei
    await js('window.jonixDesktop.suspendHotkeys(true)');
    const susp = hotkeysSuspended() && Object.keys(hotkeyStatus()).length === 0;
    win().webContents.reload();
    let back = false;
    for (let i = 0; i < 80 && !back; i++) {
      await new Promise(r => setTimeout(r, 250));
      try { back = await js('typeof state === "object" && !!window.jonixDesktop && document.readyState === "complete"'); } catch (e) {}
    }
    add('suspend(true) + Neuladen -> Kürzel wieder registriert', susp && back && !hotkeysSuspended() && okAll(), JSON.stringify(hotkeyStatus()));

    add('Fenster bleibt im Selbsttest unsichtbar', !win().isVisible());

    // Optional: Bildschirmfoto des Desktop-Blocks (JONIX_SMOKE_SHOT=pfad.png) – für Design-Prüfungen.
    if (process.env.JONIX_SMOKE_SHOT) {
      await js(`(function(){
        document.querySelectorAll('.room-gate,.boot-screen').forEach(g => g.style.display = 'none');
        document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
        const ps = document.getElementById('panel-settings'); ps.classList.add('active'); ps.style.display = 'block';
        document.getElementById('jdSettings').querySelector('details').open = true;
        document.getElementById('jdSettings').scrollIntoView({block:'start'});
        return true; })()`);
      await new Promise(r => setTimeout(r, 800));
      const img = await win().webContents.capturePage(undefined, { stayHidden: true });
      require('node:fs').writeFileSync(process.env.JONIX_SMOKE_SHOT, img.toPNG());
    }
    finish();
  } catch (e) {
    finish('Ausnahme: ' + (e && e.stack || e));
  }
}

module.exports = { run };
