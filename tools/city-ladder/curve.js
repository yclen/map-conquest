// Checks Earth's 16 city levels, and the 16 of the worlds in space, as they stand in prototype/config.js: one smooth curve, each upgrade a better deal than the
// one before and than a second city, and nothing that can't be saved up for. `node tools/city-ladder/curve.js`
// (ladder.js, sprawl.js and build-page.js are the sums and the page of the first version, v507.)
const src = require('fs').readFileSync(require('path').join(__dirname, '../../prototype/config.js'), 'utf8'), at = src.indexOf('levels: [') + 8;
const L = eval(src.slice(at, src.indexOf('// every other world', at)).replace(/,\s*$/, '')), sum = c => Object.values(c).reduce((a, b) => a + b, 0);
const PLANTS = { 'no power': 0, charcoal: 1300 / 300, nuclear: 2100 / 2400, solar: 15 / 1.5 };   // goods to build a MW
let ok = L.length === 16, cum = 200, last = Infinity;
const no = t => { ok = false; console.log('  FAILS: ' + t); };
console.log('level          people  no power   share    MW  people a MW   goods (wood/stone/iron)    x people  x goods  goods a home  cheaper than a second city: ' + Object.keys(PLANTS).join(' / '));
L.forEach((b, k) => {
  const a = L[k - 1], p = v => String(v).padStart(7);
  if (!a) return console.log(b.name.padEnd(13), p(b.housing), p(b.base), '   100%', p(0), p('').padEnd(11), p(200), '(100/100/0)');
  const cost = sum(b.cost.base), prev = k > 1 ? sum(a.cost.base) : 0, gain = b.housing - a.housing, per = cost / gain, mw = a.mw || 0;
  const better = Object.values(PLANTS).map(g => 1 - (cost + (b.mw - mw) * g) / gain / ((cum + mw * g) / a.housing));
  console.log(b.name.padEnd(13), p(b.housing), p(b.base), p(Math.round(b.base / b.housing * 100) + '%'), p(b.mw), p(((b.housing - b.base) / b.mw).toFixed(1)).padEnd(11), p(cost), `(${Object.values(b.cost.base).join('/')})`.padEnd(18), p((b.housing / a.housing).toFixed(2)), p(prev ? (cost / prev).toFixed(2) : ''), p(per.toFixed(2)), '       ', better.map(x => Math.round(x * 100) + '%').join(' / '));
  if (Math.abs(b.housing / a.housing - 1.664) > 0.03) no(`${b.name}: a jump in people`);
  if (prev && Math.abs(cost / prev - 1.51) > 0.06) no(`${b.name}: a jump in price`);
  if (per >= last) no(`${b.name}: a home costs more than on the step before`);
  if (better.some((x, n) => x < (n === 3 ? 0.03 : 0.135)))   // (all on solar panels: dear power, still the better deal)
     no(`${b.name}: hardly better than a second city`);
  if (b.base <= a.base || b.base / b.housing > a.base / a.housing) no(`${b.name}: homes without power`);
  const eff = (b.housing - b.base) / b.mw, before = mw ? (a.housing - a.base) / mw : 0;
  if (before && (eff / before < 1.055 || eff / before > 1.12)) no(`${b.name}: a jump in people a MW (${(eff / before).toFixed(3)})`);
  for (const r in b.cost.base) if (b.cost.base[r] > 0.65 * ({ wood: 100, stone: 100, iron: 1300 }[r] + { wood: 300, stone: 300, iron: 100 }[r] * a.store)) no(`${b.name}: too much ${r} to save up in one ${a.name}`);
  last = per; cum += cost;
});
console.log('all of it, from nothing:', cum, 'goods');
console.log(ok ? 'all checks pass' : 'SOME CHECKS FAIL');

// The other worlds' 16 (awayLevels), the same way: no jump, every step a better deal in goods and in power, and every price fits
// what one city of the level before can store by itself (no launch pad, no second city)
const at2 = src.indexOf('awayLevels: [') + 12, A = eval(src.slice(at2, src.indexOf('startResources:', at2)).replace(/\},\s*$/, ''));
let good = A.length === 16, spent = 200, perHome = Infinity, share = 1;
const bad = t => { good = false; console.log('  FAILS: ' + t); };
console.log('\nspace level    people  no power   share    MW  people a MW   goods (stone/iron)    x people  x goods  goods a home  most of a store');
A.forEach((b, k) => {
  const a = A[k - 1], p = v => String(v).padStart(7);
  if (!a) return console.log(b.name.padEnd(13), p(b.housing), p(b.base), '   100%', p(0), p('').padEnd(11), p(200), '(100/100)');
  const C = b.cost.base, cost = C.stone + C.iron, prev = k > 1 ? A[k - 1].cost.base.stone + A[k - 1].cost.base.iron : 0, gain = b.housing - a.housing;
  const room = Math.max(...Object.keys(C).map(r => C[r] / ({ stone: 100, iron: 1300, helium: 10 }[r] + { stone: 300, iron: 100, helium: 10 }[r] * a.store)));
  console.log(b.name.padEnd(13), p(b.housing), p(b.base), p(Math.round(b.base / b.housing * 100) + '%'), p(b.mw), p(((b.housing - b.base) / b.mw).toFixed(1)).padEnd(11), p(cost), `(${C.stone}/${C.iron})`.padEnd(18), p((b.housing / a.housing).toFixed(2)), p(prev ? (cost / prev).toFixed(2) : ''), p((cost / gain).toFixed(2)), '      ', Math.round(room * 100) + '%');
  if (C.wood) bad(`${b.name}: wood`);
  if (Math.abs(b.housing / a.housing - 1.473) > 0.04) bad(`${b.name}: a jump in people`);
  if (prev && Math.abs(cost / prev - 1.39) > 0.04) bad(`${b.name}: a jump in price`);
  if (cost / gain >= perHome || cost / gain > spent / a.housing) bad(`${b.name}: homes cost more goods`);
  const eff = (b.housing - b.base) / b.mw, was = a.mw ? (a.housing - a.base) / a.mw : 0;
  if (was && (eff / was < 1.05 || eff / was > 1.1)) bad(`${b.name}: a jump in people a MW (${(eff / was).toFixed(3)})`);
  if (b.base <= a.base || b.base / b.housing >= share) bad(`${b.name}: homes without power`);
  if (room > 0.65) bad(`${b.name}: too much to save up in one ${a.name}`);
  for (const f of ['hp', 'zone', 'store', 'hits', 'like']) if (b[f] < a[f]) bad(`${b.name}: ${f} falls`);
  perHome = cost / gain; share = b.base / b.housing; spent += cost;
});
console.log('all of it, from nothing:', spent, 'goods'); console.log(good ? 'all checks pass' : 'SOME CHECKS FAIL'); process.exitCode = ok && good ? 0 : 1;
