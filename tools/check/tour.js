'use strict';
// One of everything, through the game's own commands, in a shared world: the host (a computer) and a friend (a phone)
// build every building, upgrade, demolish, fire every weapon, send trucks, boats and rockets, settle the Moon, build a warship, trade
// truces and wars. Most refusals in the game are only a message on the screen, so each order is judged by what it did.
// After every chapter both screens must hold the same world. Each far world has a run of its own at the end of this file.
const { Room, peek, fields, checkSane, PHONE, saveAndLoad } = require('./parts.js');
const { screens, farScreens } = require('./screens.js');

// ---- run inside the game: finding somewhere to put things (canBuild is the game's own answer)
const spotFor = (type, on = 'base') => {
  const mine = myCountries(ME).filter(c => countryWorld(c).key === on).sort((a, b) => b.tiles - a.tiles);
  // (a port: on the open sea, not on a pond no boat gets out of)
  let sea = null;
  if (type === 'port' && on === 'base') {
    let deep = -1;
    for (let i = 0; i < ND; i++) if (biome[i] === OCEAN && (deep < 0 || oceanDist[i] > oceanDist[deep])) deep = i;
    sea = new WayFlood('boat', HOME, [deep], ME, true); sea.run();
  }
  const pond = i => { const t = openNear('boat', i % W + 0.5, ((i / W) | 0) + 0.5, ME, 8); return t < 0 || sea.secs(t) === Infinity; };
  for (const c of mine) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < N; i++) {
      if (owner[i] !== ME + 1 || countryOf[i] !== c.id || canBuild(i, type)) continue;
      const d = (i % W - c.lx) ** 2 + (((i / W) | 0) - c.ly) ** 2;
      if (d < bd && !(sea && pond(i))) { bd = d; best = i; }
    }
    if (best >= 0) return best;
  }
  return -1;
};
// a good first landing on world `key`: between its fuel (helium-3 where no fuel is made) and the nearest iron (or other ore, where there is none)
const firstSpot = key => {
  const w = WORLD[key], D = deposits.slice(w.dep0, w.dep1).filter(d => d.tiles.length > 5), kind = t => D.filter(d => d.type === t);
  const far = (d, list) => Math.min(...list.map(o => Math.hypot(o.cx - d.cx, o.cy - d.cy)));
  const near = d => ['iron', 'stone'].filter(t => kind(t).length).reduce((m, t) => Math.max(m, far(d, kind(t))), 0);
  const d = kind(makesFuel(w) ? 'ice' : 'helium').sort((a, b) => near(a) - near(b))[0], o = (kind('iron').length ? kind('iron') : D.filter(q => q.type !== d.type)).sort((a, b) => far(d, [a]) - far(d, [b]))[0];
  return landingNear('rocket', d.cx + (o.cx - d.cx) * 0.3 + 0.5, d.cy + (o.cy - d.cy) * 0.3 + 0.5, ME, 20);
};
// free land a truck or boat of player pid can get to from (x, y), well clear of that player's own (or the two lands would soon be
// one, with no supply line between them) and of `not`; onIce: at a pole
const wayOut = (kind, pid, x, y, onIce, not) => {
  let tried = 0;
  for (let r = 50; r < 900; r += 7) for (let a = 0; a < 40; a++) {
    const X = Math.round(x + r * Math.cos(a / 6.4)), Y = Math.round(y + r * Math.sin(a / 6.4));
    if (X < 9 || Y < 9 || X >= W - 9 || Y >= DISK_H - 9) continue;
    const i = idx(X, Y);
    if (landingAt(i, pid).how !== 'found' || (onIce && biome[i] !== ICE) || !stopsFor(kind, i).length || (not != null && Math.hypot(X - not % W, Y - not / W) < 20)) continue;
    let near = false;
    for (let b = 0; b < 16 && !near; b++) for (const q of [15, 30, 45]) { const u = Math.round(X + q * Math.cos(b * Math.PI / 8)), v = Math.round(Y + q * Math.sin(b * Math.PI / 8)); if (inb(u, v) && owner[idx(u, v)] === pid + 1) near = true; }
    if (near) continue;
    if (findWay(kind, x, y, i, pid)) return i;
    if (++tried > 80) return -1;
  }
  return -1;
};
const at = i => { const b = buildingAt(i); return b ? { type: b.type, up: b.up || 0, lvl: b.lvl || 0, paused: !!b.paused, shots: b.shots || 0, rocket: b.rocket ? b.rocket.fuel : -1, ship: b.ship ? [b.ship.built, b.ship.fuel] : null, owner: owner[i] - 1 } : null; };

// ---- a shared world of two players with people, goods and land enough for anything, and the ways to order and to look
async function begin() {
  const R = (await new Room(5, '&ai=6').open()).made();
  const said = [];
  const why = w => w.run(`(() => { const t = document.getElementById('toast'); return t ? t.textContent.trim().slice(0, 160) : ''; })()`);
  // give an order as player w, let a moment pass on every screen, and see (on the host's) that it happened
  const order = async (w, what, cmd, did, args = [], wait = 0.5) => {
    const had = wealth(w);
    w.act(cmd); await R.on(wait);
    if (!R.host.call(did, ...args)) throw new Error(`${w.name}: "${what}" did nothing. Command ${JSON.stringify(cmd)}; the game says: "${why(w)}"`);
    said.push(what);
    // what it cost (with what came in meanwhile): so a price that changes is found, and named by the order
    const now = wealth(w), spent = {};
    for (const k in now) { const d = Math.round((now[k] - had[k]) * 100) / 100; if (Math.abs(d) >= 1) spent[k] = d; }
    R.points.push({ order: `${w.name}: ${what}`, step: R.host.step, spent });
  };
  const wealth = w => R.host.call(pid => { const t = { people: 0 }; for (const c of myCountries(pid)) { t.people += c.people; for (const r in c.res) t[r] = (t[r] || 0) + c.res[r]; } return t; }, w.run('ME'));
  const put = async (w, type, on = 'base') => {
    const i = w.call(spotFor, type, on), there = on === 'base' ? '' : w.call(k => ' on ' + WORLD[k].the, on);
    if (i < 0) throw new Error(`${w.name}: the game allows a ${type} nowhere${there || ' on their land'}`);
    await order(w, `build ${type}${there}`, { t: 'build', i, type }, (i, type, pid) => { const b = buildingAt(i); return !!b && b.type === type && owner[i] === pid + 1; }, [i, type, w.run('ME')]);
    return i;
  };
  const until = async (what, f, args, seconds) => {
    for (let s = 0; s < seconds; s += 2) { if (R.host.call(f, ...args)) return; await R.on(2); }
    throw new Error(`${what}: still not so after ${seconds} seconds of game time`);
  };
  const same = (chapter, last) => { for (const w of R.all) checkSane(w); R.compare(`after ${chapter}`); R.points.push({ after: chapter, ...peek(R.host), ...(last && { 'every field': fields(R.host) }) }); };
  const H = R.host;
  const each = (f, ...a) => { for (const s of R.all) s.call(f, ...a); };       // (the same change on every screen)
  // send a rocket from this pad to a tile of any world. Its fuel comes by pipe from ice drills at the poles: filled here by hand
  // instead, the same on every screen
  const fuelled = pad => each(i => { const b = buildingAt(i); b.launch = true; b.rocket = { iron: CFG.rocket.iron, fuel: CFG.rocket.tank }; }, pad);
  const fly = async (w, pad, to, what) => {
    fuelled(pad);
    const had = H.call(() => game.flights.map(f => f.n));
    await order(w, what, { t: 'rocket', i: pad, to }, (pid, to, had) => game.flights.some(f => f.player === pid && !had.includes(f.n) && f.trip && f.trip.go.b === to && f.crew >= 2), [w.run('ME'), to, had]);
    return H.call(had => game.flights.find(f => !had.includes(f.n)).n, had);
  };
  // the rest of its way, most of it skipped: it lands by itself
  const lands = async (n, there) => {
    each(n => { const T = game.flights.find(f => f.n === n).trip; if (T.dur > 4) T.t0 = Math.min(T.t0, game.time + 3 - T.dur); }, n);
    await until('a rocket landing on ' + there, n => !game.flights.some(f => f.n === n && !f.done), [n], 10);
  };
  // a rocket that must not go: it stays on its pad
  const refused = async (w, pad, to, what) => { fuelled(pad); await order(w, what + ' (refused)', { t: 'rocket', i: pad, to }, (i, k) => !!buildingAt(i).rocket && game.flights.length === k, [pad, H.run('game.flights.length')]); };

  // ------------------------------------------------ the two players, with people and goods enough for anything
  await R.to(40);
  const G = await R.join('guest', PHONE);
  // (the guest taps a start well away from the host, or the host's people, sent out first, would close it in)
  const start = R.host.call(() => {
    const c = myCountries(0)[0], others = game.countries.filter(o => o.alive && o.tiles);
    let best = null, bs = -1;
    for (let d = 130; d <= 190; d += 10) for (let a = 0; a < 24; a++) {
      const x = Math.round(c.lx + Math.cos(a * Math.PI / 12) * d), y = Math.round(c.ly + Math.sin(a * Math.PI / 12) * d);
      if (!inb(x, y) || spawnFree(x, y, null) || landmass[idx(x, y)] !== landmass[idx(Math.round(c.lx), Math.round(c.ly))]) continue;
      const room = Math.min(...others.map(o => Math.hypot(o.lx - x, o.ly - y)));
      if (room > bs) { bs = room; best = { x, y }; }
    }
    return best;
  });
  await order(G, 'spawn', { t: 'spawn', ...start }, () => myCountries(1).length === 1);
  for (const w of [H, G]) {
    await order(w, 'cheat', { t: 'cheat', god: true, n: 60000 }, pid => isCheater(pid) && myCountries(pid).some(c => c.people > 30000), [w.run('ME')]);
    await order(w, 'name', { t: 'name', name: w.name + ' the first' }, (pid, n) => game.players[pid].name === n, [w.run('ME'), w.name + ' the first']);
  }
  // The cheat makes goods endless, which would hide every price. So it has done its work: what's left is the real rules, for
  // two players who have come far enough to unlock everything and have plenty in store. Set alike on both screens.
  const stock = () => { for (const s of R.all) s.call(() => { game.cheaters = []; for (const pid of [0, 1]) { game.peaks[pid] = 1e7; for (const c of myCountries(pid)) for (const r of CARGO_RES) c.res[r] = Math.max(c.res[r] || 0, 50000); } }); };
  stock();
  // (a truce until the last chapter: at war their mortars would blow up each other's reactors, and half the tour with them)
  await order(H, 'offer a truce', { t: 'truce', to: 'p1' }, () => game.offers.some(o => o.from === 0 && o.to === 1));
  await order(G, 'accept a truce', { t: 'truceAns', from: 0, yes: true }, () => inTruce('p0', 'p1'));
  await order(H, 'AI mood', { t: 'botmood', mood: 'peaceful' }, () => game.botMood === 'peaceful');
  // land: people sent out every way, so there's coast, rock and forest to build on
  for (const w of [H, G]) {
    const [x, y, tiles] = w.call(() => { const c = myCountries(ME)[0]; return [c.lx, c.ly, c.tiles]; });
    for (let a = 0; a < 8; a++) w.act({ t: 'push', x: Math.round(x + 70 * Math.cos(a * Math.PI / 4)), y: Math.round(y + 70 * Math.sin(a * Math.PI / 4)), pct: 12 });
    await R.on(20);
    if (!R.host.call((pid, n) => myCountries(pid).reduce((a, c) => a + c.tiles, 0) > n + 1000, w.run('ME'), tiles)) throw new Error(`${w.name}: sending people out took too little land: from ${tiles} tiles to ${R.host.call(pid => myCountries(pid).reduce((a, c) => a + c.tiles, 0), w.run('ME'))}`);
  }
  await order(H, 'send people', { t: 'push', ...H.call(() => { const i = frontier.values().next().value; return { x: i % W, y: (i / W) | 0 }; }), pct: 20 }, () => game.pushes.some(p => game.countries[p.country].player === 0));
  await order(H, 'stop sending', { t: 'halt' }, () => !game.pushes.some(p => game.countries[p.country].player === 0));
  same('setting out');
  return { R, H, G, said, order, put, until, same, stock, each, fly, lands, refused };
}

async function tour() {
  const { R, H, G, said, order, put, until, same, stock, each, fly, lands } = await begin();

  // ------------------------------------------------ every building on the ground
  const H1 = {}, G1 = {};
  for (const type of ['settlement', 'station', 'port', 'burner', 'charcoal', 'solar', 'nuclear', 'cabin', 'camp', 'mortar', 'turret', 'airdef', 'silo', 'nuke', 'pad']) {
    H1[type] = await put(H, type);
    if (!['burner', 'charcoal', 'cabin', 'mortar', 'nuke'].includes(type)) G1[type] = await put(G, type);
  }
  await order(H, 'rig on a camp', { t: 'build', i: H1.camp, type: 'rig' }, i => buildingAt(i).type === 'rig', [H1.camp]);
  await order(H, 'upgrade city', { t: 'upgrade', i: H1.settlement }, i => buildingAt(i).up >= 1, [H1.settlement]);
  await order(G, 'upgrade city', { t: 'upgrade', i: G1.settlement }, i => buildingAt(i).up >= 1, [G1.settlement]);
  await order(H, 'upgrade city again', { t: 'upgrade', i: H1.settlement }, i => buildingAt(i).up >= 2, [H1.settlement]);
  await order(H, 'upgrade turret', { t: 'upgrade', i: H1.turret }, i => buildingAt(i).lvl >= 1, [H1.turret]);
  await order(H, 'demolish', { t: 'demolish', i: H1.burner }, i => !buildingAt(i), [H1.burner]);
  await order(G, 'demolish', { t: 'demolish', i: G1.station }, i => !buildingAt(i), [G1.station]);
  await order(G, 'demolish somebody else\'s (refused)', { t: 'demolish', i: H1.solar }, i => !!buildingAt(i), [H1.solar]);
  G1.station = await put(G, 'station');
  const paste = H.call(() => { for (const c of myCountries(ME)) for (let i = 0; i < N; i++) if (countryOf[i] === c.id && [0, 1, 2].every(k => !canBuild(i + k, 'solar'))) return i; return -1; });
  await order(H, 'paste', { t: 'paste', ...H.call(i => ({ x: i % W, y: (i / W) | 0 }), paste), items: [0, 1, 2].map(dx => ({ dx, dy: 0, type: 'solar' })) }, i => [0, 1, 2].filter(k => buildingAt(i + k) && buildingAt(i + k).type === 'solar').length >= 2, [paste]);
  // a wall between two spots of theirs, one piece taken down, then the rest
  const wall = H.call(() => { const c = myCountries(ME)[0]; for (let i = 0; i < N; i++) if (countryOf[i] === c.id) for (const j of [i + 8, i + 8 * W]) if (countryOf[j] === c.id) { const p = wallPlan(i, j); if (!p.why && p.fresh.length > 5) return [i, j, p.fresh]; } return null; });
  if (!wall) throw new Error('The game allows a wall nowhere on the host\'s land');
  await order(H, 'build wall', { t: 'wall', s: wall[0], i: wall[1] }, ts => ts.every(i => wallAt[i]), [wall[2]]);
  await order(G, 'take down somebody else\'s wall (refused)', { t: 'unwall', i: wall[2][0], all: true }, ts => ts.every(i => wallAt[i]), [wall[2]]);
  await order(H, 'take down a piece of wall', { t: 'unwall', i: wall[2][0] }, ts => !wallAt[ts[0]] && ts.slice(1).every(i => wallAt[i]), [wall[2]]);
  await order(H, 'take down a wall', { t: 'unwall', i: wall[2][2], all: true }, ts => !ts.slice(1).some(i => wallAt[i]), [wall[2]]);
  same('building');

  // ------------------------------------------------ trucks and boats: sent to a place, they find their own way there and settle
  const sea = H.call(() => { for (let i = 0; i < W * DISK_H; i++) if (biome[i] === OCEAN && i % W > 50) return i; });
  await order(H, 'send a truck into the sea (refused)', { t: 'send', i: H1.station, type: 'truck', to: sea }, () => !game.expeditions.some(e => e.player === 0));
  for (const [w, depot, type, onIce] of [[H, H1.station, 'truck'], [G, G1.port, 'boat'], [H, H1.port, 'boat'], [G, G1.station, 'truck', true]]) {
    const pid = w.run('ME'), pick = (x, y, not) => {
      const i = H.call(wayOut, type, pid, x, y, !!onIce, not);
      if (i < 0) throw new Error(`This seed has no free ${onIce ? 'ice' : 'land'} left that ${w.name}'s ${type} can get to: pick another seed in tools/check/tour.js`);
      return i;
    };
    let to = pick(...H.call(i => tileCenter(i), depot));
    await order(w, 'launch ' + type, { t: 'send', i: depot, type, to }, (pid, type, to) => game.expeditions.some(e => e.player === pid && e.kind === type && !e.done && e.to === to && e.way), [pid, type, to]);
    const id = H.call(pid => game.expeditions.find(e => e.player === pid && !e.done).id, pid);
    const where = () => H.call(id => { const e = game.expeditions.find(e => e.id === id); return [e.x, e.y]; }, id);
    const [x0, y0] = where();
    await R.on(4);
    const [x1, y1] = where();
    if (Math.hypot(x1 - x0, y1 - y0) < 1) throw new Error(`${w.name}'s ${type} did not move after it was sent`);
    if (w === H) { to = pick(x1, y1, to); await order(w, `send the ${type} elsewhere`, { t: 'reroute', id, to }, (id, to) => game.expeditions.find(e => e.id === id).to === to, [id, to]); }
    // (the rest of its way, but for the last second, driven at once on every screen)
    each(id => { const e = game.expeditions.find(e => e.id === id); while (e.way && e.wt < wayLen(e.way) - 1) driveStep(e, 0.05); }, id);
    await until(`${w.name}'s ${type} arriving`, (id, pid, to) => !game.expeditions.some(e => e.id === id && !e.done) && owner[to] === pid + 1, [id, pid, to], 10);
    said.push('settle ' + type);
  }
  G1.drill = await put(G, 'drill');
  // a bridge, from any shore of theirs to free land across the water
  const span = H.call(() => {
    for (let i = 0; i < W * DISK_H; i++) if (owner[i] === ME + 1 && isCoastal(i)) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let d = 2; d < 14; d++) {
      const x = i % W + dx * d, y = ((i / W) | 0) + dy * d;
      if (!inb(x, y)) break;
      const j = idx(x, y), p = isLand(j) && bridgePlan(i, j);
      if (p && !p.why && p.b >= 0) return [i, j];
    }
    return null;
  });
  if (!span) throw new Error('This seed has nowhere for a bridge: pick another seed in tools/check/tour.js');
  await order(H, 'bridge', { t: 'bridge', s: span[0], i: span[1] }, () => game.bridges.length === 1);
  await R.on(20);                                         // (trains and ships set off)
  // short of wood: with a supply line, the order waits for goods, until it is cancelled
  const [poor, free] = H.call(() => {
    for (const L of game.links) for (const e of [L.a, L.b]) {
      const c = countryAt(e);
      if (c && c.player === ME) for (let i = 0; i < N; i++) if (countryOf[i] === c.id && !canBuild(i, 'station')) return [c.id, i];
    }
    return [];
  });
  if (poor === undefined) throw new Error('No train or ship runs between the host\'s countries: stations, harbors or their lines are broken');
  for (const s of R.all) s.call(c => { game.countries[c].res.wood = 0; }, poor);
  await order(H, 'order a station without wood', { t: 'build', i: free, type: 'station' }, (c, i) => !buildingAt(i) && !!game.countries[c].orders, [poor, free], 0.1);
  await order(H, 'cancel waiting goods', { t: 'clearOrders', c: poor }, c => !game.countries[c].orders, [poor], 0.1);
  stock();
  same('travelling');

  // ------------------------------------------------ war
  const foe = H.call(() => game.players.findIndex((p, k) => k > 1 && p && myCountries(k).length));
  await order(H, 'declare war', { t: 'war', to: 'p' + foe }, f => !!game.pwar[tkey('p0', 'p' + f)], [foe]);
  await order(H, 'add an AI player', { t: 'addbot', skill: 4 }, () => game.bots.length === 7);
  // aim at the nearest thing of somebody else's within reach of each silo
  const target = (w, from, kind) => w.call((from, kind) => {
    const fx = from % W, fy = (from / W) | 0, range = CFG.weapons[kind].range;
    let best = null, bd = Infinity;
    for (const b of game.buildings) {
      if (owner[b.i] < 3 || onMoon(b.i)) continue;
      const x = b.i % W, y = (b.i / W) | 0, d = Math.hypot(x - fx, y - fy);
      if (d < bd && d > 30 && !truceInBlast(x, y, kind, 'p' + ME)) { bd = d; best = [x, y]; }
    }
    if (best && bd <= range) return best;
    for (const f of [0.6, 0.95, 0.8, 0.4]) for (let a = 0; a < 16; a++) {   // (nothing there: any spot that isn't the other player's, whom a truce protects, or its own)
      const x = Math.round(fx + Math.cos(Math.PI / 2 + a * Math.PI / 8) * range * f), y = Math.round(fy + Math.sin(Math.PI / 2 + a * Math.PI / 8) * range * f);
      if (inb(x, y) && y < DISK_H - 5 && !truceInBlast(x, y, kind, 'p' + ME) && owner[idx(x, y)] !== ME + 1) return [x, y];
    }
    return [fx, Math.min(DISK_H - 5, fy + Math.floor(range * 0.6))];
  }, from, kind);
  for (const [w, i, kind] of [[H, H1.silo, 'missile'], [G, G1.silo, 'missile'], [H, H1.nuke, 'nuke']]) {
    const [x, y] = target(w, i, kind), n = R.host.run('game.buildings.reduce((a, b) => a + (b.shots || 0), 0)');
    await order(w, 'fire ' + kind, { t: 'fire', x, y, w: kind }, n => game.missiles.length > 0 && game.buildings.reduce((a, b) => a + (b.shots || 0), 0) > n, [n], 0.2);
    await until(`${w.name}'s ${kind} landing`, () => !game.missiles.length, [], 60);
  }
  if (!H.run('(game.nuked || []).length')) throw new Error('A nuclear bomb landed and left no wasteland');
  same('war', true);

  // ------------------------------------------------ the Moon. A rocket flies there by itself; the warship, further on, is
  // lifted over it by both screens at the same step, since flying it by hand takes a pilot
  await until('a rocket on the pad', i => canFly(buildingAt(i)) || buildingAt(i).rocket && canFly(buildingAt(i)), [H1.pad], 10).catch(() => {});
  await order(H, 'pause pad', { t: 'padpause', i: H1.pad }, i => !!buildingAt(i).paused, [H1.pad]);
  await order(H, 'resume pad', { t: 'padpause', i: H1.pad }, i => !buildingAt(i).paused, [H1.pad]);
  const overMoon = (n, dx, dy) => { for (const s of R.all) s.call((n, dx, dy) => { const f = game.flights.find(f => f.n === n); Object.assign(f, { over: MOON.num, h: 8, vh: 0, gx: MOON.gx + dx, gy: MOON.gy + dy, gvx: 0.2, gvy: 0, engine: false, left: true }); }, n, dx, dy); };
  const helium = H.call(() => { const d = deposits.filter(d => d.type === 'helium' && d.tiles.length && onMoon(d.tiles[0])).map(d => [Math.round(d.cx - MOON.gx), Math.round(d.cy - MOON.gy)]); return d.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); });
  for (const [w, pad, [dx, dy]] of [[H, H1.pad, helium[0]], [G, G1.pad, helium[helium.length - 1]]]) {
    const n = await fly(w, pad, H.call((dx, dy, pid) => landingNear('rocket', MOON.gx + dx + 3.5, MOON.gy + dy + 0.5, pid, 20), dx, dy, w.run('ME')), 'rocket to the Moon');
    await lands(n, 'the Moon');
    if (!H.call(pid => landedOn('moon', pid) && myCountries(pid).some(c => onMoon(idx(Math.floor(c.lx), Math.floor(c.ly)))), w.run('ME'))) throw new Error(`${w.name}'s rocket landed on the Moon and founded no colony there`);
  }
  // people for the colony, then land on the Moon for the star dock's big clear patch
  for (const s of R.all) s.call(() => { for (const pid of [0, 1]) for (const c of myCountries(pid)) if (onMoon(idx(Math.floor(c.lx), Math.floor(c.ly)))) c.people += 3000; });
  stock();
  for (let k = 0; k < 3; k++) {
    const [x, y] = H.call(() => { const c = myCountries(ME).find(c => onMoon(idx(Math.floor(c.lx), Math.floor(c.ly)))); return [Math.round(c.lx), Math.round(c.ly)]; });
    for (const [dx, dy] of [[25, 0], [-25, 0], [0, 25], [0, -25]]) H.act({ t: 'push', x: x + dx, y: y + dy, pct: 20 });
    await R.on(6);
  }
  for (const type of ['settlement', 'solar', 'nuclear', 'extractor', 'rig', 'fusion', 'dock', 'drill', 'silo', 'turret']) if (H.call(spotFor, type, 'moon') >= 0 || !['rig', 'drill'].includes(type)) H1['moon ' + type] = await put(H, type, 'moon');
  H1.fusion = await put(H, 'fusion');                     // (and on the ground, now that they have been to the Moon)
  G1['moon extractor'] = await put(G, 'extractor', 'moon');
  await order(H, 'upgrade Moon city', { t: 'upgrade', i: H1['moon settlement'] }, i => buildingAt(i).up >= 1, [H1['moon settlement']]);
  await order(H, 'shuttle pad to rockets', { t: 'ferry', i: H1.pad, on: false }, i => !!buildingAt(i).launch, [H1.pad]);
  await order(H, 'shuttle pad to supplies', { t: 'ferry', i: H1.pad, on: true }, i => !buildingAt(i).launch, [H1.pad]);
  await R.on(10);
  same('the Moon');

  // ------------------------------------------------ a warship, its laser, and the shot that answers it
  const dock = H1['moon dock'];
  await order(H, 'build a warship', { t: 'dock', i: dock, a: 'build' }, i => !!buildingAt(i).ship, [dock]);
  await order(H, 'pause the dock', { t: 'dock', i: dock, a: 'pause' }, i => !!buildingAt(i).paused, [dock]);
  await order(H, 'resume the dock', { t: 'dock', i: dock, a: 'pause' }, i => !buildingAt(i).paused, [dock]);
  await R.on(5);
  if (!H.call(i => buildingAt(i).ship.built > 0, dock)) throw new Error('The star dock builds nothing with power and goods at hand: ' + JSON.stringify(H.call(i => buildingAt(i), dock)));
  await until('the warship', i => buildingAt(i).ship.built >= 1, [dock], 200);
  for (const s of R.all) s.call(i => { buildingAt(i).ship.fuel = CFG.warship.tank; }, dock);
  await order(H, 'launch the warship', { t: 'dock', i: dock, a: 'launch' }, () => game.flights.some(f => f.ship));
  const ship = H.run('game.flights.find(f => f.ship).n');
  await order(H, 'warship engine', { t: 'engine', id: ship, on: true }, n => !game.flights.find(f => f.n === n).landed, [ship], 1.5);
  await order(H, 'warship throttle', { t: 'throttle', id: ship, v: 0.4 }, n => game.flights.find(f => f.n === n).throttle === 0.4, [ship]);
  const nose = H.call(n => game.flights.find(f => f.n === n).a, ship);
  await order(H, 'steer the warship', { t: 'steer', id: ship, k: H.run('IN.left') }, (n, a) => Math.abs(game.flights.find(f => f.n === n).a - a) > 0.1, [ship, nose]);
  await order(H, 'let go of the keys', { t: 'steer', id: ship, k: 0 }, n => !game.flights.find(f => f.n === n).in, [ship]);
  // into low orbit, and burn the guest's land
  await order(G, 'break a truce', { t: 'untruce', to: 'p0' }, () => !inTruce('p0', 'p1') && !!game.pwar[tkey("p0", "p1")]);
  // (at the guest's land, but clear of their buildings: the silo is needed below)
  const prey = H.call(() => {
    const at = game.buildings.filter(b => owner[b.i] === 2);
    let best = null, bd = -1;
    for (let i = 0; i < W * DISK_H; i++) {
      if (owner[i] !== 2) continue;
      const x = i % W, y = (i / W) | 0, d = Math.min(...at.map(b => Math.hypot(b.i % W - x - 10, ((b.i / W) | 0) - y)));
      if (d > bd) { bd = d; best = [x + 0.5, y + 0.5]; }
    }
    return best;
  });
  for (const s of R.all) s.call((n, x, y) => { const f = game.flights.find(f => f.n === n); Object.assign(f, { over: 0, x: DISK.cx + DISK.R + 60, y: DISK.cy, vx: 0, vy: 0, engine: false, left: true, h: 0, vh: 0 }); }, ship, ...prey);
  const fuel = H.call(n => game.flights.find(f => f.n === n).fuel, ship);
  await order(H, 'laser', { t: 'laser', id: ship, on: true, x: prey[0], y: prey[1] }, (n, fuel) => { const f = game.flights.find(f => f.n === n); return f.las && f.las.on && f.fuel < fuel; }, [ship, fuel], 1.5);
  H.act({ t: 'laser', id: ship, on: true, x: prey[0] + 20, y: prey[1] }); await R.on(2);
  await order(H, 'laser off', { t: 'laser', id: ship, on: false }, n => !game.flights.find(f => f.n === n).las.on, [ship]);
  // over the Moon again and into its dock
  const [dx, dy] = H.call(i => [i % W + 0.5 - MOON.gx, ((i / W) | 0) + 0.5 - MOON.gy], dock);
  overMoon(ship, dx + 4, dy); await R.on(0.2);
  await order(H, 'dock the warship', { t: 'shipdock', id: ship }, (i, n) => !!buildingAt(i).ship && !game.flights.some(f => f.n === n && !f.done), [dock, ship]);
  for (const s of R.all) s.call(i => { buildingAt(i).ship.fuel = CFG.warship.tank; }, dock);
  await order(H, 'launch it again', { t: 'dock', i: dock, a: 'launch' }, () => game.flights.some(f => f.ship && !f.done));
  const again = H.run('game.flights.find(f => f.ship && !f.done).n');
  // low over the guest's silo, which shoots at it
  for (const s of R.all) s.call((n, i) => { const f = game.flights.find(f => f.n === n); Object.assign(f, { over: FLY_HOME, x: i % W + 20, y: ((i / W) | 0) + 0.5, h: 25, vx: 0, vy: 0, vh: 0, landed: false, left: true, engine: false }); }, again, G1.silo);
  await order(G, 'fire at a warship', { t: 'fire', ship: again, w: 'missile', x: 0, y: 0 }, n => game.missiles.some(m => m.ship === n), [again], 0.2);
  // save this very moment (a shot and a warship in the air, the Moon settled, a war on), load it and carry on
  const { text: save, points: loaded } = await saveAndLoad(H);
  R.points.push(...loaded);
  await R.on(25);
  same('the warship', true);
  // ------------------------------------------------ every card, menu and view, on the computer and on the phone: looking must not touch the world
  for (const w of R.all) await screens(w, () => R.pass());
  await R.on(1);
  same('looking around');

  // ------------------------------------------------ what rarely happens by itself: hits out in space, a city razed, a player wiped out
  const keep = H.run('CFG.warship.tank');
  // two warships, one of them handed to the guest, for the laser to burn
  const ships = [];
  for (const nth of ['one more warship', 'and another']) {
    await order(H, 'build ' + nth, { t: 'dock', i: dock, a: 'build' }, i => !!buildingAt(i).ship, [dock]);
    each((i, tank) => { Object.assign(buildingAt(i).ship, { built: 1, fuel: tank }); }, dock, keep); await R.on(0.5);
    const before = H.call(() => game.flights.map(f => f.n));
    await order(H, 'launch ' + nth, { t: 'dock', i: dock, a: 'launch' }, b => game.flights.some(f => f.ship && !b.includes(f.n)), [before], 0.2);
    ships.push(H.call(b => game.flights.find(f => f.ship && !b.includes(f.n)).n, before));
    each((n, k) => { Object.assign(game.flights.find(f => f.n === n), { over: 0, x: DISK.cx + DISK.R + 90 + 40 * k, y: DISK.cy, vx: 0, vy: 0, engine: false, landed: false, left: true, h: 0, vh: 0 }); }, ships.at(-1), ships.length);
  }
  const [gun, second] = ships;
  each((n, m) => { const f = game.flights.find(f => f.n === n), g = game.flights.find(f => f.n === m); Object.assign(g, { player: 1, over: 0, x: f.x + 40, y: f.y, vx: f.vx, vy: f.vy, engine: false, landed: false, left: true, h: 0, vh: 0, hp: 1 }); }, gun, second);
  await order(H, 'laser a warship', { t: 'laser', id: gun, on: true, ship: second }, n => { const g = game.flights.find(f => f.n === n); return !g || g.done || g.hp < 1; }, [second], 1);
  await order(H, 'laser off again', { t: 'laser', id: gun, on: false }, n => !game.flights.find(f => f.n === n).las.on, [gun]);
  // (only a silo near the rim can reach space, and whether the host has land there is up to the seed: so theirs reach further for now)
  const range = H.run('CFG.weapons.missile.range');
  each(() => { CFG.weapons.missile.range = 3000; });
  // shots into space, set on course just short of what they are to hit
  for (const [what, aim] of [['the Moon', 'placeAt(MOON, game.time)'], ['the Sun', '(([x, y]) => ({ x, y }))(sunPos())'], ['a warship', `game.flights.find(f => f.n === ${second})`]]) {
    if (what === 'a warship') each((n, m) => { const g = game.flights.find(f => f.n === m); g.hp = 1; g.player = 1; }, gun, second);
    each(() => { for (const b of game.buildings) if (b.type === 'silo') b.ready = 0; });
    await order(H, 'fire at ' + what, { t: 'fire', sp: 1, w: 'missile', ...H.call(() => ({ x: DISK.cx + DISK.R * 1.4, y: DISK.cy })) }, () => game.spaceShots.length > 0, [], 0.1);
    for (const s of R.all) s.run(`{ const m = game.spaceShots.at(-1), T = ${aim}, r = ${what === 'the Moon' ? 'MOON.r' : what === 'the Sun' ? 'SUN.r' : 0}; delete m.goal; Object.assign(m, { x0: T.x - r - 8, y0: T.y, dx: 1, dy: 0, d1: 0, age: 0, s: 0 }); }`);
    await until(`the shot at ${what} landing`, () => !game.spaceShots.length, [], 10);
  }
  // a city worn down to its last, then hit: it falls to ruins
  const city = H.call(from => game.buildings.filter(b => b.type === 'settlement' && owner[b.i] === 2 && !onMoon(b.i)).map(b => b.i).sort((a, b) => Math.hypot(a % W - from % W, (a - from) / W) - Math.hypot(b % W - from % W, (b - from) / W))[0], H1.silo);
  each(i => { buildingAt(i).harm = 0.9999; for (const b of game.buildings) { if (b.type === 'silo') b.ready = 0; if (b.type === 'airdef') b.ready = game.time + 100; } }, city);
  await order(H, 'fire at a worn city', { t: 'fire', ...H.call(i => ({ x: i % W, y: (i / W) | 0 }), city), w: 'missile' }, () => game.missiles.length > 0, [], 0.1);
  each(r => { CFG.weapons.missile.range = r; }, range);
  await until('a city in ruins', i => !buildingAt(i) || buildingAt(i).type === 'ruin', [city], 200);
  // the guest's last cities gone: out of the game, by the game's own rule; then a fresh start
  each(() => { for (const b of [...game.buildings]) if (b.type === 'settlement' && owner[b.i] === 2) ruinCity(b); });
  await R.on(1);
  if (H.call(() => myCountries(1).length)) throw new Error('A player without a single city is still in the game');
  await order(G, 'start again', { t: 'rejoin' }, () => myCountries(1).length === 1);
  await R.on(5);
  same('the end of a player', true);
  // anything the game has that this tour never made: said, not failed, so that adding an item to the game doesn't stop anyone
  const made = new Set(said.map(t => t.split(' ')).filter(t => ['build', 'launch', 'rig', 'bridge', 'paste'].includes(t[0])).map(t => ['rig', 'bridge'].includes(t[0]) ? t[0] : t[1]));
  const never = H.run('Object.keys(CFG.buildings).join()').split(',').filter(t => !made.has(t) && t !== 'ruin');
  return { points: R.points, save, notes: never.length ? [`the tour never builds: ${never.join(', ')} (add to tools/check/tour.js)`] : [] };
}
// A world too far to fly to by hand: both players send a rocket there at the same time, settle and build everything that goes
// there. Each such world is a part of its own, beside the tour, so that the check takes no longer. `landed`: where they must have
// landed on first; `not`: what can't be built there; `city`: what its city becomes in the end.
const aries = () => farTrip('aries', { landed: ['moon'], not: ['burner', 'charcoal', 'cabin', 'camp', 'port'], city: 'Ariopolis' });
// Zeus's three moons: the whole journey to Athena, and from there short hops to its sisters (neither has ice, so no drill)
const zeus = () => farTrip('athena', { landed: ['moon', 'aries', 'vulcan'], not: ['burner', 'charcoal', 'cabin', 'camp', 'port'], city: 'Athena Metropolis',
  sisters: [{ key: 'hermes', city: 'Hermes Metropolis' }, { key: 'hephaestus', city: 'Hephaestus Metropolis' }] });
// Poseidon's: the same journey, the longest there is. Any one of Zeus's moons opens the way
const poseidon = () => farTrip('triton', { landed: ['moon', 'aries', 'vulcan', 'hermes'], not: ['burner', 'charcoal', 'cabin', 'camp', 'port'], city: 'Triton Metropolis',
  sisters: [{ key: 'amphitrite', city: 'Amphitrite Metropolis' }] });
const vulcan = () => farTrip('vulcan', { landed: ['moon', 'aries'], not: ['burner', 'charcoal', 'cabin', 'camp', 'port', 'drill'], city: 'Vulcanopolis' });
async function farTrip(key, { landed, not, city, sisters = [] }) {
  const { R, H, G, order, put, until, same, stock, each, fly, lands, refused } = await begin();
  const H1 = { pad: await put(H, 'pad') }, G1 = { pad: await put(G, 'pad') };
  const out = {}, main = key, from = { host: H1.pad, guest: G1.pad }, far = H.call(k => { const w = WORLD[k]; return { name: w.name, num: w.num, x: w.gx, y: w.gy, r: w.r, fuel: makesFuel(w), before: [].concat(w.sheet.needs.landedOn).map(k => WORLD[k].the).join(' or ') }; }, key), there = far.name;
  // the host lands between fuel and iron; the guest by the helium-3 farthest from there
  const first = H.call(firstSpot, key);
  const gas = H.call((k, i) => { const w = WORLD[k], x = i % W, y = (i / W) | 0; const d = deposits.slice(w.dep0, w.dep1).filter(d => d.type === 'helium' && d.tiles.length > 4).sort((a, b) => Math.hypot(b.cx - x, b.cy - y) - Math.hypot(a.cx - x, a.cy - y))[0]; return [d.cx + 0.5, d.cy + 0.5]; }, key, first);
  const spot = { host: first, guest: H.call((x, y) => landingNear('rocket', x, y, 1, 20), ...gas) };
  if (spot.host < 0 || spot.guest < 0) throw new Error(`Nowhere to land on ${there}`);
  await refused(H, H1.pad, first, `rocket to ${there} before ${far.before}`);
  each(ks => { for (const pid of [0, 1]) for (const k of ks) (game.landed[pid] = game.landed[pid] || {})[k] = 1; }, landed);
  await refused(G, H1.pad, spot.guest, 'rocket from the other\'s pad');
  for (const w of [H, G]) out[w.name] = await fly(w, from[w.name], spot[w.name], 'rocket to ' + there);
  await R.on(5);
  each(() => { for (const f of game.flights) if (f.trip) f.trip.t0 = game.time - f.trip.dur / 2; });
  await R.on(1);
  same('halfway to ' + there);
  const { points: midway } = await saveAndLoad(H);                // (saved and loaded out there, and the rest of the way flown)
  R.points.push(...midway);
  for (const w of [H, G]) {
    await lands(out[w.name], there);
    if (!H.call((pid, k) => landedOn(k, pid) && myCountries(pid).some(c => countryWorld(c).key === k), w.run('ME'), key)) throw new Error(`${w.name}'s rocket landed on ${there} and founded no colony there`);
  }
  each(k => { for (const c of game.countries) if (c.alive && c.tiles && countryWorld(c).key === k) c.people += 20000; }, key);
  stock();
  for (let k = 0; k < 3; k++) {
    const [x, y] = H.call(k => { const c = myCountries(ME).find(c => countryWorld(c).key === k); return [Math.round(c.lx), Math.round(c.ly)]; }, key);
    for (const [dx, dy] of [[35, 0], [-35, 0], [0, 35], [0, -35]]) H.act({ t: 'push', x: x + dx, y: y + dy, pct: 15 });
    G.act({ t: 'push', x: Math.round(gas[0]), y: Math.round(gas[1]), pct: 20 });
    await R.on(5);
  }
  // where fuel is made, the colony needs some ice for a drill: if its land missed every patch, it pushes to the nearest
  for (let k = 0; k < 4 && far.fuel && !not.includes('drill') && H.call(spotFor, 'drill', key) < 0; k++) {
    const ice = H.call(k => { const w = WORLD[k], c = myCountries(ME).find(c => countryWorld(c).key === k); return deposits.slice(w.dep0, w.dep1).filter(d => d.type === 'ice').map(d => [d.cx, d.cy]).sort((a, b) => Math.hypot(a[0] - c.lx, a[1] - c.ly) - Math.hypot(b[0] - c.lx, b[1] - c.ly))[0]; }, key);
    if (!ice) break;
    H.act({ t: 'push', x: ice[0], y: ice[1], pct: 30 });
    await R.on(5);
  }
  await buildAll(H, key, not, H1);
  await put(G, 'extractor', key);
  await growCity(H, key, H1['far settlement'], city);
  // supplies: the shuttle from the pad the rocket left, and one sent back the other way by choice
  const farPad = H1['far pad'], goes = (a, b) => game.links.some(L => L.kind === 'rocket' && L.a === a && L.b === b);
  if (far.fuel) await order(H, 'choose where a pad\'s shuttle goes', { t: 'shuttle', i: farPad, to: H1.pad }, goes, [farPad, H1.pad]);
  else await order(H, 'a shuttle from a pad with no fuel (refused)', { t: 'shuttle', i: farPad, to: H1.pad }, (a, b) => !game.links.some(L => L.kind === 'rocket' && L.a === a), [farPad, H1.pad]);
  // (it has run out of iron there)
  const hungry = H1['far settlement'];
  each(i => { countryAt(i).res.iron = 0; }, hungry);
  each(ps => { for (const i of ps) { const b = buildingAt(i); b.launch = false; b.rocket = { iron: CFG.rocket.iron, fuel: CFG.rocket.tank }; } }, far.fuel ? [farPad, H1.pad] : [H1.pad]);
  const pads = far.fuel ? [farPad, H1.pad] : [H1.pad];
  await until('the shuttles on their way', (ps, k) => ps.every(i => game.links.some(L => L.a === i && worldOf(L.a) !== worldOf(L.b) && [L.a, L.b].some(i => worldOf(i).key === k) && L.t > 0)), [pads, key], 10);
  if (!H.call((i, k) => game.links.some(L => L.a === i && worldOf(L.a) !== worldOf(L.b) && [L.a, L.b].some(i => worldOf(i).key === k) && L.cargo && L.cargo.iron > 0), H1.pad, key)) throw new Error(`The shuttle to ${there} carries no iron, though it has run out there`);
  each((ps, k) => { for (const L of game.links) if (ps.includes(L.a) && worldOf(L.a) !== worldOf(L.b) && [L.a, L.b].some(i => worldOf(i).key === k)) L.t = 0.99; }, pads, key);   // (the rest of their three minutes)
  await until('the shuttles arriving', (ps, k) => ps.every(i => game.links.some(L => L.a === i && worldOf(L.a) !== worldOf(L.b) && [L.a, L.b].some(i => worldOf(i).key === k) && L.dir < 0)), [pads, key], 10);
  if (!(H.call(i => countryAt(i).res.iron, hungry) > 0)) throw new Error(`The shuttle brought ${there} no iron`);
  // no shot from home gets there, and a shot fired there stays there
  const shots = H.run('game.spaceShots.length');
  await order(H, `fire at ${there} (refused)`, { t: 'fire', sp: 1, w: 'missile', x: far.x, y: far.y }, n => game.spaceShots.length === n, [shots], 0.1);
  // a rocket to land of their own: its settlers join the country there, and no new one is founded
  const joins = async (pad, k, what) => {
    const [to, had] = H.call(k => { const c = myCountries(ME).find(c => countryWorld(c).key === k); for (let i = 0; i < N; i++) if (countryOf[i] === c.id && landingAt(i, ME).how === 'join') return [i, myCountries(ME).length]; }, k);
    const n = await fly(H, pad, to, what);
    for (const w of R.all) await farScreens(w, () => R.pass(), key);    // (with it on its way)
    await R.on(1); await lands(n, k);
    if (H.call(() => myCountries(ME).length) !== had) throw new Error(`${what}: ${had} countries before it landed, ${H.call(() => myCountries(ME).length)} after`);
  };
  if (far.fuel) {
    each(i => { game.links = game.links.filter(L => L.a !== i); }, farPad);
    await joins(farPad, H.run('HOME.key'), `rocket home from ${there}`);
  } else {                                         // (no rocket is built there)
    if (H.call(i => !!buildingAt(i).rocket, farPad)) throw new Error(`A pad on ${there} builds a rocket, though no fuel can be made there`);
    if (H.call(k => !!WORLD[k].sheet.ground.lava, key)) await onLava();
    await joins(from.host, key, 'rocket to your own colony');
  }
  const { points: settled } = await saveAndLoad(H);
  R.points.push(...settled);
  await R.on(5);
  same(there, true);
  for (const s of sisters) await visit(s);
  if (sisters.length) R.points.push(...(await saveAndLoad(H)).points);     // (with colonies on all of them)
  return { points: R.points };

  // every building allowed there, and none of the others
  async function buildAll(w, key, not, built) {
    for (const type of not) if (w.call(spotFor, type, key) >= 0) throw new Error(`The game allows a ${type} on ${w.call(k => WORLD[k].name, key)}`);
    for (const type of ['settlement', 'solar', 'nuclear', 'fusion', 'rig', 'drill', 'station', 'turret', 'mortar', 'airdef', 'silo', 'nuke', 'pad'].filter(t => !not.includes(t))) { stock(); built['far ' + type] = await put(w, type, key); }
  }
  // its city, all the way up
  async function growCity(w, key, town, city) {
    const there = w.call(k => WORLD[k].name, key), top = w.call(i => topLevelAt(i), town);
    for (let lvl = w.call(i => cityLevel(buildingAt(i)), town) + 1; lvl <= top; lvl++) {
      stock(); await R.on(1);
      await order(w, `upgrade ${there} city to level ${lvl}`, { t: 'upgrade', i: town }, (i, l) => cityLevel(buildingAt(i)) === l, [town, lvl]);
    }
    if (w.call(i => levelName(cityLevel(buildingAt(i)), i), town) !== city) throw new Error(`The last level of a city on ${there} is not ${city}`);
  }
  // a moon beside the first: a short hop from its orbit, a colony with all that is allowed there, and a shuttle between the two moons
  // that takes iron over and brings back what is mined there (nothing can leave by itself where there is no fuel)
  async function visit({ key, city }) {
    const w = H.call(k => { const w = WORLD[k]; return { name: w.name, num: w.num, fuel: makesFuel(w) }; }, key), built = {}, hop = H.run('CR().near');
    each(ps => { game.links = game.links.filter(L => !ps.includes(L.a)); }, [farPad, from.host]);   // (its pad supplies one colony at a time here, and home, which has plenty, is not on the line)
    const spot = H.call(firstSpot, key), n = await fly(H, farPad, spot, `hop to ${w.name}`), [x, y] = H.call(i => tileCenter(i), spot);
    if (H.call(n => game.flights.find(f => f.n === n).trip.dur, n) !== hop) throw new Error(`A rocket from ${there} to ${w.name} does not take the short way`);
    await lands(n, w.name);
    if (!H.call(k => landedOn(k, 0) && myCountries(0).some(c => countryWorld(c).key === k), key)) throw new Error(`A rocket landed on ${w.name} and founded no colony there`);
    each(k => { for (const c of game.countries) if (c.alive && c.tiles && countryWorld(c).key === k) c.people += 20000; }, key);
    stock();
    for (let k = 0; k < 3; k++) {
      for (const [dx, dy] of [[35, 0], [-35, 0], [0, 35], [0, -35]]) H.act({ t: 'push', x: Math.round(x) + dx, y: Math.round(y) + dy, pct: 15 });
      await R.on(5);
    }
    await buildAll(H, key, w.fuel ? not : [...not, 'drill'], built);
    await growCity(H, key, built['far settlement'], city);
    const stop = (i, k) => H.call((i, k) => shuttleStops(buildingAt(i)).find(s => countryWorld(s.C).key === k).i, i, k), pad = stop(farPad, key), goods = H.call((i, k) => ['iron', 'uranium'].find(r => WORLD[k].sheet.ores[r]), pad, key);
    if (w.fuel) await order(H, `a shuttle from ${w.name}`, { t: 'shuttle', i: pad, to: stop(pad, main) }, goes, [pad, stop(pad, main)]);
    else await order(H, 'a shuttle from a pad with no fuel (refused)', { t: 'shuttle', i: pad, to: farPad }, a => !game.links.some(L => L.kind === 'rocket' && L.a === a), [pad]);
    if (!H.call(goes, farPad, pad)) throw new Error(`The pad a rocket left for ${w.name} from does not supply the new colony`);
    // (the first moon is out of what this one mines)
    each((i, a, r) => { countryAt(i).res[r] = 0; const b = buildingAt(i); b.launch = false; b.rocket = { iron: CFG.rocket.iron, fuel: CFG.rocket.tank }; countryAt(a).res[r] = 50000; }, farPad, pad, goods);
    await until('the shuttle between the moons on its way', (a, b) => game.links.some(L => L.a === a && L.b === b && L.t > 0), [farPad, pad], 10);
    if (H.call((a, b) => Math.round(1 / linkSpeed(game.links.find(L => L.a === a && L.b === b))), farPad, pad) !== H.run('HOME.supplies.trip')) throw new Error(`A shuttle from ${there} to ${w.name} does not take the short way`);
    each((a, b) => { game.links.find(L => L.a === a && L.b === b).t = 0.99; }, farPad, pad);
    await until('the shuttle turning back', (a, b) => game.links.some(L => L.a === a && L.b === b && L.dir < 0), [farPad, pad], 10);
    if (!H.call((a, b, r) => game.links.some(L => L.a === a && L.b === b && L.cargo && L.cargo[r] > 0), farPad, pad, goods)) throw new Error(`The shuttle brings no ${goods} back from ${w.name}`);
    await farScreens(H, () => R.pass(), key);
    await R.on(5);                                 // (the guest catches up: only one screen was drawn)
    same(w.name, true);
  }

  // lava: nobody can hold it, build on it or send a rocket onto it
  async function onLava() {
    const hot = H.call(k => { const w = WORLD[k]; for (const t of w.tiles) for (const d of [1, -1, W, -W]) if (Math.hypot(t % W - w.gx, ((t / W) | 0) - w.gy) < w.r - 20 && biome[t + d] === LAVA && [1, 2, 3, 4, 5, 6].every(n => biome[t + d * n] === LAVA)) return t + d * 3; }, key);
    const [x, y] = H.call(i => tileCenter(i), hot);
    for (const s of R.all) if (s.call(() => owner.some((o, i) => o && biome[i] === LAVA) || game.buildings.some(b => biome[b.i] === LAVA))) throw new Error('Somebody holds lava');
    await order(G, 'push onto lava (refused)', { t: 'push', x: Math.floor(x), y: Math.floor(y), pct: 15 }, i => !owner[i], [hot], 2);
    await refused(G, from.guest, hot, 'rocket onto lava');
  }
}
module.exports = { tour, aries, vulcan, zeus, poseidon };
