'use strict';
// "npm run icon" (läuft IN Electron: electron scripts/make-icon.js)
// Rendert build/icon.svg (bzw. build/icon-small.svg für 48/16 px) offscreen in 256/48/32/16 px und schreibt build/icon.png (256) sowie
// build/icon.ico (PNG-in-ICO-Container, seit Windows Vista unterstützt). Jede Größe wird einzeln
// aus dem SVG gerendert statt herunterskaliert – kleine Größen bleiben so pixelscharf.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const BUILD = path.resolve(__dirname, '..', 'build');
const SIZES = [256, 48, 32, 16];

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

// Ein einziges Offscreen-Fenster (256x256); für jede Größe wird das SVG neu eingesetzt und nur
// die linke obere Ecke in Zielgröße abfotografiert (mehrere kleine Fenster scheitern offscreen).
let win = null;
async function render(svg, size) {
  if (!win) {
    win = new BrowserWindow({
      width: 256, height: 256, show: false, frame: false, transparent: true,
      useContentSize: true, webPreferences: { offscreen: true }
    });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden"><div id="c"></div></body></html>'));
  }
  const markup = svg.replace('<svg ', '<svg width="' + size + '" height="' + size + '" style="display:block" ');
  await win.webContents.executeJavaScript('document.getElementById("c").innerHTML = ' + JSON.stringify(markup) + '; true');
  await new Promise(r => setTimeout(r, 250));
  win.webContents.invalidate();
  await new Promise(r => setTimeout(r, 150));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  const s = img.getSize();
  return (s.width === size ? img : img.resize({ width: size, height: size, quality: 'best' })).toPNG();
}

// ICO-Container: 6 Byte Header, 16 Byte je Eintrag, danach die PNG-Daten.
function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const entries = []; const datas = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, png } of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0); // 0 bedeutet 256
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);   // Farbebenen
    e.writeUInt16LE(32, 6);  // Bit pro Pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e); datas.push(png);
  }
  return Buffer.concat([header, ...entries, ...datas]);
}

app.whenReady().then(async () => {
  try {
    const read = f => fs.readFileSync(path.join(BUILD, f), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const svg = read('icon.svg');
    // Eigene 16er-Zeichnung für kleine Größen (brand/make_brand.py), sonst wird das 32er-Raster zu Pixelbrei
    const small = fs.existsSync(path.join(BUILD, 'icon-small.svg')) ? read('icon-small.svg') : svg;
    const pngs = [];
    for (const size of SIZES) pngs.push({ size, png: await render(size <= 48 ? small : svg, size) });
    fs.writeFileSync(path.join(BUILD, 'icon.png'), pngs[0].png);
    fs.writeFileSync(path.join(BUILD, 'icon.ico'), buildIco(pngs));
    console.log('icon.png (' + pngs[0].png.length + ' B) und icon.ico (' + SIZES.join('/') + ') geschrieben.');
    app.exit(0);
  } catch (e) {
    console.error(e); app.exit(1);
  }
});
