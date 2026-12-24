'use strict';
// What goes wrong in a shared world, and must not stop it: orders no screen would send, an order or a step of the game that
// breaks, and players who leave, are wiped out or are conquered while their rockets fly. Three screens, which must hold the
// same world after each.
const { Room, checkSane, PHONE } = require('./parts.js');

async function trouble() {
  const R = (await new Room(5, '&ai=1').open()), H = R.host;
  const each = (f, ...a) => { for (const s of R.all) s.call(f, ...a); };       // (the same change on every screen)
  const same = what => { for (const w of R.all) checkSane(w); R.compare(`after ${what}`); };
  const must = (ok, what) => { if (!ok) throw new Error(what); };
  await R.to(40);
  const G = await R.join('guest', PHONE), K = await R.join('second');
  G.act({ t: 'spawn' }); K.act({ t: 'spawn' }); await R.on(1);
  must(H.call(() => [0, 1, 2].every(p => myCountries(p).length === 1)), 'Three players should each have a country now');

  // ------------------------------------------------ orders no screen would send
  // a warship of player p's out in space, in the same spot on every screen, and a launch pad with a rocket ready on it
  const ship = p => { const n = 900 + p; each((p, n) => { game.flights.push({ player: p, n, x: DISK.cx - DISK.R - 300, y: DISK.cy + p * 20, vx: -20, vy: 0, a: 0, fuel: 100, throttle: 1, landed: false,
    over: 0, h: 0, vh: 0, gx: 0, gy: 0, gvx: 0, gvy: 0, left: true, crew: 0, kit: { wood: 0, stone: 0, iron: 0 }, trail: [], t: 0, engine: false, pad: null, home: null, ship: true, sn: n, hp: 1, dock: null }); rocketCount = Math.max(rocketCount, n); }, p, n); return n; };
  const ready = i => each(i => { const b = buildingAt(i); b.launch = true; b.rocket = { iron: CFG.rocket.iron, fuel: CFG.rocket.tank }; }, i);
  const newPad = p => { const i = H.call(p => { const c = myCountries(p)[0], [x, y] = tileCenter(game.buildings.find(b => b.type === 'settlement' && countryOf[b.i] === c.id).i); let best = -1; for (let i = 0; i < N; i++) if (countryOf[i] === c.id && !building[i] && isLand(i) && tileDist(i, x, y) > 4 && (best < 0 || tileDist(i, x, y) < tileDist(best, x, y))) best = i; return best; }, p); each(i => { placeBuilding(i, 'pad'); countryAt(i).people += 500; }, i); ready(i); return i; };   // (and people to crew them)
  each(() => { for (const p of [0, 1, 2]) game.peaks[p] = 1e7; });
  const n1 = ship(1), pad1 = newPad(1), tile = G.call(() => { const c = myCountries(ME)[0]; return idx(c.lx | 0, c.ly | 0); });
  const bad = ['length', '__proto__', 'constructor', -1, 1.5, 1e9, null, [], {}, true], cmds = [null, 'x', 7, [], {}];
  for (const v of bad) cmds.push({ t: v }, { t: 'rocket', i: v, to: tile }, { t: 'rocket', i: pad1, to: v }, { t: 'send', i: v, type: 'truck', to: tile }, { t: 'send', i: pad1, type: v, to: v }, { t: 'reroute', id: v, to: v }, { t: 'shipgo', id: v, to: tile }, { t: 'shipgo', id: n1, to: v }, { t: 'wall', s: v, i: tile }, { t: 'wall', s: tile, i: v }, { t: 'unwall', i: v, all: v }, { t: 'build', i: v, type: 'settlement' }, { t: 'build', i: tile, type: v }, { t: 'bridge', s: v, i: tile }, { t: 'bridge', s: tile, i: v },
    { t: 'push', x: v, y: 5 }, { t: 'fire', x: v, y: v, w: v }, { t: 'fire', ship: v }, { t: 'fire', sp: 1, x: v, y: 5 }, { t: 'laser', id: v, on: true }, { t: 'paste', x: 5, y: 5, items: [v] }, { t: 'paste', x: tile % H.run('W'), y: (tile / H.run('W')) | 0, items: [{ dx: v, dy: v, type: v }] },
    { t: 'shuttle', i: v, to: v }, { t: 'land', id: v }, { t: 'steer', v: 'f', id: n1, k: v }, { t: 'throttle', id: n1, v }, { t: 'engine', id: v, on: v }, { t: 'war', to: v }, { t: 'truce', to: v }, { t: 'untruce', to: v }, { t: 'truceAns', from: v, yes: v },
    { t: 'name', name: v }, { t: 'clearOrders', c: v }, { t: 'spawn', x: v, y: v }, { t: 'rejoin', x: v, y: v }, { t: 'dock', i: v, a: v }, { t: 'ferry', i: v, on: v });
  for (const c of cmds) G.run(`NET.act(${JSON.stringify(c)})`);
  for (const t of [null, {}, { toString: 1 }, 5]) R.wire.peers.get('guest').actions.chat.send(t);
  await R.on(6);
  same('orders that make no sense');

  // ------------------------------------------------ an order, and a step, that break partway: every screen goes on, and alike
  for (const s of R.all) s.run(`window.faults = 0; { const real = reportError, halt = haltPushes, pops = stepPops; reportError = e => { if (e.message === 'on purpose') window.faults++; else real(e); };
    haltPushes = () => { game.countries[0].people += 7; throw new Error('on purpose'); }; stepPops = dt => { if (window.breakStep) throw new Error('on purpose'); pops(dt); }; window.mend = () => { haltPushes = halt; stepPops = pops; }; }`);
  H.act({ t: 'halt' }); await R.on(1); G.act({ t: 'halt' }); await R.on(1);
  must(R.all.every(s => s.run('window.faults') === 2), 'An order that breaks should be reported once on every screen, by guests too');
  for (const s of R.all) s.run('window.breakStep = true');
  const was = H.step; await R.on(2);
  must(R.all.every(s => s.run('window.faults') === 2 + H.step - was), 'A step that breaks should be reported once on every screen');
  for (const s of R.all) s.run('window.breakStep = false; window.mend()');
  same('an order and a step that broke');

  // ------------------------------------------------ a colony on the Moon beside home's rim, in the grid only
  const seen = H.call(() => {
    const at = (w, y) => { for (let d = 0; d < 400; d++) for (const x of [W / 2 - d | 0, W / 2 + d | 0]) if (inb(x, y) && isLand(idx(x, y)) && worldOf(idx(x, y)) === w) return { alive: true, tiles: 900, player: w === HOME ? 8 : 0, lx: x, ly: y, box: [x, y, x, y] }; };
    let y0 = ND / W - 1, y1 = MOON.y0; while (!at(HOME, y0)) y0--; while (!at(WORLD.moon, y1)) y1++;
    const bot = at(HOME, y0), moon = at(WORLD.moon, y1), near = { ...bot, player: 0 }, was = game.countries, look = C => { game.countries = [bot, C]; return [...botNeighbours([bot], 8).keys()].length + (botFoeAt(bot, new Set([0])) ? 1 : 0); };
    try { return [look(moon), look(near)]; } finally { game.countries = was; }
  });
  must(seen[0] === 0 && seen[1] === 2, `An AI player at home's rim should see a neighbour at home, and none on the Moon: it sees ${seen}`);

  // ------------------------------------------------ rockets on their way, while their player leaves, comes back, is wiped out
  const flights = p => H.call(p => game.flights.filter(f => f.player === p && !f.done && !f.ship && f.trip).length, p), colonies = p => H.call(p => myCountries(p).filter(c => countryWorld(c) !== HOME).length, p);
  each(() => { game.landed[1] = game.landed[2] = Object.fromEntries(Object.keys(WORLD).map(k => [k, 1])); });
  // (two each: to the Moon and to a world far off, each player's a good way from the other's)
  const land = k => H.call(k => { const w = AWAY[k % 2]; return landingNear('rocket', w.gx + (k < 2 ? -30 : 30), w.gy, 1, 25); }, k);
  const pads = { 1: [pad1, newPad(1)], 2: [newPad(2), newPad(2)] };
  for (const [w, p] of [[G, 1], [K, 2]]) for (const k of [0, 1]) { ready(pads[p][k]); w.act({ t: 'rocket', i: pads[p][k], to: land(2 * p - 2 + k) }); await R.on(0.5); }
  for (const p of [1, 2]) must(flights(p) === 2, `Player ${p} should have two rockets on their way, not ${flights(p)}`);
  same('two rockets each sent off');
  const gone = w => { R.guests.splice(R.guests.indexOf(w), 1); R.wire.leave(w.name); };
  gone(G); await R.on(3); same('a player leaving with rockets in flight');
  each(() => { const f = game.flights.find(f => f.player === 1 && f.trip && f.trip.to === MOON.num); f.trip.t0 = game.time + 1 - f.trip.dur; }); await R.on(3);   // (a second from there)
  must(flights(1) === 1 && colonies(1) === 1, `The rocket of a player who left should land and found its colony, and the other fly on: ${flights(1)} in flight, ${colonies(1)} colonies`);
  const back = await R.join('guest', { ...PHONE, storage: Object.fromEntries(G.page.store) });
  must(back.run('ME') === 1 && back.call(() => game.flights.filter(f => f.player === ME && f.trip).length) === 1 && back.call(() => myCountries(ME).length) === 2, 'A player who comes back should have their empire, their colony and their rocket again');
  ready(pads[1][0]); back.act({ t: 'rocket', i: pads[1][0], to: tile }); await R.on(1);
  must(flights(1) === 2, 'A player who came back should be able to send a rocket'); same('that player coming back');

  // conquered: every tile taken by the host, as a push takes them
  each(() => { const C = myCountries(0)[0]; for (let i = 0; i < ND; i++) if (owner[i] === 3) { playerLose(i); claim(i, C.id); } }); await R.on(3);
  must(!H.call(() => myCountries(2).length) && !flights(2).length, 'A conquered player should have no country and no rocket left: ' + JSON.stringify([H.call(() => myCountries(2)), flights(2)]).slice(0, 300)); same('a player conquered with rockets in flight');
  // wiped out: a bomb on every city
  each(() => { for (const b of game.buildings.filter(b => owner[b.i] === 2 && b.type === 'settlement')) explode(b.i % W, b.i / W | 0, { w: 'nuke', ai: -1, player: 0 }); }); await R.on(3);
  must(!H.call(() => myCountries(1).length) && !flights(1).length, 'A player with no city left should have no country and no rocket left'); same('a player wiped out with rockets in flight');
  for (const w of [K, back]) { w.act({ t: 'rejoin' }); await R.on(1); must(H.call(p => myCountries(p).length, w.run('ME')) === 1, `${w.name} should be able to start again`); }
  same('both starting again');

  // ------------------------------------------------ a shuttle whose pad is destroyed or taken while it is on its way
  // a pad at home and one in each of two colonies of the guest's on the Moon
  const moonPads = () => {
    for (const b of game.buildings.filter(b => b.type === 'pad')) removeBuilding(b.i);
    asPlayer(1, () => { for (const d of [-40, 40]) if (myCountries(1).length < 3) arrive({ tx: MOON.gx + d + 0.5, ty: MOON.gy + 0.5, n: 200, kit: { wood: 150, stone: 150, iron: 150 }, player: 1 }); }); recomputeNetwork();
    const put = C => { for (let i = 0; i < N; i++) if (countryOf[i] === C.id && !building[i] && isLand(i)) { placeBuilding(i, 'pad'); return i; } }, mine = myCountries(1);
    return [mine.find(C => countryWorld(C) === HOME), ...mine.filter(C => countryWorld(C) !== HOME)].map(put);
  };
  const links = () => H.call(() => game.links.filter(L => L.kind === 'rocket').map(L => [L.a, L.b, L.next ?? null, L.dir]));
  const lose = { destroyed: i => removeBuilding(i), taken: i => { const C = myCountries(0)[0]; playerLose(i); claim(i, C.id); } };
  for (const how in lose) for (const which of ['the pad it flies to', 'the pad it goes to next', 'its home pad']) {
    const [home, a, b] = H.call(moonPads); for (const g of R.guests) g.call(moonPads);
    must(a != null && b != null, 'Two colonies on the Moon should have a pad each');
    back.act({ t: 'shuttle', i: home, to: a }); await R.on(0.2);
    each(h => { const p = buildingAt(h); p.launch = false; p.rocket = { iron: CFG.rocket.iron, fuel: CFG.rocket.tank }; }, home); await R.on(1);
    back.act({ t: 'shuttle', i: home, to: b }); await R.on(0.2);
    must(JSON.stringify(links()) === JSON.stringify([[home, a, b, 1]]) && H.call(() => game.links.some(L => L.kind === 'rocket' && L.t > 0)), `A shuttle should be on its way, with another colony to go to next: ${JSON.stringify(links())}`);
    each(lose[how], which === 'its home pad' ? home : which === 'the pad it flies to' ? a : b); await R.on(1);
    each(() => { for (const L of game.links) if (L.kind === 'rocket') { L.t = 0.01; L.dir = -1; } }); await R.on(3);
    const now = JSON.stringify(links()), what = `${which} ${how}`;
    must(now === (which === 'the pad it goes to next' ? JSON.stringify([[home, a, null, 1]]) : '[]'), `With ${what}, the shuttle is left as ${now}`);
    if (which === 'the pad it flies to') { back.act({ t: 'shuttle', i: home, to: b }); await R.on(0.5); must(JSON.stringify(links()) === JSON.stringify([[home, b, null, 1]]), 'The pad should be able to supply the other colony after that'); }
    same(what);
  }
  return { points: [] };
}
module.exports = { trouble };
