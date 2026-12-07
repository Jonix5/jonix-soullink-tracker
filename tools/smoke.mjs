// Headless smoke test for soullink-tracker.html: loads the page in jsdom with a stubbed
setTimeout(() => { console.log("TIMEOUT: harness did not finish in 40s"); process.exit(2); }, 40000);
// Supabase client, boots into a room with sample state, and renders every tab.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
const file = process.argv[2];
const html = fs.readFileSync(file, 'utf8');
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {});
vc.on('log', () => {});
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html',
  runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {};
    window.confirm = () => true; window.alert = () => {};
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    // Stub supabase client
    let stored = JSON.parse(JSON.stringify(sample));
    const tbl = {
      select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
  }
});
const { window } = dom;
// Execute inline scripts manually (runScripts outside-only doesn't run <script> tags) so we control timing
const scripts = [...window.document.querySelectorAll('script:not([src])')];
for (const s of scripts) { try { window.eval(s.textContent); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));
try {
  // Skip boot animation: go straight to boot()
  if (typeof window.boot === 'function') { await window.boot(); }
  // Render every tab
  for (const tab of [...window.document.querySelectorAll('.tab')]) { tab.click(); await new Promise(r => setTimeout(r, 20)); }
  const checks = {
    linksRows: window.document.querySelectorAll('#linksBody .lrow[data-link-id]').length,
    graveyardRows: window.document.querySelectorAll('#graveyardBody .uc-grave').length,
    teamBoxes: window.document.querySelectorAll('#teamGrid1 .team-box').length,
    dexFamilies: window.document.querySelectorAll('#dexList .family-row').length,
    capText: window.document.getElementById('capBarFightName')?.textContent,
    banner: window.document.getElementById('pkmnBanner')?.textContent,
  };
  console.log('CHECKS', JSON.stringify(checks));
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
await new Promise(r => setTimeout(r, 600));
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 3).join(' | '))); process.exit(1); }
console.log("SMOKE OK"); process.exit(0);
