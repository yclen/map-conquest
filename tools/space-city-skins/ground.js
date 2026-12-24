// Every other world's real ground, from the game's own code (prototype/ground.js), one pixel a tile: raw pixels, for picture.py.
//   node tools/space-city-skins/ground.js <folder>
const fs = require('fs'), path = require('path'), vm = require('vm'), P = path.join(__dirname, '..', '..', 'prototype');
const src = f => fs.readFileSync(path.join(P, f), 'utf8').replace(/\r/g, '');
const cfg = src('config.js'), from = (s, a, b) => s.slice(s.indexOf(a), b ? s.indexOf(b, s.indexOf(a)) : undefined);
const small = from(cfg, 'const clamp =').split(/\n(?=\/\/ =====)/)[0];
const makers = from(src('ground.js'), 'function makeMoonGround', '// In a square of S x S');
const specks = from(src('ground.js'), 'function dropSpecks', '\n}\n') + '\n}\n';
const ctx = vm.createContext({ console, Math });
vm.runInContext(src('world-sheets.js') + `;const SEED = 4242, DIRS4 = [[1,0],[-1,0],[0,1],[0,-1]];` + small + specks + makers + `
  ;globalThis.make = k => { const sheet = WORLDS[k], S = sheet.grid.size, w = { sheet, size: S, r: sheet.sky.radius, x0: 0, y0: 0, biome: new Uint8Array(S * S).fill(255), hgt: new Float32Array(S * S), rgb: new Uint8ClampedArray(S * S * 4) };
    ({ moon: makeMoonGround, aries: makeAriesGround, vulcan: makeVulcanGround, athena: makeAthenaGround, hermes: makeHermesGround, hephaestus: makeHephaestusGround, triton: makeTritonGround, amphitrite: makeAmphitriteGround })[k](w); return w; };`, ctx);
const out = {};
for (const k of ['moon', 'aries', 'vulcan', 'hephaestus', 'athena', 'hermes', 'triton', 'amphitrite']) {
  const w = ctx.make(k), S = w.size;
  fs.writeFileSync(path.join(process.argv[2], k + '.rgba'), Buffer.from(w.rgb));
  out[k] = S;
}
console.log(JSON.stringify(out));
