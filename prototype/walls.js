'use strict';
/*
 * Walls: lines of stone across a player's own land that no one else gets through on the ground. Their rules, how they are
 * drawn, and what this screen says about them (placing, card, tips). (Not the ice wall round the world: that is biome WALL.)
 *
 * A wall is one tile after another, not a building: wallAt[i] (worlds.js) holds how many more missiles that tile takes,
 * 0 = no wall. It belongs to whoever owns the tile. Prices and numbers: CFG.wall; its card and texts: ITEMS.wall.
 */

// ---------- the rules (part of the shared sim) ----------
const wallTiles = new Set();                       // the tiles with a wall, for drawing and saving (never walked by the sim)
let wallVersion = 0;                               // goes up whenever a wall goes up or down: what's drawn is worked out again
const wallRubble = new Map();                      // (looks only) tile -> when missiles broke the wall there
function wallPut(i, left = CFG.wall.hits) { wallAt[i] = left; wallTiles.add(i); wallRubble.delete(i); wallVersion++; }
function wallOff(i, broken = false) {
  if (!wallAt[i]) return;
  wallAt[i] = 0; wallTiles.delete(i); wallVersion++;
  if (broken) wallRubble.set(i, game.time);
}
// after a whole world came in (a save, or a shared world's copy): list its walls again
function findWalls() {
  wallTiles.clear(); wallVersion++;
  for (let i = 0; i < N; i++) if (wallAt[i]) wallTiles.add(i);
}
// does the wall on tile i stop player pid? Everyone but its owner, a truce or not. (On no one's land it stops nobody:
// whoever takes that land has the wall too.)
const wallStops = (i, pid) => wallAt[i] > 0 && owner[i] > 0 && owner[i] !== pid + 1;
// the same number on every screen that has the same walls (mp.js)
function wallHash() { let h = 0; for (const i of wallTiles) h = (h + Math.imul(i + 1, 2654435761) + Math.imul(wallAt[i], 40503 + i)) | 0; return h; }

// The straight run from tile a to tile c: one tile for each step along the longer way. On a slant its tiles touch at the corners
// only: troops and trucks move sideways or up and down, so nobody slips between them.
function wallLine(a, c) {
  const ax = a % W, ay = (a / W) | 0, dx = c % W - ax, dy = ((c / W) | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)) || 1, out = [];
  for (let k = 0; k <= n; k++) {
    const i = idx(ax + Math.round(dx * k / n), ay + Math.round(dy * k / n));
    if (out[out.length - 1] !== i) out.push(i);
  }
  return out;
}
// The wall from tile a to tile c: a straight run, bent round what is in its way (wallRoute, below), its ends snapped to what is near
// them (snapEnds). Water (and anything else that isn't land) on the way is skipped: troops can't cross it either. { tiles, fresh, bad,
// cost, why, round, cut, open, end }: fresh = the tiles that get a new wall (and are paid for), bad = the ones it can't stand on,
// why = what's wrong when it can't be built, round = the cities it bends round, cut = the city whose zone it stops at, open = an end
// that just can't close ({ tiles, text }), end = its last tile on land.
// Worked out from the world and the two tiles alone, so it is the same on every screen, and what is built is what was shown.
function wallPlan(a, c) {
  const w = worldOf(a), P = CFG.wall, docks = game.buildings.filter(b => b.type === 'dock');
  const cities = allCities().filter(b => isMine(b.i) && worldOf(b.i) === w), shut = i => wallShut(i, cities, docks);
  const plan = (r, why = r.why) => {
    let path = r.path, open = [];
    if (!why && !r.bad) ({ path, open } = snapEnds(path, shut));
    const tiles = [...new Set(path)].filter(isLand), bad = new Set(r.bad), fresh = [];
    for (const i of tiles) {
      const no = bad.has(i) ? null : wallBlock(i, docks);
      if (no) { bad.add(i); why = why || no; } else if (!wallAt[i] && !bad.has(i)) fresh.push(i);
    }
    why = why || (!tiles.length ? 'Walls go on land' : !fresh.length ? 'There is already a wall here'
      : fresh.length > P.maxLen ? `Too long: ${fresh.length} tiles (at most ${P.maxLen} at a time)` : null);
    // drawn to the water (or the edge) over a last strip that isn't theirs: say so
    if (bad.size && bad.size <= 12 && !isLand(c) && [...bad].every(i => !isMine(i))) {
      let k = tiles.length;
      while (k && bad.has(tiles[k - 1])) k--;
      if (tiles.length - k === bad.size) why = notYours(bad.size, brinkOf(c));
    }
    return { tiles, fresh, bad, cost: { stone: P.stone * fresh.length }, why, round: r.round || [], cut: r.cut || null, open, end: tiles.length ? tiles[tiles.length - 1] : c };
  };
  if (w !== worldOf(c)) return plan({ path: [] }, 'A wall can\'t run between two worlds');
  let line = wallLine(pastShore(c, a, cities), pastShore(a, c, cities)), cut = null;
  if (!line.some(shut)) return plan({ path: line });
  // an end inside a city's zone (or on a building): the wall starts, or stops, where the line leaves it
  let k0 = 0, k1 = line.length - 1;
  while (k0 <= k1 && shut(line[k0])) k0++;
  while (k1 > k0 && shut(line[k1])) k1--;
  if (k0 > k1) {
    const z = zoneAt(line[k1 < 0 ? 0 : k1], cities) || zoneAt(line[0], cities);
    return plan({ path: line, bad: line.filter(shut) }, z ? `Inside your ${cityName(z)}'s zone: walls go outside its ring` : wallBlock(line[0], docks));
  }
  cut = zoneAt(k0 ? line[k0 - 1] : k1 < line.length - 1 ? line[k1 + 1] : a, cities);
  line = line.slice(k0, k1 + 1);
  const runs = wallRuns(line, cities, shut);
  return plan({ ...(runs.length ? wallRoute(line, runs, a, c, cities, docks) : { path: line }), round: [...new Set(runs.flatMap(r => r.cities))], cut });
}
function wallBlock(i, docks) {
  if (!isMine(i)) return 'Walls go on your own land';
  if (building[i]) return 'A building is in the way';
  if (charcoalClear(i, 'wall')) return 'Too close to a charcoal power plant';
  return docks.some(b => Math.abs(b.i % W - i % W) <= DOCK_SPAN.w && Math.abs(((b.i / W) | 0) - ((i / W) | 0)) <= DOCK_SPAN.h) ? 'A star dock is in the way' : null;
}

// ---------- the way round cities and buildings (part of the shared sim) ----------
// A city's people fight whoever reaches its zone (guardAt in economy.js), so a wall keeps out of the zone: from this far out, squared.
// CFG.wall.room: this many tiles more, for cities that will grow.
const zoneOut = b => (zoneOf(b) + 0.5 + CFG.wall.room) ** 2;
const zoneAt = (i, cities) => cities.find(b => (b.i % W - i % W) ** 2 + (((b.i / W) | 0) - ((i / W) | 0)) ** 2 <= zoneOut(b)) || null;
// can the wall not pass over tile i, whoever owns it? (A zone's water is shut too: a wall that cut across a lake in it would leave
// some of its shore outside. Other water isn't: the wall skips it.)
const wallShut = (i, cities, docks) => !!zoneAt(i, cities) || isLand(i) && !!(building[i] || charcoalClear(i, 'wall')
  || docks.some(b => Math.abs(b.i % W - i % W) <= DOCK_SPAN.w && Math.abs(((b.i / W) | 0) - ((i / W) | 0)) <= DOCK_SPAN.h));
// cities whose zones touch, or leave no more than a slit between them, are gone round as one: every city joined to one of `from`
const zonesMeet = (a, b) => Math.sqrt((a.i % W - b.i % W) ** 2 + (((a.i / W) | 0) - ((b.i / W) | 0)) ** 2) <= zoneOf(a) + zoneOf(b) + 2 * CFG.wall.room + 3;
function zoneGroup(from, cities) {
  const out = [...from];
  for (let q = 0; q < out.length; q++) for (const b of cities) if (!out.includes(b) && zonesMeet(out[q], b)) out.push(b);
  return out;
}
// Tile c, the end of a line from a. When it is inside a city's zone, but drawn past the city or near water, and the water isn't far
// beyond the zone, the line is taken on to there: the wall then goes round the city down to the shore, and leaves no beach open.
// Else c itself: the wall stops at the ring.
function pastShore(a, c, cities) {
  const z = zoneAt(c, cities), cx = c % W, cy = (c / W) | 0, ax = a % W, ay = (a / W) | 0, dx = cx - ax, dy = cy - ay, n = Math.max(Math.abs(dx), Math.abs(dy)), S = CFG.wall.snap;
  if (!z || !n) return c;
  let on = (cx - z.i % W) * dx + (cy - ((z.i / W) | 0)) * dy > 0;
  for (let y = cy - S - 1; y <= cy + S + 1 && !on; y++) for (let x = cx - S - 1; x <= cx + S + 1; x++) if (inb(x, y) && !isLand(idx(x, y))) on = true;
  if (!on) return c;
  for (let k = n + 1, dry = 0; ; k++) {
    const x = ax + Math.round(dx * k / n), y = ay + Math.round(dy * k / n), i = idx(x, y);
    if (!inb(x, y)) return c;
    if (zoneAt(i, cities)) { dry = 0; continue; }
    if (!isLand(i)) return i;
    if (++dry > S || !isMine(i)) return c;         // (land beyond the zone: the shore is too far, or not theirs)
  }
}
// The stretches of the line that need a way round: [{ s, e, cities }], from its tile s to its tile e (both clear). Two stretches
// through the same group of cities are one.
function wallRuns(line, cities, shut) {
  const runs = [];
  for (let k = 1; k < line.length; k++) {
    if (!shut(line[k])) continue;
    const s = k - 1, hit = new Set();
    for (; shut(line[k]); k++) for (const b of cities) if (!hit.has(b) && zoneAt(line[k], [b])) hit.add(b);
    let run = { s, e: k, cities: zoneGroup(hit, cities) };
    const same = runs.findIndex(r => r.cities.some(b => run.cities.includes(b)));
    if (same >= 0) { const old = runs.splice(same); run = { s: old[0].s, e: k, cities: [...new Set([...old.flatMap(r => r.cities), ...run.cities])] }; }
    runs.push(run);
  }
  return runs;
}
// Which side of the line drawn from a to c does the wall go round these cities? The nearer one: a line left of a city's middle goes
// round its left. (Several gone round as one: the side they stick out less to.) 1 or -1. Dead through the middle: the top of the map,
// or the left when the line runs straight up or down.
function nearSide(a, c, cities) {
  const ax = a % W, ay = (a / W) | 0, dx = c % W - ax, dy = ((c / W) | 0) - ay, len = Math.sqrt(dx * dx + dy * dy) || 1;
  let more = -Infinity, less = -Infinity;          // how far their zones reach to side 1 and to side -1
  for (const b of cities) {
    const off = (dx * (((b.i / W) | 0) - ay) - dy * (b.i % W - ax)) / len, R = zoneOf(b);
    more = Math.max(more, R + off); less = Math.max(less, R - off);
  }
  if (Math.abs(more - less) > 1e-6) return more < less ? 1 : -1;
  return dx ? (dx > 0 ? -1 : 1) : dy > 0 ? 1 : -1;
}
// The line with every run in it replaced by the shortest way round: past cities on the side nearest the line as drawn, from a to c.
// { path, why, bad }: bad = what it can't get round (null: nothing)
function wallRoute(line, runs, a, c, cities, docks) {
  const path = [];
  let bad = null;
  let why = null, at = 0;
  for (const r of runs) {
    const way = wayRound(line, r, r.cities.length ? nearSide(a, c, r.cities) : 0, cities, docks);
    if (way) {
      // it leaves the line where it first touches it, and joins it again where it last does: no dead ends in the corners
      const next = runs[runs.indexOf(r) + 1], [j0, k0] = meets(way, line.slice(at, r.s + 1)), [j1, k1] = meets(way.slice(j0).reverse(), line.slice(r.e, next ? next.s + 1 : line.length).reverse());
      const on = line.slice(at, at + k0 + 1), end = next ? next.s : line.length - 1;
      path.push(...on, ...way.slice(j0, way.length - j1));
      at = end - k1;
      if (r.cities.length && !why && way.some(i => isLand(i) && !isMine(i))) {
        const b = r.cities.reduce((p, q) => zoneOf(q) > zoneOf(p) ? q : p);
        why = `No room to go round your ${cityName(b)} on this side: its zone reaches your border. Take land there, or draw past its other side`;
      }
    } else {
      const stuck = line.slice(r.s, r.e);
      path.push(...line.slice(at, r.s), ...stuck);
      at = r.e;
      (bad = bad || []).push(...stuck.filter(i => wallShut(i, cities, docks)));
      why = why || (r.cities.length ? `No way round your ${cityName(r.cities[0])} from here` : 'No way round the buildings here');
    }
  }
  path.push(...line.slice(at));
  return { path, bad, why };
}
// Where does a way round part from the straight tiles before it? [its tile, theirs]: the first of theirs that it touches, and the
// last tile of the way that touches that one.
function meets(way, before) {
  const near = (i, j) => Math.abs(i % W - j % W) <= 1 && Math.abs(((i / W) | 0) - ((j / W) | 0)) <= 1;
  for (let k = 0; k < before.length; k++) for (let j = way.length - 1; j >= 0; j--) if (near(way[j], before[k])) return [j, k];
  return [0, before.length - 1];
}
// One way round: the shortest path from the line's tile r.s to its tile r.e past everything shut, in a box round it. Land that isn't
// the player's counts as far longer, so it is only taken when nothing else is left (the wall is then refused, and shown in red).
// Never on the wrong side of the cities: a line of shut tiles from the middle of the run out to the edge of the box closes it. Null: none.
const WAY = { margin: 16, area: 90000, foreign: 400 };
function wayRound(line, r, side, cities, docks) {
  const from = line[r.s], to = line[r.e];
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  const fit = (x, y, m) => { x0 = Math.min(x0, x - m); x1 = Math.max(x1, x + m); y0 = Math.min(y0, y - m); y1 = Math.max(y1, y + m); };
  for (let k = r.s; k <= r.e; k++) fit(line[k] % W, (line[k] / W) | 0, WAY.margin);
  for (const b of r.cities) fit(b.i % W, (b.i / W) | 0, zoneOf(b) + CFG.wall.room + WAY.margin);
  x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, W - 1); y1 = Math.min(y1, H - 1);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, n = bw * bh;
  if (n > WAY.area) return null;
  const cell = i => (((i / W) | 0) - y0) * bw + i % W - x0, tile = q => idx(x0 + q % bw, y0 + ((q / bw) | 0));
  // what is shut: 1 = a city's zone, a building, ...; 2 = the lines that keep it on the right side
  const no = new Uint8Array(n), A = cell(from), B = cell(to);
  for (const b of cities) {
    const bx = b.i % W, by = (b.i / W) | 0, out = zoneOut(b), R = Math.ceil(Math.sqrt(out));
    for (let y = Math.max(y0, by - R); y <= Math.min(y1, by + R); y++) for (let x = Math.max(x0, bx - R); x <= Math.min(x1, bx + R); x++) {
      if ((x - bx) ** 2 + (y - by) ** 2 <= out) no[(y - y0) * bw + x - x0] = 1;
    }
  }
  for (let q = 0; q < n; q++) if (!no[q] && wallShut(tile(q), [], docks)) no[q] = 1;
  // (a line nobody slips through at a corner: each step goes sideways or up and down)
  const close = (ax, ay, bx, by) => {
    const dx = Math.abs(bx - ax), dy = Math.abs(by - ay), sx = bx < ax ? -1 : 1, sy = by < ay ? -1 : 1;
    for (let x = ax, y = ay, i = 0, j = 0; ;) {
      if (x < x0 || x > x1 || y < y0 || y > y1) return;
      const q = (y - y0) * bw + x - x0;
      if (q !== A && q !== B && !no[q]) no[q] = 2;
      if (i === dx && j === dy) return;
      if (j === dy || (i < dx && (1 + 2 * i) * dy < (1 + 2 * j) * dx)) { x += sx; i++; } else { y += sy; j++; }
    }
  };
  if (r.cities.length) {
    const m = line[(r.s + r.e) >> 1], mx = m % W, my = (m / W) | 0, C = r.cities;
    const dx = line[line.length - 1] % W - line[0] % W, dy = ((line[line.length - 1] / W) | 0) - ((line[0] / W) | 0), far = 2 * Math.max(bw, bh), d = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    close(mx, my, mx + Math.round(side * dy * far / d), my - Math.round(side * dx * far / d));   // (out the other side: the side it may not take)
    for (const b of C) close(mx, my, b.i % W, (b.i / W) | 0);   // (nor between the line and the city, where the line only passes a dent between two zones)
    for (let p = 0; p < C.length; p++) for (let q = 0; q < p; q++) if (zonesMeet(C[p], C[q])) close(C[p].i % W, (C[p].i / W) | 0, C[q].i % W, (C[q].i / W) | 0);
  }
  // the shortest way: 10 a step, 14 a slanted one, and 1 more out in the open than right along what it goes round
  const cost = new Int32Array(n).fill(0x7fffffff), prev = new Int32Array(n).fill(-1), heap = [], step = new Uint16Array(n);
  const stepOn = q => {
    if (step[q]) return step[q] - 1;
    const x = q % bw, y = (q / bw) | 0, i = tile(q);
    let c = 1;
    for (let k = 0; k < 8 && c; k++) { const u = x + DIRS8[k][0], v = y + DIRS8[k][1]; if (u >= 0 && v >= 0 && u < bw && v < bh && no[v * bw + u] === 1) c = 0; }
    if (isLand(i) && !isMine(i)) c += WAY.foreign;
    step[q] = c + 1;
    return c;
  };
  // (a heap of cost and cell in one number, so equal costs always come out in the same order)
  const push = v => { let k = heap.length; while (k && heap[(k - 1) >> 1] > v) { heap[k] = heap[(k - 1) >> 1]; k = (k - 1) >> 1; } heap[k] = v; };
  const pop = () => {
    const top = heap[0], v = heap.pop(), m = heap.length;
    if (m) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= m) break; if (c + 1 < m && heap[c + 1] < heap[c]) c++; if (heap[c] >= v) break; heap[k] = heap[c]; k = c; } heap[k] = v; }
    return top;
  };
  cost[A] = 0; push(A);
  while (heap.length) {
    const v = pop(), q = v % 131072, c = Math.floor(v / 131072);
    if (c > cost[q]) continue;
    if (q === B) break;
    const x = q % bw, y = (q / bw) | 0;
    for (const [dx, dy, slant] of DIRS8) {
      const u = x + dx, t = y + dy;
      if (u < 0 || t < 0 || u >= bw || t >= bh) continue;
      const m = t * bw + u;
      if (no[m]) continue;
      const nc = c + (slant ? 14 : 10) + stepOn(m);
      if (nc < cost[m]) { cost[m] = nc; prev[m] = q; push(nc * 131072 + m); }
    }
  }
  if (cost[B] === 0x7fffffff) return null;
  const way = [];
  for (let q = B; q >= 0; q = prev[q]) way.push(tile(q));
  way.reverse();
  // where it crosses open ground, steps this way and that are pulled into one straight run
  const open = i => { const x = i % W, y = (i / W) | 0; return x >= x0 && x <= x1 && y >= y0 && y <= y1 && !no[cell(i)] && (!isLand(i) || isMine(i)); };
  const out = [way[0]];
  for (let k = 0; k < way.length - 1;) {
    let best = k + 1, run = null;
    for (let m = k + 2; m < way.length && m <= best + 6; m++) { const l = wallLine(way[k], way[m]); if (l.every(open)) { best = m; run = l; } }
    out.push(...(run ? run.slice(1) : [way[best]]));
    k = best;
  }
  return out;
}

// ---------- the ends (part of the shared sim) ----------
// Troops go from tile to tile sideways or up and down, over land only (stepPush, claim in countries.js): not over water, lava, the ice
// at the rim or the edge of the map, and only over water where there is a bridge. So an end is closed when its last tile touches, by
// a side or a corner, another wall of the same player or such a barrier. One that stops up to CFG.wall.snap tiles short is taken on
// to it. (A pond is no barrier: they walk round it.)
const POND = 60;                                   // fewer tiles of water than this
const brinkOf = i => biome[i] === WALL || biome[i] === VOID ? 'the edge of the map' : biome[i] === LAVA ? 'the lava' : 'the shore';
const notYours = (n, what) => `The last ${n === 1 ? 'tile' : `${n} tiles`} to ${what} ${n === 1 ? 'isn\'t' : 'aren\'t'} your land: the wall can't close there until you take ${n === 1 ? 'it' : 'them'}`;
// { path, open }: the path with both ends taken on to what is near them, and the ends that can't be ({ tiles, text })
function snapEnds(path, shut) {
  const ponds = new Map(), open = [];              // (tile -> is it part of a barrier?)
  const barrier = i => {
    if (isLand(i)) return false;
    if (ponds.has(i)) return ponds.get(i);
    const q = [i], seen = new Set(q);
    for (let k = 0; k < q.length && q.length < POND; k++) for (const [dx, dy] of DIRS4) {
      const x = q[k] % W + dx, y = ((q[k] / W) | 0) + dy;
      if (!inb(x, y)) { q.length = POND; break; }
      const n = idx(x, y);
      if (!isLand(n) && !seen.has(n)) { seen.add(n); q.push(n); }
    }
    const big = q.length >= POND;
    for (const n of seen) ponds.set(n, big);
    return big;
  };
  const go = end => {                              // (end: the path from its far end to this one)
    const s = snapEnd(end, shut, barrier);
    if (s && s.text) open.push(s);
    return s && s.add ? s.add : [];
  };
  const first = go([...path].reverse()).reverse();
  path = [...first, ...path];
  return { path: [...path, ...go(path)], open };
}
// What the last tile of a path is taken on to: { add: the tiles that close it }, { tiles, text } with it when it can't be closed, or
// null: it is closed already, or nothing is near. (An end at a pond is told of too: it looks closed, and isn't.)
function snapEnd(path, shut, barrier) {
  const S = CFG.wall.snap, land = path.filter(isLand), e = land[land.length - 1];
  if (e === undefined || !isLand(path[path.length - 1]) && barrier(path[path.length - 1])) return null;   // (drawn right to the water)
  const ex = e % W, ey = (e / W) | 0, path0 = new Set(path), wall = i => wallAt[i] > 0 && isMine(i);
  if (wall(e) && land.length > 1 && !wall(land[land.length - 2])) return null;   // (it ends on a wall)
  // the wall it belongs to, a few steps back along it: that is no gap to close
  const own = new Map([[e, 0]]), list = [e];
  for (const i of list) if (own.get(i) < 3 * S) for (const [dx, dy] of DIRS8) {
    const x = i % W + dx, y = ((i / W) | 0) + dy, n = inb(x, y) ? idx(x, y) : -1;
    if (n >= 0 && !own.has(n) && isLand(n) && (path0.has(n) || wall(n))) { own.set(n, own.get(i) + 1); list.push(n); }
  }
  // which way it runs: water behind it (what it was drawn from, or over) doesn't close it
  const back = land[Math.max(0, land.length - 9)], ux = ex - back % W, uy = ey - ((back / W) | 0), ul = Math.sqrt(ux * ux + uy * uy);
  const near = [];
  let pond = false;                                // it ends at water too small to be a shore
  let aside = false;                               // it touches water at its side only: closed, but better taken on to what is ahead
  for (let dy = -S - 1; dy <= S + 1; dy++) for (let dx = -S - 1; dx <= S + 1; dx++) {
    const far = Math.max(Math.abs(dx), Math.abs(dy)), x = ex + dx, y = ey + dy;
    if (!inb(x, y)) { if (far === 1) return null; continue; }   // (at the very edge)
    const i = idx(x, y), is = wall(i) ? !own.has(i) : barrier(i);
    const ahead = dx * ux + dy * uy;
    if (far === 1 && !isLand(i) && !is && (!ul || ahead >= 0.5 * ul * Math.sqrt(dx * dx + dy * dy))) pond = true;
    if (!is || !isLand(i) && ahead < -0.5 * ul * Math.sqrt(dx * dx + dy * dy)) continue;
    const on = !ul || ahead >= 0.5 * ul * Math.sqrt(dx * dx + dy * dy);
    if (far > 1) near.push({ i, far, d: dx * dx + dy * dy, ahead, on });
    else if (on || isLand(i)) return null;          // closed as it is
    else aside = true;
  }
  // the nearest one it can reach over the player's own open land, those ahead of it first
  near.sort((p, q) => q.on - p.on || p.far - q.far || p.d - q.d || q.ahead - p.ahead || p.i - q.i);
  let lack = null;
  for (const t of near) {
    if (aside && !t.on) break;
    const add = wallLine(e, t.i).slice(1, -1), not = add.filter(i => isLand(i) && !isMine(i));
    if (!add.some(shut) && !not.length) return { add };
    if (!lack && not.length && !isLand(t.i) && !add.some(shut)) lack = { tiles: not, text: notYours(not.length, brinkOf(t.i)), add: add.slice(0, add.indexOf(not[0])) };   // (up to their border, then)
  }
  return aside ? null : lack || (pond ? { tiles: [], text: 'It ends at a pond, and troops can walk round that: take it on to the sea, a big lake or another wall' } : null);
}
function buildWall(st, i) {
  if (!Number.isInteger(st) || !Number.isInteger(i)) return;
  if (!isUnlocked('wall')) return toast(lockedWhy(CFG.buildings.wall));
  const p = wallPlan(st, i), C = countryAt(st);
  if (p.why) return toast(p.why);
  if (!C) return;
  const miss = missingFor(p.cost, C);
  if (miss) return toast(`${C.short} doesn't have enough ${miss}: this wall costs ${fmtNum(p.cost.stone)} stone`);
  for (const [r, n] of Object.entries(p.cost)) C.res[r] -= n;
  noteSpend(C, p.cost);
  for (const t of p.fresh) wallPut(t);
  noteBuilt('wall', st);
  const mid = p.fresh[p.fresh.length >> 1], [x, y] = tileCenter(mid);
  floatText(x, y - 1, `Wall: ${p.fresh.length} tile${p.fresh.length === 1 ? '' : 's'}`, '#7bd389');
}
// every tile of the wall that tile i is part of, as far as it runs on its owner's land
function wallRun(i) {
  const seen = new Set([i]), out = [i];
  for (let q = 0; q < out.length; q++) {
    const x = out[q] % W, y = (out[q] / W) | 0;
    for (const [dx, dy] of DIRS8) {
      if (!inb(x + dx, y + dy)) continue;
      const n = idx(x + dx, y + dy);
      if (wallAt[n] && owner[n] === owner[i] && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out;
}
// take your own wall down: one tile of it, or all of it. Nothing comes back
function removeWall(i, all) {
  if (!Number.isInteger(i) || !wallAt[i] || !isMine(i)) return;
  const list = all ? wallRun(i) : [i], [x, y] = tileCenter(i);
  for (const t of list) wallOff(t);
  floatText(x, y - 0.6, `Wall removed: ${list.length} tile${list.length === 1 ? '' : 's'}`, '#ff9a8a');
}
// Every way forward is walled off: the push is over (game.js sends whoever is left home). Both sides hear about it, and an AI
// player leaves that foe alone for a while.
function stoppedByWall(p, C, i) {
  const foe = owner[i] - 1, n = Math.floor(p.budget), at = tileCenter(i), B = (game.bots || []).find(q => q.pid === C.player);
  tell(C.player, `A wall stopped your advance: ${fmtNum(n)} troops go home. Go round it, or break it with ${CFG.wall.hits} missiles on one spot or a nuke.`, { list: true, at });
  tell(foe, `Your wall stopped an advance by ${playerName(C.player)}.`, { list: true, at });
  if (B) (B.walled || (B.walled = {}))[foe] = game.time;
}
// A missile that lands on a wall (or right beside one) takes one hit off that tile and the wall tiles next to it, so a gap up
// to 3 tiles wide opens when they give. { gone, left } (left: more missiles for this spot), or null when no wall was hit.
const wallNear = (x, y) => { for (const [dx, dy] of NEAR8) if (inb(x + dx, y + dy) && wallAt[idx(x + dx, y + dy)]) return idx(x + dx, y + dy); return -1; };
function missileHitsWall(x, y, m) {
  const at = wallNear(Math.floor(x), Math.floor(y));
  if (at < 0) return null;
  let gone = 0, hit = 0;
  for (const [dx, dy] of [[0, 0], ...DIRS4]) {
    const tx = at % W + dx, ty = ((at / W) | 0) + dy, t = inb(tx, ty) ? idx(tx, ty) : -1;
    if (t < 0 || !wallAt[t] || (m.player != null && truceAt(t, m.player))) continue;   // (never a truce partner's)
    hit++;
    if (--wallAt[t] <= 0) { wallAt[t] = 1; wallOff(t, true); gone++; }
  }
  return hit ? { gone, left: wallAt[at] } : null;
}
const missilesWord = n => `${n} more missile${n === 1 ? '' : 's'}`;

// ---------- drawing ----------
// The colours of the stone on each world: [outline, face, top, walkway]
const WALL_STONE = {
  home: ['#2a2e35', '#4d535c', '#aeb5bd', '#828a94'], moon: ['#24262b', '#54575e', '#cfd3d8', '#9a9ea6'], aries: ['#2b1712', '#6b4335', '#d0a58e', '#a0715c'],
  vulcan: ['#151214', '#3d3536', '#9c9292', '#6f6566'], triton: ['#4a3a3c', '#8b7274', '#f0dedb', '#c4a9a7'], hermes: ['#1c1b1a', '#45423e', '#b5afa6', '#827c74'],
};
const WALL_CLOSE = LOD.lines;                              // closer in than this many pixels a tile: battlements and towers, else a thin line
// What is drawn, worked out once and kept until a wall changes: the walls in blocks of 32 x 32 tiles, each with its lines as
// one path (in tiles, so any zoom draws the same one) and its tiles.
let wallCells = [], wallCellsFor = -1;
function wallShapes() {
  if (wallCellsFor === wallVersion) return wallCells;
  wallCellsFor = wallVersion;
  const has = (x, y) => inb(x, y) && wallAt[idx(x, y)] > 0, T = new Map();
  for (const i of wallTiles) {
    const x = i % W, y = (i / W) | 0, near = [];
    // (a slanted link only where the run has no tile beside it: at a corner the straight links say it all)
    for (const [dx, dy] of DIRS8) if (has(x + dx, y + dy) && !(dx && dy && (has(x + dx, y) || has(x, y + dy)))) near.push([dx, dy]);
    const run = near.length === 2 && near[0][0] * near[1][0] + near[0][1] * near[1][1] < 0;   // (on through it, not an end, a corner or a fork)
    T.set(i, { i, x, y, px: x + 0.5, py: y + 0.5, near, run, tower: 0, flat: !near.length || near.some(d => !d[1]) || !near.some(d => !d[0]) });
  }
  // a slanted run is steps of tiles: drawn, it is eased into a straight line
  for (let k = 0; k < 6; k++) {
    const to = [];
    for (const t of T.values()) if (t.run) {
      const a = T.get(idx(t.x + t.near[0][0], t.y + t.near[0][1])), b = T.get(idx(t.x + t.near[1][0], t.y + t.near[1][1]));
      to.push([t, (a.px + b.px + 2 * t.px) / 4, (a.py + b.py + 2 * t.py) / 4]);
    }
    for (const [t, x, y] of to) { t.px = x; t.py = y; }
  }
  // a tower at every end, corner and fork, and one every 8 tiles along a run, clear of those
  const post = (x, y) => { const t = has(x, y) && T.get(idx(x, y)); return t && !t.run; };
  for (const t of T.values()) {
    if (!t.run) { t.tower = 1; continue; }
    if ((t.near[0][0] ? t.x : t.y) % 8) continue;
    t.tower = 1;
    for (let dy = -3; dy <= 3 && t.tower; dy++) for (let dx = -3; dx <= 3; dx++) if (post(t.x + dx, t.y + dy)) { t.tower = 0; break; }
  }
  const cells = new Map();
  for (const t of T.values()) {
    const key = (t.y >> 5) * 4096 + (t.x >> 5);
    let c = cells.get(key);
    if (!c) cells.set(key, c = { w: worldOf(t.i), x0: t.x, y0: t.y, x1: t.x, y1: t.y, path: new Path2D(), tiles: [] });
    c.x0 = Math.min(c.x0, t.x); c.x1 = Math.max(c.x1, t.x); c.y0 = Math.min(c.y0, t.y); c.y1 = Math.max(c.y1, t.y);
    c.tiles.push(t);
    if (!t.near.length) { c.path.moveTo(t.px - 0.01, t.py); c.path.lineTo(t.px + 0.01, t.py); }
    for (const [dx, dy] of t.near) if (dy > 0 || (!dy && dx > 0)) { const o = T.get(idx(t.x + dx, t.y + dy)); c.path.moveTo(t.px, t.py); c.path.lineTo(o.px, o.py); }
  }
  return wallCells = [...cells.values()];
}
// the wall tiles a road or a rail line goes through: a gate is drawn there
let wallGates = new Set(), wallGatesFor = '';
function gatesNow() {
  const key = `${wallVersion}|${roadsAt}|${game.links.length}`;
  if (key === wallGatesFor) return wallGates;
  wallGatesFor = key; wallGates = new Set();
  const through = path => { for (let k = 0; k < path.length; k++) if (wallAt[path[k]] && !(k && k < path.length - 1 && wallAt[path[k - 1]] && wallAt[path[k + 1]])) wallGates.add(path[k]); };
  for (const L of game.links) if (L.kind === 'rail') through(L.path);
  for (const r of roads) {
    if (!r.on.look.roads) continue;
    const path = [];
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [x0, y0] = r.pts[k], [x1, y1] = r.pts[k + 1], n = Math.abs(x1 - x0) + Math.abs(y1 - y0);
      for (let e = k ? 1 : 0; e <= n; e++) path.push(idx(x0 + Math.sign(x1 - x0) * e, y0 + Math.sign(y1 - y0) * e));
    }
    through(path);
  }
  return wallGates;
}
function drawWalls(z, ranges) {
  if (!wallTiles.size && !wallRubble.size) return;
  const close = zIn(z, WALL_CLOSE);
  const seen = wallShapes().filter(c => inView(c, ranges, 3)), worlds = [...new Set(seen.map(c => c.w))];
  // draw in tiles: the canvas turned and scaled onto world w as it stands on the screen (fn gets which way is down there)
  const on = (w, fn) => {
    const ox = w.x0 + w.size / 2, oy = w.y0 + w.size / 2, [px, py] = toScreen(ox, oy), [ax, ay] = toScreen(ox + 1, oy), [bx, by] = toScreen(ox, oy + 1);
    const a = ax - px, b = ay - py, c = bx - px, d = by - py;
    ctx.save();
    ctx.transform(a, b, c, d, px - a * ox - c * oy, py - b * ox - d * oy);
    fn([b / z, d / z], Math.atan2(b, a));
    ctx.restore();
  };
  const stroke = (cells, width, color, down = null, by = 0, cap = 'round') => {
    ctx.save();
    if (down) ctx.translate(down[0] * by, down[1] * by);
    ctx.lineCap = cap; ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color;
    for (const c of cells) ctx.stroke(c.path);
    ctx.restore();
  };
  if (close < 1) {                                 // from further out: a thin grey line
    ctx.save(); ctx.globalAlpha = zOld(close);
    for (const w of worlds) on(w, () => {
      const cells = seen.filter(c => c.w === w), P = WALL_STONE[w.key] || WALL_STONE.home;
      stroke(cells, Math.max(2.6, z * 0.95) / z, P[0]); stroke(cells, Math.max(1.3, z * 0.5) / z, P[2]);
    });
    ctx.restore();
  }
  if (close <= 0) return;
  withAlpha(zNew(close), () => {
    drawWallRubble(z, ranges, on);
    for (const w of worlds) on(w, (down, turn) => {
      const cells = seen.filter(c => c.w === w), P = WALL_STONE[w.key] || WALL_STONE.home, wide = 0.72, high = 0.3;
      stroke(cells, wide, 'rgba(10,20,20,0.3)', down, high + 0.25);
      stroke(cells, wide + 0.14, P[0], down, high); stroke(cells, wide, P[1], down, high);
      stroke(cells, wide + 0.14, P[0]); stroke(cells, wide, P[3]);
      ctx.save(); ctx.setLineDash([0.27, 0.23]); ctx.lineDashOffset = 0.12;   // battlements: teeth on both edges, then the walkway over the middle
      stroke(cells, wide, P[2], null, 0, 'butt'); ctx.restore();
      stroke(cells, wide * 0.46, P[3], null, 0, 'butt');
      const gates = gatesNow(), up = (t, fn) => { ctx.save(); ctx.translate(t.px, t.py); if (turn) ctx.rotate(-turn); fn(); ctx.restore(); };
      for (const c of cells) for (const t of c.tiles) if (wallAt[t.i] < CFG.wall.hits) up(t, () => drawWallDamage(t, z, P));
      for (const c of cells) for (const t of c.tiles) {
        if (gates.has(t.i)) up(t, () => drawWallGate(t.flat, P));
        else if (t.tower && CFG.wall.hits - wallAt[t.i] < 3) up(t, () => drawWallTower(t, z, P));
      }
    });
  });
}
// (these three draw round 0, 0, in tiles)
function drawWallDamage(t, z, P) {                 // a crack for every hit, and pieces missing once it is going
  const hits = CFG.wall.hits - wallAt[t.i], r = (a, b, c) => hash2(a, b, 900 + c);
  ctx.strokeStyle = 'rgba(18,14,12,0.85)'; ctx.lineWidth = Math.max(1 / z, 0.075); ctx.lineCap = 'round';
  for (let k = 0; k < hits; k++) {
    const u = (r(t.x, t.y, k) - 0.5) * 0.7;
    ctx.beginPath(); ctx.moveTo(u, -0.32);
    for (let j = 1; j < 4; j++) ctx.lineTo(u + (r(t.x + k, t.y, 20 + j) - 0.5) * 0.45, -0.32 + j * 0.24);
    ctx.stroke();
  }
  if (hits < 3) return;
  ctx.fillStyle = P[0];
  for (let k = 0; k < hits - 1; k++) { ctx.beginPath(); ctx.arc((r(t.x, t.y, 40 + k) - 0.5) * 0.8, k % 2 ? 0.3 : -0.3, 0.14 + 0.1 * r(t.x, t.y, 60 + k), 0, 7); ctx.fill(); }
}
function drawWallGate(flat, P) {                   // two posts and the way between them (flat: the wall runs left to right)
  ctx.fillStyle = P[0];
  if (flat) { ctx.fillRect(-0.62, -0.5, 0.3, 1.25); ctx.fillRect(0.32, -0.5, 0.3, 1.25); } else { ctx.fillRect(-0.5, -0.72, 1, 0.42); ctx.fillRect(-0.5, 0.34, 1, 0.56); }
  ctx.fillStyle = P[2];
  if (flat) { ctx.fillRect(-0.57, -0.45, 0.2, 0.8); ctx.fillRect(0.37, -0.45, 0.2, 0.8); } else { ctx.fillRect(-0.44, -0.67, 0.88, 0.24); ctx.fillRect(-0.44, 0.39, 0.88, 0.24); }
  ctx.fillStyle = '#17120e';
  if (flat) ctx.fillRect(-0.3, -0.05, 0.6, 0.72); else ctx.fillRect(-0.44, -0.3, 0.88, 0.64);
}
function drawWallTower(t, z, P) {
  const r = 0.56;
  ctx.fillStyle = P[0]; ctx.fillRect(-r - 0.06, -r - 0.16, 2 * r + 0.12, 2 * r + 0.52);
  ctx.fillStyle = P[1]; ctx.fillRect(-r, r - 0.12, 2 * r, 0.4);
  ctx.fillStyle = P[2]; ctx.fillRect(-r, -r - 0.1, 2 * r, 2 * r);
  ctx.fillStyle = P[3]; ctx.fillRect(-r + 0.2, -r + 0.1, 2 * r - 0.4, 2 * r - 0.4);
  ctx.fillStyle = P[0]; for (const q of [-0.28, 0.2]) ctx.fillRect(q, -r - 0.12, 0.1, 0.13);
  if (!owner[t.i]) return;                         // (no one's: no flag)
  ctx.strokeStyle = '#20242b'; ctx.lineWidth = Math.max(1 / z, 0.08); ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -1.15); ctx.stroke();
  ctx.fillStyle = `rgb(${playerCol(owner[t.i] - 1).slice(0, 3).join(',')})`;
  ctx.beginPath(); ctx.moveTo(0, -1.15); ctx.lineTo(0.58, -0.94); ctx.lineTo(0, -0.7); ctx.fill();
}
// what missiles left of a wall: stones in the gap, fading over two minutes
function drawWallRubble(z, ranges, on) {
  for (const [i, at] of wallRubble) {
    const a = 1 - (game.time - at) / 120, x = i % W, y = (i / W) | 0, w = worldOf(i);
    if (!(a > 0 && a <= 1)) { wallRubble.delete(i); continue; }
    if (!inView({ x0: x, y0: y, x1: x, y1: y }, ranges, 1)) continue;
    const P = WALL_STONE[w.key] || WALL_STONE.home, r = (b, k) => hash2(x + b, y, 940 + k);
    on(w, () => {
      ctx.globalAlpha *= Math.min(1, a * 2);
      ctx.fillStyle = 'rgba(28,24,20,0.42)'; ctx.beginPath(); ctx.ellipse(x + 0.5, y + 0.5, 0.62, 0.5, 0, 0, 7); ctx.fill();
      for (let k = 0; k < 8; k++) {
        const u = x + 0.5 + (r(0, k) - 0.5) * 1.1, v = y + 0.5 + (r(7, k) - 0.5) * 0.85, s = 0.12 + 0.14 * r(13, k);
        ctx.fillStyle = P[0]; ctx.fillRect(u - s * 0.6, v - s * 0.4, s * 1.3, s * 1.25);
        ctx.fillStyle = k % 2 ? P[2] : P[3]; ctx.fillRect(u - s * 0.5, v - s * 0.4, s, s * 0.8);
      }
    });
  }
}
// the wall being placed: its tiles in white, red where it can't stand (all red when it can't be paid for)
function drawWallGhost(z) {
  const st = game.bridgeStart, t = mouse.in ? hoverTile() : null;
  const box = (i, color) => { const [sx, sy] = toScreen(i % W, (i / W) | 0), m = z * 0.14; ctx.fillStyle = color; ctx.fillRect(sx + m, sy + m, z - 2 * m, z - 2 * m); };
  unionRings(myCities().map(b => ringAt(b.i, zoneOf(b) + CFG.wall.room, z)), { color: 'rgba(242,193,78,0.6)', dash: [6, 6] });   // (what the wall goes round)
  if (st != null) drawBridgeStart(st, z);
  if (!t) return;
  if (st == null) return box(t.i, !isMine(t.i) ? 'rgba(255,90,75,0.75)' : 'rgba(255,255,255,0.72)');
  const p = wallAim(st, t.i), dear = p.fresh.length > CFG.wall.maxLen || !!missingFor(p.cost, countryAt(st));
  for (const i of p.tiles) box(i, dear || p.bad.has(i) ? 'rgba(255,90,75,0.75)' : wallAt[i] ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.72)');
  for (const o of p.open) for (const i of o.tiles) box(i, 'rgba(255,150,40,0.6)');   // (a gap it can't close: not their land)
}

// ---------- placing one, on this screen ----------
// Walls and bridges are both drawn from one end to the other, with the same clicks and drags (input.js). The first end is
// game.bridgeStart for either.
const isSpan = type => type === 'bridge' || type === 'wall';
const spanPlan = (st, i) => game.tool === 'wall' ? wallAim(st, i) : bridgePlan(st, i);
const spanClick = i => game.tool === 'wall' ? wallClick(i) : bridgeClick(i);
const wallDrag = 'Press on your own land and drag to draw a wall. Let go to build it.';
const myCities = () => allCities().filter(b => isMine(b.i));
// The wall being drawn on this screen, from st to i: what the ghost, the tip and the price all show. Kept until the pointer is on
// another tile, or a quarter of a second (the world may have changed by then).
let aimed = null;                                  // { st, i, walls, at, plan }
function wallAim(st, i) {
  const now = performance.now();
  if (aimed && aimed.st === st && aimed.i === i && aimed.walls === wallVersion && now - aimed.at < 250) return aimed.plan;
  return (aimed = { st, i, walls: wallVersion, at: now, plan: wallPlan(st, i) }).plan;
}
function wallClick(i) {
  const st = game.bridgeStart;
  if (st === i) { game.bridgeStart = null; return; }
  if (st == null) {
    if (!isMine(i)) return toast('Start the wall on your own land');
    game.bridgeStart = i;
    return toast(say('Now click where the wall should end. Right-click to start somewhere else.', wallDrag));
  }
  const p = wallAim(st, i), C = countryAt(st), miss = !p.why && missingFor(p.cost, C);
  if (p.why || miss) return toast(p.why || `Not enough ${miss}: this wall costs ${fmtNum(p.cost.stone)} stone`);
  act({ t: 'wall', s: st, i });
  if (p.open.length) toast(`Your wall has a gap. ${p.open[0].text}`);
  game.bridgeStart = TOUCH ? null : p.end;         // (the next click carries on from where it ends, round a corner)
}
// the tip while the wall tool is out: [html, bad]
function wallTip(t) {
  const P = CFG.wall, st = game.bridgeStart;
  if (st == null) {
    const no = isMine(t.i) ? null : wallBlock(t.i, []), z = !no && zoneAt(t.i, myCities());
    return [`<div class="t">Wall: ${say('click one end', 'press and drag')}</div>
      <div class="${no ? 'r' : 'g'}">${no || say('Start here, then click the other end (or drag to it)', 'Start here, then drag to the other end')}</div>
      ${z ? `<div class="d">Inside your ${cityName(z)}'s zone: the wall will start at its edge</div>` : ''}
      <div class="d">${P.stone} stone a tile, at most ${P.maxLen} tiles at a time. It bends round your cities (outside the dashed ring) and buildings, and its ends snap to your other walls, the shore and the edge of the map.</div>`, !!no];
  }
  const p = wallAim(st, t.i), C = countryAt(st), miss = !p.why && missingFor(p.cost, C), n = p.fresh.length;
  const big = p.round.reduce((a, b) => !a || zoneOf(b) > zoneOf(a) ? b : a, null);
  const goes = [big && `Goes round your ${p.round.length > 1 ? `${p.round.length} cities` : cityName(big)}, outside the land ${p.round.length > 1 ? 'they protect' : 'it protects'}`, p.cut && `Stays outside your ${cityName(p.cut)}'s zone`].filter(Boolean);
  return [`<div class="t">Wall: ${n} tile${n === 1 ? '' : 's'}${n ? ` · ${fmtNum(p.cost.stone)} stone` : ''}</div>
    ${C ? `<div class="d">Paid by ${C.short} (has ${fmtNum(C.res.stone)} stone)</div>` : ''}
    ${p.why ? '' : goes.map(g => `<div class="d">${g}</div>`).join('')}
    ${p.why ? '' : p.open.map(o => `<div class="r">Not closed. ${o.text}</div>`).join('')}
    ${p.why || miss ? `<div class="r">${p.why || `Not enough ${miss}`}</div>` : `<div class="g">${say('Click to build it', 'Let go to build it')}</div>`}
    <div class="d">${say('Right-click to start somewhere else', 'Slide back to the start to call it off')}</div>`, !!(p.why || miss)];
}

// ---------- a wall you point at or pick ----------
const WALL_PICKS = {};                             // one object a tile, so the ring and the card know it is still the same one
const wallObj = i => WALL_PICKS[i] || (WALL_PICKS[i] = { wall: true, i });
const wallHealth = i => wallAt[i] >= CFG.wall.hits ? `Undamaged: ${CFG.wall.hits} missiles break it` : `${Cap(missilesWord(wallAt[i]))} break${wallAt[i] === 1 ? 's' : ''} it`;
function cardWall(o, { row, hero, note, button }) {
  const C = countryAt(o.i), n = wallRun(o.i).length, whole = wallAt[o.i] >= CFG.wall.hits;
  hero('Length', `${n} tile${n === 1 ? '' : 's'}`);
  row('This spot', wallHealth(o.i), whole ? 'g' : 'r');
  note('Your own troops, trucks, roads and rail go through. Damage doesn\'t mend: remove a cracked piece and draw it again.');
  if (n > 1) button('Remove this tile', 'wallone');
  button(n > 1 ? `Remove the whole wall (${n} tiles)` : 'Remove this wall', 'wallall');
  return ['Wall', 'wall', C ? C.full : 'No one\'s'];
}
function wallHover(i) {
  const mine = owner[i] === ME + 1;
  return [`<div class="t">Wall</div><div class="${wallAt[i] < CFG.wall.hits ? 'r' : 'd'}">${wallHealth(i)}</div>
    <div class="d">${mine ? 'Yours pass freely. Click it for its card' : owner[i] ? 'Troops and trucks can\'t get through. Go round it, or break it' : 'No one\'s: take the land and it is yours'}</div>`, false];
}
