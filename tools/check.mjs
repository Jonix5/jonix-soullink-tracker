// Usage: node check.mjs <path-to-html>
// 1) extracts the inline <script> and syntax-checks it with node --check
// 2) runs the jsdom smoke test (smoke.mjs) against the file
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file) { console.error('usage: node check.mjs <html>'); process.exit(2); }
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no inline <script> found'); process.exit(1); }
const inline = path.join(here, '_inline.js');
fs.writeFileSync(inline, m[1]);
const chk = spawnSync(process.execPath, ['--check', inline], { encoding: 'utf8' });
if (chk.status !== 0) { console.log('SYNTAX ERROR\n' + chk.stderr); process.exit(1); }
console.log('SYNTAX OK');
// duplicate top-level declarations (const/let/function) are a classic single-file merge bug
const decl = /^(?:const|let|function|async function)\s+([A-Za-z_$][\w$]*)/gm;
const seen = new Map(); let dup = [];
let mm; while ((mm = decl.exec(m[1]))) { const n = mm[1]; seen.set(n, (seen.get(n) || 0) + 1); }
for (const [n, c] of seen) if (c > 1) dup.push(n + ' x' + c);
if (dup.length) { console.log('DUPLICATE TOP-LEVEL DECLARATIONS: ' + dup.join(', ')); process.exit(1); }
console.log('NO DUPLICATE DECLARATIONS');
const smoke = spawnSync(process.execPath, [path.join(here, 'smoke.mjs'), file], { encoding: 'utf8', timeout: 90000 });
process.stdout.write(smoke.stdout || '');
process.stdout.write(smoke.stderr || '');
process.exit(smoke.status ?? 1);
