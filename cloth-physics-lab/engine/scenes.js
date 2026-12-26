/* しわの実験と布の試験。どれも同じソルバーで、つかむ所・押す所だけが違う。
   scene = { cloth, mesh, prims(描画用の体), step(h), read() → 表示する数値, line(任意の線) } */
(function (CP) {
  'use strict';
  const V = () => CP.body.vec, PI = Math.PI;
  const ease = (now, goal, rate, h) => now + Math.max(-rate * h, Math.min(rate * h, goal - now));
  const base = { airLayer: 0, cn: 1.2, tol: 1e-3, maxIter: 200, lossShear: 0.03, lossBend: 0.03 };
  function jitter(cloth, amp, seed) { const r = CP.drape.random(seed || 5); for (let i = 0; i < cloth.n; i++) if (!cloth.pinned[i]) for (let a = 0; a < 3; a++) cloth.x[3 * i + a] += amp * (r() - 0.5); cloth.rest(); }

  /** 床（y = level より下へ行かせない） */
  const floor = level => ({ query(x, y, z, reach, out) { const d = y - level; if (d >= reach) return false; out.d = d; out.nx = 0; out.ny = 1; out.nz = 0; out.vx = out.vy = out.vz = 0; out.mu = 1; return true; } });

  /* 1 引きつれ: 上下をつかんだ布を横にずらす */
  function pull(o) {
    const W = 0.24, H = 0.12, h = o.h || 0.0055, grain = (o.grain || 0) * PI / 180;
    const load = 20, fabric = CP.atLoad(o.fabric, load), mesh = CP.mesh.sheet(W, H, h, (p, q) => [p - W / 2, H / 2 - q, 0], grain);
    const cloth = CP.Cloth(mesh, fabric, { ...base, gravity: 0, cn: 0, ct: 0, drag: 12 }); let now = 0; const top = mesh.rows[0], bottom = mesh.rows[mesh.rows.length - 1];
    const hold = () => { for (const i of top) cloth.pin(i, mesh.pq[i][0] - W / 2, H / 2, 0); for (const i of bottom) cloth.pin(i, mesh.pq[i][0] - W / 2 + now, -H / 2, 0); };
    hold(); jitter(cloth, 2e-4);
    return { cloth, mesh, prims: [], camera: { target: [0, 0, 0], distance: 0.58, yaw: 0.25, pitch: 0.18 },
      step(h1, amount) { now = ease(now, amount * 0.014, 0.012, h1); hold(); cloth.step(h1); },
      read() {
        // 中央の高さで、面外変位が中心線を横切る回数から波長を測る（両端 1/4 は除く）
        const row = mesh.rows[mesh.rows.length >> 1], z = row.map(i => cloth.x[3 * i + 2]), a = Math.floor(row.length * 0.2), b = Math.ceil(row.length * 0.8);
        let up = [], last = 0; for (let k = a + 1; k < b; k++) { if (z[k - 1] <= 0 && z[k] > 0 || z[k - 1] > 0 && z[k] <= 0) { up.push(k - 1 + z[k - 1] / (z[k - 1] - z[k])); last++; } }
        const pitch = W / (row.length - 1), along = last > 1 ? 2 * (up[last - 1] - up[0]) / (last - 1) * pitch : null; const amp = Math.max(...z.slice(a, b).map(Math.abs));
        // しわは 45° に走るので、しわに直交する波長は横方向の間隔 × sin45°。張力は中央部の最大主張力
        let T = 0, A = 0; for (let t = 0; t < cloth.nt; t++) { const i = cloth.tris[3 * t], p = mesh.pq[i]; if (Math.abs(p[0] - W / 2) > W * 0.25 || Math.abs(p[1] - H / 2) > H * 0.25) continue; const s = principal(cloth, t); T += s.max * cloth.area[t]; A += cloth.area[t]; }
        T /= A; const bend = Math.sqrt(fabric.bendWarp * fabric.bendWeft), lam = along ? along * Math.SQRT1_2 : null;
        return { shift: now, angle: now / H * 180 / PI, tension: T, wave: amp > 2e-4 ? lam : null, theory: T > 0.05 ? CP.theory.wrinkle(bend, T, H * Math.SQRT2) : null, amplitude: amp };
      } };
  }

  /** 主張力 [N/m]。布目座標の (Tu, Tv, S) から */
  function principal(cloth, t) {
    const a = cloth.tension[3 * t], b = cloth.tension[3 * t + 1], s = cloth.tension[3 * t + 2], m = (a + b) / 2, r = Math.hypot((a - b) / 2, s); return { max: m + r, min: m - r };
  }

  /* 2 肘: 袖の筒の中で腕を曲げる */
  function elbow(o) {
    const ease1 = o.ease === undefined ? 0.30 : o.ease, h = o.h || 0.0085, fabric = CP.atLoad(o.fabric, 5), L = 0.34, arm = 0.043, girth = 2 * PI * (arm + 0.003) * (1 + ease1), R = girth / (2 * PI);
    const mesh = CP.mesh.flare(0, girth, L, h, (s, f) => [R * Math.sin(2 * PI * f), L / 2 - s, -R * Math.cos(2 * PI * f)]);
    const cloth = CP.Cloth(mesh, fabric, { ...base, self: true, selfGap: 0.0075, contact: 160, gap: 0.002, mu: 0.3, drag: 1.5 }), shape = CP.body.Shape(0.02); cloth.bodies.push(shape); let now = 0.08, prims = null;
    const pose = a => { const c = Math.cos(a), s = Math.sin(a), P = [[0, L / 2 + 0.05, 0], [0, 0, 0], [0, -c * (L / 2 + 0.05), s * (L / 2 + 0.05)]]; return [[P[0], P[1], arm + 0.004, arm - 0.002, 0], [P[1], P[2], arm - 0.002, arm - 0.012, 0]]; };
    const top = mesh.rows[0], cuff = mesh.rows[mesh.rows.length - 1];
    const hold = () => { const c = Math.cos(now), s = Math.sin(now); for (const i of top) { const f = mesh.sf[i][1]; cloth.pin(i, R * Math.sin(2 * PI * f), L / 2, -R * Math.cos(2 * PI * f)); }
      // 外側の道のりは腕の半径 × 角度だけ長くなる。袖口はその分ひじ側へずり上がる
      const ride = arm * now * 0.95;
      for (const i of cuff) { const f = mesh.sf[i][1], x = R * Math.sin(2 * PI * f), z = -R * Math.cos(2 * PI * f), y = -L / 2 + ride; cloth.pin(i, x, c * y + s * z, -s * y + c * z); } };
    prims = pose(now); shape.set(prims); hold(); jitter(cloth, 3e-4);
    return { cloth, mesh, get prims() { return prims; }, camera: { target: [0, -0.02, 0.04], distance: 0.80, yaw: 1.15, pitch: 0.12 },
      step(h1, amount) { now = ease(now, 0.08 + amount * 2.0, 0.9, h1); const next = pose(now); shape.set(next, prims, h1); prims = next; hold(); cloth.step(h1); },
      read() { const c = crease(cloth); return { angle: now * 180 / PI, radius: c.radius, slack: ease1, pressure: Math.max(...cloth.pressure), pairs: cloth.selfPairs, spare: 2 * R * Math.sin(now / 2) }; } };
  }
  /** 面積の 2% がそれより鋭く曲がっている曲率半径 [m] */
  function crease(cloth) { const k = Array.from({ length: cloth.nt }, (_, t) => cloth.curvature(t)).sort((a, b) => b - a), q = k[Math.floor(cloth.nt * 0.02)]; return { radius: 1 / Math.max(q, 1e-3) }; }

  /* 3 裾だまり: ズボンの裾が足の甲で止まり、上から余りが降りてくる */
  function stack(o) {
    const h = o.h || 0.0105, fabric = CP.atLoad(o.fabric, 3), L = 0.42, girth = o.girth || 0.40, R = girth / (2 * PI), y0 = 0.40;
    const mesh = CP.mesh.flare(0, girth, L, h, (s, f) => [R * Math.sin(2 * PI * f), y0 + 0.075 - s, -R * Math.cos(2 * PI * f) + 0.0]);
    const cloth = CP.Cloth(mesh, fabric, { ...base, self: true, selfGap: 0.0085, contact: 120, gap: 0.002, mu: 0.4, drag: 1 }), shape = CP.body.Shape(0.02);
    const prims = [[[0, 0.52, 0], [0, 0.30, -0.008], 0.052, 0.050, 0], [[0, 0.30, -0.008], [0, 0.085, 0], 0.050, 0.036, 0], [[0, 0.045, -0.035], [0, 0.075, 0.0], 0.038, 0.040, 0], [[0, 0.075, 0.005], [0, 0.032, 0.145], 0.040, 0.030, 0], [[0, 0.03, -0.04], [0, 0.028, 0.15], 0.030, 0.027, 0]];
    shape.set(prims); cloth.bodies.push(shape, floor(0)); let now = 0; const top = mesh.rows[0];
    const hold = () => { for (const i of top) { const f = mesh.sf[i][1]; cloth.pin(i, R * Math.sin(2 * PI * f), y0 + 0.075 - now, -R * Math.cos(2 * PI * f)); } }; hold(); jitter(cloth, 3e-4);
    return { cloth, mesh, prims, floor: 0, camera: { target: [0, 0.2, 0.02], distance: 0.95, yaw: 0.75, pitch: 0.1 },
      step(h1, amount) { now = ease(now, amount * 0.17, 0.10, h1); hold(); cloth.step(h1); },
      read() { const hem = mesh.rows[mesh.rows.length - 1]; let low = 1; for (const i of hem) low = Math.min(low, cloth.x[3 * i + 1]); const c = crease(cloth), top0 = cloth.x[3 * top[0] + 1]; return { drop: now, extra: Math.max(0, L - (top0 - low)), radius: c.radius, pin: cloth.stats.pin[1], weight: -cloth.stats.gravity[1], body: cloth.stats.body[1] }; } };
  }

  /* 4 ねじり: 胴を包む筒の上下を逆に回す */
  function twist(o) {
    const h = o.h || 0.0125, fabric = CP.atLoad(o.fabric, 10), L = 0.34, a = 0.134, b = 0.099, n = 720, cum = [0];
    for (let i = 0; i < n; i++) { const t = 2 * PI * i / n, u = 2 * PI * (i + 1) / n; cum.push(cum[i] + Math.hypot(a * (Math.sin(u) - Math.sin(t)), b * (Math.cos(u) - Math.cos(t)))); }
    const ease1 = 1.06, girth = cum[n] * ease1, at = f => { const s = f * cum[n]; let i = 0, j = n; while (j - i > 1) { const m = (i + j) >> 1; if (cum[m] <= s) i = m; else j = m; } const t = 2 * PI * (i + (s - cum[i]) / (cum[i + 1] - cum[i])) / n; return [a * ease1 * Math.sin(t), -b * ease1 * Math.cos(t)]; };
    const mesh = CP.mesh.flare(0, girth, L, h, (s, f) => { const p = at(f % 1); return [p[0], L / 2 - s, p[1]]; });
    const cloth = CP.Cloth(mesh, fabric, { ...base, self: true, selfGap: 0.010, contact: 60, gap: 0.002, mu: 0.3, drag: 2 }), shape = CP.body.Shape(0.03); let now = 0;
    const e = 0.036, r = 0.088, shown = [1, -1].map(s => [[s * e, L / 2 + 0.03, 0], [s * e * 0.8, 0, 0], r, r - 0.012, 0]).concat([1, -1].map(s => [[s * e * 0.8, 0, 0], [s * e, -L / 2 - 0.03, 0], r - 0.012, r, 0])); shape.set(shown); cloth.bodies.push(shape); const T = mesh.rows[0], U = mesh.rows[mesh.rows.length - 1];
    const ring = (row, y, w) => { const c = Math.cos(w), s = Math.sin(w); for (const i of row) { const p = at(mesh.sf[i][1]); cloth.pin(i, c * p[0] + s * p[1], y, -s * p[0] + c * p[1]); } }, hold = () => { ring(T, L / 2, now / 2); ring(U, -L / 2, -now / 2); };
    hold(); jitter(cloth, 3e-4);
    return { cloth, mesh, prims: shown, camera: { target: [0, 0, 0], distance: 0.85, yaw: 0.3, pitch: 0.1 },
      step(h1, amount) { now = ease(now, amount * 0.9, 0.7, h1); hold(); cloth.step(h1); },
      read() { const c = crease(cloth), slide = now * girth / (2 * PI); let P = 0, M = 0; for (let i = 0; i < cloth.n; i++) P = Math.max(P, cloth.pressure[i]); for (const i of T) M += cloth.x[3 * i + 2] * cloth.fPin[3 * i] - cloth.x[3 * i] * cloth.fPin[3 * i + 2]; return { angle: now * 180 / PI, shear: Math.atan2(slide, L) * 180 / PI, radius: c.radius, pressure: P, torque: Math.abs(M) }; } };
  }

  /* 5 吊りしわ: 正方形の布を 2 点で吊り、間隔を詰める（カウルネック、たるみ） */
  function cowl(o) {
    const S = 0.40, h = o.h || 0.012, fabric = CP.atLoad(o.fabric, 3), bias = (o.grain === undefined ? 45 : o.grain) * PI / 180, mesh = CP.mesh.sheet(S, S, h, (p, q) => [p - S / 2, -q, 0.0], bias);
    const cloth = CP.Cloth(mesh, fabric, { ...base, self: true, selfGap: 0.0095, contact: 40, drag: 1.2 }); let now = 0; const row = mesh.rows[0], ends = [row[0], row[1], row[row.length - 2], row[row.length - 1]];
    const hold = () => ends.forEach((i, k) => { const s = k < 2 ? -1 : 1, w = (S / 2 - now / 2); cloth.pin(i, s * (w - (k === 1 || k === 2 ? 0.7 * h : 0)), 0, 0); }); hold();
    for (let i = 0; i < cloth.n; i++) if (!cloth.pinned[i]) { const p = mesh.pq[i]; cloth.x[3 * i + 2] = 0.01 * Math.sin(PI * p[0] / S) * Math.exp(-p[1] / 0.12); } jitter(cloth, 2e-4);
    return { cloth, mesh, prims: [], camera: { target: [0, -0.21, 0], distance: 0.95, yaw: 0.35, pitch: 0.12 },
      step(h1, amount) { now = ease(now, amount * 0.20, 0.09, h1); hold(); cloth.step(h1); },
      read() { let sag = 0; for (const i of row) sag = Math.max(sag, -cloth.x[3 * i + 1]); const F = [0, 0, 0]; for (const k of [0, 1]) for (let a = 0; a < 3; a++) F[a] += cloth.fPin[3 * ends[k] + a]; let g = 0; for (let t = 0; t < cloth.nt; t++) g = Math.max(g, Math.abs(Math.asin(Math.max(-1, Math.min(1, cloth.strain(t)[2]))))); return { gap: S - now, sag, pull: Math.hypot(...F), weight: -cloth.stats.gravity[1], shear: g * 180 / PI, radius: crease(cloth).radius }; } };
  }

  /* 6 ドレープ試験 */
  function drapeTest(o) {
    const s = CP.drape.setup(CP.atLoad(o.fabric, 0), { h: o.h || 0.0075, seed: o.seed || 3, start: o.start === undefined ? 6 : o.start, solver: { drag: 1, tol: 1e-3, maxIter: 200 } }); let time = 0;
    return { ...s, prims: [], disk: { r: 0.09, y: -0.004 }, camera: { target: [0, -0.03, 0], distance: 0.62, yaw: 0.5, pitch: 0.55 },
      step(h1) { time += h1; s.cloth.options.gravity = CP.G0 * Math.min(1, time / 1.2); s.cloth.step(h1); },
      read() { const d = CP.drape.coefficient(s.cloth, s.options, 0.0015), f = CP.drape.folds(s.cloth, s.mesh), e = s.cloth.energy(); return { dc: d.dc, folds: f.count, measured: o.fabric.drape, measuredFolds: o.fabric.nodes, energy: e, settled: time > 1.5 && s.cloth.rms() < 1e-3 }; } };
  }

  /* 7 曲げ試験: 台から張り出した細い帯 */
  function cantilever(o) {
    const W = 0.025, h = o.h || 0.003, dir = o.grain ? 'bendWeft' : 'bendWarp', fabric = CP.atLoad(o.fabric, 0), c = CP.theory.bendingLength(fabric[dir], fabric.weight), L = Math.max(0.02, o.overhang === undefined ? 2 * c : o.overhang);
    const hs = Math.max(h, L / 60), nq = Math.max(8, Math.round(L / (hs * 0.8660254))), hq = L / nq, mesh = CP.mesh.sheet(W, L + 2 * hq, hs, (p, q) => [q - 2 * hq, 0, p - W / 2], o.grain ? 0 : -PI / 2);
    mesh.clamped = mesh.pq.map(p => p[1] <= 2.01 * hq ? 1 : 0); const cloth = CP.Cloth(mesh, fabric, { ...base, cn: 0, ct: 0, drag: 5, tol: 1e-5 }); for (const r of [0, 1, 2]) for (const i of mesh.rows[r]) cloth.pin(i, cloth.x[3 * i], 0, cloth.x[3 * i + 2]);
    const th = CP.theory.cantilever(L, fabric.weight, fabric[dir], 400);
    return { cloth, mesh, prims: [], line: th.pts.map(p => [p[0], p[1], W / 2 + 0.002]), desk: { w: W, l: 0.06 }, camera: { target: [L * 0.35, -L * 0.3, 0], distance: Math.max(0.16, L * 3.2), yaw: 0.35, pitch: 0.12 },
      step(h1) { cloth.step(h1); },
      read() { const row = mesh.rows[mesh.rows.length - 1]; let x = 0, y = 0; for (const i of row) { x += cloth.x[3 * i] / row.length; y += cloth.x[3 * i + 1] / row.length; } return { length: L, c, angle: Math.atan2(-y, x) * 180 / PI, theory: th.chord * 180 / PI, B: fabric[dir], settled: cloth.rms() < 1e-4 }; } };
  }

  /* 8 揺れの周期: 吊った布を傾けて放す */
  function swing(o) {
    const L = o.length || 0.4, W = Math.min(0.24, L * 0.6), h = o.h || 0.02, fabric = CP.atLoad(o.fabric, 2), a0 = 0.14, mesh = CP.mesh.sheet(W, L, h, (p, q) => [p - W / 2, -q, a0 * L * CP.theory.swingShape(1 - q / L)], 0);
    const cloth = CP.Cloth(mesh, fabric, { ...base, lossShear: 0.02, lossBend: 0.02, cn: o.air ? 1.2 : 0, ct: o.air ? 0.02 : 0, airLayer: o.air ? (o.airLayer === undefined ? 0.06 : o.airLayer) : 0, tol: 1e-4 }); for (const i of mesh.rows[0]) cloth.pin(i, cloth.x[3 * i], 0, 0);
    const last = mesh.rows[mesh.rows.length - 1], trace = []; let time = 0; const mean = () => last.reduce((s, i) => s + cloth.x[3 * i + 2], 0) / last.length;
    return { cloth, mesh, prims: [], trace, camera: { target: [0, -L * 0.5, 0], distance: Math.max(0.5, L * 2.3), yaw: 1.15, pitch: 0.05 },
      step(h1) { cloth.step(h1); time += h1; trace.push([time, mean()]); },
      read() { // ゼロを横切る時刻の間隔から周期を測る
        const z = []; for (let k = 1; k < trace.length; k++) { const a = trace[k - 1], b = trace[k]; if (a[1] * b[1] < 0) z.push(a[0] + (b[0] - a[0]) * a[1] / (a[1] - b[1])); }
        const m = Math.min(z.length - 1, 4); return { length: L, period: m >= 1 ? 2 * (z[m] - z[0]) / m : null, theory: CP.theory.swingPeriod(L), stride: null, time }; } };
  }

  CP.scenes = { pull, elbow, stack, twist, cowl, drapeTest, cantilever, swing, principal, crease };
})(globalThis.CP = globalThis.CP || {});
