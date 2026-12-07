// YouTube-Profilbild (800×800), YouTube-Banner (2560×1440, sicherer Bereich 1546×423 in der Mitte) und
// Reddit-Profilbild (256×256) und Reddit-Banner (1920×384) aus dem Icon – gerendert mit Chromium (Playwright), Schriften aus overlay-assets.
//   NODE_PATH="$(npm root -g)" node brand/make_social.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..');
const pw = createRequire(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
const F = f => 'data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'overlay-assets/fonts', f)).toString('base64');
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(HERE, 'icon-1024.png')).toString('base64');
const css = `@font-face{font-family:P;src:url(${F('press-start-2p-latin-400-normal.woff2')})}
@font-face{font-family:S;font-weight:700;src:url(${F('silkscreen-latin-700-normal.woff2')})}
@font-face{font-family:I;font-weight:600;src:url(${F('inter-latin-600-normal.woff2')})}
*{box-sizing:border-box}body{margin:0;background:#0f0e1a;overflow:hidden}
.bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(94,84,190,.45) 0%,rgba(15,14,26,0) 62%),
 linear-gradient(rgba(106,104,166,.14) 3px,transparent 3px) 0 0/64px 64px,linear-gradient(90deg,rgba(106,104,166,.14) 3px,transparent 3px) 0 0/64px 64px}
img{image-rendering:pixelated;display:block}`;
const pages = {
  'youtube-avatar-800.png': { w: 800, h: 800, html: `<div class="bg"></div><img src="${ICON}" style="position:absolute;left:128px;top:128px;width:544px;height:544px">` },
  'reddit-avatar-256.png': { w: 256, h: 256, html: `<div class="bg" style="background-size:auto,16px 16px,16px 16px"></div><img src="${ICON}" style="position:absolute;left:40px;top:40px;width:176px;height:176px">` },
  // Reddit-Profilbanner: 1920×384, wichtiger Inhalt mittig (am Handy wird links/rechts abgeschnitten)
  'reddit-banner-1920x384.png': { w: 1920, h: 384, html: `<div class="bg"></div>
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:36px">
      <img src="${ICON}" style="width:150px;height:150px">
      <div>
        <div style="font-family:P;font-size:58px;color:#ffcb05;text-shadow:0 8px 0 rgba(0,0,0,.5);line-height:1">SOULLINK</div>
        <div style="font-family:S;font-weight:700;font-size:24px;letter-spacing:5px;color:#bdbbe0;margin-top:16px">TRACKER · BY JONIX</div>
        <div style="font-family:I;font-weight:600;font-size:24px;color:#efeefa;margin-top:16px">free soullink &amp; nuzlocke tracker · <span style="color:#6cb8ff">live sync</span> · <span style="color:#ff94cc">auto-tracking</span></div>
      </div>
    </div>` },
  'youtube-banner-2560x1440.png': { w: 2560, h: 1440, html: `<div class="bg"></div>
    <div style="position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;gap:48px">
      <img src="${ICON}" style="width:240px;height:240px">
      <div>
        <div style="font-family:P;font-size:92px;color:#ffcb05;text-shadow:0 12px 0 rgba(0,0,0,.5);line-height:1">SOULLINK</div>
        <div style="font-family:S;font-weight:700;font-size:36px;letter-spacing:6px;color:#bdbbe0;margin-top:24px">TRACKER · BY JONIX</div>
        <div style="font-family:I;font-weight:600;font-size:34px;color:#efeefa;margin-top:26px">Soullink &amp; Nuzlocke tracker · <span style="color:#6cb8ff">live sync</span> · <span style="color:#ff94cc">auto-tracking</span> · OBS overlay</div>
      </div>
    </div>` }
};
const b = await pw.chromium.launch();
for (const [f, p] of Object.entries(pages)) {
  const pg = await (await b.newContext({ viewport: { width: p.w, height: p.h } })).newPage();
  await pg.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${p.html}</body></html>`);
  await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(200);
  await pg.screenshot({ path: path.join(HERE, f) }); console.log(f);
}
await b.close();
