// The 16 city levels of the worlds in space, in the real game, without pictures:
//   node --experimental-vm-modules --no-warnings tools/city-ladder/space-check.js
// 1. Old saves (7 levels there): every city becomes the nearest size, once, and none is short of power that wasn't, or collapses.
// 2. A colony on each world with what its rocket brings climbs the first steps, on panels alone, and one with a nuclear plant the lower half.
// 3. All the way up on each world: the price fits the stores, wants nothing that can't be had, and no step goes without its power.
// (Two players in step while cities climb all 16 levels, on every world: node tools/check.js aries vulcan zeus poseidon)
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { World } = require('../check/world.js');
const KEY = 'map-factory-save-v1', DIR = path.join(__dirname, '..', 'check', 'saves'), NEW = [0, 1, 3, 6, 9, 11, 13, 16];
let bad = 0; const is = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'WRONG', what, more); };
const open = async (text, url = '') => { const w = new World({ url, seed: 7, storage: text ? { [KEY]: text } : {}, allow: /:hover|getClientRects/ }); await w.start(); return w; };
const cities = w => w.call(() => game.buildings.filter(b => (b.type === 'settlement' || b.type === 'ruin') && worldOf(b.i) !== HOME).map(b => ({ i: b.i, up: b.up || 1, name: cityName(b), type: b.type, pop: b.pop || 0, cap: b.type === 'settlement' ? settlementCap(b) : 0 })));
async function saves() {
  for (const f of ['save-v380.json', 'save-v381.json'].map(f => fs.readdirSync(DIR).find(x => x.startsWith(f)))) {
    let text = fs.readFileSync(path.join(DIR, f)); text = (f.endsWith('.gz') ? zlib.gunzipSync(text) : text).toString('utf8');
    let sv = JSON.parse(text); if (sv[KEY]) sv = JSON.parse(sv[KEY]);
    const probe = await open(JSON.stringify(sv)), away = cities(probe), was = {};
    // each old level in turn, full of people as its old housing without power allowed
    away.forEach((c, k) => { const b = sv.buildings.find(b => b[0] === c.i); b[3] = { ...(b[3] || {}), up: was[c.i] = 1 + k % 7 }; });
    const a = await open(JSON.stringify(sv)), one = cities(a);
    is(`${f}: ${away.length} cities in space, each the nearest size`, away.length > 0 && one.length === away.length && one.every(c => c.up === NEW[was[c.i]]), [...new Set(one.map(c => `${was[c.i]}→${c.up} ${c.name}`))].join(', '));
    a.run('saveGame()'); const b = await open(a.call(k => localStorage.getItem(k), KEY)), two = cities(b);
    is('  saved and loaded again: unchanged', JSON.stringify(two.map(c => [c.i, c.up])) === JSON.stringify(one.map(c => [c.i, c.up])));
    a.run('for (let k = 0; k < 600; k++) simTick(0.05)'); const later = cities(a);
    is('  30 seconds on: all still standing, none emptied', later.length === one.length && later.every((c, k) => c.type === one[k].type && c.up === one[k].up && c.pop >= Math.min(one[k].pop, one[k].cap) * 0.7), `${Math.round(one.reduce((s, c) => s + c.pop, 0))} people, then ${Math.round(later.reduce((s, c) => s + c.pop, 0))}`);
    is('  no errors', !a.problems.length, a.problems.slice(0, 2).join());
  }
}
async function climb(key) {
  const w = await open('', '?seed=7&ai=0'); w.run('for (let k = 0; k < 20; k++) simTick(0.05)');
  const J = f => JSON.parse(w.run(`JSON.stringify((() => { ${f} })())`));
  w.run(`game.peakPop = 30000; game.peaks = { ...game.peaks, [ME]: 30000 }; game.landed[ME] = { moon: 1, aries: 1, vulcan: 1, athena: 1, hermes: 1, hephaestus: 1, triton: 1, amphitrite: 1 };
    var L = WORLD['${key}'], qAt = landingNear('rocket', L.gx, L.gy, ME, 60);
    arrive({ tx: qAt % W + 0.5, ty: ((qAt / W) | 0) + 0.5, n: 60, kit: { wood: 0, stone: 1000, iron: 1000 }, player: PID });
    var M = game.countries.filter(c => c.alive && c.player === ME && countryWorld(c) === L).pop(), T = game.buildings.find(b => b.type === 'settlement' && countryAt(b.i) === M);
    for (let dy = -22; dy <= 22; dy++) for (let dx = -22; dx <= 22; dx++) { const x = T.i % W + dx, y = ((T.i / W) | 0) + dy, i = inb(x, y) ? idx(x, y) : -1; if (i >= 0 && worldOf(i) === L && isLand(i)) claim(i, M.id); }
    recomputeBuildings(); var qSpot = type => { for (let r = 1; r < 22; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const i = T.i + y * W + x; if ((Math.abs(x) === r || Math.abs(y) === r) && countryAt(i) === M && !canBuild(i, type)) return i; } return -1; };
    var qRun = s => { for (let k = 0; k < s * 20; k++) simTick(0.05); }; qRun(1);`);
  if (!J('return !!T')) return is(`${key}: a colony`, false);
  // on what its rocket brought: panels as needed, bought like a player buys them
  const [panels, lvl, left] = J(`let n = 0; const lv = () => cityLevel(T); for (let k = 0; k < 400; k++) { const s = upgradeStep(lv(), T.i); if (lv() >= 5) break; if (s.power) { const i = qSpot('solar'), had = game.buildings.length; act({ t: 'build', i, type: 'solar' }); if (game.buildings.length === had) break; n++; } else { const was = lv(); act({ t: 'upgrade', i: T.i }); if (lv() === was) break; } }
    return [n, lv(), [Math.round(M.res.stone), Math.round(M.res.iron)]];`);
  const need = L => J(`const p = []; for (let l = 2; l <= 8; l++) p.push(Math.ceil(levelMW(l, T.i) / genOn('solar', L))); return p;`);
  is(`${key}: a new colony climbs on its landing goods and panels alone`, lvl >= (['athena', 'hermes', 'hephaestus'].includes(key) ? 4 : ['triton', 'amphitrite'].includes(key) ? 3 : 5), `to ${J('return cityName(T)')} (level ${lvl}) with ${panels} panels, ${left.join('/')} stone/iron left; panels for levels 2-8: ${need().join(' ')}`);
  // a nuclear plant: up to 15, each price within what this one city stores
  w.run(`{ const i = qSpot('nuclear'); placeBuilding(i, 'nuclear'); recomputeBuildings(); }`);
  const [top, over, dark] = J(`const over = [], dark = []; for (let k = 0; k < 20; k++) { const l = cityLevel(T), s = upgradeStep(l, T.i); if (!s || s.lock) break; for (const r of CARGO_RES) M.res[r] = 0; M.res.uranium = 1e5; qRun(0.2);
      for (const r in s.cost) { if (r === 'wood' || s.cost[r] > M.store[r]) over.push([l + 1, r]); M.res[r] = s.cost[r]; } M.res.uranium = 1e5; if (upgradeStep(l, T.i).power) dark.push(l + 1); act({ t: 'upgrade', i: T.i }); if (cityLevel(T) !== l + 1) break; }
    return [cityLevel(T), over, dark];`);
  is(`${key}: one nuclear plant carries it to level 15, every price fits its own stores`, top === 15 && !over.length && !dark.length, JSON.stringify([top, over, dark]));
  is(`${key}: level 16 waits for the empire and a fusion plant`, J(`game.peakPop = game.peaks[ME] = 100; return !!levelLock(16, T.i);`), J('return levelLock(16, T.i)'));
  w.run(`game.peakPop = game.peaks[ME] = 30000; M.people += 25000; qRun(1); placeBuilding(qSpot('fusion'), 'fusion'); recomputeBuildings(); qRun(1); M.res.helium = M.res.uranium = 1e4; M.res.stone = M.res.iron = 9e3;`);
  w.run(`act({ t: 'upgrade', i: T.i }); qRun(5)`);
  is(`${key}: with them it becomes ${J('return L.topCity')}`, J('return cityLevel(T) === 16 && cityName(T) === L.topCity && !upgradeStep(16, T.i)'), J('return [levelLock(16, T.i), peakOf(ME)]').join(' '));
  is(`${key}: no errors`, !w.problems.length, w.problems.slice(0, 2).join());
}
(async () => {
  const only = process.argv.slice(2); if (!only.length || only.includes('saves')) await saves();
  for (const k of ['moon', 'aries', 'vulcan', 'athena', 'hermes', 'hephaestus', 'triton', 'amphitrite']) if (!only.length || only.includes(k)) await climb(k);
  console.log(bad ? bad + ' WRONG' : 'all as it should be'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(String(e.stack).slice(0, 1200)); process.exit(1); });
