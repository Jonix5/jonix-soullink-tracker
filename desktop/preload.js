'use strict';
// Brücke zwischen Tracker (Webseite, isoliert) und Hauptprozess.
// Der Tracker bekommt NUR dieses kleine Objekt window.jonixDesktop – kein Node, kein ipcRenderer.
// Jede Funktion nutzt einen fest verdrahteten Kanal; der Hauptprozess prüft zusätzlich den Absender.
const { contextBridge, ipcRenderer } = require('electron');

let info = {};
try { info = ipcRenderer.sendSync('desktop:info') || {}; } catch (e) { info = {}; }

const listeners = { hotkey: new Set(), notice: new Set(), update: new Set() };
for (const ch of Object.keys(listeners)) {
  ipcRenderer.on(ch, (e, payload) => {
    for (const cb of listeners[ch]) { try { cb(payload); } catch (err) { console.error('[jonixDesktop ' + ch + ']', err); } }
  });
}
// Registriert einen Callback und liefert eine Abmelde-Funktion zurück.
function subscribe(ch, cb) {
  if (typeof cb !== 'function') return () => {};
  listeners[ch].add(cb);
  return () => listeners[ch].delete(cb);
}

contextBridge.exposeInMainWorld('jonixDesktop', {
  version: String(info.version || ''),
  platform: String(info.platform || 'win32'),
  overlayBase: String(info.overlayBase || ''),
  port: Number(info.port || 0),
  isPackaged: !!info.isPackaged,
  onHotkey: cb => subscribe('hotkey', cb),
  onNotice: cb => {
    const off = subscribe('notice', cb);
    // Hinweise, die vor dem Laden entstanden sind (z.B. "Port 7777 belegt"), nachliefern.
    ipcRenderer.invoke('desktop:pullNotices').then(list => {
      (list || []).forEach(n => { try { cb(n); } catch (err) { console.error(err); } });
    }).catch(() => {});
    return off;
  },
  onUpdate: cb => subscribe('update', cb),
  getSettings: () => ipcRenderer.invoke('desktop:getSettings'),
  setSettings: patch => ipcRenderer.invoke('desktop:setSettings', patch),
  suspendHotkeys: on => ipcRenderer.invoke('desktop:suspendHotkeys', !!on),
  setContext: c => ipcRenderer.invoke('desktop:context', c),
  copyText: text => ipcRenderer.invoke('desktop:copyText', String(text == null ? '' : text)),
  openExternal: url => ipcRenderer.invoke('desktop:openExternal', String(url || '')),
  showItem: which => ipcRenderer.invoke('desktop:showItem', which === 'logs' || which === 'settings' || which === 'lua-ds' || which === 'lua-ds-diag' ? which : 'lua'),
  luaPath: () => ipcRenderer.invoke('desktop:luaPath'),
  dsLuaPath: () => ipcRenderer.invoke('desktop:dsLuaPath'),
  dsDiagPath: () => ipcRenderer.invoke('desktop:dsDiagPath'),
  relayStatus: () => ipcRenderer.invoke('desktop:relayStatus'),
  updateStatus: () => ipcRenderer.invoke('desktop:updateStatus'),
  installUpdate: () => ipcRenderer.invoke('desktop:installUpdate'),
  restart: () => ipcRenderer.invoke('desktop:restart'),
  smokeInfo: () => ipcRenderer.invoke('desktop:smokeInfo')
});
