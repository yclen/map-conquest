'use strict';
/*
 * AI players and helium-3 (a Veteran and an Expert, once they have a colony on the Moon or another world that has it):
 * they take a deposit, power an extractor, save up the 100 helium-3 a fusion plant takes, light the first plant where power
 * is worth most, then mine more, and leave some for a star dock. botThink calls botHelium.
 *
 * How it gets home: a shuttle takes home what the colony has above its own reserve, and nearly all it has once a country down
 * the line has ordered it. A build refused for want of goods is that order (askFor), as when you tap a spot you can't pay for yet.
 *
 * What it keeps on B: heNext, heNuke, heSave, heAsk, heFuel, hePlant, heSkip, heNone, heShip, heDuty (plain numbers and small objects).
 */
const HELIUM = {
  every: 4,              // seconds between two looks
  reach: 20, stride: 0.8, // how far past its border it walks to a deposit: this many tiles, and stride x the root of its people more
  tiles: 4,              // tiles of a deposit it wants to own before it builds on it
  share: 0.2, least: 15, most: 150,   // a push at one: this share of its free people, within these bounds (small ones go straight there)
  dim: 0.1,              // the share of its cities' power it may take for an extractor
  patch: 150,            // short of no more MW than this: solar panels. More: a nuclear plant
  homeIron: 2600,        // home sends a plant's iron only if it has this much
  richIron: 5000,        // ...and pays for a second nuclear plant, for a second extractor, only with this much
  onFusion: 4,           // extractors in a colony with a fusion plant
  soon: 400,             // it saves the iron for a fusion plant once the helium-3 is at most this many seconds away
  hold: 60,              // ...and builds no other power there once it has this much helium-3
  worth: 1000,           // MW a country must be able to use for a fusion plant to be worth it
  late: 1800,            // a plant that isn't up after this long goes elsewhere
  ask: 900,              // an order this old is cancelled, and made again if it's still wanted
  none: 180, slow: 900,  // no deposit in reach for this long, or one in reach but still not taken: a rocket to one
  wait: 900,             // the longest it keeps a pad from its shuttles
  clear: 9,              // a rocket lands at least this far from anyone else's land
};

function botHelium(B, mine, rich, foes, h) {
  const Q = HELIUM;
  if (game.time < (B.heNext || 0)) return;
  B.heNext = game.time + Q.every;
  B.heSave = {}; B.heNuke = null;                  // (worked out again at every look)
  const own = mine.filter(C => C.alive && C.tiles > 0);
  const cols = own.filter(C => countryWorld(C) !== HOME && countryWorld(C).sheet.ores?.helium);
  if (!cols.length || !h.unlocked('extractor')) { B.hePlant = B.heNone = null; return; }
  heliumOrders(B, h);
  for (const C of cols) heliumFuel(B, C, h);

  // the deposits: what each colony holds of them, and what it can walk to
  const L = cols.map(C => {
    const sites = heliumSites(C, 'helium'), ready = sites.filter(s => !s.worked && (s.got >= Q.tiles || (s.got >= 2 && s.open < 0)));
    const grow = sites.filter(s => s.open >= 0 && landPath(C, s.open % W, (s.open / W) | 0));
    return { C, sites, ready, grow, works: h.built(C, 'extractor').length };
  }).sort((a, b) => b.works - a.works || (b.ready.length > 0) - (a.ready.length > 0) || b.C.people - a.C.people || a.C.id - b.C.id);
  const works = L.reduce((a, l) => a + l.works, 0);
  for (const l of L) {
    const s = l.grow.find(s => s.got > 0) || (l.ready.length ? null : l.grow[0]);
    if (s) { heliumPush(l.C, s.open, h); continue; }
    // (all in reach is someone's: only from a foe it's at war with anyway)
    const t = !l.ready.length && !l.works && botMood() !== 'peaceful' && l.sites.find(s => s.foe >= 0 && foes.has(owner[s.foe] - 1));
    if (t && freePeople(l.C) >= 80) heliumPush(l.C, t.foe, h);
  }
  // the extractors. Until the first one runs, everything goes into one colony
  for (const l of L) {
    if (l.ready.length && l.works < heliumWant(l, own)) { heliumMine(B, l, own, h); if (!works) break; }
  }
  heliumPlant(B, own, L, h);
  heliumTop(B, cols, own, h);
  // no deposit to be had: a rocket to one
  if (works || L.some(l => l.ready.length)) B.heNone = null;
  else if (B.heNone == null) B.heNone = game.time;
  if (B.heShip || (B.heNone != null && game.time - B.heNone > (L.some(l => l.grow.length) ? Q.slow : Q.none))) heliumShip(B, own, cols, h);
}

// ---------- what there is ----------
// the helium-3 it could give a star dock and its warships: all it has and has on its shuttles, less what its fusion plants
// keep in stock, and less the price of a plant while it has fewer than two
function heliumStock(B, mine) {
  const plants = mine.reduce((a, C) => a + C.pw.fusions, 0);
  return Math.max(0, heliumTotal(mine) - plants * CFG.supply.fusion - (plants < 2 ? CFG.buildings.fusion.cost.base.helium : 0));
}
function heliumTotal(mine) {
  if (!mine.length) return 0;
  const who = mine[0].player + 1;
  return mine.reduce((a, C) => a + (C.res.helium || 0), 0) + game.links.reduce((a, L) => a + (L.cargo && owner[L.a] === who ? L.cargo.helium || 0 : 0), 0);
}
const heliumRate = (mine, r = 'helium') => mine.reduce((a, C) => a + ((C.prod || {})[r] || 0), 0);   // mined a second
// the iron country C is saving for a plant: botThink spends only what is over
function heliumFund(B, C) {
  const s = B.heSave && B.heSave[C.id];
  return s && game.time - s.at < 15 ? s.n : 0;
}
const heliumSave = (B, C, n) => { B.heSave[C.id] = { n: Math.min(n, Math.floor(storeOf(C, 'iron') * 0.95)), at: game.time }; };
// C and every country of the same player its supply lines reach
function heliumNet(C) {
  const near = [];
  for (const L of game.links) {
    if (owner[L.a] !== C.player + 1 || owner[L.b] !== C.player + 1) continue;
    const a = countryAt(L.a), b = countryAt(L.b);
    if (a && b && a !== b) near.push([a, b]);
  }
  const net = [C];
  for (let k = 0; k < net.length; k++) for (const [a, b] of near) {
    const n = a === net[k] ? b : b === net[k] ? a : null;
    if (n && !net.includes(n)) net.push(n);
  }
  return net;
}
const heliumMost = (net, C, r) => net.reduce((a, o) => (o === C ? a : Math.max(a, o.res[r] || 0)), 0);   // the most any other one has of r
// a world's deposits of one type (kept until the map changes)
let heliumMap = null, heliumFor = null, heliumLen = 0;
function heliumDeps(type, w) {
  if (heliumFor !== deposits[0] || heliumLen !== deposits.length) { heliumMap = new Map(); heliumFor = deposits[0]; heliumLen = deposits.length; }
  const k = type + w.num;
  if (!heliumMap.has(k)) heliumMap.set(k, deposits.filter(d => d.type === type && d.tiles.length && worldOf(d.tiles[0]) === w));
  return heliumMap.get(k);
}
// those country C holds some of or could walk to, nearest first: { d, got: tiles it owns, worked, open: a free tile, foe: a tile of someone else's }
function heliumSites(C, type) {
  const Q = HELIUM, rad = Math.sqrt(C.tiles / Math.PI), far = Q.reach + Math.sqrt(C.people) * Q.stride, out = [];
  for (const d of heliumDeps(type, countryWorld(C))) {
    const dist = Math.hypot(d.cx - C.lx, d.cy - C.ly) - rad;
    if (!d.tiles.length || (dist > far && !botMeets(d, C))) continue;
    const s = { d, got: 0, worked: false, open: -1, foe: -1, dist };
    let bd = Infinity, other = false;
    for (const t of d.tiles) {
      if (owner[t] === C.player + 1) {
        if (building[t] && CFG.buildings[buildingAt(t)?.type]?.on?.includes(type)) s.worked = true;
        if (countryAt(t) === C) s.got++; else other = true;
      } else if (owner[t]) s.foe = t;
      else if (isLand(t)) { const q = (t % W - C.lx) ** 2 + (((t / W) | 0) - C.ly) ** 2; if (q < bd) { bd = q; s.open = t; } }
    }
    if ((!other || s.got) && (s.got || dist <= far)) out.push(s);   // (another colony of its own has it: that one's to work)
  }
  return out.sort((a, b) => (b.got > 0) - (a.got > 0) || a.dist - b.dist || a.d.tiles[0] - b.d.tiles[0]);
}
// a free tile for a big building, near the country's middle
function heliumSpot(C, type, h) {
  const R = Math.ceil(Math.sqrt(C.tiles / Math.PI)) + 3, x0 = Math.floor(C.lx), y0 = Math.floor(C.ly);
  for (let k = 0; k <= R; k++) {
    const r = (k + 4) % (R + 1);                   // (from 4 tiles out; the very middle last)
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
      if (!inb(x0 + dx, y0 + dy)) continue;
      const i = idx(x0 + dx, y0 + dy);
      if (countryAt(i) === C && !building[i] && !wallAt[i] && depositOf[i] < 0 && h.can(i, type)) return i;
    }
  }
  return -1;
}

// a build it can't pay for yet, which orders what it's short of, unless that much is on order already
function heliumOrder(B, C, cost, i, type, h) {
  if (Object.keys(cost).every(r => (C.res[r] || 0) + orderOf(C, r) >= cost[r])) return;
  h.cmd({ t: 'build', i, type });
  if (C.orders) (B.heAsk || (B.heAsk = {}))[C.id] = game.time;
}

// ---------- mining it ----------
// a few people at a time toward tile i: a big push would spread wide, and land out here costs five times as much as grass
function heliumPush(C, i, h) {
  const Q = HELIUM, free = freePeople(C);
  if (free < 20 || C.people < C.cap * 0.25) return;
  if (game.pushes.some(p => !p.done && liveCountry(p.country) === C && depositOf[idx(p.tx, p.ty)] === depositOf[i])) return;
  h.cmd({ t: 'push', x: i % W, y: (i / W) | 0, pct: clamp(Math.ceil(clamp(free * Q.share, Q.least, Q.most) / free * 100), 1, 75) });
}
// how many extractors a colony should have
function heliumWant(l, own) {
  const C = l.C;
  if (C.pw.fusions) return HELIUM.onFusion;
  return l.works && Math.max(heliumMost(own, C, 'iron'), (C.res.iron || 0) * 1.4) >= HELIUM.richIron ? 2 : 1;
}
// An extractor on the best deposit it holds: the power first (without it the extractor would take the cities' light), then the kiln
function heliumMine(B, l, own, h) {
  const Q = HELIUM, C = l.C, pid = B.pid, E = CFG.buildings.extractor, use = E.use, R2 = CFG.collectorReach ** 2;
  let at = -1, most = 0;
  for (const s of l.ready) {
    for (const t of s.d.tiles) {
      if (countryAt(t) !== C || building[t] || wallAt[t]) continue;
      const n = s.d.tiles.filter(q => countryAt(q) === C && (q % W - t % W) ** 2 + (((q / W) | 0) - ((t / W) | 0)) ** 2 <= R2).length;
      if (n > most && h.can(t, 'extractor')) { most = n; at = t; }
    }
    if (at >= 0) break;
  }
  if (at < 0) return;
  const X = costAt('extractor', at), net = heliumNet(C), linked = net.length > 1;
  const lacks = () => { const S = steadyPower(C), dim = C.pw.cityMW * Q.dim; return { now: use - dim - (S.can - S.need), ever: use - dim - (S.max - S.need), fuel: S.short }; };
  const kiln = () => {
    if (lacks().now > 0) return false;
    if (botHas(C, X)) {
      h.cmd({ t: 'build', i: at, type: 'extractor' });
      if (building[at]) aiNote(`${playerName(pid)} builds a helium-3 extractor on ${countryWorld(C).the}`, tileCenter(at));
    } else if (linked) heliumOrder(B, C, X, at, 'extractor', h);
    return true;
  };
  if (kiln()) return;
  const P = lacks();
  if (P.ever <= 0) { if (P.fuel === 'uranium') B.needU = game.time; return; }   // (plants enough: their fuel is on its way)
  if (P.ever <= Q.patch) {                         // a little short: panels, a few at a time
    for (let k = 0; k < 3 && h.unlocked('solar') && botHas(C, CFG.buildings.solar.cost.base, 30); k++) {
      const s = heliumSpot(C, 'solar', h);
      if (s < 0) break;
      h.cmd({ t: 'build', i: s, type: 'solar' });
    }
    return;
  }
  // a nuclear plant, and with it the extractor's own goods. Not while the colony is under attack: a plant that falls blows up, or is theirs
  if (!h.unlocked('nuclear') || game.pushes.some(p => !p.done && p.foe === 'p' + pid && worldOf(idx(Math.floor(p.tx), Math.floor(p.ty))) === countryWorld(C))) return;
  const nukes = own.reduce((a, o) => a + o.pw.nukes, 0), U = own.reduce((a, o) => a + (o.res.uranium || 0), 0), N = costAt('nuclear', at);
  if (heliumRate(own, 'uranium') < CFG.power.nukeUranium * (nukes + 0.5) && U < N.uranium + 200 * (nukes + 1)) {   // (no fuel to run it on)
    B.needU = game.time;                           // (home looks for some: botWant, botVoyage)
    const u = heliumSites(C, 'uranium').find(s => !s.got && s.open >= 0 && landPath(C, s.open % W, (s.open / W) | 0));
    if (u) heliumPush(C, u.open, h);
    return;
  }
  const all = addCost({ ...N }, X), iron = C.res.iron || 0, sent = linked && heliumMost(net, C, 'iron') >= Q.homeIron;
  if (iron < all.iron && !sent && ((C.prod || {}).iron || 0) * 600 < all.iron - iron) return;   // (neither home nor its own rigs can pay for it yet)
  const s = heliumSpot(C, 'nuclear', h);
  if (s < 0) return;
  B.heNuke = C.id;
  heliumSave(B, C, all.iron);
  if (botHas(C, all)) {
    h.cmd({ t: 'build', i: s, type: 'nuclear' });
    if (building[s]) aiNote(`${playerName(pid)} builds a nuclear plant on ${countryWorld(C).the}, for helium-3`, tileCenter(s));
    B.heNuke = null;
    kiln();                                        // (at once, before its cities take the power)
  } else if (linked && (iron >= all.iron || sent)) {
    heliumOrder(B, C, N, s, 'nuclear', h);
    heliumOrder(B, C, X, at, 'extractor', h);
  }
}

// ---------- fusion ----------
// the MW country C's best waiting city lacks for its next level (0: none waits for power, or only for helium-3)
function heliumWaits(C, top) {
  let lvl = 0, mw = 0;
  for (const b of botBuilt(C, 'settlement')) {
    const v = cityLevel(b);
    if (v <= lvl || v >= Math.min(top, topLevelAt(b.i))) continue;
    const step = upgradeStep(v, b.i);
    if (step && !step.lock && step.power && step.power.fuel !== 'helium') { lvl = v; mw = step.power.mw; }
  }
  return mw;
}
// is a city of C one level below its world's great city, and only short of a fusion plant for it?
const heliumCrown = (C, pid) => !C.pw.fusions && botBuilt(C, 'settlement').some(b => {
  const n = topLevelAt(b.i), D = levelDef(n, b.i);
  return D.peak && cityLevel(b) === n - 1 && peakOf(pid) >= D.peak;
});
// Where the next fusion plant goes: the country that could use the most of its power. That is home while its cities wait for
// power; else a colony, which then runs more extractors with it. Null: nowhere worth it, or none it could get the helium-3 to
function heliumWhere(B, own, L) {
  const Q = HELIUM, top = BOT.cityTop[B.skill - 1];
  let best = null, bv = Q.worth;
  for (const C of own) {
    if (B.heSkip && B.heSkip.c === C.id && game.time - B.heSkip.at < Q.late) continue;
    const S = steadyPower(C), wait = heliumWaits(C, top), l = L.find(l => l.C === C);
    let v = C.pw.fusions ? (wait ? S.need + wait - S.max : 0) : wait ? S.need + wait : S.need * 0.5;
    if (l && !C.pw.fusions && l.works) v = Math.max(v, CFG.buildings.extractor.use * (1 + l.sites.filter(s => !s.worked && (s.got || s.open >= 0)).length));
    if (l && heliumCrown(C, B.pid)) v += 3000;
    if (v <= bv) continue;
    if ((C.res.helium || 0) < 100 && !heliumNet(C).some(o => (o.res.helium || 0) >= 20 || ((o.prod || {}).helium || 0) > 0)) continue;
    bv = v; best = C;
  }
  return best;
}
function heliumPlant(B, own, L, h) {
  const Q = HELIUM, price = CFG.buildings.fusion.cost.base;
  if (!h.unlocked('fusion')) return;
  const total = heliumTotal(own), rate = heliumRate(own);
  let J = B.hePlant, C = J && own.find(o => o.id === J.c);
  if (J && (!C || C.pw.fusions !== J.n)) J = B.hePlant = C = null;   // (that country is gone, or has its plant)
  if (J && game.time - J.at > Q.late) { B.heSkip = { c: J.c, at: game.time }; J = B.hePlant = C = null; }
  if (!J) {
    if (total < price.helium / 2 && !(rate > 0 && (price.helium - total) / rate < Q.soon)) return;
    C = heliumWhere(B, own, L);
    if (!C) return;
    J = B.hePlant = { c: C.id, at: game.time, n: C.pw.fusions };
  }
  heliumSave(B, C, price.iron);
  const ironOk = (C.res.iron || 0) >= price.iron, net = heliumNet(C), away = countryWorld(C) !== HOME;
  const send = away && heliumMost(net, C, 'iron') >= Q.homeIron;   // (home helps a colony with the iron; a colony never sends home its own)
  const others = net.reduce((a, o) => a + (o === C ? 0 : o.res.helium || 0), 0), has = C.res.helium || 0, heOk = has >= price.helium;
  // (one that mines its own orders the rest only once all of it is there: an order that hangs would hold up its other orders)
  const come = others > CFG.supply.orderKeep + 5 + ((C.prod || {}).helium > 0 ? price.helium - has : 0);
  if (!(ironOk || send) || !(heOk || come)) return;   // (wait: for the iron, or for more helium-3)
  const s = heliumSpot(C, 'fusion', h);
  if (s < 0) { B.heSkip = { c: C.id, at: game.time }; B.hePlant = null; return; }
  if (!ironOk || !heOk) return heliumOrder(B, C, price, s, 'fusion', h);
  h.cmd({ t: 'build', i: s, type: 'fusion' });
  if (building[s]) {
    B.hePlant = null; delete B.heSave[C.id];
    aiNote(`${playerName(B.pid)} lights a fusion plant ${away ? 'on ' + countryWorld(C).the : 'at home'}`, tileCenter(s));
    if (C.orders && CARGO_RES.every(r => r === 'helium' || !(C.orders.left[r] > 0))) h.cmd({ t: 'clearOrders', c: C.id });
  }
}
// botPower asks this first, for country C whose best city waits for `lack`: the iron to save (0: nothing to do but wait) when
// fusion is the answer, or null: build the usual power
function heliumPower(B, C, lack) {
  if (!BOT.moon.goes[B.skill - 1] || !isUnlocked('fusion', B.pid)) return null;
  const own = myCountries(B.pid), total = heliumTotal(own), rate = heliumRate(own), F = CFG.buildings.fusion.cost.base;
  if (lack.fuel === 'helium') return rate > 0 || total > CFG.supply.fusion ? 0 : null;   // (it has the plant: the shuttles bring its fuel)
  const J = B.hePlant;
  if (!J || J.c !== C.id || (total < HELIUM.hold && !(rate > 0 && (F.helium - total) / rate < HELIUM.soon / 2))) return null;
  return heliumFund(B, C) || F.iron;
}
// the great city of another world takes 100 helium-3 as well: ordered from where it is, if the rest is there
function heliumTop(B, cols, own, h) {
  for (const C of cols) {
    if (!C.pw.fusions || orderOf(C, 'helium') >= 1) continue;
    for (const b of h.built(C, 'settlement')) {
      if (cityLevel(b) !== topLevelAt(b.i) - 1) continue;
      const step = upgradeStep(cityLevel(b), b.i);
      if (!step || step.lock || step.power || !step.cost.helium || !botHas(C, { ...step.cost, helium: 0 })) continue;
      if ((C.res.helium || 0) < step.cost.helium && (heliumTotal(own) < step.cost.helium + 40 || heliumNet(C).length < 2)) continue;
      h.cmd({ t: 'upgrade', i: b.i });
      if (C.orders) (B.heAsk || (B.heAsk = {}))[C.id] = game.time;
      break;
    }
  }
}

// ---------- its supply lines ----------
// A colony's nuclear plants burn uranium, and home only sends what is over there. Run dry, it orders a plant's worth (the one
// way to order any is a build that takes it; the iron that comes with it goes into the next plant)
function heliumFuel(B, C, h) {
  const O = C.orders, left = O && CARGO_RES.some(r => O.left[r] > 0);
  if (B.heFuel === C.id && !left) { B.heFuel = null; if (O) h.cmd({ t: 'clearOrders', c: C.id }); }   // (here: fuel to burn, not goods to keep)
  if (!C.pw.nukes || (C.res.uranium || 0) >= 10 || ((C.prod || {}).uranium || 0) >= CFG.power.nukeUranium * C.pw.nukes || orderOf(C, 'uranium') >= 1) return;
  if (C.pw.fusions && steadyPower(C).can >= steadyPower(C).need) return;   // (fusion carries it)
  B.needU = game.time;
  const net = heliumNet(C), N = CFG.buildings.nuclear.cost.base;
  if (heliumMost(net, C, 'uranium') < 45 || ((C.res.iron || 0) < N.iron && heliumMost(net, C, 'iron') < HELIUM.homeIron)) return;
  const s = heliumSpot(C, 'nuclear', h);
  if (s < 0) return;
  h.cmd({ t: 'build', i: s, type: 'nuclear' });
  if (C.orders) { B.heFuel = C.id; (B.heAsk || (B.heAsk = {}))[C.id] = game.time; }
}
// an order of its own that nothing came for in a long while: cancelled, or it would keep the country from ordering anything else
function heliumOrders(B, h) {
  for (const id of Object.keys(B.heAsk || {})) {
    const C = liveCountry(+id);
    if (!C || C.player !== B.pid || !C.orders) delete B.heAsk[id];
    else if (game.time - B.heAsk[id] > HELIUM.ask * (orderOf(C, 'helium') >= 1 ? 2 : 1)) { delete B.heAsk[id]; h.cmd({ t: 'clearOrders', c: C.id }); }
  }
}
// Another rocket, to land right beside a deposit. Its pad flies the colony's shuttles, so it is borrowed for one tank of fuel
function heliumShip(B, own, cols, h) {
  const pid = B.pid, stop = () => { B.heShip = null; B.heNone = game.time; };
  if (B.mars?.hold || game.flights.some(f => f.player === pid && !f.ship && !f.done)) return;
  const J = B.heShip, p = J && buildingAt(J.pad), held = p && p.type === 'pad' && owner[J.pad] === pid + 1;
  if (J && (!held || game.time - J.at > HELIUM.wait || (!p.launch && ferrying(p)))) {   // (lost, too slow, or back on its shuttles)
    if (held && p.launch) h.cmd({ t: 'ferry', i: p.i, on: true });
    return stop();
  }
  const pads = J ? [p] : own.flatMap(C => h.built(C, 'pad')).filter(b => makesFuel(worldOf(b.i)) && !b.paused);
  const up = pads.find(b => canFly(b) && crewFor(countryAt(b.i), 'rocket') >= 2);
  if (!up && J) return;                            // (still filling)
  const to = heliumLanding(cols);
  if (to < 0) {
    if (J && p.launch) h.cmd({ t: 'ferry', i: p.i, on: true });
    return stop();
  }
  if (up) {
    h.cmd({ t: 'rocket', i: up.i, to });
    aiNote(`${playerName(pid)} sends a rocket to helium-3 on ${worldOf(to).the}`, tileCenter(to));
    return stop();
  }
  // (the colonies it supplies go short meanwhile: only once each has iron of its own)
  const b = pads.find(b => ferrying(b) && b.rocket && countryWorld(countryAt(b.i)) === HOME
    && game.links.every(L => L.kind !== 'rocket' || L.a !== b.i || ((countryAt(L.b)?.prod || {}).iron || 0) > 0));
  if (!b) return stop();
  h.cmd({ t: 'ferry', i: b.i, on: false });
  B.heShip = { pad: b.i, at: game.time };
}
// where: open ground by a deposit nobody has, on a world it lives on, near a colony of its own (they may grow together) and uranium
function heliumLanding(cols) {
  let best = -1, bv = Infinity;
  for (const w of new Set(cols.map(countryWorld))) {
    const near = cols.filter(C => countryWorld(C) === w), ura = heliumDeps('uranium', w);
    for (const d of heliumDeps('helium', w)) {
      if (!d.tiles.length || d.tiles.some(t => owner[t]) || foreignNear(near[0], d.cx, d.cy, HELIUM.clear)) continue;
      const gap = L => L.reduce((a, [x, y]) => Math.min(a, Math.hypot(x - d.cx, y - d.cy)), 80);
      const v = gap(near.map(C => [C.lx, C.ly])) + 0.3 * gap(ura.map(u => [u.cx, u.cy]));
      if (v >= bv) continue;
      const x0 = Math.round(d.cx), y0 = Math.round(d.cy);
      let at = -1, bd = Infinity;
      for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
        const q = dx * dx + dy * dy;
        if (q >= bd || !inb(x0 + dx, y0 + dy)) continue;
        const i = idx(x0 + dx, y0 + dy);
        if (depositOf[i] < 0 && worldOf(i) === w && landingAt(i, near[0].player).how === 'found') { bd = q; at = i; }
      }
      if (at >= 0) { bv = v; best = at; }
    }
  }
  return best;
}
