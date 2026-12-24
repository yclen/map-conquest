'use strict';
/*
 * AI players, part 2: from a country on Earth to the first rocket to the Moon (skill 4 and 5, see BOT.moon in aiplayer.js).
 * What it takes: land on polar ice, a launch pad by it, ice drills piped to the pad, and 100 MW for each of them.
 *
 * The caps are continents of their own, behind a strait. So: a boat (or a truck, where land leads there) founds a colony on
 * the ice, and where its main country faces a cap across the strait, a bridge joins the two, for that country has the power.
 * A colony on the ice lives on what ships bring: it orders its plant and the plant's wood from home, as you would by tapping.
 * The same trips fetch uranium for the nuclear plants at home.
 *
 * Kept on B.launch, plain numbers and lists: next (when it may look for a trip), sail, trip (expedition id), bad (spots no
 * vehicle got to), look, aim, from, tries, rest (its walk to the strait), over (where its bridge landed), badX, far (the
 * country on the ice this file runs instead of botThink), c (by country: fire, at, wait), ready, flyAt, uAt, inland.
 */
const LAUNCH = {
  start: 1200,                        // people its empire has reached before it sets out for the ice
  build: 1500,                        // ...and before it puts power on it
  iron: 150,                          // iron at home before a trip (the colony's pad and first rocket come out of it)
  ice: 12, room: 70,                  // tiles of ice a country needs for a pad, and how many it goes on taking
  walk: 110,                          // how far past its border it walks to the strait, or to ice by land
  bridge: 44, keep: 100,              // the longest bridge, in tiles of water; the stone left at home after it
  look: 15, again: 60, retry: 5, miss: 20, uranium: 150,   // seconds between looks for a bridge, between trips to the ice, before trying the
                                      // next spot, before looking again where there was none, and between trips for uranium
  tries: 8, rest: 180,                // pushes at one spot before it leaves that be, and for how long
  drills: 8, share: 0.35,             // the most drills, and the share of its main country's power they may take
  perFire: 3, fires: 2,               // drills to a charcoal plant (300 MW), and plants in a colony
  wood: 900, woodHome: 1500,          // a colony orders wood below this (never 1,000 or more: see launchStoke), while home has that much
  order: 150,                         // seconds an order may take before it is made again
  solar: 40,                          // panels where nothing else can be had
  load: 60, kit: { stone: 300, iron: 400 },   // a full rocket waits this long for goods to take along from a colony
  fly: 20,                            // seconds between tries to launch
};

// ---------- the map's ice, worked out once a world ----------
// Your world's polar ice, cut into fields of 16 by 16 tiles, each like a deposit (its tiles from the middle out)
let polarFields = null, polarFor = null;
function polarIce() {
  if (polarFields && polarFor === deposits[0]) return polarFields;
  const m = new Map();
  for (let i = 0; i < W * DISK_H; i++) if (biome[i] === ICE && depositOf[i] < 0 && worldOf(i) === HOME) {
    const k = (((i / W) | 0) >> 4) * W + ((i % W) >> 4);
    if (m.has(k)) m.get(k).push(i); else m.set(k, [i]);
  }
  polarFor = deposits[0];
  return polarFields = [...m.values()].filter(t => t.length >= 80).map(tiles => {
    const cx = tiles.reduce((a, i) => a + i % W, 0) / tiles.length, cy = tiles.reduce((a, i) => a + ((i / W) | 0), 0) / tiles.length;
    const far = i => (i % W - cx) ** 2 + (((i / W) | 0) - cy) ** 2;
    return { type: 'polar', cx, cy, tiles: tiles.sort((a, b) => far(a) - far(b) || a - b) };
  });
}
// { sea: which sea each water tile is part of (0 land, 255 a pond), sites: shores of the ice with room for a colony,
//   cross: the short ways over a strait, { land, ice, len } }
let launchGeo = null;
function launchMap() {
  if (launchGeo && launchGeo.of === deposits[0]) return launchGeo;
  const sea = new Uint8Array(ND), q = scratch;
  let seas = 0;
  for (let s = 0; s < ND; s++) {
    if (biome[s] !== OCEAN || sea[s]) continue;
    let n = 0;
    sea[s] = 255; q[n++] = s;
    for (let h = 0; h < n; h++) {
      const i = q[h], x = i % W;
      if (x > 0 && biome[i - 1] === OCEAN && !sea[i - 1]) { sea[i - 1] = 255; q[n++] = i - 1; }
      if (x < W - 1 && biome[i + 1] === OCEAN && !sea[i + 1]) { sea[i + 1] = 255; q[n++] = i + 1; }
      if (i >= W && biome[i - W] === OCEAN && !sea[i - W]) { sea[i - W] = 255; q[n++] = i - W; }
      if (i < ND - W && biome[i + W] === OCEAN && !sea[i + W]) { sea[i + W] = 255; q[n++] = i + W; }
    }
    if (n >= 600 && seas < 250) { seas++; for (let h = 0; h < n; h++) sea[q[h]] = seas; }
  }
  const geo = { of: deposits[0], sea, sites: [], cross: [] }, cells = new Set(), ways = new Map();
  for (let i = 0; i < ND; i++) {
    if (biome[i] !== ICE || !isCoastal(i)) continue;
    const x = i % W, y = (i / W) | 0, cell = (y / 6 | 0) * W + (x / 6 | 0);
    if (!cells.has(cell)) {                        // room for a colony (it claims 5 tiles round), nearly all of it ice
      let ice = 0, land = 0;
      for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (dx * dx + dy * dy <= 26 && inb(x + dx, y + dy)) {
        const g = idx(x + dx, y + dy);
        if (isLand(g)) land++;
        if (biome[g] === ICE) ice++;
      }
      const s = land >= 55 && ice >= 45 ? launchSea(geo, i) : 0;
      if (s) { cells.add(cell); geo.sites.push({ i, x, y, sea: s }); }
    }
    const to = y < DISK.cy ? 1 : -1;               // (towards the middle of the world)
    if (x % 2 || biome[i + to * W] !== OCEAN) continue;
    for (const ax of [0, -10, 10, -20, 20]) {
      const e = launchTrace(i, ax, 40 * to);
      if (!e) continue;
      const k = (((e.land / W) | 0) >> 2) * W + ((e.land % W) >> 2), was = ways.get(k);
      if (!was || e.len < was.len) ways.set(k, e);
    }
  }
  geo.cross = [...ways.values()].sort((a, b) => a.len - b.len || a.land - b.land);
  return launchGeo = geo;
}
// over the water from ice tile i along (dx, dy), as bridgePlan goes: the land it comes to that isn't ice, or null
function launchTrace(i, dx, dy) {
  const sx = Math.sign(dx), sy = Math.sign(dy), nx = Math.abs(dx), ny = Math.abs(dy), x0 = i % W, y0 = (i / W) | 0;
  let x = x0, y = y0, ix = 0, iy = 0;
  for (let n = 0; n < LAUNCH.bridge * 1.5; n++) {
    if ((0.5 + ix) / nx < (0.5 + iy) / ny) { x += sx; ix++; } else { y += sy; iy++; }
    if (!inb(x, y)) return null;
    const t = idx(x, y);
    if (biome[t] === OCEAN) continue;
    const len = Math.max(1, Math.round(Math.hypot(x - x0, y - y0)) - 1);
    return isLand(t) && biome[t] !== ICE && n > 0 && len <= LAUNCH.bridge ? { land: t, ice: i, len } : null;
  }
  return null;
}
// the sea a boat from tile i would be on: that of the nearest water within 2 tiles (0: none, or only a pond)
function launchSea(geo, i) {
  let best = 0, bd = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = i % W + dx, y = ((i / W) | 0) + dy, d = dx * dx + dy * dy;
    if (d < bd && inb(x, y) && y < DISK_H && biome[idx(x, y)] === OCEAN) { bd = d; best = geo.sea[idx(x, y)]; }
  }
  return best === 255 ? 0 : best;
}

// ---------- the plan, once a think ----------
function botLaunch(B, mine, rich, foes, h) {
  const M = LAUNCH, pid = B.pid, T = game.time, L = B.launch || (B.launch = {}), peak = peakOf(pid);
  const home = mine.filter(C => countryWorld(C) === HOME && C.tiles > 0);
  L.far = null;
  if (!home.length || peak < (isAce(B) ? num(B, 'space') : M.start) || !h.unlocked('pad') || !h.unlocked('drill')) return;
  const main = home.reduce((a, C) => (C.people > a.people || (C.people === a.people && C.id < a.id) ? C : a));
  const moon = mine.some(C => countryWorld(C) === MOON);
  if (!L.c) L.c = {};
  for (const id in L.c) if (!home.some(C => C.id === +id)) delete L.c[id];
  launchTrack(B, L);

  // the countries with ice enough: its main one, and the colony furthest along
  const pads = C => h.built(C, 'pad').length;
  const far = home.filter(C => C !== main && C.geo.ice >= M.ice && (botLinked(C) || pads(C)))
    .sort((a, b) => pads(b) - pads(a) || b.geo.ice - a.geo.ice || a.id - b.id)[0] || null;
  if (far) L.far = far.id;                         // (botThink leaves it to this file: launchRuns)
  if (!moon) {
    launchFly(B, L, home, main, h);
    if (main.geo.ice >= M.ice) launchBuild(B, L, main, main, h);
  }
  if (far) launchBuild(B, L, far, main, h);        // (with a Moon colony too: its pad has to go on fuelling the shuttles)

  const iron = ((main.prod || {}).iron || 0) > 0;
  if (!moon && iron) launchReach(B, L, main, h); else L.aim = null;
  if (L.trip != null || T < (L.next || 0)) return;
  L.next = T + M.retry;
  // (a colony that lost its line home is no use; but it doesn't found them without end either)
  const lost = home.filter(C => C !== main && C !== far && C.geo.ice >= M.ice).length;
  if (!moon && !far && main.geo.ice < M.ice && L.over == null && iron && lost < 3 && (main.res.iron || 0) >= M.iron && T - (L.sail ?? -1e9) >= M.again) {
    if (launchTrip(B, L, home, launchMap().sites, 'polar ice', h) || launchInland(B, L, home, h)) return;
    L.next = T + M.miss;
  }
  // uranium, once its best city waits for the power (botPower), if it has none and can't walk to any
  if (T - (B.needU ?? -1e9) < 60 && T - ((B.walk || {}).uranium ?? -1e9) > 30 && T - (L.uAt ?? -1e9) >= M.uranium && !mine.some(C => ((C.prod || {}).uranium || 0) > 0)) {
    const sites = launchUranium();
    if (!sites.length || !launchTrip(B, L, home, sites, 'uranium', h)) L.uAt = T;
  }
}
// does this file run country C (its colony on the ice), and not botThink?
const launchRuns = (B, C) => !!B.launch && B.launch.far === C.id;

// ---------- to the ice ----------
// its boat or truck on the way. One that is stuck goes to botDrive, which calls it home
function launchTrack(B, L) {
  if (L.trip == null) return;
  const e = game.expeditions.find(x => x.id === L.trip && !x.done);
  if (!e) L.trip = null;
  else if (e.stuck && !B.trip) { B.trip = { id: e.id }; L.trip = null; }
}
// Send a truck or boat from one of its countries to the nearest of these spots, or build the station or port for it first.
// True: it is doing something about it
function launchTrip(B, L, home, sites, what, h) {
  const pid = B.pid, geo = launchMap(), bad = L.bad || (L.bad = []), group = C => { const b = h.built(C, 'settlement')[0]; return b ? landGroup(b.i) : null; };
  const from = home.filter(C => freePeople(C) >= 30).sort((a, b) => b.people - a.people || a.id - b.id).slice(0, 4);
  for (const C of from) {
    const land = group(C), ports = h.built(C, 'port').map(b => ({ i: b.i, sea: launchSea(geo, b.i) })), coasts = new Map();
    const near = sites.filter(s => !bad.includes(s.i)).map(s => ({ s, d: Math.hypot(s.x - C.lx, s.y - C.ly) })).sort((a, b) => a.d - b.d || a.s.i - b.s.i);
    for (const crowd of [false, true]) {           // (first those with nobody else's land close by)
      let seen = 0;
      for (const { s, d } of near) {
        if (seen > 60) break;
        if (landingAt(s.i, pid).how !== 'found') continue;
        seen++;
        if (launchCrowded(s.i, pid) !== crowd) continue;
        let kind = null, depot = -1, site = -1;
        if (land != null && d < 220 && landGroup(s.i) === land) {
          kind = 'truck';
          const st = h.built(C, 'station')[0];
          if (st) depot = st.i; else site = botSpot(C, pid, 'station', 40);
        } else if (s.sea) {
          kind = 'boat';
          const p = ports.find(p => p.sea === s.sea);
          if (p) depot = p.i;
          else {
            if (!coasts.has(s.sea)) coasts.set(s.sea, launchCoast(C, pid, 'port', s.x, s.y, i => launchSea(geo, i) === s.sea));
            site = coasts.get(s.sea);
          }
        }
        if (!kind || (depot < 0 && site < 0)) continue;
        if (depot < 0) { launchPay(C, kind === 'truck' ? 'station' : 'port', site, h, from[0]); return true; }
        return launchSend(B, L, C, kind, depot, s, what, h);
      }
    }
  }
  return false;
}
function launchSend(B, L, C, kind, depot, s, what, h) {
  if (!h.afford(C, CFG.buildings[kind].cost.base, 30)) return true;   // (it saves up)
  const before = game.expeditions.length;
  h.cmd({ t: 'send', i: depot, type: kind, to: s.i, pct: peakOf(B.pid) >= 3000 ? 40 : 30 });
  const e = game.expeditions[game.expeditions.length - 1];
  if (game.expeditions.length > before && e.player === B.pid) {
    L.trip = e.id;
    if (what === 'uranium') L.uAt = game.time; else L.sail = game.time;
    aiNote(`${playerName(B.pid)} sends a ${kind} to ${what} ${Math.round(Math.hypot(s.x - C.lx, s.y - C.ly))} tiles away`, [s.x + 0.5, s.y + 0.5]);
  } else { L.bad.push(s.i); if (L.bad.length > 24) L.bad.shift(); }   // (no way there: the next spot, in a moment)
  return true;
}
// someone else's land within 9 tiles?
function launchCrowded(i, pid) {
  const x = i % W, y = (i / W) | 0;
  for (const r of [3, 6, 9]) for (let a = 0; a < 12; a++) {
    const px = Math.round(x + Math.cos(a * Math.PI / 6) * r), py = Math.round(y + Math.sin(a * Math.PI / 6) * r);
    if (inb(px, py) && owner[idx(px, py)] && owner[idx(px, py)] !== pid + 1) return true;
  }
  return false;
}
// The free coastal tile of country C nearest (x, y) (left out: its middle) where a building of this type may stand. All its
// land is looked at, so a long country finds its coast too
function launchCoast(C, pid, type, x = C.lx, y = C.ly, ok = null) {
  const b = C.box, L = [];
  if (!b || !Number.isFinite(b[0])) return -1;
  for (let ty = b[1]; ty <= b[3]; ty++) for (let tx = b[0]; tx <= b[2]; tx++) {
    const i = idx(tx, ty);
    if (owner[i] === pid + 1 && isCoastal(i) && !building[i] && !wallAt[i] && depositOf[i] < 0 && countryAt(i) === C) L.push({ i, d: (tx - x) ** 2 + (ty - y) ** 2 });
  }
  L.sort((a, b) => a.d - b.d || a.i - b.i);
  let n = 0;
  for (const q of L) {
    if (ok && !ok(q.i)) continue;
    if (++n > 40) break;
    if (asPlayer(pid, () => !canBuild(q.i, type))) return q.i;
  }
  return -1;
}
// None of its countries has a shore on the ice's sea: a truck to the nearest free one, for a colony that can build the port
function launchInland(B, L, home, h) {
  if (game.time - (L.inland ?? -1e9) < 240) return false;
  L.inland = game.time;
  const C = home.reduce((a, c) => (c.people > a.people || (c.people === a.people && c.id < a.id) ? c : a)), town = h.built(C, 'settlement')[0];
  if (!town) return false;
  const geo = launchMap(), seas = new Set(geo.sites.map(s => s.sea)), land = landGroup(town.i), x0 = Math.floor(C.lx), y0 = Math.floor(C.ly), sites = [];
  for (let y = Math.max(1, y0 - 200); y <= Math.min(DISK_H - 2, y0 + 200); y += 2) for (let x = Math.max(1, x0 - 200); x <= Math.min(W - 2, x0 + 200); x += 2) {
    const i = idx(x, y);
    if (freeLand(i) && isCoastal(i) && depositOf[i] < 0 && landGroup(i) === land && seas.has(launchSea(geo, i))) sites.push({ i, x, y, sea: 0 });
  }
  if (!sites.length || !launchTrip(B, L, [C], sites, 'the coast', h)) return false;
  if (L.trip == null) L.inland = game.time - 230;  // (only its station so far, or saving up: again soon)
  return true;
}
// free uranium on Earth: the middle of each deposit, for a truck, and the shore nearest it, for a boat
function launchUranium() {
  const geo = launchMap(), out = [];
  for (const d of deposits) {
    if (d.type !== 'uranium' || !d.tiles.length || worldOf(d.tiles[0]) !== HOME) continue;
    const free = d.tiles.filter(freeLand);
    if (free.length < 4) continue;
    const mid = t => (t % W - d.cx) ** 2 + (((t / W) | 0) - d.cy) ** 2, i = free.reduce((a, b) => (mid(b) < mid(a) ? b : a));
    out.push({ i, x: i % W, y: (i / W) | 0, sea: 0 });
    let shore = -1, bd = 26;
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const x = i % W + dx, y = ((i / W) | 0) + dy, q = dx * dx + dy * dy;
      if (q < bd && inb(x, y) && freeLand(idx(x, y)) && isCoastal(idx(x, y)) && launchSea(geo, idx(x, y))) { bd = q; shore = idx(x, y); }
    }
    if (shore >= 0) out.push({ i: shore, x: shore % W, y: (shore / W) | 0, sea: launchSea(geo, shore) });
  }
  return out;
}

// Its main country, by land: a bridge where it holds the shore across from the ice; else where to push to get there
// (L.aim, for botPushTarget). It goes on until it has ice enough, also with a colony up there already: once the two
// are joined, the drills run on its power plants.
function launchReach(B, L, main, h) {
  const M = LAUNCH, T = game.time, me = B.pid + 1;
  if (T < (L.look || 0)) return;
  L.look = T + M.look;
  const aim = i => { if (L.aim !== i) L.tries = 0; L.aim = i; L.from = main.id; };
  if (main.geo.ice >= M.room) { L.aim = L.over = null; return; }
  if (main.geo.ice > 0) {                          // on the ice: more of it, near where it came ashore
    if (L.over == null || owner[L.over] !== me) L.over = launchIce(main);
    const i = L.over == null ? -1 : launchFree(L.over, 14);
    if (i >= 0 && T >= (L.rest || 0)) return aim(i);
    L.over = null;                                 // (none left there: then by boat, or another bridge)
    if (main.geo.ice >= M.ice) { L.aim = null; return; }
  } else L.over = null;
  const badX = L.badX || (L.badX = []), geo = launchMap();
  let tried = 0;
  for (const c of geo.cross) {
    if (owner[c.land] !== me || (owner[c.ice] && owner[c.ice] !== me) || badX.includes(c.land) || countryAt(c.land) !== main) continue;
    if (++tried > 6) break;
    const p = asPlayer(B.pid, () => bridgePlan(c.land, c.ice));
    if (p.why || biome[p.b] !== ICE || (owner[p.b] && (owner[p.b] !== me || countryAt(p.b) === main))) continue;
    if ((main.res.stone || 0) < p.cost.stone + M.keep) {
      if (storeOf(main, 'stone') < p.cost.stone + M.keep) continue;
      L.aim = null; return;                        // (it waits for the stone)
    }
    const n = game.bridges.length;
    h.cmd({ t: 'bridge', s: c.land, i: c.ice });
    if (game.bridges.length > n) {
      L.over = p.b; L.look = T + 2; L.aim = null;
      aiNote(`${playerName(B.pid)} builds a bridge to the polar ice`, [p.b % W, (p.b / W) | 0]);
    } else { badX.push(c.land); if (badX.length > 24) badX.shift(); }
    return;
  }
  L.aim = null;
  if (T < (L.rest || 0)) return;
  // on foot: to the shore across from the ice, or to ice that land leads to
  const reach = Math.sqrt(main.tiles / Math.PI) + M.walk, L1 = [];
  for (const c of geo.cross) if (freeLand(c.land) && !(owner[c.ice] && owner[c.ice] !== me)) {
    const d = Math.hypot(c.land % W - main.lx, ((c.land / W) | 0) - main.ly);
    if (d <= reach) L1.push({ i: c.land, d: d + c.len });
  }
  for (const f of polarIce()) {
    const d = Math.hypot(f.cx - main.lx, f.cy - main.ly), i = d <= reach ? f.tiles.find(freeLand) : undefined;
    if (i !== undefined) L1.push({ i, d });
  }
  L1.sort((a, b) => a.d - b.d || a.i - b.i);
  const to = L1.slice(0, 40).find(q => landPath(main, q.i % W, (q.i / W) | 0));
  if (to) aim(to.i);
}
// where botPushTarget should send country C's people first: { x, y } or null. After a few pushes that never got there it
// leaves it be for a while, so it doesn't stop growing over it
function launchPush(C, B) {
  const L = B.launch;
  if (!L || L.aim == null || L.from !== C.id) return null;
  if (!freeLand(L.aim)) { L.aim = null; L.look = 0; return null; }   // (it's there, or someone else is)
  L.tries = (L.tries || 0) + 1;
  if (L.tries > LAUNCH.tries) { L.aim = null; L.tries = 0; L.rest = game.time + LAUNCH.rest; return null; }
  return { x: L.aim % W, y: (L.aim / W) | 0 };
}
// the tile of country C's ice nearest the middle of all its ice (null: none)
function launchIce(C) {
  const b = C.box, L = [];
  let sx = 0, sy = 0;
  if (!b || !Number.isFinite(b[0])) return null;
  for (let y = b[1]; y <= b[3]; y++) {
    if (Math.abs(y - DISK.cy) < DISK.R * 0.6) continue;   // (no ice that near the middle)
    for (let x = b[0]; x <= b[2]; x++) { const i = idx(x, y); if (biome[i] === ICE && owner[i] === C.player + 1 && countryAt(i) === C) { L.push(i); sx += x; sy += y; } }
  }
  if (!L.length) return null;
  sx /= L.length; sy /= L.length;
  const d = i => (i % W - sx) ** 2 + (((i / W) | 0) - sy) ** 2;
  return L.reduce((a, i) => (d(i) < d(a) ? i : a));
}
// free ice near tile i, at least 3 tiles off so that a push goes somewhere, or else any (-1: none)
function launchFree(i, R) {
  let best = -1, bd = Infinity;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = i % W + dx, y = ((i / W) | 0) + dy, q = dx * dx + dy * dy, d = q < 9 ? q + 1e4 : q;
    if (d < bd && inb(x, y) && biome[idx(x, y)] === ICE && freeLand(idx(x, y))) { bd = d; best = idx(x, y); }
  }
  return best;
}

// ---------- the pad and its fuel ----------
// The free tile of country C nearest tile i, within R, that will do
function launchRound(C, i, R, ok) {
  let at = -1, bd = R * R + 1;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = i % W + dx, y = ((i / W) | 0) + dy, d = dx * dx + dy * dy;
    if (d >= bd || !inb(x, y)) continue;
    const t = idx(x, y);
    if (owner[t] === C.player + 1 && !building[t] && countryAt(t) === C && ok(t)) { bd = d; at = t; }
  }
  return at;
}
// Is an order of country C still on its way? One that takes too long is called off, to be made again
function launchWaits(C, Q, h) {
  if (!C.orders) { Q.at = null; return false; }
  if (Q.at == null) Q.at = game.time;
  if (CARGO_RES.some(r => (C.orders.left[r] || 0) >= 1) && game.time - Q.at < LAUNCH.order) return true;
  return false;
}
// Build it, or (a colony) order what it takes from home. True: built
function launchPay(C, type, i, h, main = null, Q = null) {
  const cost = CFG.buildings[type].cost.base;
  if (i < 0) return false;
  if (main === C || !botLinked(C)) { if (!h.afford(C, cost, 20)) return false; h.cmd({ t: 'build', i, type }); return building[i] === BLD_CODE[type]; }
  if (botHas(C, cost)) { h.cmd({ t: 'build', i, type }); return building[i] === BLD_CODE[type]; }
  if (!Q) { if (!C.orders) h.cmd({ t: 'build', i, type }); return false; }
  if (launchWaits(C, Q, h)) return false;
  if (Object.keys(cost).some(r => (C.res[r] || 0) < cost[r] && orderSpare(main, r) < cost[r])) return false;   // (home hasn't got it)
  if (C.orders) h.cmd({ t: 'clearOrders', c: C.id });   // (what it held is spent on something else)
  h.cmd({ t: 'build', i, type });                  // (refused for want of goods: that orders them, askFor)
  Q.at = game.time;
  return false;
}
// One step a think towards a pad with its drills running in country C (main: its biggest country, which may be the same)
function launchBuild(B, L, C, main, h) {
  const M = LAUNCH, T = game.time, far = C !== main, Q = L.c[C.id] || (L.c[C.id] = {}), can = h.can;
  if (T < (Q.wait || 0)) return;                   // (no room for something: it looks again in a while)
  const pads = h.built(C, 'pad'), fuel = b => (b.rocket ? b.rocket.fuel : -1);
  const pad = pads.reduce((a, b) => (!a || fuel(b) > fuel(a) ? b : a), null);
  if (!pad) {
    const ice = launchIce(C), s = ice == null ? -1 : launchRound(C, ice, 12, i => can(i, 'pad'));
    if (s < 0 || !launchPay(C, 'pad', s, h, main, Q)) Q.wait = T + (s < 0 ? 15 : 3);
    return;
  }
  if (far) launchSpread(L, Q, C, pad, h);
  if (!pad.rocket) {                               // (its iron goes into the rocket first, or an order would lose 100 of it)
    // the ships bring it no more than CFG.supply.base of iron unasked, too little for a rocket: it orders some, by way of a
    // plant (or a silo) it can't pay for yet
    const R = CFG.rocket;
    if (!far || pad.paused || !botLinked(C) || (C.res.iron || 0) >= R.iron + R.ironReserve || launchWaits(C, Q, h) || orderSpare(main, 'iron') < R.iron * 3) return;
    const type = h.unlocked('charcoal') && (C.res.wood || 0) < 1000 && launchFire(C, Q, pad, h) >= 0 ? 'charcoal' : 'silo', i = type === 'silo' ? launchRound(C, pad.i, 16, i => can(i, 'silo')) : Q.fire;
    if (i < 0 || !h.unlocked(type)) return;
    if (C.orders) h.cmd({ t: 'clearOrders', c: C.id });
    h.cmd({ t: 'build', i, type });
    Q.at = T;
    return;
  }
  const drills = h.built(C, 'drill').filter(b => tileDist(b.i, pad.i % W, (pad.i / W) | 0) <= 45), mw = C.mw || { need: 0, max: 0 }, P = C.pw;
  let want;
  if (!far) want = clamp(Math.floor(Math.max(mw.max * M.share, mw.max - mw.need) / CFG.buildings.drill.use), 1, M.drills);
  else {
    // its power: a nuclear plant once home has its own, and uranium to spare for this one; or else charcoal, on wood from home
    const U = CFG.buildings.nuclear.cost.base, rich = main.pw.nukes > 0 && (main.res.iron || 0) >= U.iron * 1.3 && (main.res.uranium || 0) >= storeOf(main, 'uranium') * CFG.supply.keep + U.uranium + CFG.supply.nuke * 2;
    const fires = Math.min(M.fires, (main.res.wood || 0) >= 5000 && (main.res.iron || 0) >= 1500 ? 2 : 1);
    if (peakOf(B.pid) >= (isAce(B) ? num(B, 'space') * 1.25 : M.build) && !P.nukes && !P.fusions) {
      const waits = launchWaits(C, Q, h);
      if (Q.nuke != null && (Q.nuke < 0 || !can(Q.nuke, 'nuclear') || !(rich || waits || botHas(C, U)))) Q.nuke = null;
      if (Q.nuke == null && rich && !waits && h.unlocked('nuclear') && T >= (Q.nukeAt || 0)) { Q.nuke = launchCoast(C, B.pid, 'nuclear', pad.i % W, (pad.i / W) | 0); Q.nukeAt = T + 60; }
      if (Q.nuke != null && Q.nuke >= 0) {
        if (launchPay(C, 'nuclear', Q.nuke, h, main, Q)) { Q.nuke = null; return; }
        if (C.orders) return;                      // (nothing else that takes iron while its order comes in)
      } else if (P.charcoals < fires && h.unlocked('charcoal') && launchFire(C, Q, pad, h) >= 0) {
        if (launchPay(C, 'charcoal', Q.fire, h, main, Q)) { Q.fire = null; return; }
        if (!P.charcoals && launchWaits(C, Q, h)) return;
      }
      launchStoke(C, Q, pads, main, h);
    }
    want = P.nukes || P.fusions ? M.drills : P.charcoals ? P.charcoals * M.perFire : 1;
  }
  if (drills.length < want) {
    const s = launchRound(C, pad.i, 26, i => biome[i] === ICE && tileDist(pad.i, i % W, (i / W) | 0) >= 3 && !launchKept(Q, i)
      && drills.every(b => tileDist(b.i, i % W, (i / W) | 0) >= 2) && can(i, 'drill'));
    if (s < 0) Q.wait = T + 8;                     // (more ice first)
    else launchPay(C, 'drill', s, h, main, Q);
    return;
  }
  // no plant to be had: panels
  if (far && !P.nukes && !P.charcoals && !C.orders && h.unlocked('solar') && h.built(C, 'solar').length < M.solar && botHas(C, CFG.buildings.solar.cost.base, 30)) {
    const s = launchRound(C, pad.i, 14, i => tileDist(pad.i, i % W, (i / W) | 0) >= 3 && !launchKept(Q, i) && depositOf[i] < 0 && can(i, 'solar'));
    if (s >= 0) h.cmd({ t: 'build', i: s, type: 'solar' }); else Q.wait = T + 8;
  }
}
// room for a charcoal plant (3 by 3), kept free: for the next one, and to order wood with (launchStoke)
function launchFire(C, Q, pad, h) {
  if (Q.fire != null && owner[Q.fire] === C.player + 1 && h.can(Q.fire, 'charcoal')) return Q.fire;
  Q.fire = null;
  if (game.time < (Q.fireAt || 0)) return -1;
  Q.fireAt = game.time + 8;
  const s = launchRound(C, pad.i, 16, i => tileDist(pad.i, i % W, (i / W) | 0) >= 3.5 && h.can(i, 'charcoal'));
  if (s >= 0) Q.fire = s;
  return s;
}
const launchKept = (Q, i) => Q.fire != null && Math.abs(Q.fire % W - i % W) <= 1 && Math.abs(((Q.fire / W) | 0) - ((i / W) | 0)) <= 1;
// Wood for the charcoal plants: ships bring a colony hardly any by themselves, so it orders one more plant than it can pay for
// and burns the plant's 1,000 wood. (A full rocket takes about 1,600)
function launchStoke(C, Q, pads, main, h) {
  const M = LAUNCH, n = C.pw.charcoals;
  if (!n || C.pw.nukes || (C.res.wood || 0) >= M.wood || !botLinked(C) || launchWaits(C, Q, h)) return;
  if (orderSpare(main, 'wood') < M.woodHome || !pads.some(b => !b.paused && b.rocket && b.rocket.fuel < CFG.rocket.tank - 1) || launchFire(C, Q, pads[0], h) < 0) return;
  if (C.orders) h.cmd({ t: 'clearOrders', c: C.id });
  for (let k = 0; k < Math.min(n, 2); k++) h.cmd({ t: 'build', i: Q.fire, type: 'charcoal' });
  Q.at = game.time;
}
// A colony on the ice takes more of it round the pad (each push also has the ships bring people)
function launchSpread(L, Q, C, pad, h) {
  if (C.geo.ice >= LAUNCH.room * 1.5 || freePeople(C) < 60 || game.time < (Q.push || 0) || game.pushes.some(p => !p.done && liveCountry(p.country) === C)) return;
  Q.push = game.time + 8;
  const i = launchFree(pad.i, 16);
  if (i >= 0) h.cmd({ t: 'push', x: i % W, y: (i / W) | 0, pct: 50 });
}

// ---------- lift-off ----------
// the first full rocket of any of its pads goes to the Moon
function launchFly(B, L, home, main, h) {
  const M = LAUNCH, T = game.time;
  if (T - (L.flyAt ?? -1e9) < M.fly || game.flights.some(f => !f.ship && !f.done && f.player === B.pid)) return;
  const pads = home.flatMap(C => h.built(C, 'pad'));
  // (pads still set to supply a colony it has lost: back to rockets)
  for (const p of pads) if (ferrying(p)) h.cmd({ t: 'ferry', i: p.i, on: false });
  const pad = pads.find(canFly);
  if (!pad) { L.ready = null; return; }
  const C = countryAt(pad.i);
  if (L.ready == null) L.ready = T;
  if (C !== main && T - L.ready < M.load && (C.res.stone < M.kit.stone || C.res.iron < M.kit.iron || freePeople(C) < 60)) return;
  L.flyAt = T;
  const to = launchMoonSpot();
  if (to >= 0 && launchRocketTo(B, pad, to, h)) { L.ready = null; aiNote(`${playerName(B.pid)} sends a rocket to the Moon`, [pad.i % W, (pad.i / W) | 0]); }
}
// Send the full rocket on this pad to tile `to`, on any world, with as many people and goods as it takes. True: it is off.
// A pad that supplies a colony is set to rockets first (false for now: call again until its tank is full). When the rocket
// founds a colony, the pad goes back to supplying by itself; if you give up, send { t: 'ferry', i, on: true }.
function launchRocketTo(B, pad, to, h) {
  if (!pad || pad.type !== 'pad' || owner[pad.i] !== B.pid + 1 || to == null || to < 0) return false;
  if (pad.paused) h.cmd({ t: 'padpause', i: pad.i });
  if (ferrying(pad)) h.cmd({ t: 'ferry', i: pad.i, on: false });
  const C = countryAt(pad.i);
  if (!C || !canFly(pad) || freePeople(C) < 10) return false;
  const big = !myCountries(B.pid).some(o => o.people > C.people);
  h.cmd({ t: 'rocket', i: pad.i, to, pct: !big ? 85 : C.people >= 4000 ? 100 : 60 });   // (a colony keeps some: an empty town is anyone's)
  return !pad.rocket;
}
// where on the Moon: free iron with room round it, near helium-3 and stone, and uranium if it can be had
function launchMoonSpot() {
  const on = t => deposits.filter(d => d.type === t && d.tiles.length && worldOf(d.tiles[0]) === MOON), he = on('helium'), st = on('stone'), ur = on('uranium');
  const gap = (L, d) => Math.min(60, ...L.map(q => Math.hypot(q.cx - d.cx, q.cy - d.cy)));
  const due = game.flights.filter(f => !f.done && f.trip && f.trip.go && worldOf(f.trip.go.b) === MOON).map(f => f.trip.go.b);   // (others on their way there)
  let best = -1, bs = Infinity;
  for (const d of on('iron')) {
    const i = d.tiles.find(t => landingAt(t, SYS).how === 'found');
    if (i === undefined) continue;
    let near = due.some(b => tileDist(b, d.cx, d.cy) < 14);
    for (let a = 0; a < 16 && !near; a++) for (const r of [5, 10]) { const x = Math.round(d.cx + Math.cos(a * Math.PI / 8) * r), y = Math.round(d.cy + Math.sin(a * Math.PI / 8) * r); if (inb(x, y) && owner[idx(x, y)]) near = true; }
    const v = gap(he, d) + gap(st, d) * 0.5 + gap(ur, d) * 0.25 + (near ? 100 : 0);
    if (v < bs) { bs = v; best = i; }
  }
  return best;
}
