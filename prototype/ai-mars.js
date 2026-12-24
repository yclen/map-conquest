'use strict';
/*
 * AI players beyond the Moon: Aries, then Vulcan and the ice moons, one world after another. (Loaded after aiplayer.js.)
 *
 * All rockets go from the pad at home that supplies the Moon: people, stone and iron are there, and its drills. To fly one, that
 * pad is set to New rockets for a single tank of fuel, then straight back to supplying, so the colonies miss one shuttle at most.
 * A second pad would bring no more fuel (pads on one pipe network share it): more ice drills do, so it adds those as it goes on.
 * The new colony's shuttle is linked to the pad by the landing itself (arriveAs). A colony that lost its shuttle gets one here (marsLinks).
 *
 * Kept on B.mars: next, linkAt, drillAt (times), since { world: when its colony was first seen }, tries { world: { n, at } },
 * hold { i, at, w } (the pad kept for a voyage), and sentAt.
 */
const MARS = {
  // by skill: the worlds it goes to, in this order (each still waits for its `needs`). Few for a Veteran, and only worlds that
  // share their rows of the map with the Moon or Aries, which keeps a world of a hundred AI players quick
  worlds: [[], [], [], ['aries'], ['aries', 'vulcan', 'athena', 'triton']],
  shuttles: 150,                      // with so many shuttles flying in the whole world, no one goes further than Aries
  look: 5,                            // seconds between two looks at whether to go
  // a colony stands on its own feet: this long there, so many people, its own iron and stone. After `late` seconds, less will do
  stand: { sec: 300, people: 150, late: 1500, few: 80 },
  home: { people: 6000, iron: 1500, stone: 800 },          // what its countries at home must have together
  pad: { free: 40, iron: 600, stone: 300, store: 0.4 },    // and the pad's own country (at most this share of what it can store)
  load: { stone: 1000, iron: 1000, least: 45, most: 75 },  // the send-% is picked to fill the rocket, between these
  gap: 300, again: 900, tries: 3,     // seconds between voyages; after a lost colony, x how many were lost; then it gives that world up
  hold: 500, from: 0.35,              // the longest it keeps the pad from its shuttles, and how full the tank is before it does
  drills: { base: 2, each: 2, most: 12, solar: 3, panels: 75, spare: [100, 150], sec: 15, reach: 28 },   // for so many colonies; `solar`: at most, with no power plant there, on `panels` each. `spare`: the MW it must have over, without and with plants
  links: 30,                          // seconds between two looks for a colony without a shuttle
  // where to land: near its iron (or stone), and how much it minds the way to each other ore; `far`: further is all the same
  near: { stone: 1, helium: 0.6, uranium: 0.6, ice: 0.15 }, far: 60, sunny: 2,
  room: [30, 14], crowd: 0.5,         // tiles from anyone's land: the first if it can, else the second
  open: 0.7, round: 12,               // the share of the ground round it that must be free and solid
};

// ---------- the brain's part ----------
function botMars(B, mine, rich, foes, h) {
  const list = MARS.worlds[B.skill - 1] || [], pid = B.pid;
  if (!list.length || !landedOn('moon', pid)) return;
  const M = B.mars || (B.mars = { next: 0, linkAt: 0, drillAt: 0, since: {}, tries: {}, hold: null, sentAt: null });
  if (!M.hold && game.time < M.next) return;
  M.next = game.time + MARS.look;
  const away = mine.filter(C => C.tiles > 0 && countryWorld(C) !== HOME), on = new Set(away.map(C => countryWorld(C).key));
  for (const k in M.since) if (!on.has(k)) delete M.since[k];
  for (const k of on) if (M.since[k] == null) M.since[k] = game.time;
  for (const C of away) { const k = countryWorld(C).key; if (M.tries[k] && marsStands(C, M)) delete M.tries[k]; }   // (that one made it: a later loss counts from new)

  const pad = marsPad(mine, h);
  // (the Moon colony lost, while the pad still supplies another world: botMoon waits for a pad without shuttles, so it goes from here)
  const w = !on.has('moon') && pad && shuttleOf(pad) ? marsNext(B, ['moon'], on) : marsNext(B, list, on);
  if (pad && game.time >= M.drillAt && !marsLosing(B, mine, foes)) { M.drillAt = game.time + MARS.drills.sec; marsDrills(B, pad, rich, away.length + (w ? 1 : 0), h); }
  const go = w && marsMay(B, mine, away, foes, w);
  if (M.hold) return marsHeld(B, mine, go, h);
  if (B.heShip || !go || !pad || !marsPadPays(pad, h, away.length + 1)) return;
  if (M.sentAt != null && game.time - M.sentAt < MARS.gap) return;
  if (!pad.rocket || pad.rocket.fuel < CFG.rocket.tank * MARS.from) return;
  // this tank is for the voyage: the pad's shuttles wait for the next one
  M.hold = { i: pad.i, at: game.time, w: w.key };
  if (ferrying(pad)) h.cmd({ t: 'ferry', i: pad.i, on: false });
  marsHeld(B, mine, true, h);
}
// the next world it may settle: none of its land there, not locked, and not given up on
function marsNext(B, list, on) {
  const T = B.mars.tries;
  for (const k of list) {
    const w = WORLD[k], t = T[k];
    if (!w || on.has(k) || worldLocked(w, B.pid)) continue;
    if (t && (t.n >= MARS.tries || game.time - t.at < MARS.again * t.n)) continue;
    return w;
  }
  return null;
}
// does colony C stand on its own feet? (A world without iron or stone in its ground needn't make any)
function marsStands(C, M) {
  const S = MARS.stand, w = countryWorld(C), age = game.time - (M.since[w.key] ?? game.time), ore = w.sheet.ores;
  const makes = r => !ore[r] || ((C.prod || {})[r] || 0) > 0;
  if (age >= S.late) return C.people >= S.few && (makes('iron') || makes('stone'));
  return age >= S.sec && C.people >= S.people && makes('iron') && makes('stone');
}
// is this the time for a voyage to world w?
function marsMay(B, mine, away, foes, w) {
  const M = B.mars, pid = B.pid, home = mine.filter(C => countryWorld(C) === HOME), sum = f => home.reduce((a, C) => a + f(C), 0), H = MARS.home;
  if (w !== MOON && !away.some(C => countryWorld(C) === MOON)) return false;   // (the Moon first)
  if (game.flights.some(f => f.player === pid && !f.ship)) return false;   // (one voyage at a time)
  if (!away.every(C => marsStands(C, M))) return false;
  if (sum(C => C.people) < H.people || sum(C => C.res.iron || 0) < H.iron || sum(C => C.res.stone || 0) < H.stone) return false;
  if (w !== MOON && w.key !== MARS.worlds[B.skill - 1][0] && game.links.filter(L => L.kind === 'rocket').length >= MARS.shuttles) return false;
  return !marsLosing(B, mine, foes);
}
// is it losing a war? A seventh of its land gone since that war began, or a foe twice as strong
function marsLosing(B, mine, foes) {
  if (!foes.size) return false;
  const land = mine.reduce((a, C) => a + C.tiles, 0), own = strengthOf('p' + B.pid);
  for (const k of foes) { const q = (B.wars || {})[k]; if ((q && land < q.t0 * 0.86) || strengthOf('p' + k) > own * 2) return true; }
  return false;
}

// ---------- the pad ----------
const marsNearDrills = (pad, h) => { const C = countryAt(pad.i); return C ? h.built(C, 'drill').filter(b => tileDist(pad.i, b.i % W, (b.i / W) | 0) <= MARS.drills.reach).length : 0; };
const marsPlants = C => C.pw.charcoals + C.pw.nukes + C.pw.fusions > 0;    // (more than panels and burners)
const marsDrillsFor = (C, n) => { const D = MARS.drills; return Math.min(marsPlants(C) ? D.most : D.solar, D.base + D.each * n); };
// its best pad at home: the most drills, then the fullest
function marsPad(mine, h) {
  let best = null, bv = -1;
  for (const C of mine) if (countryWorld(C) === HOME) for (const b of h.built(C, 'pad')) {
    if (b.paused) continue;
    const v = marsNearDrills(b, h) * 1000 + (b.rocket ? b.rocket.fuel || 0 : 0);
    if (v > bv || (v === bv && b.i < best.i)) { bv = v; best = b; }
  }
  return best;
}
// has the pad's country the people and goods for a rocket, and fuel enough for n colonies after it?
function marsPadPays(pad, h, n) {
  const C = countryAt(pad.i), P = MARS.pad;
  if (!C || freePeople(C) < P.free) return false;
  for (const r of ['iron', 'stone']) if ((C.res[r] || 0) < Math.min(P[r], storeOf(C, r) * P.store)) return false;
  return marsNearDrills(pad, h) >= (marsPlants(C) ? Math.ceil(marsDrillsFor(C, n) / 2) : Math.min(n, MARS.drills.solar));
}
// a pad is kept for a voyage: off it goes once its rocket is full. Whatever happens, the pad goes back to its shuttles
function marsHeld(B, mine, go, h) {
  const M = B.mars, H = M.hold, pad = buildingAt(H.i), w = WORLD[H.w];
  if (!pad || pad.type !== 'pad' || owner[H.i] !== B.pid + 1) { M.hold = null; return; }
  const free = wait => {
    M.hold = null; M.next = game.time + wait;
    if (shuttleOf(pad)) h.cmd({ t: 'ferry', i: pad.i, on: true });
  };
  if (!go || !w || game.time - H.at > MARS.hold) return free(120);
  if (ferrying(pad)) h.cmd({ t: 'ferry', i: pad.i, on: false });           // (something set it back to supplying)
  if (!canFly(pad)) return;                        // (still filling)
  const C = countryAt(pad.i);
  if (!C || freePeople(C) < MARS.pad.free) return;
  const to = marsSpot(w, B), T = M.tries[w.key] || { n: 0, at: 0 };
  if (to < 0) { M.tries[w.key] = { n: T.n + 1, at: game.time }; return free(120); }   // (no room there: look again much later)
  // the rocket takes the send-% of what its country has: as much as fills it
  const L = MARS.load, full = r => 100 * L[r] / Math.max(1, C.res[r] || 0), pct = Math.round(Math.max(L.least, Math.min(L.most, Math.max(full('iron'), full('stone')))));
  if (!launchRocketTo(B, pad, to, { ...h, cmd: c => h.cmd(c.t === 'rocket' ? { pct, ...c } : c) })) return free(60);
  M.sentAt = game.time; M.tries[w.key] = { n: T.n + 1, at: game.time };
  aiNote(`${playerName(B.pid)} sends a rocket to ${w.the}`, [pad.i % W, (pad.i / W) | 0]);
  free(MARS.look);
}
// the free tile of country C nearest tile i, `least` to R tiles off, that is `ok`
function marsRound(C, i, least, R, ok) {
  let at = -1, bd = R * R + 1;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = i % W + dx, y = ((i / W) | 0) + dy, d = dx * dx + dy * dy;
    if (d >= bd || d < least * least || !inb(x, y)) continue;
    const t = idx(x, y);
    if (countryAt(t) === C && !building[t] && ok(t)) { bd = d; at = t; }
  }
  return at;
}
// can country C pay for one, or order it from home? (A build that is short of goods orders them)
function marsPays(C, rich, type, h) {
  const cost = forWorld(CFG.buildings[type].cost, countryWorld(C).key);
  return C !== rich && botLinked(C) ? botHas(C, cost) || (!C.orders && botHas(rich, cost)) : h.afford(C, cost, 20);
}
// fuel for n colonies: more ice drills by the pad, as its country has the power for them (panels, where it has no power plant)
function marsDrills(B, pad, rich, n, h) {
  const D = MARS.drills, C = countryAt(pad.i);
  if (!C || n < 2 || !h.unlocked('drill') || marsNearDrills(pad, h) >= marsDrillsFor(C, n)) return;
  const P = steadyPower(C);
  if (P.can - P.need < D.spare[marsPlants(C) ? 1 : 0]) {
    if (marsPlants(C) || !h.unlocked('solar') || h.built(C, 'solar').length >= D.panels * D.solar || !marsPays(C, rich, 'solar', h)) return;
    B.mars.drillAt = B.mars.next = game.time;      // (one panel a think)
    const s = botSpot(C, B.pid, 'solar', 40);
    if (s >= 0) h.cmd({ t: 'build', i: s, type: 'solar' });
    return;
  }
  if (!marsPays(C, rich, 'drill', h)) return;
  const drills = h.built(C, 'drill');
  const s = marsRound(C, pad.i, 4, D.reach - 4, t => biome[t] === ICE && drills.every(b => tileDist(b.i, t % W, (t / W) | 0) >= 3) && h.can(t, 'drill'));
  if (s >= 0) h.cmd({ t: 'build', i: s, type: 'drill' });
  else B.mars.drillAt = game.time + 120;           // (no ice left in reach: its land may grow)
}

// ---------- colonies without a shuttle ----------
// A pad that is destroyed or taken loses its shuttles, and the colonies they supplied get nothing more. Such a colony gets a
// shuttle from a pad at home that has none, or whose colony has another one too; with no such pad, one more is built. (By the old

// ---------- where to land ----------
// On any world but home: by free iron (stone, where there is no iron), near stone, helium-3, uranium and ice, on open solid ground
// away from everyone's land and from rockets on their way there. -1: nowhere
function marsSpot(w, B) {
  const by = {}, gap = (a, b) => Math.sqrt((a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2);
  for (let k = w.dep0; k < w.dep1; k++) { const d = deposits[k]; if (d.tiles.length) (by[d.type] || (by[d.type] = [])).push(d); }
  const them = game.countries.filter(C => C.alive && C.tiles && countryWorld(C) === w).map(C => [C.lx, C.ly, Math.sqrt(C.tiles / Math.PI)]);
  for (const f of game.flights) if (!f.done && f.trip && f.trip.go && f.trip.to === w.num) { const b = f.trip.go.b; them.push([b % W + 0.5, ((b / W) | 0) + 0.5, CFG.outpostRadius]); }
  const list = [];
  (by.iron || by.stone || []).forEach((d, k) => {
    const space = them.reduce((a, [x, y, r]) => Math.min(a, Math.sqrt((x - d.cx) ** 2 + (y - d.cy) ** 2) - r), Infinity);
    if (space < MARS.room[1]) return;
    let v = Math.max(0, MARS.far - space) * MARS.crowd, stone = null;
    for (const r in MARS.near) {
      if (!by[r]) continue;                        // (none on this world: it is the same everywhere)
      let g = MARS.far;
      for (const q of by[r]) { const s = gap(q, d); if (s < g) { g = s; if (r === 'stone') stone = q; } }
      v += g * MARS.near[r] * (r === 'uranium' && w.power.sun >= MARS.sunny ? 0.3 : 1);   // (strong sun: panels do)
    }
    list.push({ d, k, v, space, stone });
  });
  list.sort((a, b) => a.v - b.v || a.k - b.k);
  for (const room of MARS.room) for (const q of list) {
    if (q.space < room) continue;
    const i = marsGround(w, q.d, q.stone, B.pid);
    if (i >= 0) return i;
  }
  return -1;
}
// the tile by deposit d to come down on: beside the ore, on the side of the stone if that is close, so its first land has both
function marsGround(w, d, stone, pid) {
  const dx = stone && stone !== d ? stone.cx - d.cx : 0, dy = stone && stone !== d ? stone.cy - d.cy : 0, g = Math.sqrt(dx * dx + dy * dy), k = g > 0 && g <= 14 ? Math.min(3, g / 2) / g : 0;
  const cx = Math.floor(d.cx + dx * k), cy = Math.floor(d.cy + dy * k), spots = [];
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) {
    if (!inb(x, y)) continue;
    const i = idx(x, y);
    if (depositOf[i] < 0 && worldOf(i) === w && landingAt(i, pid).how === 'found') spots.push([(x - cx) ** 2 + (y - cy) ** 2, i]);
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, i] of spots.slice(0, 6)) if (marsOpen(w, i)) return i;
  return -1;
}
// is the ground round tile i free and solid (no lava, no edge of the world, no crater of a bomb): nearly all its first land, and
// most of what it will grow into?
function marsOpen(w, i) {
  const x0 = i % W, y0 = (i / W) | 0, good = (x, y) => { if (!inb(x, y)) return false; const t = idx(x, y); return worldOf(t) === w && isLand(t) && !owner[t] && !nuked[t]; };
  const share = (R, step) => {
    let n = 0, ok = 0;
    for (let dy = -R; dy <= R; dy += step) for (let dx = -R; dx <= R; dx += step) if (dx * dx + dy * dy <= R * R) { n++; if (good(x0 + dx, y0 + dy)) ok++; }
    return ok / n;
  };
  return share(CFG.outpostRadius, 1) >= 0.9 && share(MARS.round, 3) >= MARS.open;
}
