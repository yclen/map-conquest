'use strict';
/*
 * AI players' colonies on other worlds (Veteran and Expert). botThink (aiplayer.js) skips every country that isn't at home and
 * calls botColony once a think for all of them. A colony lives on stone and iron alone: rigs on the rock, solar panels for
 * them, then a nuclear plant, which carries its city almost to the top and is what helium-3 needs. Here too: the shuttles
 * that supply it, with the ice drills at the pad they fuel at, and its defence.
 * For the other parts: colonyWantsNuke(C), colonySpareMW(C), colonyHelium(C).
 */
const COLONY = {
  early: 180, earlyActs: 4, acts: 2,       // things it builds in one think: more in its first seconds, when most of the crew has no home yet
  keep: { stone: 90, iron: 70 },           // kept back until that ore is mined there: a rig and the panels it runs on
  panels: [[5, 160], [0.6, 60], [0, 30]],  // [MW a panel makes there, the most panels]: past that it takes a nuclear plant
  panelLand: 0.4,                          // the share of its land panels may cover
  nukes: 4,                                // the most nuclear plants in one colony
  blast: 17,                               // a plant that is hit goes up like a bomb: this far from its cities, if there is room
  saveCheap: 150,                          // while it saves for a plant, only what takes no more iron than this
  homeKeep: { stone: 500, iron: 1000, uranium: 40 },   // home sends an order only when it has this much over
  soon: 240,                               // what it mines itself within this many seconds it doesn't order
  orderFor: 600,                           // an order that hasn't come in this long (and two trips more) is dropped: it blocks the next
  push: 0.3, roam: 0.75, reach: 70,        // how full it is before it goes for stone and iron it lacks; before it takes just any land; how far it looks
  townLevel: 8, townLand: 1200,            // a second city: once the first is this big, one for so many tiles
  rival: 40,                               // another player's land this near: one air defence and one mortar, even in peace
  supply: 6,                               // seconds between two looks at its shuttles
  launchWait: 300,                         // a pad set to launch, or with no shuttle, is someone's rocket: left alone this long
  drills: 4, drillsMost: 10,               // ice drills at the pad its shuttles fuel at (two more for each shuttle past the first)
  bigHome: 1500,                           // a country with this many MW runs its drills whatever its cities take
  homeSolar: 140,                          // the most panels in the ice colony at home that has that pad
};

// ---------- what the other parts may ask ----------
// MW colony C has over once its machines and its cities at their full size have theirs, on the fuel it has. An extractor takes 2,400.
const colonySpareMW = C => { const s = steadyPower(C); return s.can - s.need; };
// How many helium-3 deposits C holds a good part of that nobody works yet
function colonyHelium(C) {
  let n = 0;
  for (const k of colonyDepsOn(countryWorld(C))) {
    const d = deposits[k];
    if (d.type === 'helium' && botMeets(d, C) && d.tiles.filter(t => countryAt(t) === C && !building[t] && !isHarvested(t)).length >= 3) n++;
  }
  return n;
}
// Should colony C get (another) nuclear plant? True: its next city level, or an extractor for helium-3 it holds, takes more than
// its plants and all the panels it may still build can make. botColony is then saving 2,000 iron and 100 uranium there and builds
// it: leave those alone. The plant for the extractor is a second one: the first runs the city and the rigs.
function colonyWantsNuke(C) {
  if (!C.pw || countryWorld(C) === HOME || C.pw.fusions || C.pw.nukes >= COLONY.nukes || !isUnlocked('nuclear', C.player)) return false;
  const s = steadyPower(C), step = colonyBest(C, true), lack = s.need + (step ? step.step.mw : 0) + (colonyHelium(C) ? CFG.buildings.extractor.use : 0) - s.max;
  return lack > colonyPanelRoom(C) * colonyPanelMW(C);
}

// ---------- small helpers ----------
// The deposits of each world, as places in the list of them all. Worked out once a world.
let colonyDeps = null, colonyDepsFor = null, colonyDepsN = 0;
function colonyDepsOn(w) {
  if (!colonyDeps || colonyDepsFor !== deposits[0] || colonyDepsN !== deposits.length) {
    colonyDeps = new Map(); colonyDepsFor = deposits[0]; colonyDepsN = deposits.length;
    for (let k = 0; k < deposits.length; k++) if (deposits[k].tiles.length) {
      const o = worldOf(deposits[k].tiles[0]);
      if (colonyDeps.has(o)) colonyDeps.get(o).push(k); else colonyDeps.set(o, [k]);
    }
  }
  return colonyDeps.get(w) || [];
}
const colonyPrice = (C, type) => forWorld(CFG.buildings[type].cost, countryWorld(C).key);
const colonyPanelMW = C => CFG.buildings.solar.gen * countryWorld(C).power.sun;
const colonyPanelRoom = C => {
  const mw = colonyPanelMW(C), most = COLONY.panels.find(q => mw >= q[0])[1];
  return Math.max(0, Math.min(most, Math.floor(C.tiles * COLONY.panelLand)) - botBuilt(C, 'solar').length);
};
// its best city that can go up a level: the highest level, then the most people. dark: one that waits for power too
function colonyBest(C, dark) {
  let up = null;
  for (const b of botBuilt(C, 'settlement')) {
    const lvl = cityLevel(b), step = upgradeStep(lvl, b.i);
    if (!step || step.lock || (step.power && !dark)) continue;
    if (!up || lvl > up.lvl || (lvl === up.lvl && (b.pop || 0) > (up.b.pop || 0))) up = { b, lvl, step };
  }
  return up;
}
// should C order what it is short of for `cost` from home? Only if home has all of it and enough left for itself (an order takes the
// whole price of each good it is short of, down to home's last 20), and not for what C mines itself in a few minutes
function colonyHomeHas(B, C, main, cost) {
  if (!main || main === C || !botLinked(C)) return false;
  let far = false;
  for (const r in cost) {
    const short = cost[r] - (C.res[r] || 0);
    if (short <= 0) continue;
    if (short > ((C.prod || {})[r] || 0) * COLONY.soon) far = true;
    if (r === 'uranium' && C.pw.rigDep.uranium > 0) continue;
    const keep = Math.max(COLONY.homeKeep[r] || 0, r === 'iron' ? Math.min(B.keepIron || 0, 3000) : 0);
    if ((main.res[r] || 0) < cost[r] + keep) return false;
  }
  return far;
}
// the free tile of its land with the lowest score, among `look` random ones
function colonySpot(C, pid, type, look, score) {
  const [x0, y0, x1, y1] = C.box;
  let best = -1, bs = Infinity;
  for (let k = 0; k < look; k++) {
    const x = x0 + ((simRand() * (x1 - x0 + 1)) | 0), y = y0 + ((simRand() * (y1 - y0 + 1)) | 0);
    if (!inb(x, y)) continue;
    const i = idx(x, y);
    if (building[i] || wallAt[i] || depositOf[i] >= 0 || countryAt(i) !== C) continue;
    const s = score(x, y);
    if (s < bs && asPlayer(pid, () => !canBuild(i, type))) { bs = s; best = i; }
  }
  return best;
}
const colonyNear = (L, x, y) => L.reduce((d, b) => Math.min(d, tileDist(b.i, x, y)), Infinity);
// panels side by side in one field, clear of the pad and the city, so there is room left for the big things
function colonyPanelSpot(C, pid) {
  const big = [...botBuilt(C, 'settlement'), ...botBuilt(C, 'pad'), ...botBuilt(C, 'nuclear')], first = botBuilt(C, 'solar')[0];
  return colonySpot(C, pid, 'solar', 40, (x, y) => {
    const d = colonyNear(big, x, y);
    return (d < 2.5 ? 50 : 0) + (first ? tileDist(first.i, x, y) : Math.abs(d - 5));
  });
}
function colonyNukeSpot(C, pid) {
  const towns = [...botBuilt(C, 'settlement'), ...botBuilt(C, 'pad')];
  return colonySpot(C, pid, 'nuclear', 80, (x, y) => Math.max(0, COLONY.blast - colonyNear(towns, x, y)));
}
// where a rig goes on ore of this type that nobody works yet (-1: nowhere)
function colonyRigSpot(C, type, can) {
  const gap = (CFG.collectorReach * 1.75) ** 2;
  for (const k of colonyDepsOn(countryWorld(C))) {
    const d = deposits[k];
    if (d.type !== type || !botMeets(d, C)) continue;
    const near = botWorks(k);
    const free = d.tiles.filter(t => !building[t] && !wallAt[t] && !isHarvested(t) && countryAt(t) === C
      && near.every(b => (t % W - b.i % W) ** 2 + (((t / W) | 0) - ((b.i / W) | 0)) ** 2 > gap));
    if (free.length < 3) continue;
    const mid = t => (t % W - d.cx) ** 2 + (((t / W) | 0) - d.cy) ** 2;
    const at = free.sort((a, b) => mid(a) - mid(b) || a - b).find(t => can(t, 'rig'));   // (another ore's rig may stand too close to the middle)
    if (at !== undefined) return at;
  }
  return -1;
}

// ---------- once a think ----------
function botColony(B, mine, rich, foes, h) {
  const away = mine.filter(C => C.alive && C.tiles && countryWorld(C) !== HOME);
  if (!away.length) { if (B.col) delete B.col; return; }
  const mem = B.col || (B.col = {});
  for (const id of Object.keys(mem)) if (!away.some(C => C.id === +id)) delete mem[id];
  // home: its biggest country there (null: all lost, and the colonies live on what they mine)
  const main = mine.filter(C => C.alive && C.tiles && countryWorld(C) === HOME).reduce((a, C) => (!a || C.people > a.people ? C : a), null);
  for (const C of away) colonyThink(B, C, main, foes, mem[C.id] || (mem[C.id] = { at: game.time }), h);
  if (game.time - (B.colSup ?? -1e9) >= COLONY.supply) { B.colSup = game.time; colonySupply(B, away.filter(C => C.alive && C.tiles), main, h); }
}
function colonyThink(B, C, main, foes, M, h) {
  // the foe on its world that is near enough to matter: where it is
  const at = foes.size ? botFoeAt(C, foes) : null, near = at && Math.hypot(at[0] - C.lx, at[1] - C.ly) < Math.sqrt(C.tiles / Math.PI) + WAR.reach * 1.5 ? at : null;
  // an order that doesn't come (home ran out, its pad is busy) mustn't stand in the way of the next one for ever
  if (!C.orders) M.ord = null;
  else if (M.ord == null) M.ord = game.time;
  else if (game.time - M.ord > COLONY.orderFor + 2 * countryWorld(C).supplies.trip) { h.cmd({ t: 'clearOrders', c: C.id }); M.ord = null; }
  if (near) colonyDefend(B, C, main, near, h);
  for (let n = game.time - M.at < COLONY.early ? COLONY.earlyActs : COLONY.acts; n > 0 && colonyBuild(B, C, main, M, h); n--);
  if (!near) colonyDefend(B, C, main, null, h);
  colonyPush(B, C, near, h);
}

// ---------- what it builds ----------
// The one thing it needs most now. True: built (look again)
function colonyBuild(B, C, main, M, { cmd, can, built, unlocked }) {
  const pid = B.pid, P = C.pw, w = countryWorld(C), mined = r => P.rigDep[r] > 0, price = t => colonyPrice(C, t);
  const wants = colonyWantsNuke(C), nuke = price('nuclear');
  // (for the extractor another part builds, once there is the power for it)
  const he = !wants && landedOn('moon', pid) && colonyHelium(C) ? CFG.buildings.extractor.cost.base : {};
  const pays = cost => { for (const r in cost) if ((C.res[r] || 0) - (mined(r) ? 0 : COLONY.keep[r] || 0) - (he[r] || 0) < cost[r]) return false; return true; };
  // saving up for a nuclear plant (only when there is uranium to be had): nothing dear meanwhile
  const saves = wants && storeOf(C, 'iron') >= nuke.iron && ((C.res.uranium || 0) >= nuke.uranium || mined('uranium') || !!C.orders);
  const ok = cost => pays(cost) && (!saves || (cost.iron || 0) <= COLONY.saveCheap || C.res.iron - cost.iron >= nuke.iron);
  const st = steadyPower(C), panel = price('solar'), mw = colonyPanelMW(C), room = unlocked('solar') ? colonyPanelRoom(C) : 0;
  const addPanel = () => { const s = colonyPanelSpot(C, pid); if (s < 0) return false; cmd({ t: 'build', i: s, type: 'solar' }); return true; };

  // 1) rigs: first what it has none of, then the plant's uranium, then more iron and stone in turn
  if (unlocked('rig')) {
    const rank = { iron: mined('iron') ? (P.rigDep.iron > P.rigDep.stone ? 4 : 3) : 0, stone: mined('stone') ? 3.5 : 1, uranium: mined('uranium') ? 5 : wants || P.nukes ? 2 : 4.5 };
    const rig = price('rig'), use = CFG.buildings.rig.use;
    for (const r of Object.keys(rank).sort((a, b) => rank[a] - rank[b])) {
      if ((C.res[r] || 0) >= storeOf(C, r) * 0.9) continue;
      const s = colonyRigSpot(C, r, can);
      if (s < 0) continue;
      const n = Math.max(0, Math.ceil((use - (st.can - P.need)) / mw - 1e-6)), k = Math.min(n, room);   // (panels it takes; rigs get power before the city)
      if (n > room && mined(r)) break;             // (no power for more: a plant first)
      if (!botHas(C, { stone: rig.stone + k * panel.stone, iron: rig.iron + k * panel.iron })) {
        if (!mined(r) && !C.orders && !botHas(C, rig) && colonyHomeHas(B, C, main, rig)) cmd({ t: 'build', i: s, type: 'rig' });   // (short of it: that orders it from home)
        if (!mined(r)) return false;               // (nothing else before its first stone and iron)
        break;
      }
      if (k > 0 && addPanel()) return true;
      cmd({ t: 'build', i: s, type: 'rig' });
      return true;
    }
  }
  // 2) its city, as far as there is power for it: homes for the crew first of all
  const up = colonyBest(C, true), lit = up && up.step.power ? colonyBest(C, false) : up;
  if (lit && ok(lit.step.cost) && C.people >= C.cap * BOT.pushAt[B.skill - 1]) { cmd({ t: 'upgrade', i: lit.b.i }); return true; }
  // 3) the power its best city waits for: panels while they will do, else a nuclear plant, mined for here or ordered from home
  const lack = up && up.step.power && !up.step.power.fuel ? up.step.power.mw : 0;
  if (lack > 0 && lack <= room * mw && ok(panel) && addPanel()) return true;
  if (wants) {
    if (!(M.nuke != null && can(M.nuke, 'nuclear')) && game.time - (M.nukeAt ?? -1e9) > 15) { M.nukeAt = game.time; M.nuke = colonyNukeSpot(C, pid); if (M.nuke < 0) M.nuke = null; }
    if (M.nuke != null && can(M.nuke, 'nuclear')) {
      if (botHas(C, nuke)) {
        cmd({ t: 'build', i: M.nuke, type: 'nuclear' });
        M.nuke = null;
        if (C.orders) cmd({ t: 'clearOrders', c: C.id });   // (what is left of its order: it was for this)
        return true;
      }
      if (!C.orders && colonyHomeHas(B, C, main, nuke)) cmd({ t: 'build', i: M.nuke, type: 'nuclear' });   // (ordered: a shuttle holds a whole plant)
    }
    if (!mined('uranium') && (C.res.uranium || 0) < nuke.uranium && main && (main.res.uranium || 0) < nuke.uranium) B.needU = game.time;   // (home looks for some too)
  }
  // 4) a fusion plant, once home has one: the great city runs on it (levelLock)
  const fus = price('fusion');
  if (!P.fusions && P.nukes && unlocked('fusion') && botHas(C, fus) && (!main || myCountries(pid).some(o => built(o, 'fusion').length))) {
    const s = colonyNukeSpot(C, pid);
    if (s >= 0 && can(s, 'fusion')) { cmd({ t: 'build', i: s, type: 'fusion' }); return true; }
  }
  // 5) a pad, if it has lost its own: nothing comes in without one
  if (!built(C, 'pad').length && unlocked('pad') && pays(price('pad'))) {
    const towns = built(C, 'settlement'), s = colonySpot(C, pid, 'pad', 60, (x, y) => Math.abs(colonyNear(towns, x, y) - 5));
    if (s >= 0) { cmd({ t: 'build', i: s, type: 'pad' }); return true; }
  }
  // 6) a second city, so that one lost isn't the end of the colony
  const towns = built(C, 'settlement'), top = towns.reduce((a, b) => Math.max(a, cityLevel(b)), 0), town = price('settlement');
  if (top >= COLONY.townLevel && towns.length < 1 + Math.floor(C.tiles / COLONY.townLand) && game.time - (M.town ?? -1e9) > 30
      && ok(town) && freePeople(C) >= CFG.buildings.settlement.people + 10) {
    M.town = game.time;
    const s = botSettleSite(C, pid, BOT.look[B.skill - 1], true);
    if (s >= 0) { cmd({ t: 'build', i: s, type: 'settlement' }); return true; }
  }
  return false;
}

// ---------- land ----------
// One push at a time. Its crew comes with no homes to live in, and dies off: it takes land with them instead, stone and iron first.
function colonyPush(B, C, near, { cmd }) {
  if (game.pushes.some(p => liveCountry(p.country) === C)) return;
  const S = B.skill - 1, w = countryWorld(C), free = freePeople(C), cap = Math.max(1, C.cap);
  const basics = ['stone', 'iron'].every(r => !w.sheet.ores[r] || C.pw.rigDep[r] > 0);
  if (free < 30 || C.people < cap * (near ? 0.8 : basics ? BOT.pushAt[S] : COLONY.push)) return;
  const t = colonyTarget(C) || (C.people >= cap * COLONY.roam ? botOpenLand(C, B) : null);
  if (!t) return;
  const send = BOT.send[S], pct = C.people > cap ? clamp(Math.ceil((C.people - cap * 0.5) / free * 100), send, 80) : send;
  if (free * pct / 100 >= 15) cmd({ t: 'push', x: t.x, y: t.y, pct });
}
// the free ore on its world it wants most for how far it is (botPushTarget looks only at home's)
function colonyTarget(C) {
  const w = countryWorld(C), P = C.pw, rad = Math.sqrt(C.tiles / Math.PI), near = [], held = {};
  for (const k of colonyDepsOn(w)) {
    const d = deposits[k];
    if (!d.tiles.length) continue;
    if (!held[d.type] && botMeets(d, C) && d.tiles.some(t => countryAt(t) === C)) held[d.type] = true;
    const dd = Math.hypot(d.cx - C.lx, d.cy - C.ly);
    if (dd <= rad + COLONY.reach) near.push({ d, dd });
  }
  const has = r => P.rigDep[r] > 0, basics = has('stone') && has('iron');
  const want = {
    stone: !has('stone') ? 5 : P.rigDep.stone < P.rigDep.iron * 0.8 ? 2.5 : 0.8,
    iron: !has('iron') ? 5 : 1.5,
    uranium: held.uranium ? 0.4 : 3.5,
    helium: held.helium ? 0.5 : basics ? 3 : 1,
    ice: !held.ice && P.nukes ? 1.5 : 0.2,         // (its own fuel: only worth it with a plant to run the drills)
  };
  let best = null, bs = Infinity;
  for (const { d, dd } of near) {
    const s = Math.max(4, dd - rad * 0.7) / (want[d.type] || 0.2);
    if (s >= bs) continue;
    const i = d.tiles.find(freeLand);
    if (i === undefined || !landPath(C, i % W, (i / W) | 0)) continue;
    bs = s; best = { x: i % W, y: (i / W) | 0 };
  }
  return best;
}

// ---------- defence ----------
// At war with someone on its world (near: where): mortars facing them and air defence, turn about. In peace, with a rival's land close
// by, one of each, once its power stands: a plant that is hit takes the city with it. (Troops: botWar sends them from any country)
function colonyDefend(B, C, main, near, { cmd, built, unlocked }) {
  const pid = B.pid, r = Math.sqrt(C.tiles / Math.PI), n = t => built(C, t).length;
  let want = null;
  if (near) want = aiRule('turrets') && unlocked('turret') && n('turret') < 2 ? 'turret' : n('mortar') <= n('airdef') && n('mortar') < 3 ? 'mortar' : n('airdef') < 3 ? 'airdef' : null;
  else if (C.pw.nukes + C.pw.fusions && (!n('airdef') || !n('mortar')) && !colonyWantsNuke(C)
    && game.countries.some(o => o.alive && o.tiles && o.player !== pid && o.player < SYS && onOneWorld(o, C) && Math.hypot(o.lx - C.lx, o.ly - C.ly) - r - Math.sqrt(o.tiles / Math.PI) <= COLONY.rival))
    want = n('airdef') ? 'mortar' : 'airdef';
  if (!want || !unlocked(want)) return;
  const cost = colonyPrice(C, want);
  if (!botHas(C, cost, near ? 20 : 200) && !(near && !C.orders && !botHas(C, cost) && colonyHomeHas(B, C, main, cost))) return;   // (at war: ordered from home)
  const guard = [...built(C, 'fusion'), ...built(C, 'nuclear'), ...built(C, 'settlement')].slice(0, 1);
  const s = want === 'airdef' ? colonySpot(C, pid, want, 40, (x, y) => Math.abs(colonyNear(guard, x, y) - 4)) : botEdgeSpot(C, pid, want, BOT.look[B.skill - 1], near);
  if (s >= 0) cmd({ t: 'build', i: s, type: want });
}

// ---------- shuttles ----------
// A shuttle leaves its home pad only on a full tank of that pad's fuel, and only while the pad is on ferry duty. So: every colony
// has a pad that sends it one, and that pad has drills with the power to run them.
function colonySupply(B, away, main, h) {
  const { cmd, built } = h, pid = B.pid, now = game.time, own = i => owner[i] === pid + 1, to = L => L.next ?? L.b;
  const ships = () => game.links.filter(L => L.kind === 'rocket' && own(L.a) && own(to(L)));
  const lent = B.mars?.hold?.i ?? B.heShip?.pad;   // (a pad kept back for a rocket: ai-mars.js, ai-helium.js)
  const fuels = new Map();                         // the pads that fuel shuttles to a colony: tile -> how many
  for (const C of away) {
    const M = B.col[C.id], pads = built(C, 'pad');
    if (!M || !pads.length) continue;
    const all = ships(), in1 = all.filter(L => countryAt(to(L)) === C && countryAt(L.a) !== C), out = all.some(L => countryAt(L.a) === C && countryAt(to(L)) !== C);
    const on = in1.filter(L => { const p = buildingAt(L.a); return p && p.type === 'pad' && !p.launch && !p.paused; });
    for (const L of on) fuels.set(L.a, (fuels.get(L.a) || 0) + 1);
    // a rocket of its own that nobody sends off (going on to the next world is another part's): it flies as a second shuttle, on ice from here
    const idle = pads.find(p => canFly(p) && !shuttleOf(p));
    if (!idle || (countryWorld(C) === MOON && !landedOn('aries', pid))) M.ready = null;
    else if (M.ready == null) M.ready = now;
    else if (now - M.ready > COLONY.launchWait) {
      const stop = shuttleStops(idle).find(s => countryWorld(s.C) === HOME);
      if (stop) cmd({ t: 'shuttle', i: idle.i, to: stop.i });
      M.ready = null;
    }
    if (makesFuel(countryWorld(C)) && C.pw.nukes + C.pw.fusions && colonySpareMW(C) >= 2 * CFG.buildings.drill.use + (colonyHelium(C) ? CFG.buildings.extractor.use : 0) && now - (M.ice ?? -1e9) > 30) { M.ice = now; colonyOwnIce(B, C, pads, h); }
    if (on.length || out || in1.some(L => L.a === lent)) { M.idle = null; continue; }
    // nothing supplies it: its pad was set to launch a rocket and left so, or the line is gone
    if (M.idle == null) M.idle = now;
    if (now - M.idle < COLONY.launchWait) continue;
    if (in1.length) {
      const p = buildingAt(in1[0].a);
      if (p && p.paused) cmd({ t: 'padpause', i: p.i });
      if (p && p.launch) cmd({ t: 'ferry', i: p.i, on: true });
      M.idle = null;
      continue;
    }
    const src = colonySource(B, C, all);
    if (src) { cmd({ t: 'shuttle', i: src.i, to: src.to }); M.idle = null; } else colonyNewPad(B, C, main, h);
  }
  for (const [i, n] of [...fuels].sort((a, b) => a[0] - b[0])) {
    const pad = buildingAt(i), A = countryAt(i);
    if (!pad || !A) continue;
    colonyFuel(B, A, pad, [...fuels].reduce((a, [j, k]) => a + (countryAt(j) === A ? k : 0), 0), main, h);   // (pads side by side share their drills)
    // one tank for two colonies or more, and drills enough to fill another: a pad beside it. It joins the route with a shuttle of its
    // own (padJoins), for the colony that has the fewest
    if (n >= 2 && built(A, 'pad').length < n && built(A, 'drill').length >= COLONY.drills && botHas(A, colonyPrice(A, 'pad'), 100)) {
      const s = colonyBeside(A, pad, h);
      if (s < 0) continue;
      cmd({ t: 'build', i: s, type: 'pad' });
      const p = building[s] ? buildingAt(s) : null, all = ships(), count = C => all.filter(L => countryAt(to(L)) === C).length;
      const C = p && away.filter(C => all.some(L => L.a === i && countryAt(to(L)) === C)).sort((a, b) => count(a) - count(b) || a.id - b.id)[0];
      const stop = C && shuttleStops(p).find(q => q.C === C);
      if (stop && !suppliesPad(p, stop.i)) cmd({ t: 'shuttle', i: s, to: stop.i });
    }
  }
}
// a pad that can send C a shuttle: one with none yet, or whose colony has another. { i, to } or null
function colonySource(B, C, ships) {
  const to = L => L.next ?? L.b, L = [];
  for (const p of game.buildings) {
    if (p.type !== 'pad' || owner[p.i] !== B.pid + 1 || p.paused || !makesFuel(worldOf(p.i)) || countryAt(p.i) === C) continue;
    const has = ships.filter(q => q.a === p.i);
    if (has.some(q => !ships.some(o => o.a !== p.i && countryAt(to(o)) === countryAt(to(q))))) continue;
    const s = shuttleStops(p).find(q => q.C === C);
    if (s) L.push({ i: p.i, to: s.i, v: (worldOf(p.i) === HOME ? 0 : 1000) + has.length * 500 - (p.rocket ? p.rocket.fuel : 0) });
  }
  return L.sort((a, b) => a.v - b.v || a.i - b.i)[0] || null;
}
// a free tile for a second pad beside this one (near enough to join its shuttle route and its pipes)
function colonyBeside(A, pad, { can }) {
  const R = CFG.joinReach, x = pad.i % W, y = (pad.i / W) | 0, pads = botBuilt(A, 'pad');
  let best = -1, bd = Infinity;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const d = Math.hypot(dx, dy);
    if (d > R || d < 4 || d >= bd || !inb(x + dx, y + dy)) continue;
    const i = idx(x + dx, y + dy);
    if (countryAt(i) === A && !building[i] && colonyNear(pads, x + dx, y + dy) >= 4 && can(i, 'pad')) { bd = d; best = i; }
  }
  return best;
}
// no pad anywhere can supply C: one more, beside a pad at home that has drills, or else on polar ice (its drills: colonyFuel, once it flies)
function colonyNewPad(B, C, main, h) {
  const { cmd, can, built, unlocked } = h, now = game.time;
  if (!unlocked('pad') || now - (B.colPad ?? -1e9) < 30) return;
  B.colPad = now;
  const homes = myCountries(B.pid).filter(A => countryWorld(A) === HOME && A.geo.ice >= BOT.moon.ice).sort((a, b) => built(b, 'pad').length - built(a, 'pad').length || b.people - a.people || a.id - b.id);
  const A = homes[0];
  if (!A) { B.needIce = now; return; }             // (botPushTarget and botVoyage look for some, as for the first rocket)
  if (!botHas(A, colonyPrice(A, 'pad'), 20)) return;
  const old = built(A, 'pad')[0];
  let s = old ? colonyBeside(A, old, h) : -1, bd = Infinity;
  if (!old) for (const d of polarIce()) for (const i of d.tiles) if (countryAt(i) === A && !building[i]) {
    const q = (i % W - A.lx) ** 2 + (((i / W) | 0) - A.ly) ** 2;
    if (q < bd && can(i, 'pad')) { bd = q; s = i; }
  }
  if (s >= 0) cmd({ t: 'build', i: s, type: 'pad' });
}
// the free ice nearest a pad, in reach of its pipes, a little apart from the other drills
function colonyIceSpot(A, pad, drills, can) {
  const R = CFG.buildings.drill.reach - 6, x = pad.i % W, y = (pad.i / W) | 0;
  let best = -1, bd = R * R + 1;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const d = dx * dx + dy * dy;
    if (d >= bd || d < 16 || !inb(x + dx, y + dy)) continue;
    const i = idx(x + dx, y + dy);
    if (building[i] || !(biome[i] === ICE || (depositOf[i] >= 0 && deposits[depositOf[i]].type === 'ice')) || countryAt(i) !== A) continue;
    if (colonyNear(drills, x + dx, y + dy) >= 3 && can(i, 'drill')) { bd = d; best = i; }
  }
  return best;
}
// The fuel at pad `pad` in country A, for n shuttles: more drills as long as there is the power for them, then more power.
// One drill takes 100 MW and 13 minutes to fill a tank.
function colonyFuel(B, A, pad, n, main, { cmd, can, built, unlocked }) {
  const Q = CFG.buildings.drill, now = game.time, price = t => colonyPrice(A, t), atHome = countryWorld(A) === HOME;
  if (!unlocked('drill')) return;
  if (B.colOrd && !A.orders && B.colOrd.c === A.id) B.colOrd = null;
  if (B.colOrd && now - B.colOrd.at > COLONY.orderFor) { cmd({ t: 'clearOrders', c: B.colOrd.c }); B.colOrd = null; }
  const drills = built(A, 'drill').filter(b => tileDist(b.i, pad.i % W, (pad.i / W) | 0) <= Q.reach);
  if (drills.length >= Math.min(COLONY.drillsMost, COLONY.drills + 2 * (n - 1))) return;
  // (what A can't pay itself it orders from the rest of home)
  const get = t => {
    if (botHas(A, price(t), 20)) return true;
    if (A === main || A.orders || !main || !botLinked(A) || !botHas(main, price(t), 300)) return false;
    B.colOrd = { c: A.id, at: now };
    return true;
  };
  const st = steadyPower(A);
  if (st.can - st.need >= Q.use || st.can >= COLONY.bigHome || (atHome && !drills.length)) {
    if (now - (B.colIce ?? -1e9) < 60) return;     // (no ice left in reach, last time)
    const s = colonyIceSpot(A, pad, drills, can);
    if (s < 0) B.colIce = now;
    else if (get('drill')) cmd({ t: 'build', i: s, type: 'drill' });
    return;
  }
  if (!atHome) return;                             // (a colony's power: colonyBuild)
  // a nuclear plant on the polar coast runs all of them, once home can spare one
  const nuke = price('nuclear');
  if (unlocked('nuclear') && !A.pw.nukes && main && (main.res.iron || 0) >= nuke.iron + COLONY.homeKeep.iron && (main.res.uranium || 0) >= nuke.uranium + COLONY.homeKeep.uranium) {
    const K = B.colCoast;
    if (!K || K.c !== A.id || (now > K.at && (K.i < 0 || !can(K.i, 'nuclear')))) B.colCoast = { c: A.id, i: botCoast(A, B.pid, 'nuclear'), at: now + 60 };
    const i = B.colCoast.i;
    if (i >= 0 && can(i, 'nuclear')) {
      if (botHas(A, nuke) || get('nuclear')) { cmd({ t: 'build', i, type: 'nuclear' }); return; }
      if (B.colOrd && B.colOrd.c === A.id) return;   // (on its way: no panels meanwhile)
    }
  }
  for (let k = 0; k < 3 && unlocked('solar') && built(A, 'solar').length < COLONY.homeSolar && botHas(A, price('solar'), 60); k++) {
    const s = botSpot(A, B.pid, 'solar', 40);
    if (s < 0) return;
    cmd({ t: 'build', i: s, type: 'solar' });
  }
}
// Ice on its own land: drills for the pad in reach of it, or a pad beside it. The rocket they fill is there for whoever goes on
// to the next world (canFly), or becomes a second shuttle (colonySupply).
function colonyOwnIce(B, C, pads, h) {
  const { cmd, can, built, unlocked } = h, drills = built(C, 'drill');
  if (!unlocked('drill') || drills.length >= COLONY.drills || !botHas(C, colonyPrice(C, 'drill'), 100)) return;
  for (const p of pads) {
    const s = colonyIceSpot(C, p, drills, can);
    if (s >= 0) { cmd({ t: 'build', i: s, type: 'drill' }); return; }
  }
  if (drills.length || pads.length > 1 || !unlocked('pad') || !botHas(C, colonyPrice(C, 'pad'), 100)) return;
  let ice = null;
  for (const k of colonyDepsOn(countryWorld(C))) {
    const d = deposits[k];
    if (d.type !== 'ice' || !botMeets(d, C)) continue;
    const n = d.tiles.filter(t => countryAt(t) === C).length;
    if (n >= 8 && (!ice || n > ice.n)) ice = { d, n };
  }
  if (!ice) return;
  const s = colonySpot(C, B.pid, 'pad', 60, (x, y) => Math.hypot(x - ice.d.cx, y - ice.d.cy));
  if (s >= 0 && tileDist(s, ice.d.cx, ice.d.cy) < CFG.buildings.drill.reach - 8) cmd({ t: 'build', i: s, type: 'pad' });
}
