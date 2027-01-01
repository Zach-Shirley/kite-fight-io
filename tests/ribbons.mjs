// node tests/ribbons.mjs: runs the real game.js on a stand-in page and checks the loose kites and their ribbons.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export function boot(file, seed = 1) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const any = () => new Proxy(function () {}, { get: (o, k) => (k in o ? o[k] : k === Symbol.toPrimitive ? () => 0 : any()), set: (o, k, v) => { o[k] = v; return true; }, apply: () => any() });
  const els = {}, on = {};
  const el = (id) => (els[id] ??= { id, hidden: false, textContent: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, addEventListener(t, f) { (on[id + ':' + t] ??= []).push(f); }, getContext: () => any(), blur() {} });
  const store = {}, M = {}; for (const k of Object.getOwnPropertyNames(Math)) M[k] = Math[k];
  M.random = rnd;
  const win = { innerWidth: 1000, innerHeight: 700, devicePixelRatio: 1, addEventListener() {}, clearTimeout() {}, setTimeout: () => 0 };
  const ctx = vm.createContext({ window: win, innerWidth: 1000, innerHeight: 700, Math: M, console, performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame() {}, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: el, querySelectorAll: () => [], addEventListener() {}, documentElement: { addEventListener() {} }, fullscreenEnabled: false } });
  vm.runInContext(readFileSync(file, 'utf8'), ctx);
  store['kite-fight-io-muted'] = '1';
  return { api: win.__kite, els, store, play: () => on['play:click'][0]() };
}

const here = fileURLToPath(import.meta.url);
if (process.argv[1] && here.toLowerCase() === fileURLToPath(new URL('file:///' + process.argv[1].replace(/\\/g, '/'))).toLowerCase()) {
  let n = 0, bad = 0;
  const ok = (what, v) => { n++; if (!v) { bad++; console.log('FAIL', what); } };
  const fresh = (seed) => { const g = boot(new URL('../game.js', import.meta.url), seed); g.play(); const me = g.api.kites()[0]; me.bows[1] = 0; me.tied.length = 0; return { ...g, ks: g.api.kites(), me }; }; // without the first rounds' starting ribbon
  // leave only the player and one far-off rival, in still air
  const alone = (g) => { g.ks.forEach((k, i) => { if (i > 1) k.alive = false; }); const r = g.ks[1]; r.x = 1500; r.y = 0; r.trail.length = 0; r.trail.push({ x: 1500, y: 0 }); return r; };
  const at = (d, k) => { d.x = k.x; d.y = k.y; d.vx = d.vy = 0; d.t = d.life - 1; };

  { const g = fresh(1), L = g.api.loose(); ok('a round starts with a loose kite near the player', L.some((d) => Math.hypot(d.x - g.me.x, d.y - g.me.y) < 340)); }
  { const g = fresh(2); alone(g); const L = g.api.loose(); L.splice(1); L[0].kind = 0; at(L[0], g.me); g.api.tick(1 / 60);
    ok('touching a loose kite ties its ribbon on', g.me.bows[0] === 1 && g.me.tied.length === 1 && L.length === 0);
    const x = g.me.x, y = g.me.y; g.api.aim(Math.cos(g.me.ang), Math.sin(g.me.ang)); for (let i = 0; i < 60; i++) g.api.tick(1 / 60);
    ok('Swift is 7% faster', Math.abs(Math.hypot(g.me.x - x, g.me.y - y) / 175 - 1.07) < 0.01); }
  { const g = fresh(3); alone(g); const L = g.api.loose(); L.splice(1); g.me.bows[1] = 3; g.me.tied.push(1, 1, 1); L[0].kind = 1; at(L[0], g.me); const len = g.me.len; g.api.tick(1 / 60);
    ok('a fourth of one kind gives string instead', g.me.bows[1] === 3 && g.me.tied.length === 3 && g.me.len - len >= 60); }
  { // the same crossing, 40 units behind the kite: deadly with no ribbon, only a snip with three Strong ones
    const cross = (strong) => { const g = fresh(4), r = alone(g), me = g.me; g.api.loose().length = 0; for (let i = 0; i < 200; i++) g.api.tick(1 / 60);
      me.x = 0; me.y = 0; me.ang = 0; g.api.aim(1, 0); me.len = 200; me.trail = Array.from({ length: 28 }, (_, i) => ({ x: -i * 7, y: 0 })); me.bows[1] = strong;
      r.x = -40; r.y = -2; r.ang = Math.PI / 2; r.tx = -40; r.ty = 500; r.think = 9; r.wob = 0; for (let i = 0; i < 6 && me.alive; i++) g.api.tick(1 / 60); return { alive: me.alive, len: me.len, loose: g.api.loose().length }; };
    const a = cross(0), b = cross(3);
    ok('a cut near the kite is deadly and sets the kite loose', !a.alive && a.loose === 1);
    ok('Strong turns that cut into a snip', b.alive && b.len < 100); }
  { const g = fresh(7), r = alone(g), me = g.me; g.api.loose().length = 0; for (let i = 0; i < 200; i++) g.api.tick(1 / 60); g.api.loose().length = 0;
    me.x = 0; me.y = 0; me.ang = 0; g.api.aim(1, 0); me.len = 200; me.trail = Array.from({ length: 28 }, (_, i) => ({ x: -i * 7, y: 0 })); me.bows[0] = 1; me.tied.push(0);
    r.x = -30; r.y = -2; r.ang = Math.PI / 2; r.tx = -30; r.ty = 500; r.think = 9; r.wob = 0; for (let i = 0; i < 6; i++) g.api.tick(1 / 60);
    ok('a ribbon saves you from a deadly cut and comes loose', me.alive && me.tied.length === 0 && me.bows[0] === 0 && g.api.loose().some((d) => d.kind === 0)); }
  { const g = fresh(5); alone(g); const L = g.api.loose(); L.splice(1); L[0].x = -900; L[0].y = -900; L[0].t = 0.5; for (let i = 0; i < 60; i++) g.api.tick(1 / 60); ok('a loose kite nobody catches is gone in the end', L.length === 0); }
  { const g = fresh(6); for (let i = 0; i < 60 * 60 && g.api.state.running; i++) g.api.tick(1 / 60); ok('rivals catch ribbons too', g.ks.some((k) => !k.isPlayer && k.tied.length > 0)); }
  const inSky = (i, seed) => { const g = boot(new URL('../game.js', import.meta.url), seed); g.api.pickSky(i); g.play(); return { ...g, ks: g.api.kites(), me: g.api.kites()[0] }; };
  { const g = inSky(1, 8); alone(g); g.api.loose().length = 0; g.api.streaks().forEach((q) => { q.x = -1500; q.y = 0; }); const me = g.me; me.x = 620; me.y = 0; me.ang = Math.PI / 2; g.api.aim(0, 1);
    const a = Math.atan2(me.y, me.x); for (let i = 0; i < 30; i++) g.api.tick(1 / 60); ok('a river carries you along it', (Math.atan2(me.y, me.x) - a) * 620 > 140); }
  { const g = inSky(2, 9); alone(g); const me = g.me; for (let i = 0; i < 60 * 100; i++) { me.x = 0; me.y = 0; g.api.tick(1 / 60); g.api.loose().length = 0; }
    ok('the storm closes in', g.api.calm < 1100 && g.api.calm > 520); g.ks[1].alive = true; g.api.streaks().forEach((q) => { q.x = 0; q.y = 0; }); me.x = 1500; me.y = 0; me.len = 300; const l = me.len; for (let i = 0; i < 60; i++) g.api.tick(1 / 60); ok('and burns string outside the calm', me.len < l - 15); }
  { const g = boot(new URL('../game.js', import.meta.url), 10); g.store['kite-fight-io-best'] = '777'; g.api.pickSky(2); ok('each sky keeps its own best', !g.els.best.textContent); g.api.pickSky(0); ok('Blue Sky keeps the old best', g.els.best.textContent.includes('777')); g.play(); g.api.pickSky(1); ok('the sky cannot change mid-round', g.api.sky === 0); }
  { const g = boot(new URL('../game.js', import.meta.url), 11), had = [], R = g.api; for (let i = 0; i < 4; i++) { g.play(); had.push(R.kites()[0].tied.length); R.kites()[0].alive = false; R.tick(1 / 60); }
    ok('the first three rounds start with a ribbon on, later ones do not', had.join() === '1,1,1,0'); }
  console.log(`${n - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
}
