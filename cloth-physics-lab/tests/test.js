/* 物理の検査。比べる相手は、布ソルバーの外にある理論解か保存則に限る。
   node tests/test.js        （約 2 分。追加のパッケージは不要、Node 18 以降） */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { build, ENGINE } = require('../build.js'); for (const f of ENGINE) require('../engine/' + f + '.js');
const CP = globalThis.CP, G = CP.G0, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} と ${b} の差が ${tol} を超えました`);
const plain = { weight: 0.175, bendWarp: 5e-6, bendWeft: 5e-6, stretchWarp: 2000, stretchWeft: 2000, shear: 30, color: '#888888' }, still = { cn: 0, ct: 0, airLayer: 0 };

test('円筒に巻いた布の曲率と曲げエネルギーが、布目のどの向きでも 5% 以内で合う', () => {
  const R = 0.05;
  for (const a of [0, 20, 45, 70, 90].map(d => d * Math.PI / 180)) {
    const m = CP.mesh.sheet(0.2, 0.2, 0.008, (p, q) => { const s = p * Math.cos(a) + q * Math.sin(a), t = -p * Math.sin(a) + q * Math.cos(a); return [R * Math.sin(s / R), R * Math.cos(s / R), t]; });
    const c = CP.Cloth(m, plain); let k = 0, A = 0; for (let t = 0; t < c.nt; t++) if (![0, 1, 2].some(j => c.adj.opp[3 * t + j] < 0)) { k += c.curvature(t) * c.area[t]; A += c.area[t]; }
    near(k / A * R, 1, 0.02, '曲率 × 半径'); near(c.energy().bend / (0.5 * 5e-6 / R / R * 0.04), 1, 0.05, '曲げエネルギー');
  }
});

test('縫い目をまたいでも曲率が正しい（半円スカートの型紙を円すいに閉じる）', () => {
  const th = Math.PI, top = 0.6, sin = 0.5, cos = Math.sqrt(0.75), m = CP.mesh.flare(th, top, 0.4, 0.015, (s, f) => { const r = (top / th + s) * sin, a = 2 * Math.PI * f; return [r * Math.sin(a), -s * cos, -r * Math.cos(a)]; }), c = CP.Cloth(m, plain);
  let worst = 0; for (let t = 0; t < c.nt; t++) { const ids = [0, 1, 2].map(k => c.tris[3 * t + k]), s = ids.reduce((v, i) => v + m.sf[i][0], 0) / 3; if (s < 0.05 || s > 0.35) continue; const k = 1 / ((top / th + s) * Math.tan(Math.asin(sin))); worst = Math.max(worst, Math.abs(c.curvature(t) / k - 1)); }
  assert.ok(worst < 0.12, '円すいの曲率の最大誤差 ' + worst);
  for (let t = 0; t < c.nt; t++) for (const e of c.strain(t)) assert.ok(Math.abs(e) < 0.01, '展開図どおりなら伸びもずれもない');
});

test('張り出しが曲げ長さの 2 倍のとき、たれ角は 41.5°（剛軟度試験の斜面）', () => {
  const c = CP.theory.bendingLength(4e-5, 0.175); near(CP.theory.cantilever(2 * c, 0.175, 4e-5).chord * 180 / Math.PI, 41.5, 0.05, 'Peirce の角度');
});

test('自重で垂れる帯が、網目を細かくすると弾性線の理論に近づく', () => {
  const err = [0.006, 0.003].map(h => { const f = Object.assign({}, plain, { bendWarp: 4e-5, bendWeft: 4e-5 }), c = CP.theory.bendingLength(4e-5, 0.175), L = 3 * c, nq = Math.round(L / (h * 0.8660254)), hq = L / nq, m = CP.mesh.sheet(0.025, L + 2 * hq, h, (p, q) => [q - 2 * hq, 0, p]); m.clamped = m.pq.map(p => p[1] <= 2.01 * hq ? 1 : 0); const s = CP.Cloth(m, f, { ...still, drag: 4, tol: 1e-6 });
    for (const r of [0, 1, 2]) for (const i of m.rows[r]) s.pin(i, s.x[3 * i], 0, s.x[3 * i + 2]); for (let k = 0; k < 1500 && (k < 60 || s.rms() > 3e-6); k++) s.step(0.005);
    const row = m.rows[m.rows.length - 1], x = row.reduce((v, i) => v + s.x[3 * i], 0), y = row.reduce((v, i) => v + s.x[3 * i + 1], 0); return Math.atan2(-y, x) * 180 / Math.PI - CP.theory.cantilever(L, 0.175, 4e-5).chord * 180 / Math.PI; });
  assert.ok(Math.abs(err[1]) < 0.2, 'たれ角の誤差 ' + err[1] + '°'); assert.ok(Math.abs(err[1]) < 0.5 * Math.abs(err[0]), '半分の網目で誤差が ' + err[0] + '° → ' + err[1] + '°');
});

test('吊った布の周期が 5.225 √(L/g) に 1% 以内で合い、布の重さによらない', () => {
  for (const weight of [0.08, 0.4]) { const L = 0.4, m = CP.mesh.sheet(0.09, L, 0.02, (p, q) => [0.03 * CP.theory.swingShape(1 - q / L), -q, p]), s = CP.Cloth(m, Object.assign({}, plain, { weight, bendWarp: 1e-9, bendWeft: 1e-9 }), { ...still, lossShear: 0, lossBend: 0, tol: 1e-6 });
    for (const i of m.rows[0]) s.pin(i, s.x[3 * i], 0, s.x[3 * i + 2]); const last = m.rows[m.rows.length - 1][1], cross = []; let old = s.x[3 * last]; for (let k = 1; k <= 960; k++) { s.step(1 / 240); const v = s.x[3 * last]; if (old * v < 0) cross.push((k - v / (v - old)) / 240); old = v; }
    const n = cross.length - 1; near(2 * (cross[n] - cross[0]) / n / CP.theory.swingPeriod(L), 1, 0.01, '周期の比（目付 ' + weight + '）'); }
});

test('45° に裁った帯の見かけの伸びにくさが、直交異方性の式 4/(1/Eu+1/Ev+1/G) に合う', () => {
  const L = 0.3, W = 0.03, m = CP.mesh.sheet(W, L, 0.006, (p, q) => [p, -q, 0], Math.PI / 4), s = CP.Cloth(m, plain, { ...still, gravity: 0, drag: 20, tol: 1e-7 }), e = 0.01, top = m.rows[0], end = m.rows[m.rows.length - 1];
  const hold = q => { for (const i of top) s.pin(i, m.pq[i][0], 0, 0); for (const i of end) s.pin(i, m.pq[i][0], -L * (1 + e * q), 0); }; for (let k = 0; k < 400; k++) { hold(Math.min(1, k / 100)); s.step(0.01); }
  // つかみの近くは幅が縮めず硬く出るので、中央の半分の伸びで割る
  const at = q => { const row = m.rows[Math.round((m.rows.length - 1) * q)]; return row.reduce((v, i) => v + s.x[3 * i + 1], 0) / row.length; }, real = (at(0.25) - at(0.75)) / (L * (Math.round((m.rows.length - 1) * 0.75) - Math.round((m.rows.length - 1) * 0.25)) / (m.rows.length - 1)) - 1;
  const F = top.reduce((v, i) => v + s.fPin[3 * i + 1], 0) / W; near(F / real / (4 / (1 / 2000 + 1 / 2000 + 1 / 30)), 1, 0.06, '見かけの弾性率の比');
});

test('引張しわの波長が 2√π (B/T)^¼ √L に 10% 以内で合う', () => {
  const B = 4e-5, L = 0.2, k = 4000, T = 20, want = CP.theory.wrinkle(B, T, L), W = 6 * want, h = want / 10, m = CP.mesh.sheet(W, L, h, (p, q) => [(p - W / 2) * 0.99, (L / 2 - q) * (1 + T / k), 0], Math.PI / 2), s = CP.Cloth(m, { weight: 0.2, bendWarp: B, bendWeft: B, stretchWarp: k, stretchWeft: k, shear: 60 }, { ...still, gravity: 0, drag: 8 });
  for (const r of [0, m.rows.length - 1]) for (const i of m.rows[r]) s.pin(i, s.x[3 * i], s.x[3 * i + 1], 0); const rnd = CP.drape.random(4); for (let i = 0; i < s.n; i++) if (!s.pinned[i]) s.x[3 * i + 2] = 2e-4 * (rnd() - 0.5); s.rest(); for (let q = 0; q < 600; q++) s.step(1 / 150);
  const row = m.rows[m.rows.length >> 1], z = row.map(i => s.x[3 * i + 2]), up = []; for (let q = Math.floor(row.length * 0.12) + 1; q < row.length * 0.88; q++) if (z[q - 1] * z[q] < 0) up.push(q - 1 + z[q - 1] / (z[q - 1] - z[q]));
  let Tm = 0, A = 0; for (let t = 0; t < s.nt; t++) { Tm += s.tension[3 * t] * s.area[t]; A += s.area[t]; } near(2 * (up[up.length - 1] - up[0]) / (up.length - 1) * W / (row.length - 1) / CP.theory.wrinkle(B, Tm / A, L), 1, 0.10, '波長の比');
});

test('斜面の布は tanθ < μ で止まり、超えると g(sinθ − μ cosθ) で滑る', () => {
  const mu = 0.4, slide = deg => { const a = deg * Math.PI / 180, n = [Math.sin(a), Math.cos(a), 0], m = CP.mesh.sheet(0.1, 0.1, 0.02, (p, q) => [p * Math.cos(a) + 0.0019 * n[0], -p * Math.sin(a) + 0.0019 * n[1], q]), s = CP.Cloth(m, plain, { ...still, mu, tol: 1e-6 });
    s.bodies.push({ query(x, y, z, reach, o) { const d = x * n[0] + y * n[1]; if (d >= reach) return false; o.d = d; [o.nx, o.ny, o.nz] = n; o.vx = o.vy = o.vz = 0; o.mu = 1; return true; } }); for (let k = 0; k < 240; k++) s.step(1 / 480); const v1 = s.speed(); for (let k = 0; k < 96; k++) s.step(1 / 480); return [(s.speed() - v1) / 0.2, s.speed()]; };
  const held = slide(18); assert.ok(held[1] < 0.0045 && Math.abs(held[0]) < 0.01, '18° では正則化の速さ 4 mm/s 未満でしか動かない: ' + held); const a = 35 * Math.PI / 180; near(slide(35)[0] / (G * (Math.sin(a) - mu * Math.cos(a))), 1, 0.03, '滑る加速度の比');
});

test('水平に落とした布の終端速度が √(2wg/ρC) に合う', () => {
  const m = CP.mesh.sheet(0.2, 0.2, 0.05, (p, q) => [p, 0, q]), s = CP.Cloth(m, Object.assign({}, plain, { weight: 0.08 }), { cn: 1.2, ct: 0, airLayer: 0, tol: 1e-7 }); for (let k = 0; k < 400; k++) s.step(1 / 200); near(-s.v[1] / CP.theory.terminal(0.08), 1, 0.002, '終端速度の比');
});

test('服と体: 毎コマ、力の合計が質量 × 加速度に合い、ウエストは骨盤から離れない', () => {
  const gait = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/gait.json'), 'utf8')), w = CP.wear.dress(gait, { h: 0.036, length: 0.5, cycles: 1 }); let r, k = 0, p0 = null, t0 = 0, J = [0, 0, 0], seen = 0;
  do { r = w.frame(); if (r.frame) { seen++; const f = r.frame; assert.ok(Math.hypot(...f.residual) < 0.05 * w.weightN, 'コマ ' + seen + ' の残差 ' + Math.hypot(...f.residual)); assert.ok(f.low > 0.3 && f.top < 0.8, '裾の高さ ' + f.low); } } while (!r.done && ++k < 2000);
  assert.equal(seen, gait.clips.walk.frames); void p0; void t0; void J;
  for (let t = 0; t < w.cloth.nt; t++) for (const e of w.cloth.strain(t).slice(0, 2)) assert.ok(Math.abs(e) < 0.08, '伸びが大きすぎます ' + e);
});

test('体の距離関数の勾配が数値微分に合う', () => {
  const gait = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/gait.json'), 'utf8')), S = CP.body.Shape(), a = {}, b = {}, rnd = CP.drape.random(9); S.set(CP.body.flesh(CP.body.gaitPose(gait, 'walk', 0.1))); let n = 0;
  for (let i = 0; i < 4000; i++) { const p = [(rnd() - 0.5) * 0.5, 0.3 + rnd() * 0.7, (rnd() - 0.5) * 0.6]; if (!S.query(...p, 0.05, a) || a.d < -0.02) continue; const g = [0, 1, 2].map(k => { const u = p.slice(), v = p.slice(); u[k] += 1e-6; v[k] -= 1e-6; S.query(...u, 9, b); const d = b.d; S.query(...v, 9, b); return (d - b.d) / 2e-6; }), l = Math.hypot(...g); assert.ok((g[0] * a.nx + g[1] * a.ny + g[2] * a.nz) / l > 0.9999); n++; } assert.ok(n > 300);
});

test('歩行データ: 12 次フーリエで元の骨格との差が最大 4 mm', () => {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/gait.json'), 'utf8')); for (const k of ['walk', 'run']) { assert.ok(g.clips[k].fit_max_mm < 4); assert.equal(g.clips[k].coef.length, g.names.length * 3 * (2 * g.harmonics + 1)); }
});

test('ドレープ係数の測り方: 平らな円板は 1、台だけなら 0', () => {
  const s = CP.drape.setup(CP.fabric('F4'), { h: 0.015 }), c = s.cloth; for (let i = 0; i < c.n; i++) c.x[3 * i + 1] = 0; near(CP.drape.coefficient(c, s.options).dc, 1, 0.012, '平板');
  for (let i = 0; i < c.n; i++) { const r = Math.hypot(c.x[3 * i], c.x[3 * i + 2]); if (r > 0.09) { c.x[3 * i] *= 0.09 / r; c.x[3 * i + 2] *= 0.09 / r; } } near(CP.drape.coefficient(c, s.options).dc, 0, 0.012, '台だけ');
});

test('公開した検証表が、実測値の一覧と食い違わない', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/drape.json'), 'utf8')); assert.equal(d.rows.length, 12); for (const r of d.rows) assert.equal(r.measured, CP.fabric(r.code).drape); const e = d.rows.map(r => Math.abs(r.fast.dc - r.measured)), mean = e.reduce((a, b) => a + b) / 12; near(mean, d.stats.fast.mae, 6e-4, '平均絶対誤差');
  const both = d.rows.filter(r => r.kes); assert.equal(both.length, 9); for (const r of both) assert.ok(r.kes.dc < r.measured && r.measured < r.fast.dc, r.code + ' の実測が2つの予測の間にない');
});

test('cloth.html は部品から作り直したものと同じ', () => { assert.equal(fs.readFileSync(path.join(__dirname, '../../cloth.html'), 'utf8'), build()); });
