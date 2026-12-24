'use strict';
/*
 * AI players and the fusion warship: an Expert with fusion power builds a star dock and one warship, keeps it fuelled in peace,
 * and in a war parks it out of the foe's reach and burns the foe's weapons with its laser. A Veteran builds none, but its silos,
 * like an Expert's, shoot at the warships of players it is at war with. Everything goes through the commands a person's screen sends.
 *
 * botWarship: once a think (botThink). shipAiStep: every step (botsStep, after the thinks and before stepLasers), for a beam
 * must stop at once when a truce is made, or when its own troops or a bystander come into it.
 * What it remembers is B.ship: plain numbers and lists, for worlds are saved.
 */
const SHIP_AI = {
  goes: [0, 0, 0, 0, 1],              // by skill: builds a warship of its own (one at a time)
  shoots: [0, 0, 0, 1, 1],            // by skill: its silos fire at foes' warships
  people: 1,                          // 0: its warship never attacks a person (AI players only)
  peopleCities: 0,                    // 1: it burns a person's cities too, not only their weapons
  grace: 60,                          // seconds a war with a person has to last before its warship joins in
  // the dock and the build. keepIron, keepStone: what it leaves the country besides the price of its next city; warIron: more, at war;
  // more: how far above that the stock must be to go on, as a share of the ship's cost; heKeep: helium-3 left for each fusion plant
  gap: 20,                            // seconds between two missiles an AI player fires at foes' warships
  look: 15, noSpot: 60, orderWait: 300, warSpare: 800, keepIron: 600, keepStone: 400, warIron: 1000, more: 0.03, heKeep: 15, heMore: 8,
  dark: 0.3, darkSec: 120, again: 600,   // a dock that leaves its country this short of power for that long comes down; when to try again
  // flying. go: helium-3 in the tank to set out; back: kept over the laser's reserve for the way home; worth: targets that make a trip
  // worth it; idle: seconds with nothing to burn before it goes home, and wait: how long it then stays there
  go: 60, back: 6, fire: 15, worth: 2, idle: 20, wait: 120, spotSec: 10, dodge: 6,
  // where it parks: tiles from the middle of its targets (the beam is a crater-maker from about 30 to 570 tiles), and as shares of a
  // small world's radius. clear: tiles past a silo's reach; blast: how near a city its reactor's blast would catch
  rings: [300, 240, 370, 170, 440, 520], small: [0.8, 0.5, 1.1], turns: 16, clear: 15, blast: 140,
  // firing. aims: targets picked a think (at a person: fewer); dwell: seconds on each, town: on a city too far off to crater;
  // sweep: tiles a second; hop: a target further than this is a fresh beam, not a trench on the way there; hot, cool: the heat it
  // stops at, and starts again at; rest: seconds between bursts at a person; lock: beam strength it takes on a warship at
  aims: 4, aimsPeople: 2, dwell: 1, town: 4, sweep: 14, hop: 12, hot: 0.75, cool: 0.1, rest: 15, lock: 0.3, tries: 40,
  rank: { airdef: 0, silo: 100, dock: 150, turret: 200, mortar: 250, wall: 300, settlement: 400 },   // what it burns first
};
const shipAiPlant = new Set(['fusion', 'nuclear', 'nuke'].map(t => ITEMS[t].code));   // (what goes up when it is burned: isPlant)

// once a think
function botWarship(B, mine, rich, foes, h) {
  const Q = SHIP_AI, S = B.skill - 1, pid = B.pid;
  if (!mine.length) return;
  if (Q.shoots[S] && foes.size) shipAiShoot(B, mine, foes);
  if (!Q.goes[S]) return;
  const f = game.flights.find(q => q.ship && !q.done && (q.player ?? 0) === pid), docks = mine.flatMap(C => h.built(C, 'dock'));
  if (!f && !docks.length && !h.unlocked('dock')) return;
  const P = B.ship || (B.ship = {}), prey = shipAiPrey(B, foes);
  P.prey = [...prey];
  if (f) { P.n = f.n; shipAiFly(B, P, f, mine, docks, prey, h); }
  else { P.n = null; P.aims = []; P.lock = null; }
  const b = docks.find(q => q.ship) || docks[0];
  if (!b) return shipAiDock(B, P, mine, foes, h);
  if (!f && shipAiDark(P, b, h)) return;
  if (b.ship) {
    shipAiPace(B, P, b, foes, h);
    if (!f && prey.size && b.ship.built >= 1 && b.ship.fuel >= Q.go) shipAiLaunch(B, P, b, mine, prey, h);
  } else if (!f) shipAiBegin(B, P, b, mine, foes, h);
}

// ---------- whom it may burn ----------
// the players at war with it that its warship goes for, in a fixed order
function shipAiPrey(B, foes) {
  const Q = SHIP_AI;
  if (botMood() === 'peaceful') return new Set();
  return new Set([...foes].filter(k => warWith('p' + k, B.pid) && (k >= BOT_FIRST
    || (Q.people && !aiRule('aggro').never && game.time - (B.wars?.[k]?.since ?? game.time) >= Q.grace))).sort((a, b) => a - b));
}
// (asked again every step: a truce ends it at once)
const shipAiMay = (B, k) => !!B.ship.prey && B.ship.prey.includes(k) && warWith('p' + k, B.pid);
// Those whose cities it burns: ones its army can't get at, or stronger than itself. (A city taken is worth more than a crater.)
function shipAiTowns(B, P, mine, prey) {
  if (game.time - (P.townsAt ?? -1e9) < 10) return;
  P.townsAt = game.time;
  P.towns = [...prey].filter(k => k < BOT_FIRST ? SHIP_AI.peopleCities : !botFront(mine, k, 0) || strengthOf('p' + k) > strengthOf('p' + B.pid));
}
// May warship f's beam burn the ground at (x, y)? Not where the burn could touch land, troops or a vehicle of anyone it isn't
// burning (its own above all), a plant that would go up, or a city it wants whole; nor with a bystander's craft in the way.
function shipAiSafe(B, f, x, y) {
  const w = worldXY(x, y), away = w !== HOME, cx = Math.floor(x), cy = Math.floor(y);
  if (w.num !== f.over || !inb(cx, cy)) return false;
  const T = laserTrace(f, x, y, away ? 1 : 0);
  if (T.kind === 'craft' ? !shipAiMay(B, T.g.player ?? 0) : T.kind !== (away ? w.key : 'earth')) return false;
  const [sx, sy] = gridAt(f), r = blastReach(beamR(Math.hypot(x - sx, y - sy)) + 0.1), ok = new Map();
  const may = k => { let v = ok.get(k); if (v === undefined) ok.set(k, v = shipAiMay(B, k)); return v; };
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r || !inb(cx + dx, cy + dy)) continue;
    const i = idx(cx + dx, cy + dy), o = owner[i];
    if ((!o && !building[i]) || worldOf(i) !== w) continue;
    if (o && !may(o - 1)) return false;
    if (shipAiPlant.has(building[i])) return false;
    if (o && building[i] === ITEMS.settlement.code && !(B.ship.towns || []).includes(o - 1)) return false;
  }
  const near = (px, py, k) => k != null && !may(k) && worldXY(px, py) === w && Math.hypot(px - x, py - y) <= r + 2;
  for (const p of game.pushes) if (!p.done && p.lx != null && near(p.lx, p.ly, liveCountry(p.country)?.player)) return false;
  for (const e of game.expeditions) if (!e.done && near(e.x, e.y, e.player ?? 0)) return false;
  return true;
}

// ---------- the dock ----------
// what the empire has of a good, and what comes in a second
const shipAiSum = (mine, r) => ({ have: mine.reduce((a, C) => a + (C.res[r] || 0), 0), flow: mine.reduce((a, C) => a + ((C.prod || {})[r] || 0), 0) });
// (heliumStock, ai-helium.js: what can be spent, as { have, flow } or as one number)
function shipAiHelium(B, mine) {
  const all = shipAiSum(mine, 'helium'), v = typeof heliumStock === 'function' ? heliumStock(B, mine) : all;
  return typeof v === 'number' ? { have: v, flow: all.flow } : v;
}
// Where: a country with a fusion plant that has a dock's 4,000 MW to spare (each country has only its own power, and a dock draws
// it all the time), the one with the most iron. What that is short of, its supply lines bring, once ordered
function shipAiDock(B, P, mine, foes, h) {
  const Q = SHIP_AI, D = CFG.buildings.dock, cost = D.cost.base, now = game.time;
  if (!h.unlocked('dock') || now < (P.look || 0) || botMood() === 'peaceful') return;
  P.look = now + Q.look;
  const U = shipAiSum(mine, 'uranium'), He = shipAiHelium(B, mine);
  if (U.flow <= 0 && U.have < cost.uranium + CFG.warship.cost.uranium) { B.needU = now; return; }   // (pushes and trips look for some: botWant)
  if (He.flow <= 0 && He.have < cost.helium + Q.go) return;
  const iron = C => ((C.prod || {}).iron || 0) * 600 + (C.res.iron || 0);
  const L = mine.filter(C => C.pw && C.pw.fusions > 0 && (S => S.can - S.need >= D.use)(steadyPower(C))).sort((a, b) => iron(b) - iron(a) || a.id - b.id);
  let full = false;
  for (const C of L) {
    const want = { ...cost, helium: cost.helium + Q.heKeep * C.pw.fusions, iron: cost.iron + (foes.size ? Q.warSpare : 0) };
    const short = Object.keys(want).filter(r => (C.res[r] || 0) < want[r]), linked = botLinked(C);
    if (!linked && short.some(r => storeOf(C, r) < want[r])) continue;   // (it could never save up that much)
    const others = r => mine.reduce((a, o) => a + (o !== C && botLinked(o) ? o.res[r] || 0 : 0), 0);
    // short of something: order it, once, when the rest of the empire has it (the build that fails is the order: askFor)
    const order = short.length > 0 && linked && !C.orders && now - (P.ask ?? -1e9) > Q.orderWait && Object.keys(cost).some(r => (C.res[r] || 0) < cost[r])
      && short.every(r => (C.res[r] || 0) + others(r) >= want[r] || (C.prod || {})[r] > 0);
    if (short.length && !order) {
      // (an order nothing fills any more would keep every other order waiting)
      if (C.orders && P.ask != null && P.askC === C.id && now - P.ask > Q.orderWait * 2) { h.cmd({ t: 'clearOrders', c: C.id }); P.ask = null; }
      continue;
    }
    const i = shipAiPatch(C, h);
    if (i < 0) { full = true; continue; }          // (no room here: the next best country)
    if (order) { P.ask = now; P.askC = C.id; }
    h.cmd({ t: 'build', i, type: 'dock' });
    if (!order) aiNote(`${playerName(B.pid)} builds a star dock`, tileCenter(i));
    return;
  }
  if (full) P.look = now + Q.noSpot;
}
// the open patch a dock needs, nearest the middle of country C (-1: none). A big country is looked over a few tiles apart
function shipAiPatch(C, h) {
  if (!C.box) return -1;
  const D = DOCK_SPAN, [x0, y0, x1, y1] = C.box, step = Math.max(1, Math.round(Math.sqrt((x1 - x0 + 1) * (y1 - y0 + 1) / 4000))), L = [];
  for (let y = y0 + D.h; y <= y1 - D.h; y += step) for (let x = x0 + D.w; x <= x1 - D.w; x += step) {
    const i = idx(x, y);
    if (countryAt(i) === C && !building[i] && depositOf[i] < 0) L.push({ i, d: (x - C.lx) ** 2 + (y - C.ly) ** 2 });
  }
  L.sort((a, b) => a.d - b.d || a.i - b.i);
  const open = i => {
    for (let dy = -D.h; dy <= D.h; dy++) for (let dx = -D.w; dx <= D.w; dx++) {
      const x = i % W + dx, y = ((i / W) | 0) + dy;
      if (!inb(x, y) || owner[idx(x, y)] !== owner[i] || building[idx(x, y)] || wallAt[idx(x, y)]) return false;
    }
    return true;
  };
  for (const { i } of L) if (open(i) && h.can(i, 'dock')) return i;
  return -1;
}
// A dock draws its 4,000 MW whether or not it has work. With the fusion plant out of helium-3 that would starve the drills that
// fuel the shuttles that bring more: down it comes, unless there's a ship in it worth more
function shipAiDark(P, b, h) {
  const Q = SHIP_AI, C = countryAt(b.i);
  if (!C || (C.sat ?? 1) >= Q.dark || (b.ship && b.ship.built >= 0.5)) { P.dim = null; return false; }
  if (P.dim == null) P.dim = game.time;
  if (game.time - P.dim < Q.darkSec) return false;
  P.dim = null; P.look = game.time + Q.again;
  h.cmd({ t: 'demolish', i: b.i });
  return true;
}

// ---------- the build and the tank ----------
// what the ship's build leaves country C: the price of its next city (its best one that waits for goods only), and some for war
function shipAiKeep(B, C, foes, h) {
  const Q = SHIP_AI, top = BOT.cityTop[B.skill - 1], P = C.pw, F = CFG.buildings;
  let up = null;
  for (const b of h.built(C, 'settlement')) {
    const lvl = cityLevel(b), step = lvl < top && upgradeStep(lvl, b.i);
    if (step && !step.lock && !step.power && (!up || lvl > up.lvl)) up = { lvl, cost: step.cost };
  }
  const city = r => (up && up.cost[r]) || 0, most = r => storeOf(C, r) * 0.5;
  const fusion = P.fusions * F.fusion.gen >= P.need + P.cityMW;   // (enough without the nuclear plants: they can go without uranium)
  return { iron: Math.min(most('iron'), Q.keepIron + (foes.size ? Q.warIron : 0) + city('iron')), stone: Math.min(most('stone'), Q.keepStone + city('stone')),
    uranium: P.nukes && !fusion ? Math.min(most('uranium'), CFG.supply.nuke) : 0 };
}
// Pause and go on: a build left alone takes the last of the iron, stone and uranium as they come in, and a filling tank all the
// helium-3 the fusion plants live on
function shipAiPace(B, P, b, foes, h) {
  const Q = SHIP_AI, C = countryAt(b.i), cost = CFG.warship.cost;
  if (!C || !C.pw) return;
  let low, ok;
  if (b.ship.built < 1) {
    const keep = shipAiKeep(B, C, foes, h);
    low = Object.keys(cost).some(r => (C.res[r] || 0) < keep[r]);
    ok = Object.keys(cost).every(r => (C.res[r] || 0) >= keep[r] + cost[r] * Q.more);
    if ((C.res.uranium || 0) < cost.uranium * Q.more) B.needU = game.time;
  } else {
    if (b.ship.fuel >= CFG.warship.tank - 0.01) return;
    const keep = Q.heKeep * C.pw.fusions;
    low = (C.res.helium || 0) < keep; ok = (C.res.helium || 0) >= keep + Q.heMore;
  }
  if (b.paused ? ok : low) h.cmd({ t: 'dock', i: b.i, a: 'pause' });
}
// a new warship, once there is something to build it from and to fuel it with
function shipAiBegin(B, P, b, mine, foes, h) {
  const Q = SHIP_AI, C = countryAt(b.i), cost = CFG.warship.cost;
  if (!C || !C.pw || (C.sat ?? 1) < 0.5 || botMood() === 'peaceful') return;
  const U = shipAiSum(mine, 'uranium'), He = shipAiHelium(B, mine), keep = shipAiKeep(B, C, foes, h);
  if (U.flow <= 0 && U.have < cost.uranium) { B.needU = game.time; return; }
  if (He.flow <= 0 && He.have < Q.go) return;
  if (['iron', 'stone'].some(r => (C.res[r] || 0) < keep[r] + cost[r] * Q.more)) return;
  h.cmd({ t: 'dock', i: b.i, a: 'build' });
  aiNote(`${playerName(B.pid)} starts a fusion warship`, tileCenter(b.i));
}

// ---------- flying ----------
// everything of its prey's that is worth burning, best first: { i, k (whose), s }
function shipAiGoals(B, P, prey) {
  const R = SHIP_AI.rank, L = [];
  for (const b of game.buildings) {
    const k = owner[b.i] - 1;
    if (!prey.has(k) || R[b.type] === undefined || (b.type === 'settlement' && !(P.towns || []).includes(k))) continue;
    L.push({ i: b.i, k, s: R[b.type] - (b.type === 'settlement' ? cityLevel(b) : 0) });
  }
  return L.sort((a, b) => a.s - b.s || a.i - b.i);
}
// Where to park it: on a world with targets, where its beam is strong on most of them, out of reach of every silo that would fire
// at it (AI players use no nuclear bombs, people may), and away from cities that aren't the foe's: shot down on the ground,
// its reactor takes everything round it along. `from`: keep well clear of that tile (it is being shot at). -1: nowhere
function shipAiSpot(B, o, goals, from = -1) {
  const Q = SHIP_AI, count = new Map(), beam = LZ().beam, k = shipOf(o);
  for (const g of goals) { const w = worldOf(g.i); count.set(w, (count.get(w) || 0) + 1); }
  const arms = [], homes = [];
  for (const b of game.buildings) {
    const p = owner[b.i] - 1;
    if (p < 0) continue;
    const foe = p !== B.pid && warWith('p' + p, B.pid);
    if (foe && (b.type === 'silo' || (b.type === 'nuke' && p < BOT_FIRST))) arms.push([b.i, CFG.weapons[CFG.buildings[b.type].weapon].range + Q.clear]);
    if (!foe && b.type === 'settlement') homes.push(b.i);
  }
  for (const w of [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.num - b.num)) {
    const T = goals.filter(g => worldOf(g.i) === w).slice(0, 60), n = T.length;
    const cx = T.reduce((a, g) => a + g.i % W, 0) / n, cy = T.reduce((a, g) => a + ((g.i / W) | 0), 0) / n;
    const A = w === HOME ? arms.filter(a => worldOf(a[0]) === w) : [], H = w === HOME ? homes.filter(i => worldOf(i) === w) : [];   // (no silo reaches a ship over another world)
    const at = o.type === 'dock' ? (worldOf(o.i) === w ? tileCenter(o.i) : null) : o.over === w.num ? gridAt(o) : null, L = [];
    for (const ring of w === HOME ? Q.rings : Q.small.map(q => q * w.r)) for (let a = 0; a < Q.turns; a++) {
      const x = Math.round(cx + Math.cos(a * 2 * Math.PI / Q.turns) * ring), y = Math.round(cy + Math.sin(a * 2 * Math.PI / Q.turns) * ring);
      if (!inb(x, y)) continue;
      const i = idx(x, y);
      if (worldOf(i) !== w || biome[i] === WALL || biome[i] === VOID || biome[i] === LAVA) continue;
      if (from >= 0 && worldOf(from) === w && tileDist(from, x, y) < 120) continue;
      if (A.some(q => tileDist(q[0], x, y) <= q[1])) continue;
      const weak = T.filter(g => beamI(tileDist(g.i, x, y)) < beam.strong).length / n;
      let s = weak * 400 + (w === HOME ? Math.abs(ring - beam.focus) / 10 : 0) + (owner[i] ? 40 : 0);
      for (const j of H) { const d = tileDist(j, x, y); if (d < Q.blast) s += d < Q.blast / 2 ? 150 : 40; }
      // (on its way it can be shot at from further off: past as few silos as can be)
      if (at) for (const q of A) for (const p of [0.25, 0.5, 0.75]) if (tileDist(q[0], at[0] + (x - at[0]) * p, at[1] + (y - at[1]) * p) < CFG.warship.intercept.reach.missile) { s += 60; break; }
      L.push({ i, s });
    }
    L.sort((a, b) => a.s - b.s || a.i - b.i);
    for (const { i } of L.slice(0, 8)) {
      const G = shipPlan(o, i, B.pid);
      if (G.how === 'yes' && !G.dock && !G.short && k.fuel - G.he >= lasKeep({ ship: true }) + Q.back + Q.fire) return i;
    }
  }
  return -1;
}
// off to the war: the people it goes for hear of it as it leaves, half a minute before it can fire
function shipAiLaunch(B, P, b, mine, prey, h) {
  const Q = SHIP_AI, now = game.time;
  if (now < (P.next || 0)) return;
  P.next = now + Q.spotSec;
  shipAiTowns(B, P, mine, prey);
  const goals = shipAiGoals(B, P, prey);
  if (goals.length < Q.worth) return;
  const to = shipAiSpot(B, b, goals);
  if (to < 0) return;
  h.cmd({ t: 'shipgo', i: b.i, to });
  const f = game.flights.find(q => q.ship && !q.done && (q.player ?? 0) === B.pid);
  if (!f) return;
  P.n = f.n; P.seen = now; P.aims = []; P.lock = null; P.rest = 0;
  for (const k of prey) if (k < BOT_FIRST && goals.some(g => g.k === k)) tell(k, `${playerName(B.pid)} has launched a fusion warship against you: its laser burns weapons from far off. A missile silo in reach can shoot it down.`, { alert: true, at: tileCenter(to) });
  aiNote(`${playerName(B.pid)}'s warship sets out`, tileCenter(to));
}
// the ship is out: dodge, pick its targets, or fly home to its dock
function shipAiFly(B, P, f, mine, docks, prey, h) {
  const Q = SHIP_AI, now = game.time, go = to => { h.cmd({ t: 'shipgo', id: f.n, to }); P.aims = []; P.lock = null; };
  if (P.wall && !wallAt[P.wall[0]]) { if (B.walled) delete B.walled[P.wall[1]]; P.wall = null; }   // (a gap in that wall: its troops may try there again)
  shipAiTowns(B, P, mine, prey);
  const goals = prey.size ? shipAiGoals(B, P, prey) : [];
  // shot at: somewhere else, at once
  if ((f.trip || f.over === FLY_HOME) && now - (P.dodge ?? -1e9) > Q.dodge
      && game.missiles.some(m => !m.done && shotPlayer(m) !== B.pid && (m.ship === f.n || (f.landed && Math.hypot(m.x1 - f.x, m.y1 - f.y) <= 6)))) {
    P.dodge = now;
    const to = goals.length ? shipAiSpot(B, f, goals, f.trip ? f.trip.go.b : idx(Math.floor(f.x), Math.floor(f.y))) : -1;
    if (to >= 0) return go(to);
  }
  if (f.trip) { P.aims = []; P.lock = null; return; }
  const low = f.fuel <= lasKeep(f) + Q.back;
  if (!low) shipAiAim(B, P, f, mine, prey, goals); else { P.aims = []; P.lock = null; }
  if (P.aims.length || P.lock != null) P.seen = now;
  if (!low && prey.size && now - (P.seen ?? -1e9) < Q.idle) return;
  // nothing to burn from here: another spot, if there is one worth the fuel
  if (!low && goals.length >= Q.worth && now >= (P.next || 0)) {
    P.next = now + Q.wait;
    const to = shipAiSpot(B, f, goals, f.over === FLY_HOME ? idx(Math.floor(f.x), Math.floor(f.y)) : -1);
    if (to >= 0) { P.seen = now; return go(to); }
  }
  // home, to the empty dock that takes the least helium-3 (with none left, it waits where it is until there is a new one)
  const L = docks.filter(b => !b.ship).map(b => ({ b, G: shipPlan(f, b.i, B.pid) })).filter(q => q.G.how === 'yes').sort((a, b) => a.G.need - b.G.need || a.b.i - b.b.i);
  if (L.length) { P.next = now + Q.wait; go(L[0].b.i); }
}

// ---------- firing ----------
// This think's targets, onto P.aims (tiles) or P.lock (a warship). A foe's warship first; then a silo that reaches it, its air
// defense, the other weapons, a wall that keeps its army out, and cities. Where a city or its own army is too close: not that one.
function shipAiAim(B, P, f, mine, prey, goals) {
  const Q = SHIP_AI, w = WORLD_N[f.over], beam = LZ().beam;
  P.lock = null;
  if (!w) { P.aims = []; return; }
  for (const g of game.flights) if (g.ship && !g.done && (g.hp ?? 1) > 0 && shipAiMay(B, g.player ?? 0) && beamI(beamToShip(f, g)) >= Q.lock) {
    const low = g.over === FLY_HOME;               // (it falls on your world: its reactor's blast)
    if (low && !shipAiBlastOk(B.pid, g.x, g.y)) continue;
    P.lock = g.n; P.low = low ? 1 : 0; P.aims = [];
    return;
  }
  const [sx, sy] = gridAt(f), me = 'p' + B.pid, front = mine.filter(C => countryWorld(C) === w), L = [];
  const add = (i, k, s) => {
    const d = tileDist(i, sx, sy);
    if (worldOf(i) !== w || beamI(d) < beam.min * 1.2) return;
    L.push({ i, k, s: s + Math.min(90, ...front.map(C => tileDist(i, C.lx, C.ly) / 10)) });   // (nearest its own land first)
  };
  for (const g of goals) add(g.i, g.k, building[g.i] === ITEMS.silo.code && w === HOME && tileDist(g.i, sx, sy) <= CFG.weapons.missile.range + Q.clear ? -1000 : g.s);
  for (const p of game.pushes) {                   // an army on its way to its land, while it is still clear of it
    const k = liveCountry(p.country)?.player;
    if (!p.done && p.foe === me && p.lx != null && p.budget >= 60 && prey.has(k)) add(idx(Math.floor(p.lx), Math.floor(p.ly)), k, 50);
  }
  for (const k of prey) if (behindWall(B, k)) {    // the tile of that wall nearest its land that it can burn a gap in
    const T = [];
    for (const i of wallTiles) if (owner[i] === k + 1 && worldOf(i) === w && beamI(tileDist(i, sx, sy)) >= beam.strong) T.push({ i, d: Math.min(1e6, ...front.map(C => tileDist(i, C.lx, C.ly))) });
    const t = T.sort((a, b) => a.d - b.d || a.i - b.i).slice(0, Q.tries).find(t => shipAiSafe(B, f, ...tileCenter(t.i)));
    if (t) { add(t.i, k, Q.rank.wall); P.wall = [t.i, k]; }
  }
  L.sort((a, b) => a.s - b.s || a.i - b.i);
  const was = P.aims || [], aims = [];
  for (const t of L.slice(0, Q.tries)) {
    if (aims.length >= (t.k < BOT_FIRST ? Q.aimsPeople : Q.aims)) break;
    if (shipAiSafe(B, f, ...tileCenter(t.i))) aims.push(t.i);
  }
  if (was.length && aims.includes(was[0])) aims.sort((a, b) => (b === was[0]) - (a === was[0]));   // (what it is burning now comes first)
  if (aims[0] !== was[0]) P.at = null;
  P.aims = aims;
}
// Every step, for each warship that has a target: on to the next one, a trench between two that lie close together, and off when
// it's hot, when the target is done, or when it is no longer safe to burn there. The same 'laser' commands as a pilot's screen sends.
function shipAiStep(dt) {
  const Q = SHIP_AI;
  for (const B of game.bots || []) {
    const P = B.ship;
    if (!P || P.n == null) continue;
    const f = game.flights.find(q => q.n === P.n && q.ship && !q.done);
    if (!f || (f.player ?? 0) !== B.pid) { P.n = null; continue; }
    const lit = !!(f.las && f.las.on), send = c => applyCommand(B.pid, { t: 'laser', id: f.n, ...c }), off = () => { if (f.las && f.las.on) send({ on: false }); };
    if (f.trip || !f.over || (P.lock == null && !(P.aims && P.aims.length))) { off(); P.at = null; continue; }
    const g = P.lock != null ? shipByN(P.lock) : null, to = P.lock != null ? (g ? g.player ?? 0 : -1) : owner[P.aims[0]] - 1;
    // heat: a burst, then a pause until it has cooled (at a person, a longer one)
    if (!P.rest && (f.hot || (f.heat || 0) >= (P.lock != null ? 0.97 : Q.hot))) { P.rest = 1; P.till = game.time + (to >= 0 && to < BOT_FIRST ? Q.rest : 0); }
    if (P.rest) {
      if (f.hot || (f.heat || 0) > Q.cool || game.time < (P.till || 0)) { off(); P.at = null; continue; }
      P.rest = 0;
    }
    if (P.lock != null) {                          // a warship: the sim keeps the beam on it
      if (!g || !shipAiMay(B, to) || (g.over === FLY_HOME && !P.low)) { off(); P.lock = null; continue; }
      if (!lit || f.las.ship !== g.n) send({ on: true, ship: g.n });
      continue;
    }
    const [tx, ty] = tileCenter(P.aims[0]), L = lit && f.las.ship == null ? f.las : null, d = L ? Math.hypot(tx - L.tx, ty - L.ty) : 0;
    const hop = !L || d > Q.hop || P.at == null, s = hop || d < 1e-6 ? 1 : Math.min(1, Q.sweep * dt / d);
    const x = hop ? tx : Math.round((L.tx + (tx - L.tx) * s) * 100) / 100, y = hop ? ty : Math.round((L.ty + (ty - L.ty) * s) * 100) / 100;
    const next = () => { P.aims.shift(); if (!P.aims.length) { off(); P.at = null; } else P.at = game.time; };
    if (!shipAiSafe(B, f, x, y)) { off(); P.aims.shift(); P.at = null; continue; }
    if (hop) { off(); send({ on: true, x: tx, y: ty, ...(f.over !== FLY_HOME ? { m: 1 } : {}) }); P.at = game.time; continue; }
    if (d > 1e-6) { send({ on: true, x, y, ...(f.over !== FLY_HOME ? { m: 1 } : {}) }); P.at = game.time; continue; }
    const town = building[P.aims[0]] === ITEMS.settlement.code && beamI(L.hd ?? 300) < LZ().beam.strong;
    if (game.time - P.at >= (town ? Q.town : Q.dwell)) next();
  }
}

// ---------- against a foe's warship ----------
// Its silos fire at a warship of someone it's at war with that comes into their reach, one missile at a time and
// some seconds apart (its pilot is warned, and can dodge). Not where the wreck's blast would take cities of its own or of anyone not in this war.
function shipAiShoot(B, mine, foes) {
  const pid = B.pid;
  if (game.time - (B.shipShot ?? -1e9) < SHIP_AI.gap) return;
  for (const f of game.flights) {
    const k = f.player ?? 0;
    if (!f.ship || f.done || !foes.has(k) || !warWith('p' + k, pid) || awayOver(f)) continue;
    if (game.missiles.some(m => !m.done && m.ship === f.n && shotPlayer(m) === pid)) continue;
    const reach = f.landed ? CFG.weapons.missile.range : CFG.warship.intercept.reach.missile;
    if (!mine.some(C => countryWorld(C) === HOME && botBuilt(C, 'silo').some(b => (b.ready || 0) <= game.time && stockedSilo(b) && Math.hypot(b.i % W + 0.5 - f.x, ((b.i / W) | 0) + 0.5 - f.y) <= reach))) continue;
    if (f.over === FLY_HOME && !shipAiBlastOk(pid, f.x, f.y)) continue;
    B.shipShot = game.time;
    botCmd(pid, { t: 'fire', ship: f.n, w: 'missile' });
    return;
  }
}
// would a reactor's blast at (x, y) of your world spare every city but those of player pid's foes?
const shipAiBlastOk = (pid, x, y) => !game.buildings.some(b => b.type === 'settlement' && owner[b.i] && worldOf(b.i) === HOME
  && tileDist(b.i, x, y) <= SHIP_AI.blast && !(owner[b.i] - 1 !== pid && warWith('p' + (owner[b.i] - 1), pid)));
