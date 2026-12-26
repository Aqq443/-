/* 12 布のドレープ係数を、材料定数だけから予測して実測と比べる（調整係数なし）。
   初期の山数 4〜9 で落とし、全エネルギーが最小の状態を採る。約 1 時間かかる。
   node tests/bench-drape.js [担当番号 並列数] > 結果.jsonl */
'use strict';
const path = require('path'); for (const f of ['mesh', 'cloth', 'theory', 'fabrics', 'drape']) require(path.join(__dirname, '../engine', f + '.js'));
const CP = globalThis.CP, [part, of] = (process.argv.slice(2).length ? process.argv.slice(2) : ['0', '1']).map(Number);
const jobs = [];
for (const f of CP.fabrics) for (const method of f.bendKES ? ['FAST', 'KES'] : ['FAST']) for (const start of [4, 5, 6, 7, 8, 9]) jobs.push([f, method, start]);
jobs.forEach(([base, method, start], q) => {
  if (q % of !== part) return; const f = Object.assign({}, base);
  if (method === 'KES') { f.bendWarp = base.bendKES[0]; f.bendWeft = base.bendKES[1] === null ? base.bendKES[0] * base.bendWeft / base.bendWarp : base.bendKES[1]; }
  const s = CP.drape.setup(f, { seed: 3, start, solver: { drag: 1, tol: 3e-4 } }), c = s.cloth, dt = 0.01;
  for (let k = 0; k < 350; k++) { c.options.gravity = CP.G0 * Math.min(1, (k + 1) * dt / 1.5); c.step(dt); }
  const e = c.energy(), n = CP.drape.folds(c, s.mesh);
  console.log(JSON.stringify({ code: f.code, method, start, dc: +CP.drape.coefficient(c, s.options).dc.toFixed(4), folds: n.count, energy: +((e.bend + e.stretch + e.shear + e.potential) * 1e6).toFixed(2), rms: +c.rms().toExponential(1) }));
});
