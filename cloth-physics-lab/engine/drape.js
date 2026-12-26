/* Cusick ドレープ試験: 直径 30 cm の布を直径 18 cm の円盤に載せ、影の面積を測る */
(function (CP) {
  'use strict';
  function random(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  function setup(fabric, opt) {
    const o = Object.assign({ R: 0.15, support: 0.09, h: 0.0075, seed: 1, start: 0 }, opt || {}), rnd = random(o.seed * 7919 + 13);
    // 円盤の縁に節点の輪が来るように間隔を合わせる
    const h = o.support / Math.round(o.support / o.h), mesh = CP.mesh.disk(o.R, o.R / Math.round(o.R / h), (p, q) => [p, 0, q]);
    mesh.clamped = mesh.pq.map(p => Math.hypot(p[0], p[1]) <= o.support + 1e-6 ? 1 : 0);
    const cloth = CP.Cloth(mesh, fabric, Object.assign({ airLayer: 0, cn: 1.2, lossShear: 0.02, lossBend: 0.02, tol: 1e-4 }, o.solver || {}));
    // 折り山の位相だけを決める、ごく小さな初期の凹凸（最大 0.5 mm）
    const waves = Array.from({ length: 10 }, (_, k) => [k + 2, rnd() * 2 * Math.PI, rnd()]);
    for (let i = 0; i < cloth.n; i++) {
      const X = cloth.x[3 * i], Z = cloth.x[3 * i + 2], r = Math.hypot(X, Z);
      if (r <= o.support + 1e-6) cloth.pin(i, X, 0, Z);
      else { const a = Math.atan2(Z, X); let y = 0; for (const w of waves) y += w[2] * Math.sin(w[0] * a + w[1]); const g = (r - o.support) / (o.R - o.support); cloth.x[3 * i + 1] = g * (1e-4 * y + (o.start ? 0.006 * Math.cos(o.start * a) - 0.004 : 0)); }
    }
    cloth.rest(); return { cloth, mesh, options: o };
  }

  /** 影の面積（上からの投影）を 1 mm 格子で数え、ドレープ係数を返す */
  function coefficient(cloth, o, cellSize) {
    const c = cellSize || 0.001, N = Math.ceil(2 * o.R * 1.04 / c), grid = new Uint8Array(N * N), x = cloth.x, off = N * c / 2;
    for (let t = 0; t < cloth.nt; t++) {
      const i = 3 * cloth.tris[3 * t], j = 3 * cloth.tris[3 * t + 1], k = 3 * cloth.tris[3 * t + 2];
      const ax = x[i] + off, az = x[i + 2] + off, bx = x[j] + off, bz = x[j + 2] + off, cx = x[k] + off, cz = x[k + 2] + off, det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-12) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / c)), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx) / c)), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz) / c)), z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz, cz) / c));
      for (let q = z0; q <= z1; q++) for (let p = x0; p <= x1; p++) {
        if (grid[q * N + p]) continue; const X = (p + 0.5) * c, Z = (q + 0.5) * c;
        const u = ((bx - X) * (cz - Z) - (cx - X) * (bz - Z)) / det, v = ((cx - X) * (az - Z) - (ax - X) * (cz - Z)) / det;
        if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) grid[q * N + p] = 1;
      }
    }
    let a = 0; for (const g of grid) a += g; a *= c * c;
    const inner = Math.PI * o.support ** 2, outer = Math.PI * o.R ** 2;
    return { dc: (a - inner) / (outer - inner), shadow: a };
  }

  /** 裾の輪郭 r(角度) から折り山を数える。振幅 4 mm 未満の凹凸は山としない */
  function folds(cloth, mesh) {
    const ring = mesh.rings[mesh.rings.length - 1], r = ring.map(i => Math.hypot(cloth.x[3 * i], cloth.x[3 * i + 2])), m = r.length;
    const peaks = []; let dir = 0, ref = r[0], count = 0, start = r.indexOf(Math.min(...r)); let hi = -1, lo = r[start]; ref = lo; let up = true, at = start; hi = lo;
    for (let q = 1; q <= m; q++) { const v = r[(start + q) % m]; if (up) { if (v > hi) { hi = v; at = (start + q) % m; } else if (hi - v > 0.004) { if (hi - lo > 0.004) { peaks.push({ index: at, r: hi }); } up = false; lo = v; } } else { if (v < lo) lo = v; else if (v - lo > 0.004) { up = true; hi = v; at = (start + q) % m; } } }
    return { count: peaks.length, peaks, max: Math.max(...r), min: Math.min(...r) };
  }
  CP.drape = { setup, coefficient, folds, random };
})(globalThis.CP = globalThis.CP || {});
