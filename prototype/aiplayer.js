/*
 * AI players: computer players that run real countries by the same rules as you. They start as small as you do,
 * pay for everything with wood, stone and iron, and act only through the commands your taps send (applyCommand):
 * build, push, upgrade, launch a truck or boat and drive it, settle. (Only their border walls they lay themselves, tile by
 * tile, for the same stone: botWalls.) Their goal is yours: grow fast enough to reach
 * iron, then turn iron into weapons.
 *
 * Each has a skill from 1 (a slow beginner) to 5 (quick and sharp): how often it decides, how hard it looks for the
 * best spot, how much it sends, and which tricks it knows (iron first, trucks and boats to far iron, rigs, weapons).
 *
 * How they expand, look for stone and iron, pick fights and make peace follows how the game's owner plays (from the
 * recording of a game of theirs, recorder.js): push early and often, while the cities are about half full.
 *
 * Part of the world: every screen runs them in the same order with the shared dice (simRand), so a
 * shared world stays in step. Their state lives in game.bots (saved and shared with the rest of game).
 * Added with addBot(skill) (the AI test world, arena.js, does this).
 */
const BOT = {
  // by skill 1..5
  think: [6, 4, 3, 2, 1.5],           // seconds between decisions
  look: [8, 16, 30, 50, 80],          // spots it tries when choosing where to build
  send: [25, 35, 45, 45, 45],         // send-% of free people on a push
  pushAt: [0.75, 0.6, 0.5, 0.45, 0.4],    // how full its cities must be before it pushes (people grow back fastest at half full)
  ironWant: [0.6, 1.5, 2.5, 3.5, 4],  // how much it wants iron, once wood and stone come in (another deposit: about 0.6 to 3.5)
  vehicles: [0, 1, 1, 1, 1],          // sends trucks and boats to stone, iron or wood it can't walk to
  arms: [0, 1, 1, 1, 1],              // turns iron into weapons
  upgrade: [0, 0, 1, 1, 1],           // rigs and power
  cityTop: [12, 14, 16, 16, 16],       // the highest level it raises a city to (12 Megalopolis, 14 Gigalopolis, 16 Ecumenopolis)
  burnWood: 0.6,                      // the share of its wood its charcoal plants may burn while it has a city to raise (every upgrade takes wood)
  woodGrow: 0.85,                     // ...and while its best city waits only for power
  cityLand: 2000,                     // tiles of its land per city it wants (more cities than that only when they pay)
  reach: 60,                          // how far past its border a push may aim
  names: ['Novice', 'Learner', 'Player', 'Veteran', 'Expert'],
  // walls along its border (botWalls), by skill: the longest it builds at once (0: none), against how many of its neighbours
  // `deep`: at most this far inside its border; `keep`: the stone it leaves for its cities; `look`: seconds between two looks
  // for a wall to build; `again`: seconds before it looks at the same neighbour's border again
  // the Moon, by skill: whether it goes there (ai-launch.js, with the rest of its numbers)
  moon: { goes: [0, 0, 0, 1, 1] },
  wall: { most: [0, 0, 0, 100, 150], foes: [0, 0, 0, 1, 100], deep: 12, round: [0, 0, 0, 12, 40], keep: 1000, look: 20, again: [0, 0, 0, 240, 120] },
};

// a new AI player in this world, at a free start of its own. Returns its player id, or -1. AI players don't take
// any of the 8 seats people join in (mp.js): theirs are player ids BOT_FIRST and up, BOT_MAX of them, each with a
// colour of its own (botCol).
const BOT_FIRST = 8, BOT_MAX = 100;
// Their colours, best first: picked by tools/player-colors.js to be easy to tell apart, on the map too, and unlike any of
// the 8 people's colours (PLAYER_COL), whether or not someone sits in that seat.
const BOT_COL = (
  '161616 000070 511f3c 5f5211 1f5151 c2c6f4 700000 003870 1400eb b1ff14 f4c2d3 990073 1e5f11 5a358d 8fc7ff 824417 f3b8ff ' +
  '990033 51301f 357e8d 996600 341f51 00704b d59096 464646 234cc7 00b0eb c72368 547000 ffff14 baa0ee a5341d 9100c2 14ff28 ' +
  '8fa1ff 005470 8fffec 5f1124 5f115f 8fe3ff aa6d41 5e3dff c200a1 eb4e00 178217 e38fff 8d355a ff988f 002699 eea0cd ff1476 ' +
  'e1cbeb 6f302a 6755be 4d0099 358d77 007399 72b4ca 6666ff ff8fab ff14ff ff6e3d 3c511f aa417e c25100 85358d 0091c2 c20030 ' +
  '007070 ca7288 ff668c 14ffff 111e5f 9090d5 99001a 7272ca 35528d 700041 be5578 269900 aa5b41 66a6ff 706700 3dcfff ffb8b8 ' +
  '009966 702500 cbaee0 aa4152 9d14ff eb0089 c990d5 1f5130 1f3c51 353d8d 009ceb eb1400 ff8fe3 6f4d2a ff66ff')
  .split(' ').map(h => [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)));
// how different two colours look, near enough to choose by (whole numbers only, so every screen of a shared world agrees)
function colApart(a, b) {
  const r = (a[0] + b[0]) >> 1, x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
  return (((512 + r) * x * x) >> 8) + 4 * y * y + (((767 - r) * z * z) >> 8);
}
// The colour for computer player pid, whose first country is C: one nobody has, as unlike its nearest neighbours' as can be.
// (Only the first few more than the world's number of them are in play: further down the list they look more alike.)
function botCol(pid, C) {
  const has = new Set((game.players || []).filter((p, k) => p && k !== pid).map(p => String(p.col)));
  const near = game.countries.filter(c => c.alive && c.tiles && c.player !== pid)
    .map(c => ({ c, d: (c.lx - C.lx) ** 2 + (c.ly - C.ly) ** 2 })).sort((a, b) => a.d - b.d || a.c.id - b.c.id).slice(0, 6).map(q => playerCol(q.c.player));
  const free = BOT_COL.filter(c => !has.has(String(c))), n = Math.max(1, Math.max(aiRule('count'), (game.bots || []).length + 1) + 8 - (BOT_COL.length - free.length));
  let best = free[0] || BOT_COL[pid % BOT_COL.length], bd = -1;
  for (const c of free.slice(0, n)) {
    const d = near.length ? Math.min(...near.map(q => colApart(c, q))) : 0;
    if (d > bd) { bd = d; best = c; }
  }
  return best;
}
function addBot(skill = 3, at, quiet) {
  skill = clamp(Math.round(skill), 1, 5);
  const used = new Set((game.players || []).map((p, k) => p ? k : -1));
  for (const c of game.countries) used.add(c.player);
  let pid = BOT_FIRST;
  while (used.has(pid) && pid < BOT_FIRST + BOT_MAX) pid++;
  if (pid >= BOT_FIRST + BOT_MAX) { asPlayer(SYS, () => toast(`This world has its ${BOT_MAX} AI players already`)); return -1; }
  const k = (game.bots || []).length + 1;
  const c = joinPlayer(pid, { name: `AI ${BOT.names[skill - 1]} ${k}`, col: BOT_COL[(pid - BOT_FIRST) % BOT_COL.length], quiet }, at);
  if (!c) { if (game.players && game.players[pid] && !myCountries(pid).length) game.players[pid] = null; return -1; }
  game.players[pid].col = botCol(pid, c).slice();   // (now that its place is known: unlike its neighbours')
  for (let y = c.box[1]; y <= c.box[3]; y++) for (let x = c.box[0]; x <= c.box[2]; x++) if (owner[idx(x, y)] === pid + 1) paintTerr(idx(x, y), true);
  (game.bots || (game.bots = [])).push({ pid, skill, born: game.time, next: game.time + simRand() * 2, firstIron: null, iron: 0, stats: {} });
  return pid;
}

// ---------- a new world's AI players ----------
// A new world starts with its AI players (the world's setting 'ai': 50 unless the owner's panel or the link's &ai=N says
// otherwise) scattered over the map. Their spots and skills come from the world's seed. They start on grass
// with room round them, on a big landmass (a small island only if nothing else is left), as far from each other as
// they'll fit, and further still from where people start. Their skills: the setting 'aiskill', one skill for all
// (Novice unless the owner chose another) or the old mix.
// (CROWD is the number the spacing and the thinking pace are tuned for: with more AI players than that, they start
// closer together and each thinks less often. It stays 20 whatever the default is: every screen must use the same one)
const CROWD = 20;
const OLD_MIX = [1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5];   // 'Mix': the skills new worlds used to have
// What AI players may do, as this world's settings say (world-settings.js). Every rule about them asks here.
function aiRule(what) {
  switch (what) {
    case 'count': return worldSetting('ai');                               // how many a new world gets (0 to BOT_MAX)
    case 'mix': { const k = worldSetting('aiskill'); return k ? [k] : OLD_MIX; }   // the skills a new world's are drawn from
    case 'turrets': return !!worldSetting('aiturret');                    // whether they build gun turrets (turrets are for people: no)
    case 'aggro': return AGGRO[worldSetting('aiaggro')] || AGGRO[3];       // how they treat people in war (see AGGRO)
  }
}
function spawnWorldBots(N = aiRule('count')) {
  if (N <= 0) return 0;
  const r = mulberry32(Math.floor(hash2(SEED, 20, 4242) * 4294967296));
  const Rb = CFG.startRadius + 3, size = new Map();
  for (let i = 0; i < W * DISK_H; i++) if (landmass[i] >= 0) size.set(landmass[i], (size.get(landmass[i]) || 0) + 1);
  const big = Math.max(1, ...size.values());
  const free = (x, y) => {
    if (x < Rb || y < Rb || x >= W - Rb || y >= DISK_H - Rb || biome[idx(x, y)] !== GRASS) return false;
    for (let dy = -Rb; dy <= Rb; dy++) for (let dx = -Rb; dx <= Rb; dx++)
      if (dx * dx + dy * dy <= Rb * Rb) { const i = idx(x + dx, y + dy); if (owner[i]) return false; }
    return true;
  };
  const taken = game.countries.filter(c => c.alive && c.tiles).map(c => ({ x: c.lx, y: c.ly, person: true }));
  const spots = [];
  let gap = DISK.R * 0.4 * Math.sqrt(CROWD / Math.max(CROWD, N));   // (more of them: closer together)
  for (let round = 0; spots.length < N && round < 10; round++, gap *= 0.85) {
    for (let t = 0; t < 3000 && spots.length < N; t++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r());
      const x = Math.round(DISK.cx + Math.cos(a) * rr * DISK.R * 0.92), y = Math.round(DISK.cy + Math.sin(a) * rr * DISK.R * 0.92);
      if (!free(x, y)) continue;
      if (round < 6 && size.get(landmass[idx(x, y)]) < big * 0.15) continue;   // (no small islands while there's room)
      if (taken.some(q => Math.hypot(q.x - x, q.y - y) < (q.person ? gap * 1.3 : gap))) continue;
      spots.push({ x, y }); taken.push({ x, y });
    }
  }
  const mix = [];                                  // (the same mix again for every 20)
  const MIX = aiRule('mix');
  while (mix.length < N) mix.push(...MIX);
  for (let k = mix.length - 1; k > 0; k--) { const j = (r() * (k + 1)) | 0; [mix[k], mix[j]] = [mix[j], mix[k]]; }
  let n = 0;
  spots.forEach((s, k) => { if (addBot(mix[k % mix.length], s, true) >= 0) n++; });
  return n;
}

// Shared by every AI player's think in a step: each country's buildings by type, in the order game.buildings holds
// them (one pass over the buildings, instead of one per question per country per think). Dropped at the start of a
// step and after any command of theirs, since a command may build.
let botIdx = null;
function botBuilt(C, type) {
  if (!botIdx) {
    botIdx = new Map();
    for (const b of game.buildings) {
      const c = countryAt(b.i);
      if (!c) continue;
      let m = botIdx.get(c);
      if (!m) botIdx.set(c, m = {});
      (m[b.type] || (m[b.type] = [])).push(b);
    }
  }
  const m = botIdx.get(C);
  return (m && m[type]) || [];
}
// ...and the collectors (cabins, camps, rigs) on each deposit, kept and dropped the same way
let botDeps = null;
function botWorks(k) {
  if (!botDeps) {
    botDeps = new Map();
    for (const b of game.buildings) if (b.type === 'cabin' || b.type === 'camp' || b.type === 'rig') {
      const d = depositOf[b.i], L = botDeps.get(d);
      if (L) L.push(b); else botDeps.set(d, [b]);
    }
  }
  return botDeps.get(k) || [];
}
function botCmd(pid, c) { botIdx = botCities = botDeps = null; const r = applyCommand(pid, c); botIdx = botCities = botDeps = null; return r; }
// is a city (or ruins) too close to tile i for a new one (as canBuild says: crowdingCity)? From the cities filed by
// 32x32 block, so trying a hundred spots doesn't walk every building a hundred times
let botCities = null;
function botCrowded(i) {
  if (!botCities) {
    botCities = new Map();
    for (const b of game.buildings) if (b.type === 'settlement' || b.type === 'ruin') {
      const k = (((b.i / W) | 0) >> 5) * 4096 + ((b.i % W) >> 5);
      let L = botCities.get(k);
      if (!L) botCities.set(k, L = []);
      L.push(b.i);
    }
  }
  const x = i % W, y = (i / W) | 0, R = CFG.settlement.spacing, R2 = R * R;
  for (let by = (y - R) >> 5; by <= (y + R) >> 5; by++) for (let bx = (x - R) >> 5; bx <= (x + R) >> 5; bx++) {
    const L = botCities.get(by * 4096 + bx);
    if (L) for (const j of L) if (j !== i && onOneWorld(j, i) && (j % W - x) ** 2 + (((j / W) | 0) - y) ** 2 < R2) return true;
  }
  return false;
}

// every step: steer their trucks and boats; every `think` seconds: decide
function botsStep(dt) {
  if (!game.bots || !game.bots.length) return;
  botIdx = botCities = botDeps = null;
  // (more than CROWD (20) alive: each thinks a little less often, up to half as often at 80 and more, so a world of a
  // hundred costs about what forty would. Their trucks and boats still steer every step)
  let live = 0;
  for (const B of game.bots) if (B.out == null) live++;
  const slow = live > CROWD ? Math.min(2, Math.sqrt(live / CROWD)) : 1;
  for (const B of game.bots) {
    if (!myCountries(B.pid).length) { B.out = B.out ?? game.time; continue; }
    botDrive(B);
    if (game.time < B.next) continue;
    B.gap = BOT.think[B.skill - 1] * slow;
    B.next = game.time + B.gap;
    botThink(B);
  }
  shipAiStep(dt);                                  // (their warships' lasers: ai-warship.js)
}

// ---------- the brain ----------
// GROW: an Expert's opening, after how good people play. In simulated games against the Experts of before, from the very same
// starts, it did better in 37 of 60 and worse in 20.
//  - with homes for the next unlock (`fill` people, `homes` times over) it sends nobody out until its people have reached it
//  - after that up to `pushes` of its pushes onto free land at once
//  - rigs on what it is shortest of (stone above all), the richest camp first, with at most `burners` wood burners to run them
//  - in peace, iron goes to the first nuclear plant before weapons (not where the world's settings let them build gun turrets), and it looks for uranium from `seekU` people
//  - ground, camps and rigs for what its cities are shortest of (`need`: how much of each they take; from `big` people on
//    `bigIron` of iron), not iron whatever happens; and a trip for more stone
//  - what only a colony of its makes counts as coming in, and is ordered from it
//  - its last stone goes to a camp on stone, never to one on iron
const GROW = { pushes: 3, fill: [500, 1000, 1500], homes: 1.04, seekU: 700, burners: 16, need: { wood: 1.2, stone: 1.15, iron: 0.7 }, big: 1000, bigIron: 1.4 };
const grows = B => B.skill >= 5;
const atWar = pid => Object.keys(game.pwar).some(k => game.pwar[k] && k.split('|').includes('p' + pid));   // (at war with anyone)
function botThink(B) {
  const pid = B.pid, S = B.skill - 1, mine = myCountries(pid);
  const cmd = c => botCmd(pid, { pct: isAce(B) ? Math.round(num(B, 'free')) : BOT.send[S], ...c });
  const can = (i, type) => asPlayer(pid, () => !canBuild(i, type));
  const afford = (C, cost, keep = 0) => botAfford(C, cost, keep, S);
  const built = botBuilt;
  const unlocked = t => isUnlocked(t, pid);
  // what its empire has coming in (per second)
  const rate = r => mine.reduce((a, C) => a + ((C.prod || {})[r] || 0), 0);
  const ironIn = rate('iron');
  if (ironIn > 0 && B.firstIron == null) { B.firstIron = game.time; aiNote(`${playerName(pid)} has its first iron at ${secs(game.time)}`, [mine[0].lx, mine[0].ly]); }
  B.iron += ironIn * (B.gap || BOT.think[S]);
  const nukes = mine.reduce((a, C) => a + ((C.pw && C.pw.nukes) || 0), 0), saving = grows(B) && !nukes && !atWar(pid);
  if (grows(B) && !nukes && ironIn > 0 && peakOf(pid) >= num(B, 'seekU') && rate('uranium') < 0.1) B.needU = game.time;

  // war and peace: truces asked and answered, a war it warned of, a push at a foe (see botWar)
  const foes = botWar(B, mine);
  // (a push into free land stops at anyone's border by itself: startPush's `calm`. One at a foe is checked in botWar)
  // (homes: its countries at home. Colonies on other worlds are botColony's)
  const homes = mine.filter(C => countryWorld(C) === HOME), rich = (homes.length ? homes : mine).reduce((a, C) => (!a || (C.res.stone || 0) + (C.res.wood || 0) > (a.res.stone || 0) + (a.res.wood || 0) ? C : a), null);
  // (while a colony has nothing to work with yet, home saves up: it ships only what it has above its own reserve, floorOf)
  const idleCol = mine.some(C => C !== rich && botLinked(C) && !((C.prod || {}).stone > 0 || (C.prod || {}).iron > 0)), save = idleCol ? CFG.supply.base.stone + 100 : 0;
  for (const C of mine) {
    // (a colony has its own country's supply line: it needn't save up for its first cabin, and what it's short of for a
    // camp or a cabin it orders from home, as you would by tapping the spot)
    const colony = C !== rich && botLinked(C);
    const canWork = cost => colony ? botHas(C, cost) || (!C.orders && botHas(rich, cost)) : afford(C, cost);
    // 1) work every deposit it owns part of: a cabin on trees, a camp on rock (iron first)
    const order = [];                              // (only those that could lie in this country)
    for (let k = 0; k < deposits.length; k++) if (deposits[k].type !== 'ice' && deposits[k].type !== 'helium' && botMeets(deposits[k], C)) order.push(k);
    const flowOf = r => (C.prod || {})[r] || 0, wise = grows(B);
    if (wise) { const want = {}, w = k => { const t = deposits[k].type; return want[t] ?? (want[t] = t === 'uranium' && flowOf('uranium') > 0.1 ? 0.3 : botWant(B, t)); }; order.sort((a, b) => w(b) - w(a)); }
    else if (S >= 1) order.sort((a, b) => (deposits[b].type === 'iron') - (deposits[a].type === 'iron'));
    for (const k of order) {
      const d = deposits[k];
      const type = d.type === 'forest' ? 'cabin' : hasCamps(d.tiles[0]) ? 'camp' : 'rig';   // (on the Moon a rig goes straight on the rock)
      if (!canWork(CFG.buildings[type].cost.base)) continue;
      const r = d.type === 'forest' ? 'wood' : d.type;
      if (grows(B) && type === 'camp' && r !== 'stone' && flowOf('stone') <= 0 && (C.res.stone || 0) < 2 * CFG.buildings.camp.cost.base.stone + 20) continue;
      if (wise && peakOf(pid) < GROW.big && r === 'iron' && flowOf('iron') > 1 && flowOf('iron') >= flowOf('stone') * 0.7 && (C.res.stone || 0) < 400) continue;   // (a camp costs stone: it is short of that, not of iron)
      if ((C.res[r] || 0) >= storeOf(C, r) * 0.9) continue;      // its store of that is full: more would go to waste
      if (S >= 1 && !colony && r === 'wood' && ((C.prod || {}).wood || 0) >= 3 && ((C.prod || {}).stone || 0) <= 0) continue;   // (cabins cost stone: keep it for a camp)
      // (a spot well away from every collector already on this deposit: the harvest map only catches up with a new
      // one after it's built, so without this the next thinks piled cabins up side by side on the same trees)
      const near = botWorks(k), gap = (CFG.collectorReach * 1.75) ** 2;
      const free = d.tiles.filter(t => !building[t] && !wallAt[t] && !isHarvested(t) && countryAt(t) === C
        && near.every(b => (t % W - b.i % W) ** 2 + (((t / W) | 0) - ((b.i / W) | 0)) ** 2 > gap));
      if (free.length < 3) continue;
      const mid = t => (t % W - d.cx) ** 2 + (((t / W) | 0) - d.cy) ** 2;
      const t = free.reduce((a, b) => (mid(a) <= mid(b) ? a : b));
      if (can(t, type)) { cmd({ t: 'build', i: t, type }); break; }   // (one a think: spend, then look again)
    }
    if (S >= 3 && countryWorld(C) !== HOME) continue;
    if (launchRuns(B, C)) continue;                // (its colony on the polar ice: ai-launch.js spends what that has)
    // its best city that can go up a level at a price that is `ok`: the highest level, then the most people
    // (`dark`: whether or not there is the power for it, see levelPower)
    const towns = built(C, 'settlement'), top = Math.min(BOT.cityTop[S], topLevelAt(towns.length ? towns[0].i : -1));
    const sends = r => grows(B) && botLinked(C) && mine.some(o => o !== C && botLinked(o) && ((o.prod || {})[r] > 0 || (o.res[r] || 0) >= 200));
    const comes = cost => Object.keys(cost).every(r => (C.res[r] || 0) >= cost[r] || (C.prod || {})[r] > 0 || sends(r));   // (none of it coming in: it would wait for ever)
    const best = (ok, dark) => {
      let up = null;
      for (const b of towns) {
        const lvl = cityLevel(b), step = lvl < top && upgradeStep(lvl, b.i);
        if (!step || step.lock || (step.power && !dark) || !comes(step.cost) || !ok(step.cost)) continue;
        if (!up || lvl > up.lvl || (lvl === up.lvl && ((b.pop || 0) > (up.b.pop || 0) || ((b.pop || 0) === (up.b.pop || 0) && b.i < up.b.i)))) up = { b, step, lvl };
      }
      return up;
    };
    // 2) power. First what its best city waits for (any skill), then (skill 3+) a burner when short, solar with iron to
    // spare. (City levels: step 4)
    const goal = best(() => true, true), wait = goal && goal.step.power;
    const fund = Math.max(heliumFund(B, C), wait ? botPower(B, C, wait, { can, cmd, afford, built, unlocked }) : saving && C === rich && unlocked('nuclear') ? botPower(B, C, { mw: 100, early: 1 }, { can, cmd, afford, built, unlocked }) : 0);   // (iron it saves up for a nuclear or fusion plant)
    if (C === rich || mine.length === 1) B.keepIron = Math.max(fund, goal ? goal.step.cost.iron || 0 : 0);   // (an Expert's wars leave it alone: ironForWar)
    const spareIron = cost => !fund || !cost.iron || (C.res.iron || 0) - cost.iron >= fund;
    const mw = C.mw || { need: 0, max: 0 };
    if (BOT.upgrade[S]) {
      const dark = C.pw && C.pw.capPow > 0 && poweredShare(C) < 0.95;
      if (unlocked('burner') && ((mw.need > 0 && mw.need >= mw.max - 0.5) || dark) && built(C, 'burner').length < (dark ? 16 : 4) && afford(C, CFG.buildings.burner.cost.base, 20)) {
        const s = botSpot(C, pid, 'burner', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'burner' });
      }
      // past a handful of burners, still short: a charcoal power plant (300 MW), one more for every 8,000 people, as long as
      // that leaves wood to build with
      const P = CFG.power, plants = built(C, 'charcoal').length, burns = (plants + 1) * P.charcoalWood + built(C, 'burner').length * P.burnerWood;
      const wood = burns <= ((C.prod || {}).wood || 0) * BOT.burnWood || !built(C, 'settlement').some(b => cityLevel(b) < BOT.cityTop[S]);
      if (unlocked('charcoal') && countryWorld(C) === HOME && ((mw.need > 0 && mw.need >= mw.max - 0.5) || dark) && built(C, 'burner').length >= 4
          && wood && plants < 1 + Math.floor(C.people / 8000) && afford(C, CFG.buildings.charcoal.cost.base, 20)) {
        const s = botSpot(C, pid, 'charcoal', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'charcoal' });
      }
      if (unlocked('solar') && spareIron(CFG.buildings.solar.cost.base) && mw.need > mw.max * 0.6 && built(C, 'solar').length < (countryWorld(C) === HOME ? 2 + Math.floor(C.tiles / 1500) : 40) && afford(C, CFG.buildings.solar.cost.base, 40)) {
        const s = botSpot(C, pid, 'solar', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'solar' });
      }
      if (grows(B) && unlocked('rig')) {
        const camps = built(C, 'camp').filter(b => depositOf[b.i] >= 0), kind = b => deposits[depositOf[b.i]].type, flow = r => (C.prod || {})[r] || 0;
        const has = r => (C.res[r] || 0) + 60 * flow(r), first = (wait || saving) && camps.some(b => kind(b) === 'uranium') ? 'uranium' : has('stone') < (peakOf(pid) < GROW.big ? 2 : 1) * has('iron') ? 'stone' : 'iron';
        const works = b => (b.work ? b.work[kind(b)] || 0 : 0) + (kind(b) === first ? 1000 : 0);
        const col = camps.filter(b => can(b.i, 'rig')).reduce((a, b) => (!a || works(b) > works(a) ? b : a), null);
        if (col && !(grows(B) && peakOf(pid) < GROW.big && kind(col) === 'iron' && flow('iron') > 1.2 * flow('stone') && (C.res.iron || 0) > 200)) {
          if (mw.max - (mw.machines || 0) >= 4) { if (afford(C, CFG.buildings.rig.cost.base, 5)) cmd({ t: 'build', i: col.i, type: 'rig' }); }
          else if (built(C, 'burner').length < num(B, 'burners') && afford(C, CFG.buildings.burner.cost.base, 5)) { const s = botSpot(C, pid, 'burner', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'burner' }); }
        }
      } else if (unlocked('rig') && mw.max - mw.need >= 4 && afford(C, CFG.buildings.rig.cost.base, 30)) {
        const camps = built(C, 'camp');
        const on = t => camps.find(b => depositOf[b.i] >= 0 && deposits[depositOf[b.i]].type === t);
        const col = ((wait || C.pw.nukes) && on('uranium')) || on('iron') || camps[0];
        if (col && can(col.i, 'rig')) cmd({ t: 'build', i: col.i, type: 'rig' });
      }
    }
    // 3) weapons, once iron comes in: a mortar on the side facing the nearest rival, then more. No gun turret unless the
    // world's settings allow it (turrets are for people, so AI players stay easy to conquer); then a turret comes first
    // (at war: two more of each, on the side facing the foe)
    if (BOT.arms[S] && ironIn > 0 && !(isAce(B) && !foes.size && peakOf(pid) < num(B, 'armFrom')) && !(saving && !aiRule('turrets') && simRand() < num(B, 'arm') && (C.res.iron || 0) < storeOf(C, 'iron') * 0.9)) {
      const extra = foes.size && (!isAce(B) || ironForWar(B, C) >= 500) ? 2 : 0, face = botFoeAt(C, foes);
      const land = Math.min(1, 0.25 + C.tiles / 2400), taste = { turret: 4, mortar: num(B, 'mortars'), silo: num(B, 'silos'), airdef: num(B, 'flak') }, goal4 = t => Math.round(taste[t] * land) + (extra ? Math.round(num(B, 'warGuns')) : 0);
      const list = aiRule('turrets') ? ['turret', 'mortar', 'silo', 'airdef'] : ['mortar', 'silo', 'airdef'];
      if (isAce(B)) list.sort((p, q) => (built(C, p).length + 0.5) / Math.max(0.1, taste[p]) - (built(C, q).length + 0.5) / Math.max(0.1, taste[q]));   // (the one it is furthest behind on)
      const want = list.find(t => unlocked(t) && built(C, t).length < (isAce(B) ? goal4(t) : Math.min(4, 1 + Math.floor(C.tiles / 600)) + extra) && (foes.size || spareIron(CFG.buildings[t].cost.base)) && afford(C, CFG.buildings[t].cost.base, (foes.size ? 20 : 50) + save));
      if (want) { const s = isAce(B) ? tasteSpot(B, C, want, face) : botEdgeSpot(C, pid, want, BOT.look[S], face); if (s >= 0) cmd({ t: 'build', i: s, type: want }); }
      // (an Expert whose iron piles up: more missile silos)
      else if (isAce(B) && unlocked('silo') && built(C, 'silo').length < ACE.silos && ironForWar(B, C) >= Math.max(1000, storeOf(C, 'iron') * 0.5) && afford(C, CFG.buildings.silo.cost.base, 50 + save)) {
        const s = tasteSpot(B, C, 'silo', face); if (s >= 0) cmd({ t: 'build', i: s, type: 'silo' });
      }
    }
    // 4) homes, as the game's owner builds them: one great city, raised hard and early. Each level gives more homes for its
    // price than the one before and far more than a new village, so everything goes into its best city, as soon as its
    // people fill BOT.pushAt of its homes, up to its skill's top level (BOT.cityTop); then into the next best.
    // A new settlement only while it has fewer cities than its land calls for (one per BOT.cityLand tiles, on land no city
    // reaches yet) and the ones it has are big: City (level 5) on average. Or, up to twice as many, when no city can be raised (no iron comes in) and its people
    // need homes. (With none of that, it's boxed in: step 5 pushes.)
    // While its best city waits for power, it raises the next best that needn't, but never starts more towns for want of it.
    const nearFull = r => (C.res[r] || 0) >= storeOf(C, r) * 0.9;
    const ordered = r => !((C.prod || {})[r] > 0) && (C.res[r] || 0) < up.step.cost[r] + 20 && sends(r);   // (up: its next upgrade, below)
    let up = best(spareIron);
    // (wood and stone both piling up while it waits for iron: a smaller city's upgrade that takes no iron uses them)
    const waste = up && up.step.cost.iron > (C.res.iron || 0) && nearFull('wood') && nearFull('stone');
    if (waste) up = best(cost => !cost.iron) || up;
    if (up && C.people >= C.cap * (isAce(B) ? num(B, foes.size ? 'raiseWar' : 'raise') : BOT.pushAt[S]) && afford(C, up.step.cost, (isAce(B) ? num(B, 'purse') : 20) + save)) cmd({ t: 'upgrade', i: up.b.i });
    else if (up && !C.orders && Object.keys(up.step.cost).some(r => ordered(r)) && afford(C, Object.fromEntries(Object.entries(up.step.cost).filter(([r]) => !ordered(r))), 20 + save) && game.time - (B.askAt || -1e9) > 45) { B.askAt = game.time; cmd({ t: 'upgrade', i: up.b.i }); }   // (short only of what a colony makes: that orders it)
    if (afford(C, CFG.buildings.settlement.cost.base, save) && freePeople(C) >= CFG.buildings.settlement.people + 10) {
      const levels = towns.reduce((a, b) => a + cityLevel(b), 0), acre = isAce(B) ? num(B, 'cityLand') : BOT.cityLand, few = towns.length < 1 + Math.floor(C.tiles / acre);
      let s = -1;
      if (few && (levels >= (isAce(B) ? num(B, 'cityBig') : 5) * towns.length || waste)) s = botSettleSite(C, pid, BOT.look[S], false);
      if (s < 0 && !goal && towns.length < 2 * (1 + Math.floor(C.tiles / acre)) && C.people >= C.cap * (isAce(B) ? num(B, 'extraTown') : 0.85)) s = botSettleSite(C, pid, Math.max(30, BOT.look[S] * 2), true);
      if (s >= 0) cmd({ t: 'build', i: s, type: 'settlement' });
    }
    // (then, in peace, a wall along its border)
    if (BOT.wall.most[S] && !foes.size) botWalls(B, C, mine, save);
    // 5) grow: a push toward the best free deposit in reach (iron first), or just outward
    // (at war, its people are kept for the fight unless its cities are nearly full)
    const full = foes.size && B.fight != null && !isAce(B) ? Math.max(0.8, BOT.pushAt[S]) : isAce(B) ? num(B, foes.size ? 'warSettle' : 'spread') : BOT.pushAt[S];
    const next = grows(B) && !foes.size && C === rich ? GROW.fill.find(n => peakOf(pid) < n && n <= num(B, 'fillMax')) : 0;
    const filling = next && C.cap >= next * GROW.homes;
    if (!filling && freePeople(C) >= 20 && C.people >= C.cap * full && game.pushes.filter(p => liveCountry(p.country) === C && (p.calm || !isAce(B))).length < (isAce(B) ? Math.round(num(B, 'calm')) : 1)) {
      const t = botPushTarget(C, B);
      if (t) { B.stuck = 0; cmd({ t: 'push', x: t.x, y: t.y }); }
      else B.stuck = (B.stuck || 0) + 1;            // (no free land on its border: boxed in, see botWar)
    }
  }
  // the space game, each part in a file of its own: the first rocket (ai-launch.js), its colonies (ai-colony.js), helium-3 and
  // fusion (ai-helium.js), the worlds past the Moon (ai-mars.js), warships (ai-warship.js)
  if (BOT.moon.goes[S]) {
    const h = { cmd, can, afford, built, unlocked };
    botLaunch(B, mine, rich, foes, h);
    botColony(B, mine, rich, foes, h);
    botHelium(B, mine, rich, foes, h);
    botMars(B, mine, rich, foes, h);
    botWarship(B, mine, rich, foes, h);
  }
  // 6) what it has none of and can't walk to (skill 2+): a truck from a station, or a boat from a port, to the nearest
  // free deposit of it. Iron once wood and stone come in; stone, or wood, as soon as it's clear there is none near
  if (BOT.vehicles[S] && game.time - B.born > 75 && !B.trip && game.time - (B.voyageAt ?? -1e9) > 100 && !game.expeditions.some(e => e.player === pid && !e.done)) {
    const lacks = r => (rate(r) <= 0 || (grows(B) && r === 'stone' && rate(r) < Math.min(20, 0.5 * Math.max(rate('wood'), ironIn)))) && game.time - ((B.walk || {})[r] ?? -1e9) > 30;
    const r = lacks('stone') ? 'stone' : lacks('wood') ? 'wood' : lacks('iron') && rate('wood') >= 2 && rate('stone') >= 1 ? 'iron' : !BOT.moon.goes[S] && game.time - (B.needU ?? -1e9) < 60 && lacks('uranium') ? 'uranium' : null;   // (skill 4 and 5: botLaunch fetches uranium)
    if (r) botVoyage(B, homes, r);
  }
}

// Country C's best city waits for `lack` (see levelPower): build the power it takes, from what it has. A nuclear plant once it
// has uranium (mined here, or in a colony that ships it in) and a coast; until then, and for the smaller cities, charcoal as far
// as its wood goes, and burners for the last few MW. Returns the iron it is saving up for a nuclear plant (0: none).
function botPower(B, C, lack, { can, cmd, afford, built, unlocked }) {
  const S = B.skill - 1, P = C.pw, Q = CFG.power, N = CFG.buildings.nuclear, flow = r => (C.prod || {})[r] || 0;
  const sent = myCountries(B.pid).filter(o => o !== C && botLinked(o)).reduce((a, o) => a + ((o.prod || {}).uranium || 0), 0), uran = flow('uranium') + (botLinked(C) ? sent : 0);
  if (uran < (P.nukes + 1) * Q.nukeUranium) B.needU = game.time;   // (pushes and trips look for uranium: botWant, step 6)
  const he = heliumPower(B, C, lack);
  if (he !== null) return he;                      // (a fusion plant instead)
  let fund = 0;
  if (unlocked('nuclear') && lack.mw > 60 && !lack.fuel && uran > (P.nukes + 0.3) * Q.nukeUranium && flow('iron') > 0 && storeOf(C, 'iron') >= N.cost.base.iron) {
    if (!(B.coast && B.coast.c === C.id && can(B.coast.i, 'nuclear')) && !(B.coast && B.coast.c === C.id && game.time < B.coast.at)) B.coast = { c: C.id, i: S >= 3 ? launchCoast(C, B.pid, 'nuclear') : botCoast(C, B.pid, 'nuclear'), at: game.time + 30 };
    if (B.coast.i >= 0) {
      if (botHas(C, N.cost.base) || (botHas(C, { iron: N.cost.base.iron }) && sent > 0 && botLinked(C) && !C.orders)) { cmd({ t: 'build', i: B.coast.i, type: 'nuclear' }); return 0; }   // (short of uranium only: it orders it from its colony)
      fund = N.cost.base.iron;
    }
  }
  if (lack.early) return fund;
  // (the wood its fires burn, at most what its country calls for; the wood left for one more, and what one more would take)
  const B1 = CFG.buildings, full = P.charcoals * Q.charcoalWood + P.burners * Q.burnerWood, burns = Math.min(full, (P.need + P.cityMW) / B1.burner.gen * Q.burnerWood);
  const may = flow('wood') * BOT.woodGrow - burns, fire = Math.min(1, lack.mw / B1.burner.gen) * Q.burnerWood;
  if (lack.fuel === 'wood') return fund;            // (more fires won't help: more wood will)
  const big = unlocked('charcoal') && (lack.mw > 60 || P.burners >= 8);   // (past a handful of burners, a real plant)
  if (big && may >= Q.charcoalWood * Math.min(1, lack.mw / CFG.buildings.charcoal.gen)) {
    const cost = CFG.buildings.charcoal.cost.base;
    if (afford(C, cost, 20) && (!fund || lack.mw <= 600 || C.res.iron - cost.iron >= fund)) { const s = botSpot(C, B.pid, 'charcoal', Math.max(20, BOT.look[S])); if (s >= 0) cmd({ t: 'build', i: s, type: 'charcoal' }); }
  } else if (unlocked('burner') && !big && may >= fire && P.burners < 24 && afford(C, CFG.buildings.burner.cost.base, 20)) {
    const s = botSpot(C, B.pid, 'burner', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'burner' });
  } else if (unlocked('solar') && lack.mw <= 120 && (big || may < fire) && flow('iron') > 0 && afford(C, B1.solar.cost.base, 20)) {   // (no wood for it: panels, one a think)
    const s = botSpot(C, B.pid, 'solar', BOT.look[S]); if (s >= 0) cmd({ t: 'build', i: s, type: 'solar' });
  }
  return fund;
}

// could any tile of deposit d be country C's? (the deposit's box, kept here and not on the deposit, against the
// country's box, which always holds all its land)
const depBox = new WeakMap();
function botMeets(d, C) {
  let e = depBox.get(d);
  if (!e || e.n !== d.tiles.length) {
    e = { n: d.tiles.length, b: [Infinity, Infinity, -Infinity, -Infinity] };
    for (const t of d.tiles) { const x = t % W, y = (t / W) | 0; if (x < e.b[0]) e.b[0] = x; if (y < e.b[1]) e.b[1] = y; if (x > e.b[2]) e.b[2] = x; if (y > e.b[3]) e.b[3] = y; }
    depBox.set(d, e);
  }
  const b = C.box, q = e.b;
  return !b || !(q[2] < b[0] || q[0] > b[2] || q[3] < b[1] || q[1] > b[3]);
}

// what it can pay for. Until wood (or stone) comes in it keeps enough back for a woodcutter's cabin (or a miner's
// camp), or it could spend its last on everything else and never afford the one building that brings more in
const botLinked = C => game.links.some(L => countryAt(L.a) === C || countryAt(L.b) === C);   // (has it a supply line?)
const botHas = (C, cost, keep = 0) => { for (const r in cost) if ((C.res[r] || 0) - keep < cost[r]) return false; return true; };
function botAfford(C, cost, keep, S) {
  if (!botHas(C, cost, keep)) return false;
  const flow = r => ((C.prod || {})[r] || 0) > 0;
  const hold = { wood: cost === CFG.buildings.cabin.cost.base || flow('wood') ? 0 : CFG.buildings.cabin.cost.base.wood + CFG.buildings.camp.cost.base.wood,
                 stone: cost === CFG.buildings.camp.cost.base || flow('stone') || S < 1 ? 0 : CFG.buildings.camp.cost.base.stone + CFG.buildings.cabin.cost.base.stone };
  return Object.entries(cost).every(([r, n]) => (C.res[r] || 0) - keep - (hold[r] || 0) >= n);
}

// where to push next: the free deposit in reach it wants most for how far it is, else the most open free land on its border
function botPushTarget(C, B) {
  const rad = Math.sqrt(C.tiles / Math.PI), walk = B.walk || (B.walk = {}), want = {};
  let best = null, bs = Infinity;
  for (const d of deposits) {
    if (d.type === 'ice' || d.type === 'helium' || !d.tiles.length) continue;
    const dd = Math.hypot(d.cx - C.lx, d.cy - C.ly);
    if (dd > rad + (isAce(B) ? num(B, 'reach') : BOT.reach) || worldOf(d.tiles[0]) !== HOME) continue;
    const i = d.tiles.find(freeLand);              // (some of it may be someone's, or its own already)
    if (i === undefined) continue;
    const x = i % W, y = (i / W) | 0;
    if (!landPath(C, x, y)) continue;
    walk[d.type === 'forest' ? 'wood' : d.type] = game.time;   // (some it can walk to: no need for a truck yet)
    const s = Math.max(4, dd - rad * 0.7) / (want[d.type] ?? (want[d.type] = botWant(B, d.type)));
    if (s < bs) { bs = s; best = { x, y }; }
  }
  return launchPush(C, B) || best || botOpenLand(C, B);   // (first the way to the polar ice, for a rocket's fuel)
}
// free land on this country's border, the side with the most room (a few of its border tiles tried, by skill)
function botOpenLand(C, B) {
  const b = C.box || [C.lx - 10, C.ly - 10, C.lx + 10, C.ly + 10], L = [];
  for (let by = (b[1] - 1) >> 5; by <= (b[3] + 1) >> 5; by++) for (let bx = (b[0] - 1) >> 5; bx <= (b[2] + 1) >> 5; bx++) {
    const f = frontier.blk.get(by * BLK_W + bx);
    if (f) for (const i of f) if (freeLand(i) && DIRS4.some(([dx, dy]) => { const x = i % W + dx, y = ((i / W) | 0) + dy; return inb(x, y) && countryAt(idx(x, y)) === C; })) L.push(i);
  }
  if (!L.length) return null;
  L.sort((p, q) => p - q);                         // (a fixed order for the dice: the sets hold them in any order)
  let best = null, bs = -1;
  for (let k = Math.min(L.length, 4 + B.skill * 3); k > 0; k--) {
    const i = L[(simRand() * L.length) | 0], x = i % W, y = (i / W) | 0;
    let room = 0, to = i, far = 0;
    for (let a = 0; a < 8; a++) for (const r of [4, 9, 15]) {
      const px = Math.round(x + Math.cos(a * Math.PI / 4) * r), py = Math.round(y + Math.sin(a * Math.PI / 4) * r);
      if (!inb(px, py) || !freeLand(idx(px, py))) break;
      room++;
      const d = Math.hypot(px - C.lx, py - C.ly);
      if (r < 15 && d > far) { far = d; to = idx(px, py); }
    }
    if (room > bs) { bs = room; best = { x: to % W, y: (to / W) | 0 }; }
  }
  return best;
}
// how much it wants more of a deposit type right now: what it has least coming in of, and iron above all for a
// skilled player (once wood and stone come in at all)
function botWant(B, type) {
  const S = B.skill - 1, mine = myCountries(B.pid);
  const rate = r => mine.reduce((a, C) => a + ((C.prod || {})[r] || 0), 0);
  const r = type === 'forest' ? 'wood' : type;
  if (r === 'uranium' && game.time - (B.needU ?? -1e9) < 60) return rate(r) < 0.1 ? 4 : 1.5;   // (its best city waits for power: a nuclear plant's fuel)
  if (!['wood', 'stone', 'iron'].includes(r)) return 0.3;
  const have = rate(r), basics = rate('wood') > 0 && rate('stone') > 0;
  if (grows(B) && basics && have > 0) { const n = q => rate(q) / num(B, q === 'iron' && peakOf(B.pid) >= GROW.big ? 'lateIron' : 'need' + q[0].toUpperCase() + q.slice(1)); return clamp(4 * Math.max(0.5, Math.min(n('wood'), n('stone'), n('iron') || 99)) / Math.max(0.5, n(r)), 0.5, 4); }
  let w = have <= 0 ? 3 : have < 2 ? 1.5 : 0.6;
  if (r === 'iron') w = basics ? BOT.ironWant[S] : Math.min(2, BOT.ironWant[S]);
  else if (have <= 0) w = S >= 1 ? 5 : 3.5;       // no stone (or wood) at all: nothing gets built without it
  else if (r === 'stone' && have < rate('wood') * 0.6) w = Math.max(w, 3.5);   // short of stone while wood piles up: homes cost both
  return w;
}
// is the straight way from this country's centre to (x, y) over its own or free land? (a push can't cross the sea, and
// one into free land stops at anyone's border)
function landPath(C, x, y) {
  const n = Math.ceil(Math.hypot(x - C.lx, y - C.ly) / 2);
  for (let k = 1; k <= n; k++) {
    const px = Math.floor(C.lx + (x - C.lx) * k / n), py = Math.floor(C.ly + (y - C.ly) * k / n);
    if (!inb(px, py)) return false;
    const i = idx(px, py);
    if (!isLand(i) || (owner[i] && owner[i] !== C.player + 1)) return false;
  }
  return true;
}
// someone else's land within r tiles of (x, y)? A push's front is wide (its band: see stepPush), and pushing into
// another player's land or a city's reach is an attack: war. (16 directions at four distances)
const pushBand = n => 4 + Math.sqrt(Math.max(0, n)) * 1.3 + 6;
function foreignNear(C, x, y, r, foes) {          // (foes: players whose land doesn't count)
  for (const f of [0.25, 0.5, 0.75, 1]) for (let a = 0; a < 16; a++) {
    const px = Math.round(x + Math.cos(a * Math.PI / 8) * r * f), py = Math.round(y + Math.sin(a * Math.PI / 8) * r * f);
    if (!inb(px, py)) continue;
    const i = idx(px, py);
    if (owner[i] && owner[i] !== C.player + 1 && !(foes && foes.has(owner[i] - 1))) return true;
  }
  return false;
}
// the best tile for a new settlement among `look` random tiles of its land that no city reaches yet
// (any: it needs homes, so any tile a city may go on will do, land no city reaches and the frontier first)
function botSettleSite(C, pid, look, any) {
  const [x0, y0, x1, y1] = C.box || [Math.floor(C.lx) - 10, Math.floor(C.ly) - 10, Math.floor(C.lx) + 10, Math.floor(C.ly) + 10];
  let best = -1, bg = any ? -1 : 40;
  for (let k = 0; k < look; k++) {
    const x = x0 + ((simRand() * (x1 - x0 + 1)) | 0), y = y0 + ((simRand() * (y1 - y0 + 1)) | 0);
    if (!inb(x, y)) continue;
    const i = idx(x, y);
    if (countryAt(i) !== C || (!any && isServed(i)) || building[i] || depositOf[i] >= 0 || botCrowded(i)) continue;   // (crowded: canBuild says no)
    const g = settlementGain(i).gain + (any ? Math.hypot(x - C.lx, y - C.ly) * 0.5 : 0);
    if (g > bg && asPlayer(pid, () => !canBuild(i, 'settlement'))) { bg = g; best = i; }
  }
  return best;
}
// a free tile for a building, near the country's centre
function botSpot(C, pid, type, look) {
  const r = Math.sqrt(C.tiles / Math.PI) * 0.7;
  for (let k = 0; k < look; k++) {
    const a = simRand() * Math.PI * 2, d = simRand() * r;
    const x = Math.floor(C.lx + Math.cos(a) * d), y = Math.floor(C.ly + Math.sin(a) * d);
    if (!inb(x, y)) continue;
    const i = idx(x, y);
    if (countryAt(i) === C && !building[i] && depositOf[i] < 0 && asPlayer(pid, () => !canBuild(i, type))) return i;
  }
  return -1;
}
// a free tile for a weapon: on the side of the country that faces its foe (face: [x, y]), or else its nearest rival
// (another player)
// where an Expert puts a weapon: beside its best city, or as near the front as it likes
function tasteSpot(B, C, type, face) {
  const flak = type === 'airdef', look = BOT.look[B.skill - 1];
  if (simRand() < num(B, flak ? 'flakGuard' : 'guard')) {
    const T = botBuilt(C, 'settlement').reduce((a, b) => (!a || (b.pop || 0) > (a.pop || 0) ? b : a), null);
    if (T) for (let k = 0; k < look; k++) {
      const x = T.i % W + Math.floor((simRand() - 0.5) * 20), y = ((T.i / W) | 0) + Math.floor((simRand() - 0.5) * 20);
      if (inb(x, y) && countryAt(idx(x, y)) === C && !building[idx(x, y)] && depositOf[idx(x, y)] < 0 && asPlayer(B.pid, () => !canBuild(idx(x, y), type))) return idx(x, y);
    }
  }
  return botEdgeSpot(C, B.pid, type, look, face, num(B, flak ? 'flakFront' : 'front'));
}
function botEdgeSpot(C, pid, type, look, face, front = 0.55) {
  let fx = 0, fy = 0, fd = Infinity;
  if (face) { fx = face[0]; fy = face[1]; fd = Math.max(1, Math.hypot(fx - C.lx, fy - C.ly)); }
  else {
    for (const o of game.countries) if (o.alive && o.tiles && o.player !== pid && onOneWorld(o, C)) { const d = Math.hypot(o.lx - C.lx, o.ly - C.ly); if (d < fd) { fd = d; fx = o.lx; fy = o.ly; } }
  }
  if (fd === Infinity) return botSpot(C, pid, type, look);
  const r = Math.sqrt(C.tiles / Math.PI), ux = (fx - C.lx) / fd, uy = (fy - C.ly) / fd;
  for (let k = 0; k < look; k++) {
    const d = r * Math.max(0, front - 0.25 + simRand() * 0.5), s = (simRand() - 0.5) * r * 0.8;
    const x = Math.floor(C.lx + ux * d - uy * s), y = Math.floor(C.ly + uy * d + ux * s);
    if (!inb(x, y)) continue;
    const i = idx(x, y);
    if (countryAt(i) === C && !building[i] && depositOf[i] < 0 && asPlayer(pid, () => !canBuild(i, type))) return i;
  }
  return botSpot(C, pid, type, look);
}

// ---------- walls ----------
// A wall along its border, in peace only (so a gap broken in a war stays open until it ends): against its strongest neighbour
// first, and for an Expert then the next, as long as there is stone to spare. An AI player that has warned it of a war comes
// before all others. Only round its biggest country.
function botWalls(B, C, mine, save) {
  const Q = BOT.wall, S = B.skill - 1, price = CFG.wall.stone, keep = (isAce(B) ? num(B, 'wallKeep') : Q.keep) + save;
  if (game.time < (B.wallNext || 0) || !C.box || C.res.stone < keep + price || !isUnlocked('wall', B.pid) || mine.some(o => o.tiles > C.tiles)) return;
  B.wallNext = game.time + Q.look;
  const seen = B.walls || (B.walls = {});          // neighbour -> when it last saw to that border
  const near = [...botNeighbours([C], B.pid).keys()].map(k => ({ k, s: strengthOf('p' + k) })).sort((a, b) => b.s - a.s || a.k - b.k);
  const soon = game.bots.find(q => q.warn && q.warn.k === B.pid && near.some(o => o.k === q.pid) && (seen[q.pid] ?? -1e9) < q.warn.at);
  const ace = isAce(B), my = strengthOf('p' + B.pid), again = ace ? num(B, 'wallAgain') : Q.again[S];
  if (ace && game.time - (B.ringAt ?? -1e9) >= again && simRand() < num(B, 'ring')) {
    B.ringAt = game.time;
    const L = cityRing(C, Math.round(num(B, 'ringGap')));
    if (L && L.length && L.length * price + keep <= C.res.stone) {
      const cost = { stone: L.length * price };
      C.res.stone -= cost.stone; noteSpend(C, cost);
      for (const i of L) wallPut(i);
      B.rings = (B.rings || 0) + 1;
      return;
    }
  }
  if (ace && num(B, 'wallFoes') < 0.5) return;
  const next = soon ? { k: soon.pid } : near.slice(0, ace ? Math.round(num(B, 'wallFoes')) : Q.foes[S]).find(q => game.time - (seen[q.k] ?? -1e9) >= again && (!ace || q.s >= my * num(B, 'wallFear')));
  if (!next) return;
  // (an Expert shuts the way round over free land too, where that isn't too long a wall)
  const deep = ace ? Math.round(num(B, 'wallDeep')) : Q.deep, round = ace ? Math.round(num(B, 'wallRound')) : Q.round[S], most = ace ? Math.round(num(B, 'wallMost')) : Q.most[S];
  let tiles = borderWall(C, next.k, most, round, deep) || (round > deep ? borderWall(C, next.k, most, deep, deep) : null);
  if (ace && tiles && tiles.length) for (let k = 1; k < Math.round(num(B, 'wallThick')); k++) tiles = thicker(C, tiles);
  if (tiles && tiles.length * price + keep > C.res.stone) return;   // (it waits for the stone)
  seen[next.k] = game.time;
  if (!tiles || !tiles.length) return;             // (too long, or shut already)
  const cost = { stone: tiles.length * price };
  C.res.stone -= cost.stone;
  noteSpend(C, cost);
  for (const i of tiles) wallPut(i);
  aiNote(`${playerName(B.pid)} built a wall of ${tiles.length} tiles against ${playerName(next.k)}`, tileCenter(tiles[tiles.length >> 1]));
}
// The fewest tiles of country C's land that, with a wall on them, shut player k out of all that lies more than BOT.wall.deep
// tiles inside the border: water shuts it out for nothing, and so do the walls that stand. It comes at C from its own land and
// over free land near it. No wall stands in a city's zone (walls.js): a city right on the border is left outside, and the wall
// runs behind it, for its people don't hold for long. [] : k is shut out already;
// null: they don't touch, or it takes more than `most`.
// (The most troops that could walk in side by side, one a tile, is also the fewest tiles that stop them all: so it sends
// them in one after another until no more fit. The wall is where the ones that still try get stuck.)
let wallMark = null, wallRound = 0;                // tile -> round * 64 + how deep (scratch, worth nothing between calls)
// one more wall, close behind these tiles (deeper in: wallMark still holds how deep, from borderWall)
function thicker(C, L) {
  const has = new Set(L), more = [], docks = game.buildings.filter(b => b.type === 'dock');
  asPlayer(C.player, () => { for (const i of L) for (const [dx, dy] of DIRS4) {
    const j = i + dx + dy * W;
    if (!has.has(j) && wallMark[j] > wallMark[i] && countryAt(j) === C && !wallAt[j] && !wallBlock(j, docks)) { has.add(j); more.push(j); }
  } });
  return L.concat(more);
}
// a closed ring round its best city, `gap` tiles outside its zone or a little more: null where a building or another's land is in the way
function cityRing(C, gap) {
  const T = botBuilt(C, 'settlement').reduce((a, b) => (!a || (b.pop || 0) > (a.pop || 0) || ((b.pop || 0) === (a.pop || 0) && b.i < a.i) ? b : a), null);
  if (!T) return null;
  const cx = T.i % W, cy = (T.i / W) | 0, docks = game.buildings.filter(b => b.type === 'dock');
  return asPlayer(C.player, () => {
    for (let g = gap; g < gap + 6; g++) {
      const R = zoneOf(T) + 0.5 + g, m = Math.ceil(R) + 1, inn = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= R * R, L = [];
      let ok = true;
      for (let y = cy - m; ok && y <= cy + m; y++) for (let x = cx - m; x <= cx + m; x++) {
        if (inn(x, y) || !DIRS4.some(([dx, dy]) => inn(x + dx, y + dy)) || !inb(x, y)) continue;
        const i = idx(x, y);
        if (!isLand(i) || (wallAt[i] && countryAt(i) === C)) continue;
        if (countryAt(i) !== C || wallBlock(i, docks)) { ok = false; break; }
        L.push(i);
      }
      if (ok) return L;
    }
    return null;
  });
}
function borderWall(C, k, most, round = BOT.wall.deep, deep = BOT.wall.deep) {
  const pad = 16, w = countryWorld(C), step = DIRS4.map(([dx, dy]) => dx + dy * W);
  const x0 = Math.max(1, C.box[0] - pad), y0 = Math.max(1, C.box[1] - pad), x1 = Math.min(W - 2, C.box[2] + pad), y1 = Math.min(((N / W) | 0) - 2, C.box[3] + pad);
  const on = i => { const x = i % W, y = (i / W) | 0; return x >= x0 && x <= x1 && y >= y0 && y <= y1 && isLand(i) && worldOf(i) === w; };
  if (!wallMark) wallMark = new Int32Array(N);
  if (wallRound > 3e7) { wallMark.fill(0); wallRound = 0; }
  const out = ++wallRound * 64, mine = ++wallRound * 64;   // (outside tiles, and its own)
  // where k's troops can come from: the edge of its land, and free land up to `round` tiles from it
  const side = [];
  for (let y = y0; y <= y1; y++) for (let i = y * W + x0, e = y * W + x1; i <= e; i++)
    if (owner[i] === k + 1 && (owner[i - 1] !== k + 1 || owner[i + 1] !== k + 1 || owner[i - W] !== k + 1 || owner[i + W] !== k + 1) && on(i)) { wallMark[i] = out; side.push(i); }
  for (let h = 0; h < side.length; h++) {
    const d = wallMark[side[h]] - out;
    if (d < round) for (const e of step) { const j = side[h] + e; if (wallMark[j] < out && !owner[j] && on(j)) { wallMark[j] = out + d + 1; side.push(j); } }
  }
  // C's land from there inwards, a little deeper than the wall may stand (how deep is counted as if no wall stood yet)
  const cities = botBuilt(C, 'settlement').map(b => [b.i % W, (b.i / W) | 0, (zoneOf(b) + 0.5) ** 2]), L = [], at = new Map(), held = [];   // (held: in a city's zone)
  const open = j => wallMark[j] < mine && countryAt(j) === C && on(j), zone = j => cities.some(([x, y, r]) => (j % W - x) ** 2 + (((j / W) | 0) - y) ** 2 <= r);
  const take = (j, d) => { wallMark[j] = mine + Math.min(d, 62); at.set(j, L.length); held.push(zone(j)); L.push(j); };
  for (const i of side) for (const e of step) if (open(i + e)) take(i + e, 1);
  if (!L.length) return side.length ? [] : null;
  for (let h = 0; h < L.length; h++) { const d = wallMark[L[h]] - mine; if (d <= deep || held[h]) for (const e of step) if (open(L[h] + e)) take(L[h] + e, d + 1); }
  // each tile is a door from its `in` (a) to its `out` (a + n), one man wide; shut where a wall stands; no wall can stand
  // where a building does
  const n = L.length, from = 2 * n, goal = from + 1, to = [], room = [], next = [], head = new Int32Array(2 * n + 2).fill(-1), MANY = 1e6;
  const way = (a, b, c) => { to.push(b, a); room.push(c, 0); next.push(head[a], head[b]); head[a] = to.length - 2; head[b] = to.length - 1; };
  const docks = game.buildings.filter(b => b.type === 'dock');
  asPlayer(C.player, () => L.forEach((i, a) => {
    const d = wallMark[i] - mine;
    if (!wallAt[i]) way(a, a + n, held[a] || wallBlock(i, docks) ? MANY : 1);
    if (d === 1) way(from, a, MANY);
    if (d > deep && !held[a]) way(a + n, goal, MANY);
    else for (const e of step) { const b = at.get(i + e); if (b !== undefined) way(a + n, b, MANY); }
  }));
  // round after round: how many steps in each place is, then men along the shortest ways until those are full
  const far = new Int32Array(2 * n + 2), Q = new Int32Array(2 * n + 2), now = new Int32Array(2 * n + 2);
  const reach = () => {
    far.fill(-1); far[from] = 0; Q[0] = from;
    for (let h = 0, m = 1; h < m; h++) for (let e = head[Q[h]]; e >= 0; e = next[e]) if (room[e] > 0 && far[to[e]] < 0) { far[to[e]] = far[Q[h]] + 1; Q[m++] = to[e]; }
    return far[goal] >= 0;
  };
  for (let sent = 0; reach();) {
    now.set(head);
    for (let v = from, path = []; ;) {
      if (v === goal) {
        if (sent++ >= most) return null;
        for (const e of path) { room[e]--; room[e ^ 1]++; }
        v = from; path = [];
      }
      let e = now[v];
      while (e >= 0 && !(room[e] > 0 && far[to[e]] === far[v] + 1)) e = next[e];
      now[v] = e;
      if (e >= 0) { path.push(e); v = to[e]; }
      else if (v === from) break;
      else { v = to[path.pop() ^ 1]; now[v] = next[now[v]]; }   // (a dead end: one step back)
    }
  }
  return L.filter((i, a) => !wallAt[i] && far[a] >= 0 && far[a + n] < 0);
}

// ---------- war and peace ----------
// How keen AI players are on war is the world's setting (game.botMood, the host's to change in the AI players card):
//  peaceful: they never start a war, take any truce offered and ask for one when attacked; only their weapons fire back
//  easy: they fight back when attacked, and start a war when it looks worth it: boxed in, or a neighbour well weaker
//    than them holds something they lack, or is so weak that its land is there for the taking
//  hard: the same against neighbours closer to their own strength, and they push harder and make peace later
// They ask for a truce when a war isn't worth it: they're losing, the foe is far stronger, they have two wars at once,
// or they got nothing out of it for two minutes. While they're winning they mostly turn truces down.
// Skill decides too: a Novice never pushes into anyone, a Learner only fights back, a Player and up may start a war,
// and the more skilled look for one more often. A Player and up pushes in at the best spot of the border (botFront), and a
// Veteran and up fires its missiles (botSiege), and walls off its borders in peace (botWalls). An Expert has a war plan of its own: see ACE.
// Before a war it warns its target (WAR.warnSec ahead), so you can offer a truce or get ready, and it leaves alone a
// player who started less than WAR.newSec ago (a person: WAR.personSec, ten minutes), or one it made peace with less than WAR.peaceSec ago.
// Its truce answers weigh its own losses in the war against how strong each side is (botWar, step 1).
// Toward people, the world's 'AI aggression' setting changes all of this (AGGRO below); between AI players it doesn't.
const MOODS = { peaceful: 'Peaceful', easy: 'Easy', hard: 'Hard' };
const MOOD_TXT = { peaceful: 'they never start a war, and only their weapons fire back',
  easy: 'they fight back, and attack weaker neighbours when it looks worth it', hard: 'they attack sooner, push harder and make peace later' };
const WAR = { warnSec: 60, newSec: 240, personSec: 600, peaceSec: 300, settleSec: 300, boxedThinks: 6, near: 12, reach: 70,
  send: [0, 40, 50, 60, 70],                        // send-% on a push at a foe, by skill (hard: 10 more)
  weakRatio: { easy: 4, hard: 2.5 },                // how much stronger than a neighbour it must be to take its land for its own sake
  gainRatio: { easy: 2, hard: 1.4 },                // and to take a deposit it lacks from it
  keen: [0, 0, 0.5, 1, 1.5],                        // how often it looks for a war, by skill (a share of the chance a think below)
  chance: { easy: 0.06, hard: 0.15 }, boxedRatio: { easy: 1, hard: 0.6 },
  wallWait: 240,                                    // after a foe's wall turned its troops back, it leaves that foe alone this long
  idle: 120 };                                      // a war that took nothing new for this long isn't worth going on with
// How they treat people (players below BOT_FIRST) in war: the world's setting 'aiaggro' (world-settings.js), 3 = Normal,
// today's game (every number 1, 0 or as WAR has it, so it changes nothing). Fights between AI players stay as they are.
//  never: they start no war with a person (they still fight back when attacked)
//  chance: times the chance a think that it looks for a war;  ratio: times how much stronger than a person it must be
//  grace: seconds from a person's start before they may be attacked (WAR.personSec);  peace: after a truce (WAR.peaceSec)
//  skill: the lowest skill (0 Novice) that may start a war with a person and push at one, with at least `keen` of the chance
//  send: more send-% on a push at a person;  truce: their answer to a person's truce offer: 'any' (always yes), 'normal',
//  'hard' (as the Hard mood answers), 'losing' (only when the war goes badly for them)
const AGGRO = {
  1: { never: 1, chance: 0, ratio: 1, grace: 600, peace: 300, skill: 2, keen: 0, send: 0, truce: 'any' },
  2: { chance: 0.35, ratio: 1.6, grace: 1200, peace: 600, skill: 2, keen: 0, send: -10, truce: 'any' },
  3: { chance: 1, ratio: 1, grace: 600, peace: 300, skill: 2, keen: 0, send: 0, truce: 'normal' },
  4: { chance: 2.5, ratio: 0.7, grace: 360, peace: 180, skill: 0, keen: 0.5, send: 10, truce: 'hard' },
  5: { chance: 5, ratio: 0.5, grace: 180, peace: 90, skill: 0, keen: 1, send: 20, truce: 'losing' },
};
// An Expert's war plan (botWar, botOpening, botPrize, botBarrage). It looks for a war at every think, and weighs the army it can
// send against the people left in the other's cities:
//  away: a neighbour with this share of its people out attacking someone else is open to attack; army: the smallest attack that counts
//  open, weak: it goes for one that is open, or just weak, with this many times the people left there
//  fear: it asks an AI neighbour with this many times its own strength, or more, for a truce
//  warn: seconds of warning before it goes for an open AI player (a person always gets WAR.warnSec, and then it waits up to
//  `wait` for their army to be away again)
//  send: the most of its free people it sends, in %; spare: how many times the people it takes to storm a city it sends;
//  wedge: a big attack spreads wide and runs dry on open land, so first it drives a narrow way to the city, with pushes of this share
//  of its free people, until the city's zone is at most `near` tiles off; pushes: at most this many of its attacks at once
//  soften: how long it holds its troops back while its missiles wear a city down;  silos: as many as it builds with iron to spare
//  (it keeps a truce with a person for good, but one with another AI player only until a war looks worth it: WAR.peaceSec at least)
//  fronts: at war with this many already, it lets even an opening go by
const ACE = { away: 0.3, army: 80, open: 1.2, weak: 3, fear: 0.8, warn: 3, wait: 60, send: 80, spare: 1.4, wedge: 0.12, near: 8, pushes: 3, soften: 20, silos: 8, fronts: 2 };
const isAce = B => B.skill >= 5;
// An Expert's decision to attack an AI neighbour is a chance, at every think, from a small neural net: MIND.in are the numbers it
// looks at (each from -1 to 1, see mindSees), `direct` how much each counts by itself, `hidden` small groups of them it weighs
// together, `out` how much each group counts. The weights come from evolution: many simulated games in which the ones that lived grew.
// (Only plain sums and divisions, so every screen of a shared world gets the very same number.)
const MIND = { in: ['always', 'edge', 'size', 'open', 'busy', 'fronts', 'walled', 'boxed', 'needs', 'truce', 'neighbours', 'strongest', 'around', 'full'],
  direct: [-0.1, 0.8, 0.2, 0.7, 0.1, -0.5, -0.2, 0.2, 0.15, 0, 0, 0, 0, 0],
  hidden: [], out: [] };
const NUMS = { fear: 0.8, peace: 300, idle: 120, send: 80, spare: 1.4, dare: 0.5, full: 0.45, free: 45, calm: 3, pushes: 3, wedge: 0.12,
  // its tastes: how many mortars, silos and air defenses a big country of its has, how many more in a war, the iron it keeps from them;
  // how near the front it puts guns and air defenses (0: the middle of its land, 1: the border), and how often beside its best city instead;
  // how long missiles wear a city down first; the people it wants before it saves up for the nuclear plant's sake, and before it sets out for space;
  // land for each city, the average level of its cities before the next, how full before it raises a city or sends people out, the stone walls leave it
  mortars: 4, silos: 4, flak: 4, warGuns: 2, thrift: 1, front: 0.55, flakFront: 0.55, guard: 0, flakGuard: 0, soften: 20, arm: 1, space: 1200,
  cityLand: 2000, cityBig: 5, raise: 0.4, spread: 0.4, wallKeep: 1000,
  // its walls: against how many neighbours (0: none), only those with this share of its own strength, how often it looks again, the longest,
  // how deep in its land they may run, how far round over free land they reach, how many walls thick,
  // and how often it rings its best city instead, with how much room round that
  wallFoes: 8, wallFear: 0, wallAgain: 120, wallMost: 150, wallDeep: 12, wallRound: 40, wallThick: 1, ring: 0, ringGap: 3,
  // seeing a war through (against AI players only): no peace with a foe weaker than this share of itself just because it is slow going; it keeps
  // to a foe that weak when a second war starts; a second foe at least that strong it asks for peace; the seconds of warning it gives;
  // a neighbour's offer of peace it takes only from one of that share of its own strength; how full before it settles free land, and raises cities, in a war
  finish: 0, loyal: 0, drop: 0.5, warnAI: 60, pact: 0, warSettle: 0.4, raiseWar: 0.15,
  // its growth: up to how many people it lets its cities fill to the next unlock before it settles on, the people it wants before it buys weapons
  // in peace and before it goes for uranium, how much of each it wants, how far it goes for a deposit, how full before a new town that isn't
  // called for, the burners for its rigs, and the wood and stone it leaves when it raises a city
  fillMax: 1600, armFrom: 100, seekU: 700, needWood: 1.2, needStone: 1.15, needIron: 0.7, lateIron: 1.4, reach: 60, extraTown: 0.85, burners: 16, purse: 20 };
// What an Expert goes by instead: the numbers and the net a night of evolution ended on (thousands of games of 20 Experts, each with its own small
// changes; what won more places by people and land was kept). The easier levels keep the numbers above.
const LEARNED = {
  nums: { fear: 0.201, peace: 0, idle: 10, send: 85.4, spare: 4, dare: 0.441, full: 0.344, free: 3, calm: 8.6, pushes: 7.58, wedge: 0.488,
    mortars: 6.66, silos: 1.64, flak: 8.7, warGuns: 5.39, thrift: 0.405, front: 1, flakFront: 0.518, guard: 0, flakGuard: 0.67, soften: 0, arm: 1,
    space: 17516, cityLand: 220, cityBig: 1, raise: 0.168, spread: 0.348, wallKeep: 249, wallFoes: 12.4, wallFear: 0.181, wallAgain: 94.3,
    wallMost: 338, wallDeep: 12.7, wallRound: 42.1, wallThick: 1, ring: 0.473, ringGap: 3.25, finish: 0.02, loyal: 0, drop: 1.16, warnAI: 3, pact: 0,
    warSettle: 0.447, raiseWar: 0.174, fillMax: 1167, armFrom: 327, seekU: 796, needWood: 1.32, needStone: 1.44, needIron: 0.612, lateIron: 1.03,
    reach: 69.2, extraTown: 0.756, burners: 5.64, purse: 0 },
  direct: [-0.096, 0.841, 0.132, 0.93, 0.534, 0.133, -0.379, 0.661, 0.262, 0.676, -0.076, 0.119, -0.548, 0.001],
  hidden: [[-0.519, -0.606, -0.754, -0.447, -0.072, 0.432, -1.16, -0.147, -0.428, 1.02, 0.685, 0.149, 0.141, -0.069],
    [0.889, 0.136, 0.795, 0.572, 0.906, -0.538, 1.11, 0.537, -0.835, 0.774, 0.413, -0.557, 0.35, -0.276]],
  out: [-0.232, -0.023] };
const mindOf = B => (isAce(B) ? LEARNED : MIND), num = (B, k) => (isAce(B) ? LEARNED.nums[k] : NUMS[k]);
const share = (a, b) => a + b > 0 ? 2 * a / (a + b) - 1 : 0;   // (-1: all of it b's, 0: as much each, 1: all of it a's)
function mindChance(B, x) {
  const M = mindOf(B), dot = w => { let v = 0; for (let k = 0; k < x.length; k++) v += w[k] * x[k]; return v; };
  let v = dot(M.direct);
  M.hidden.forEach((w, h) => { const q = dot(w); v += M.out[h] * q / (1 + Math.abs(q)); });
  return clamp(v, 0, 1);
}
// the iron country C can spend on war: what is over once its next city upgrade is paid for
const ironForWar = (B, C) => (C.res.iron || 0) - (B.keepIron || 0) * (isAce(B) ? num(B, 'thrift') : 1);
const botMood = () => MOODS[game.botMood] ? game.botMood : 'easy';
function setBotMood(m) {
  if (!MOODS[m] || botMood() === m) return;
  game.botMood = m;
  if (m === 'peaceful') for (const B of game.bots || []) B.warn = null;
}
const behindWall = (B, k) => !!(B.walled && game.time - (B.walled[k] ?? -1e9) < WAR.wallWait);
const botLandOf = k => myCountries(k).reduce((a, C) => a + C.tiles, 0);

// once a think: returns the set of players it's at war with
function botWar(B, mine) {
  const pid = B.pid, S = B.skill - 1, me = 'p' + pid, mood = botMood(), T = CFG.truce, A = aiRule('aggro'), ace = isAce(B);
  const person = k => k < BOT_FIRST;
  const myLand = mine.reduce((a, C) => a + C.tiles, 0);
  const wars = B.wars || (B.wars = {}), peace = B.peace || (B.peace = {});
  // the wars it's in: whoever started them (an attack on it is war at once: see stepPush)
  for (const key in game.pwar) {
    if (!game.pwar[key]) continue;
    const [a, b] = key.split('|');
    if (a !== me && b !== me) continue;
    const k = +(a === me ? b : a).slice(1);
    if (!wars[k]) wars[k] = { since: game.time, t0: myLand, e0: botLandOf(k) };
  }
  for (const k in wars) if (!game.pwar[tkey(me, 'p' + k)] || !sideAlive('p' + k)) { delete wars[k]; peace[k] = game.time; if (B.walls) delete B.walls[k]; if (B.fight === +k) B.fight = null; }
  const foes = new Set(Object.keys(wars).map(Number));
  const score = k => { const w = wars[k]; return { lost: Math.max(0, w.t0 - myLand), took: Math.max(0, w.e0 - botLandOf(k)) }; };
  for (const k of foes) { const w = wars[k], took = score(k).took; if (took > (w.best || 0) + 5) { w.best = took; w.bestAt = game.time; } }
  const idle = k => game.time - Math.max(wars[k].since, wars[k].bestAt || 0) > (ace && !person(k) ? num(B, 'idle') : WAR.idle);
  const hard = k => score(k).lost >= Math.max(T.hardMin, 0.05 * wars[k].t0);
  const ratio = k => strengthOf('p' + k) / Math.max(1, strengthOf(me));   // (theirs over its own)

  const send = Math.min(85, WAR.send[S] + (mood === 'hard' ? 10 : 0));
  // (at a person: as aggressive as the world's setting says; a Novice that may attack sends 40% at least)
  const strike = (k, not) => S >= 2 ? botFront(mine, k, sendAt(k)) : botStrike(mine, k, sendAt(k), not);   // (where to push at foe k)
  const sendAt = k => person(k) ? Math.max(5, Math.min(85, Math.max(send, S < 2 && S >= A.skill ? 40 : 0) + A.send)) : send;
  // (against AI players: slow going is no reason to stop while it is far the stronger, for five times as long)
  const slow = k => idle(k) && !(ace && !person(k) && ratio(k) < num(B, 'finish') && game.time - Math.max(wars[k].since, wars[k].bestAt || 0) < 5 * num(B, 'idle'));
  if (!foes.size) B.homes = null; else if (!B.homes) { B.homes = {}; for (const C of mine) B.homes[C.id] = C.cap; }
  // 1) truce offers to it: its answer
  for (const o of game.offers.filter(q => q.to === pid)) {
    const k = o.from, r = ratio(k);
    let yes = true;
    const ans = person(k) ? A.truce : 'normal';
    if (ans === 'losing') yes = mood === 'peaceful' || (wars[k] ? hard(k) || r >= T.fear || idle(k) : r >= T.fear);
    else if (ans !== 'any' && mood !== 'peaceful') {
      const mood = ans === 'hard' ? 'hard' : botMood();
      if (!wars[k]) yes = !(B.warn && B.warn.k === k && mood === 'hard' && r < T.fear) && !(mood === 'hard' && r <= 1 / T.crush);
      else {
        const s = score(k), age = game.time - wars[k].since;
        // (an Expert that started a war sees it through, with a person too: until it hurts, or brings nothing more. While it only
        // warns of one, a truce still stops it)
        if (ace && wars[k].ours) yes = hard(k) || slow(k);
        else if (hard(k) || r >= T.fear || slow(k)) yes = true;
        // it's winning: easy, it settles once it has taken a good bite (or after 5 minutes); hard, after 10 minutes
        else if (r <= 1 / T.winRatio && s.took > s.lost + 3) yes = mood === 'easy' ? s.took >= 0.4 * wars[k].e0 || age > 300 : age > 600;
        else if (mood === 'hard' && wars[k].ours && game.time - wars[k].since < 90) yes = false;   // it only just started this
      }
    }
    if (ace && !person(k) && !wars[k] && r < num(B, 'pact')) yes = false;
    if (yes && B.warn && B.warn.k === k) B.warn = null;
    botCmd(pid, { t: 'truceAns', from: k, yes });
  }
  // 2) at war: it asks for a truce once the war hurts, or the foe is much stronger (peaceful: at once). A war it
  // started it gives a minute at least, and only losing land ends it early (land it loses counts whoever takes it)
  for (const k of foes) {
    if (k < BOT_FIRST) continue;                   // (never a person: the owner found it pestering. A person offers, and it answers)
    if ((game.truceCool[me + '>p' + k] || 0) > game.time || game.offers.some(o => o.from === pid && o.to === k)) continue;
    const w = wars[k], ours = w.ours && mood !== 'peaceful';
    if (ours && game.time - w.since < 60) continue;
    if (mood === 'peaceful' || (ours ? score(k).lost >= Math.max(30, 0.1 * w.t0) : hard(k) || ratio(k) >= T.winRatio) || slow(k) || (foes.size > 1 && k !== B.fight && ratio(k) >= (ace ? num(B, 'drop') : 0.5))) botCmd(pid, { t: 'truce', to: 'p' + k });
  }
  // (an Expert makes peace with the AI neighbours as strong as itself before they come for it, and keeps it WAR.peaceSec at least)
  if (ace && mood !== 'peaceful') for (const k of botNeighbours(mine, pid).keys()) {
    if (person(k)) continue;                       // (never a person)
    if (inTruce(me, 'p' + k)) { peace[k] = peace[k] ?? game.time; continue; }
    if (wars[k] || (B.warn && B.warn.k === k) || ratio(k) < num(B, 'fear') || (game.truceCool[me + '>p' + k] || 0) > game.time || game.offers.some(o => o.from === pid && o.to === k)) continue;
    delete peace[k];
    botCmd(pid, { t: 'truce', to: 'p' + k });
  }
  // 3) a war it warned of: it starts now (or is called off: a truce, the foe gone, peaceful now)
  if (B.warn) {
    const k = B.warn.k, s = 'p' + k;
    if (mood === 'peaceful' || (person(k) && A.never) || (inTruce(me, s) && !(ace && !person(k))) || !sideAlive(s) || wars[k]) B.warn = null;
    else if (game.time >= B.warn.at + (ace && !person(k) ? (B.warn.why === 'open' ? ACE.warn : num(B, 'warnAI')) : WAR.warnSec)
      && !(ace && B.warn.why === 'open' && person(k) && !botOpening(k, pid).open && game.time < B.warn.at + WAR.warnSec + ACE.wait)) {
      B.warn = null;
      botCmd(pid, { t: inTruce(me, s) ? 'untruce' : 'war', to: s });
      if (game.pwar[tkey(me, s)]) { wars[k] = { since: game.time, t0: myLand, e0: botLandOf(k), ours: 1 }; foes.add(k); if (!(ace && !person(k) && B.fight != null && B.fight !== k && foes.has(B.fight) && ratio(B.fight) < num(B, 'loyal'))) B.fight = k; }
    }
  } else if ((!foes.size || (ace && foes.size < 4)) && S >= Math.min(2, A.skill) && mood !== 'peaceful' && game.time - (B.born ?? -1e9) > WAR.settleSec) {
    // 4) pick a war that looks worth it: boxed in (no free land left on its border), a weaker neighbour with a deposit of
    // something it has none of, or one so weak that its land is easy to take
    const none = ['stone', 'iron', 'wood'].filter(r => !mine.some(C => ((C.prod || {})[r] || 0) > 0));
    const has = k => none.length && deposits.some(d => none.includes(d.type === 'forest' ? 'wood' : d.type) && d.tiles.some(t => owner[t] === k + 1));
    const dice = simRand(), roll = dice < WAR.chance[mood] * WAR.keen[S];
    const rollP = dice < WAR.chance[mood] * Math.max(WAR.keen[S], A.keen) * A.chance;   // (at a person: the world's aggression)
    const boxed = (B.stuck || 0) >= WAR.boxedThinks, myS = strengthOf(me), myArmy = Math.max(...mine.map(freePeople));
    let pick = null;
    const near = botNeighbours(mine, pid), force = ace ? [...near.keys()].map(k => strengthOf('p' + k)) : [], most = Math.max(0, ...force), all = force.reduce((a, b) => a + b, 0);
    const warsOf = k => { let n = 0; for (const key in game.pwar) if (game.pwar[key] && key.split('|').includes('p' + k)) n++; return n; };
    const lack = ace ? ['stone', 'iron', 'wood', 'uranium'].filter(r => !mine.some(C => ((C.prod || {})[r] || 0) > 0)) : [];
    const rich = k => lack.length > 0 && deposits.some(d => lack.includes(d.type === 'forest' ? 'wood' : d.type) && d.tiles.some(t => owner[t] === k + 1));
    for (const [k, C] of near) {
      const P = game.players && game.players[k];
      // (a person gets longer: the world's aggression says how long from when they started, the world's first one from the world's start)
      const p = person(k);
      if (p ? A.never : S < 2) continue;            // (people: as the world's aggression allows; each other: a Player and up)
      const since = P && P.since != null ? P.since : 0, grace = p ? A.grace : WAR.newSec;
      if (behindWall(B, k) || (inTruce(me, 'p' + k) && !(ace && !p)) || game.time - since < grace || game.time - (peace[k] ?? -1e9) < (p ? A.peace : ace ? num(B, 'peace') : WAR.peaceSec)) continue;
      const r = myS / Math.max(1, strengthOf('p' + k)), go = p ? rollP : roll, x = p ? A.ratio : 1;
      let why = null;
      if (wars[k]) continue;
      if (ace) {                                    // (against the people left at home, not its strength on paper)
        const O = botOpening(k, pid), edge = myArmy * ACE.send / 100 / Math.max(1, O.home);
        if (p) { if (foes.size < ACE.fronts && O.open && edge >= ACE.open * x && (A.chance >= 1 || go)) why = 'open'; }   // (a calmer world: seldom at a person)
        else {
          const T = strengthOf('p' + k), q = game.bots.find(o => o.pid === k), yes = v => v ? 1 : 0;
          const sees = [1, share(myArmy * ACE.send / 100, O.home), share(myS, T), yes(O.open), Math.min(3, warsOf(k)) / 3, Math.min(3, foes.size) / 3, yes(q && q.walls && q.walls[pid] != null),
            yes(boxed), yes(rich(k)), yes(inTruce(me, 'p' + k)), near.size / (near.size + 4), share(most, myS), share(all, 3 * myS), mine[0].people / Math.max(1, mine[0].cap)];
          if (simRand() < mindChance(B, sees)) why = O.open ? 'open' : boxed ? 'boxed' : rich(k) ? 'gain' : 'weak';
          else continue;
        }
      }
      if (foes.size && why !== 'open' && (p || !ace)) continue;    // (at war already: only an opening is worth a second one)
      if (why) ;
      else if (boxed && r >= WAR.boxedRatio[mood] * x) why = 'boxed';
      else if (go && r >= WAR.weakRatio[mood] * x) why = 'weak';
      else if (go && r >= WAR.gainRatio[mood] * x && has(k)) why = 'gain';
      const s = why === 'open' ? r + 1000 : r;      // (an opening first: it won't last)
      if (why && (!pick || s > pick.s) && strike(k, new Set([k]))) pick = { k, s, why, C };
    }
    if (pick) {
      const k = pick.k, at = [mine[0].lx, mine[0].ly];
      B.warn = { k, at: game.time, why: pick.why };
      const why = pick.why === 'open' ? 'your army is away' : pick.why === 'boxed' ? 'it has no room left to grow' : pick.why === 'gain' ? 'it wants your deposits' : 'it thinks you are weak';
      tell(k, `${playerName(pid)} is massing troops on your border: ${why}. Offer it a truce, or get ready (war in ${WAR.warnSec} s).`, { alert: true, at });
      aiNote(`${playerName(pid)} is massing troops on the border of ${playerName(k)} (${pick.why === 'open' ? 'its army is away' : pick.why === 'boxed' ? 'boxed in' : pick.why === 'gain' ? 'after its deposits' : 'a weaker neighbour'})`, at);
    }
  }
  // (an Expert under attack calls home the people it sent out to settle free land)
  if (ace && game.pushes.some(p => !p.done && p.foe === me) && game.pushes.some(p => !p.done && p.calm && liveCountry(p.country)?.player === pid)
    && !game.pushes.some(p => !p.done && p.foe && liveCountry(p.country)?.player === pid)) botCmd(pid, { t: 'halt' });
  if (S >= 3 && foes.size && mood !== 'peaceful' && !(ace && botBarrage(B, mine, foes))) botSiege(B, mine, foes);
  // 5) push at a foe: the one it attacks, else the nearest; at its nearest city (a Learner and up, not when peaceful)
  // (a Novice too, at a person, when the world's aggression lets it start wars with people)
  // (not one whose wall just turned its troops back: it waits a while before it tries there again)
  const fights = f => !behindWall(B, f) && (S >= 1 || (person(f) && S >= A.skill));
  if (foes.size && mood !== 'peaceful' && [...foes].some(fights) && game.pushes.filter(p => !p.done && !(ace && p.calm) && liveCountry(p.country)?.player === pid).length < (ace ? (B.fight != null && person(B.fight) ? 3 : Math.round(num(B, 'pushes'))) : 1)) {   // (a person never gets more than three at once)
    let k = B.fight != null && foes.has(B.fight) && fights(B.fight) ? B.fight : null;
    if (k == null) { let bd = Infinity; for (const f of foes) if (fights(f)) for (const C of mine) for (const o of myCountries(f)) if (onOneWorld(o, C)) { const d = Math.hypot(o.lx - C.lx, o.ly - C.ly); if (d < bd) { bd = d; k = f; } } }
    const t = k != null && strike(k, foes);
    if (ace) { if (t) botAssault(B, mine, k, t, sendAt(k)); }
    else if (t && freePeople(t.C) >= 40 && t.C.people >= t.C.cap * 0.45) botCmd(pid, { t: 'push', x: t.x, y: t.y, pct: t.pct });
  }
  return foes;
}
// ---------- an Expert's war plan (ACE) ----------
// Player k as player pid sees it: `home`, the people left in its countries; `open`: much of its army is out attacking someone
// else, or (an AI player) about to go: then `home` is what will be left
function botOpening(k, pid) {
  let home = myCountries(k).reduce((a, C) => a + C.people, 0), out = 0, mine = 0;
  for (const p of game.pushes) if (!p.done && p.foe && liveCountry(p.country)?.player === k) { if (p.foe === 'p' + pid) mine += p.budget; else out += p.budget; }
  let open = out >= ACE.army && out >= ACE.away * (home + out) && !mine;
  const B = !open && k >= BOT_FIRST && game.bots.find(q => q.pid === k);
  if (B && B.warn && B.warn.k !== pid && B.skill > 2 && game.time >= B.warn.at + WAR.warnSec - ACE.warn - 2) { open = true; home *= 1 - WAR.send[B.skill - 1] / 100; }
  return { home, open };
}
// The city of player k to go for from country C with an army of n: the most homes for the troops it takes to get there and
// beat the people in it. { b, d (tiles from the border to its zone), at (that spot of the border), cost } or null
const pushBandOf = n => 4 + Math.sqrt(n) * 1.3;     // (how wide a push of n goes: stepPush)
function botPrize(C, k, n) {
  const L = [], r = Math.sqrt(C.tiles / Math.PI);
  for (const o of myCountries(k)) if (onOneWorld(o, C)) for (const b of botBuilt(o, 'settlement')) {
    const d = Math.max(0, tileDist(b.i, C.lx, C.ly) - r);
    if (d <= WAR.reach * 1.5) L.push({ b, s: (levelDef(cityLevel(b), b.i).housing * hpShare(b) + 200) / ((b.pop || 0) + 20 * d + 100) });
  }
  L.sort((a, b) => b.s - a.s || a.b.i - b.b.i);
  let best = null, top = -1;
  for (const { b } of L.slice(0, 5)) {
    const at = botFront([C], k, 0, b);
    if (!at) return null;
    const d = Math.max(0, tileDist(b.i, at.x, at.y) - zoneOf(b)), cost = (b.pop || 0) * 1.1 + 30 + d * pushBandOf(Math.max(60, n * 0.15));
    const s = (levelDef(cityLevel(b), b.i).housing * hpShare(b) + 200) / (cost + 100) * (cost <= n ? 1 : 0.2);
    if (s > top) { top = s; best = { b, d, at, cost }; }
  }
  return best;
}
const shotsAt = (i, pid) => game.missiles.filter(m => m.w === 'missile' && m.player === pid && Math.floor(m.x1) === i % W && Math.floor(m.y1) === ((i / W) | 0)).length;
// The attack on foe k (t: where they touch, see botFront): at its best city, with as many as that takes and the rest at home. Its
// missiles wear the city down first, unless the foe's army is away
function botAssault(B, mine, k, t, pct) {
  const C = t.C, free = freePeople(C), most = free * Math.max(pct, k < BOT_FIRST ? 0 : num(B, 'send')) / 100, now = botOpening(k, B.pid).open;
  const P = botPrize(C, k, most), hot = P && underFire(P.b);   // (hot: its people don't grow back while it's under fire, so it goes on)
  if (free < 40 || C.people < (k < BOT_FIRST ? C.cap : Math.min(C.cap, (B.homes || {})[C.id] || C.cap)) * (now || hot ? 0.2 : k < BOT_FIRST ? 0.45 : num(B, 'full'))) return;
  const send = (at, n) => botCmd(B.pid, { t: 'push', x: at.x, y: at.y, pct: clamp(Math.ceil(n / free * 100), 1, Math.max(1, Math.round(most / free * 100))) });
  const out = game.pushes.filter(p => !p.done && p.foe === 'p' + k && liveCountry(p.country) === C);
  if (!P) { if (!out.length) send(t, most); return; }
  if (B.prize?.i !== P.b.i) B.prize = { i: P.b.i, at: game.time };
  // the way there: a wedge at a time, each from where the last one got to
  if (P.d > ACE.near) { if (!out.some(p => p.budget > p.start * 0.5)) send(P.at, Math.max(60, free * num(B, 'wedge'))); return; }
  // the city: once its missiles have worn it down, and with enough to take it
  const need = ((P.b.pop || 0) * 1.1 + 30 + P.d * pushBandOf(P.b.pop || 0)) * (k < BOT_FIRST ? ACE.spare : num(B, 'spare'));
  if (out.reduce((a, p) => a + p.budget, 0) >= need) return;
  if (!now && game.time - B.prize.at < (k < BOT_FIRST ? ACE.soften : num(B, 'soften')) && (shotsAt(P.b.i, B.pid) || (hitsToFall(P.b, 'missile', true) > 1 && botSilosFor(B, mine, P.b.i).some(b => (b.ready || 0) <= game.time + 3)))) return;
  if (most >= need * (k < BOT_FIRST ? 0.5 : num(B, 'dare'))) send(P.at, need);
}
const botSilosFor = (B, mine, i) => mine.flatMap(C => botBuilt(C, 'silo')).filter(b => sameWorld(b.i, i) && tileDist(b.i, i % W, (i / W) | 0) <= CFG.weapons.missile.range && stockedSilo(b));
// Its missiles at the foe's cities, all it has ready: air defense round the city first, then the city itself, down to its last hit
// (a city in ruins is worth less than one taken). First the one its army goes for, then the most people. True: it fired
function botBarrage(B, mine, foes) {
  const Wp = CFG.weapons.missile, L = [];
  if (!mine.some(C => botBuilt(C, 'silo').some(b => (b.ready || 0) <= game.time && stockedSilo(b)))) return false;
  const pressed = game.pushes.some(p => !p.done && p.foe === 'p' + B.pid);   // (under attack: all the iron it has)
  if (B.siege != null && !(wallAt[B.siege] && foes.has(owner[B.siege] - 1))) { if (B.walled) delete B.walled[owner[B.siege] - 1]; B.siege = null; }
  const fire = (i, n) => {
    const x = i % W, y = (i / W) | 0;
    if (truceInBlast(x, y, 'missile', 'p' + B.pid)) return false;
    for (const t of blastTiles(x, y, Wp, blastR('missile', x, y))) if ((building[t] || wallAt[t]) && (!foes.has(owner[t] - 1) || (building[t] && isPlant(buildingAt(t))))) return false;
    let any = false;
    for (; n > 0; n--) {
      const { ready } = asPlayer(B.pid, () => pickWeapon(x, y, 'missile'));
      if (!ready || !botHas(countryAt(ready.b.i), shotCost(Wp, ready.b.i), 20) || (!pressed && ironForWar(B, countryAt(ready.b.i)) < 100)) break;
      botCmd(B.pid, { t: 'fire', x, y, w: 'missile' });
      any = true;
    }
    return any;
  };
  // a foe whose wall shuts its army out: first a gap in that wall, all on one spot, where it is nearest the foe's biggest city
  for (const k of [...foes].sort((a, b) => (b === B.fight) - (a === B.fight) || a - b)) {
    if (!behindWall(B, k) && botFront(mine, k, 0)) continue;
    if (B.siege == null || !wallAt[B.siege] || owner[B.siege] !== k + 1) {
      B.siege = null;
      const town = myCountries(k).flatMap(o => botBuilt(o, 'settlement')).reduce((a, b) => (!a || (b.pop || 0) > (a.pop || 0) || ((b.pop || 0) === (a.pop || 0) && b.i < a.i) ? b : a), null);
      let bd = Infinity;
      if (town) for (const i of wallTiles) if (owner[i] === k + 1 && sameWorld(i, town.i)) {
        const d = tileDist(town.i, i % W, (i / W) | 0);
        if ((d < bd || (d === bd && i < B.siege)) && mine.some(C => C.box && i % W >= C.box[0] - 3 && i % W <= C.box[2] + 3 && ((i / W) | 0) >= C.box[1] - 3 && ((i / W) | 0) <= C.box[3] + 3) && botSilosFor(B, mine, i).length) { bd = d; B.siege = i; }
      }
      if (B.siege == null) continue;
    }
    const n = wallAt[B.siege] - shotsAt(B.siege, B.pid);
    if (n <= 0 || fire(B.siege, n)) return true;
  }
  for (const b of game.buildings) if (b.type === 'settlement' && foes.has(owner[b.i] - 1) && botSilosFor(B, mine, b.i).length) L.push(b);
  const first = b => (B.prize && B.prize.i === b.i ? 1e9 : 0) + (b.pop || 0);
  L.sort((a, b) => first(b) - first(a) || a.i - b.i);
  for (const b of L.slice(0, 4)) {
    const n = hitsToFall(b, 'missile', true) - 1 - shotsAt(b.i, B.pid);
    if (n <= 0) continue;
    const guard = game.buildings.find(q => q.type === 'airdef' && foes.has(owner[q.i] - 1) && sameWorld(q.i, b.i) && tileDist(q.i, b.i % W, (b.i / W) | 0) <= CFG.airDefense.range && !shotsAt(q.i, B.pid));
    if (guard && fire(guard.i, 2)) return true;
    if (fire(b.i, n)) return true;
  }
  return false;
}
// (the worlds lie side by side in one grid, so spots on two of them can be a few tiles apart there: only countries on the
// same world are near each other at all)
const onOneWorld = (a, b) => countryWorld(a) === countryWorld(b);
// the players whose land is next to its own: Map of player -> their nearest country
function botNeighbours(mine, pid) {
  const out = new Map();
  for (const o of game.countries) {
    if (!o.alive || !o.tiles || o.player === pid || o.player >= SYS) continue;
    for (const C of mine) {
      if (!onOneWorld(o, C)) continue;
      const gap = Math.hypot(o.lx - C.lx, o.ly - C.ly) - Math.sqrt(C.tiles / Math.PI) - Math.sqrt(o.tiles / Math.PI);
      if (gap <= WAR.near) { out.set(o.player, o); break; }
    }
  }
  return out;
}
// where a foe is, for the weapons it builds: the centre of the foe's country nearest to C
function botFoeAt(C, foes) {
  let best = null, bd = Infinity;
  for (const k of foes) for (const o of myCountries(k)) if (onOneWorld(o, C)) { const d = Math.hypot(o.lx - C.lx, o.ly - C.ly); if (d < bd) { bd = d; best = [o.lx, o.ly]; } }
  return best;
}
// (a Learner, and a Novice where it may attack; a Player and up: botFront) where to push at foe k, from which of its countries and with how much: its nearest city, or else the foe's border, that
// is in reach over land that is its own, the foe's or free, and where the front wouldn't touch a third side's land (that
// would be war with them too: fewer people make a narrower front). null: nowhere
function botStrike(mine, k, pct, foes) {
  const L = [];
  for (const C of mine) {
    const far = Math.sqrt(C.tiles / Math.PI) + WAR.reach;
    const add = (x, y, more) => { const d = Math.hypot(x - C.lx, y - C.ly); if (d < far) L.push({ C, x, y, d: d + more }); };
    for (const b of game.buildings) if (b.type === 'settlement' && owner[b.i] === k + 1 && worldOf(b.i) === countryWorld(C)) add(b.i % W, (b.i / W) | 0, 0);
    for (const o of myCountries(k)) {              // (the border: where lines from its middle to a few spots of theirs cross into their land)
      if (!onOneWorld(o, C)) continue;
      const r = Math.sqrt(o.tiles / Math.PI) * 0.7;
      for (let a = 0; a < 7; a++) {
        const tx = o.lx + (a ? Math.cos(a * Math.PI / 3) * r : 0), ty = o.ly + (a ? Math.sin(a * Math.PI / 3) * r : 0), n = Math.ceil(Math.hypot(tx - C.lx, ty - C.ly));
        for (let s = 1; s <= n; s++) {
          const x = Math.round(C.lx + (tx - C.lx) * s / n), y = Math.round(C.ly + (ty - C.ly) * s / n);
          if (!inb(x, y)) break;
          if (owner[idx(x, y)] === k + 1) { add(x, y, 25); break; }
        }
      }
    }
  }
  L.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  for (const t of L.slice(0, 16)) if (warPath(t.C, t.x, t.y, k))
    for (const q of [1, 0.5, 0.25]) if (!foreignNear(t.C, t.x, t.y, pushBand(freePeople(t.C) * pct * q / 100), foes)) return { C: t.C, x: t.x, y: t.y, pct: pct * q };
  return null;
}
// The same for a Player and up: a push takes only the chosen foe's land, so a third side's land near the front is no reason
// to hold back. Of all the tiles where the two really touch, with no wall on them, the one nearest a city of the foe's (a
// damaged city counts as nearer), or nearest `city` when it's given. null: they don't touch, or it's all walled
function botFront(mine, k, pct, city) {
  let best = null, score = Infinity;
  for (const C of mine) {
    if (!C.box) continue;
    const [x0, y0, x1, y1] = C.box, towns = myCountries(k).filter(o => onOneWorld(o, C)).flatMap(o => botBuilt(o, 'settlement'));
    for (let by = y0 >> 5; by <= y1 >> 5; by++) for (let bx = x0 >> 5; bx <= x1 >> 5; bx++) {
      const border = pfront.blk.get(by * BLK_W + bx);
      if (border) for (const i of border) if (countryAt(i) === C) for (const [dx, dy] of DIRS4) {
        const x = i % W + dx, y = ((i / W) | 0) + dy;
        if (!inb(x, y)) continue;
        const j = idx(x, y);
        if (owner[j] !== k + 1 || wallAt[j]) continue;
        let d = city ? tileDist(city.i, x, y) : WAR.reach;
        if (!city) for (const b of towns) d = Math.min(d, tileDist(b.i, x, y) + 12 * hpShare(b));
        if (d < score || (d === score && j < best.i)) { best = { C, i: j, x, y, pct }; score = d; }   // (the lowest tile of equals: the sets hold them in any order)
      }
    }
  }
  return best;
}
// Fire its missiles at the players it's at war with, two a think at most: the nearest target, air defense before the rest
// and cities last. A city behind a wall: at the wall in the way, always the same spot until it opens (CFG.wall.hits).
// Never where the blast would hit its own or a third side's things, a truce partner's land or a big plant.
function botSiege(B, mine, foes) {
  const Wp = CFG.weapons.missile, silos = mine.flatMap(C => botBuilt(C, 'silo')).filter(b => (b.ready || 0) <= game.time && stockedSilo(b));
  if (!silos.length || (isAce(B) && !mine.some(C => ironForWar(B, C) >= 100))) return;
  const wallOf = i => wallAt[i] && foes.has(owner[i] - 1), L = [];
  const nearest = i => {
    let s = null, d = Infinity;
    for (const b of silos) { const e = tileDist(b.i, i % W, (i / W) | 0); if (e <= Wp.range && e < d && sameWorld(b.i, i)) { s = b; d = e; } }
    return s && { s, d };
  };
  if (B.siege != null && !wallOf(B.siege)) {       // (that wall is down, or no foe's any more: its troops may try there again)
    if (B.walled) delete B.walled[owner[B.siege] - 1];
    B.siege = null;
  }
  for (const b of game.buildings) {
    if (!foes.has(owner[b.i] - 1) || !(isMilitary(b) || b.type === 'settlement') || isPlant(b)) continue;
    const n = nearest(b.i);
    if (!n) continue;
    let i = b.i;
    if (b.type === 'settlement') {
      const wall = wallLine(n.s.i, b.i).find(wallOf);
      if (wall === undefined && isAce(B)) continue;   // (an Expert takes the cities: see botBarrage)
      if (wall !== undefined) i = B.siege != null && nearest(B.siege) ? B.siege : wall;
    }
    L.push({ i, d: n.d + (b.type === 'airdef' ? -30 : b.type === 'settlement' ? 20 : 0) });
  }
  L.sort((a, b) => a.d - b.d || a.i - b.i);
  for (const { i } of L) {
    const x = i % W, y = (i / W) | 0;
    if (truceInBlast(x, y, 'missile', 'p' + B.pid)) continue;
    let safe = true;
    for (const t of blastTiles(x, y, Wp, blastR('missile', x, y))) if ((building[t] || wallAt[t]) && (!foes.has(owner[t] - 1) || (building[t] && isPlant(buildingAt(t))))) { safe = false; break; }
    if (!safe) continue;
    if (wallAt[i]) B.siege = i;
    for (let n = 0; n < 2; n++) {
      const { ready } = asPlayer(B.pid, () => pickWeapon(x, y, 'missile'));
      if (!ready || !botHas(countryAt(ready.b.i), shotCost(Wp, ready.b.i), 20)) break;
      botCmd(B.pid, { t: 'fire', x, y, w: 'missile' });
    }
    return;
  }
}
function warPath(C, x, y, k) {
  const on = countryWorld(C), n = Math.ceil(Math.hypot(x - C.lx, y - C.ly) / 2);
  for (let s = 1; s <= n; s++) {
    const px = Math.floor(C.lx + (x - C.lx) * s / n), py = Math.floor(C.ly + (y - C.ly) * s / n);
    if (!inb(px, py)) return false;
    const i = idx(px, py);
    if (worldOf(i) !== on || biome[i] === OCEAN || (owner[i] && owner[i] !== C.player + 1 && owner[i] !== k + 1)) return false;
  }
  return true;
}

// ---------- trucks and boats ----------
// send a truck (over land) or a boat (over the sea) to the nearest free deposit of r (iron, stone or wood); build the
// station or port first
function botVoyage(B, mine, r) {
  const type = r === 'wood' ? 'forest' : r;
  const pid = B.pid, S = B.skill - 1;
  const C = mine.reduce((a, c) => (!a || c.people > a.people ? c : a), null);
  if (!C || freePeople(C) < 20) return;
  let best = null, bd = Infinity;
  for (const d of type === 'polar' ? polarIce() : deposits) {   // by land: the nearest it can drive straight to
    if (d.type !== type || !d.tiles.length || worldOf(d.tiles[0]) !== HOME) continue;
    const dd = Math.hypot(d.cx - C.lx, d.cy - C.ly), i = dd < bd && dd < 160 ? d.tiles.find(freeLand) : undefined;
    if (i !== undefined && landPath(C, i % W, (i / W) | 0)) { bd = dd; best = i; }
  }
  const byLand = best != null, kind = byLand ? 'truck' : 'boat', depot = byLand ? 'station' : 'port';
  let sea = null;
  if (!byLand) {                                   // by sea: from its port, or from where it would build one
    const port = botBuilt(C, 'port')[0], from = port ? port.i : botCoast(C, pid);
    sea = from >= 0 ? botSeaRoute(from, type) : null;
    if (!sea) { B.voyageAt = game.time; return; }  // (none in reach: look again in a while)
  }
  const afford = (cost, keep = 0) => botAfford(C, cost, keep, S);
  let home = botBuilt(C, depot)[0];
  if (!home) {
    if (!afford(CFG.buildings[depot].cost.base, 20)) return;
    const s = depot === 'port' ? botCoast(C, pid) : botSpot(C, pid, depot, BOT.look[S]);
    if (s >= 0) botCmd(pid, { t: 'build', i: s, type: depot });
    return;                                        // (launch next time)
  }
  if (!afford(CFG.buildings[kind].cost.base, 30)) return;
  const before = game.expeditions.length;
  // (a boat: ashore on the free land by the end of its route)
  const goal = byLand ? best : stopLand(sea[sea.length - 1]);
  if (goal < 0) { B.voyageAt = game.time; return; }
  botCmd(pid, { t: 'send', i: home.i, type: kind, to: goal, pct: 40 });
  const e = game.expeditions[game.expeditions.length - 1];
  if (game.expeditions.length > before && e.player === pid) {
    const tx = goal % W + 0.5, ty = ((goal / W) | 0) + 0.5;
    B.trip = { id: e.id }; B.voyageAt = game.time;
    aiNote(`${playerName(pid)} sends a ${kind} to ${r === 'polar' ? 'polar ice' : r} ${Math.round(Math.hypot(tx - C.lx, ty - C.ly))} tiles away`, [tx, ty]);
  }
}
// the shortest way by water from the port at tile `from` to a shore with free land within 9 tiles of a free deposit of this
// type: the tiles to steer by, every few tiles, or null. It keeps a tile off the coast except at either end.
function botSeaRoute(from, type) {
  const goal = new Set(), sea = i => biome[i] === OCEAN;
  for (const d of type === 'polar' ? polarIce() : deposits) if (d.type === type && d.tiles.length && worldOf(d.tiles[0]) === HOME) {
    const i = d.tiles.find(freeLand);
    if (i === undefined) continue;
    const x = i % W, y = (i / W) | 0;
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) if (dx * dx + dy * dy <= 81 && inb(x + dx, y + dy) && sea(idx(x + dx, y + dy))) goal.add(idx(x + dx, y + dy));
  }
  if (!goal.size) return null;
  const R = CFG.drive.landReach, back = new Map();
  const shore = i => { for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const x = i % W + dx, y = ((i / W) | 0) + dy; if (inb(x, y) && freeLand(idx(x, y))) return true; } return false; };
  const open = i => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = i % W + dx, y = ((i / W) | 0) + dy; if (!inb(x, y) || !sea(idx(x, y))) return false; } return true; };
  let edge = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = from % W + dx, y = ((from / W) | 0) + dy; if (inb(x, y) && sea(idx(x, y))) { back.set(idx(x, y), -1); edge.push(idx(x, y)); } }
  for (let n = 0; n < 300 && edge.length; n++) {
    const next = [];
    for (const i of edge) {
      if (n > 12 && goal.has(i) && shore(i)) {
        const way = [];
        for (let k = i; k !== -1; k = back.get(k)) way.push(k);
        way.reverse();
        return way.filter((t, k) => k === way.length - 1 || (k % 5 === 4 && k < way.length - 3));
      }
      for (const [dx, dy] of DIRS4) {
        const x = i % W + dx, y = ((i / W) | 0) + dy;
        if (!inb(x, y)) continue;
        const j = idx(x, y);
        if (back.has(j) || !sea(j) || !(n < 6 || goal.has(j) || open(j))) continue;
        back.set(j, i); next.push(j);
      }
    }
    edge = next;
  }
  return null;
}
// a free coastal tile of its land for a port (or a nuclear plant)
function botCoast(C, pid, type = 'port') {
  const r = Math.ceil(Math.sqrt(C.tiles / Math.PI)) + 3, x0 = Math.floor(C.lx), y0 = Math.floor(C.ly);
  let best = -1, bd = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = x0 + dx, y = y0 + dy;
    if (!inb(x, y)) continue;
    const i = idx(x, y), d = dx * dx + dy * dy;
    if (d < bd && countryAt(i) === C && !building[i] && depositOf[i] < 0 && isCoastal(i) && asPlayer(pid, () => !canBuild(i, type))) { bd = d; best = i; }
  }
  return best;
}
// the free land a boat can put settlers ashore on from water tile i, nearest first (-1: none)
function stopLand(i) {
  const R = CFG.drive.landReach, x = i % W, y = (i / W) | 0;
  let best = -1, bd = Infinity;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const d = dx * dx + dy * dy;
    if (d < bd && inb(x + dx, y + dy) && freeLand(idx(x + dx, y + dy))) { bd = d; best = idx(x + dx, y + dy); }
  }
  return best;
}
// its vehicle finds its own way. One that has stopped (its road cut, no free land left there) is called home, or settles where it
// can; with no way anywhere, its people walk home
function botDrive(B) {
  const T = B.trip;
  if (!T) return;
  const e = game.expeditions.find(x => x.id === T.id && !x.done);
  if (!e) { B.trip = null; return; }
  if (!e.stuck) return;
  const home = e.home != null && owner[e.home] === B.pid + 1 ? e.home : -1;
  if (home >= 0 && !T.back) { T.back = true; botCmd(B.pid, { t: 'reroute', id: e.id, to: home }); if (!e.stuck) return; }
  const C = liveCountry(e.from);
  if (C) { C.people += e.n; for (const r in e.kit) C.res[r] += e.kit[r]; }
  e.done = true; B.trip = null;
}

// ---------- how well it's doing (screen-only: for the AI test world's meters) ----------
function botStats(B) {
  const mine = myCountries(B.pid), sum = f => mine.reduce((a, C) => a + f(C), 0);
  let arms = 0, cities = 0;
  for (const b of game.buildings) {
    const C = countryAt(b.i);
    if (!C || C.player !== B.pid) continue;
    if (b.type === 'settlement') cities++; else if (isMilitary(b)) arms++;
  }
  return { pid: B.pid, name: playerName(B.pid), skill: B.skill, alive: mine.length > 0, people: Math.round(sum(C => C.people)),
    tiles: sum(C => C.tiles), countries: mine.length, cities, arms, iron: Math.round(sum(C => C.res.iron || 0)),
    ironRate: +sum(C => (C.prod || {}).iron || 0).toFixed(1), ironMined: Math.round(B.iron), firstIron: B.firstIron,
    wood: Math.round(sum(C => C.res.wood || 0)), stone: Math.round(sum(C => C.res.stone || 0)) };
}
