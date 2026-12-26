/* 体。骨格の点に丸い円錐を張り、滑らかにつないだ距離関数として布に渡す。
   座標は本人の左が +X、上が +Y、前が +Z。原点は骨盤の真下の床。長さ m。
   骨格の動きは gait-motion-lab (na-bey, MIT) の F01 歩行・走行を周期フーリエ級数にしたもの。 */
(function (CP) {
  'use strict';
  const PI2 = Math.PI / 2, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => mul(a, 1 / (len(a) || 1)), lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  /** 周期の位相 [0,1) での骨格の点。戻り値は {名前: [x,y,z] m} */
  function gaitPose(gait, mode, phase) {
    const c = gait.clips[mode], H = gait.harmonics, W = 2 * H + 1, cs = [], sn = [], P = {};
    for (let k = 1; k <= H; k++) { cs.push(Math.cos(2 * Math.PI * k * phase)); sn.push(Math.sin(2 * Math.PI * k * phase)); }
    gait.names.forEach((name, j) => {
      const q = [0, 0, 0];
      for (let a = 0; a < 3; a++) { const o = (3 * j + a) * W; let s = c.coef[o]; for (let k = 1; k <= H; k++) s += c.coef[o + k] * cs[k - 1] + c.coef[o + H + k] * sn[k - 1]; q[a] = s * 1e-5; }
      P[name] = q;
    });
    return P;
  }
  /** 両脚をそろえた立ち姿。上体は歩行の平均姿勢、脚は骨の長さを保って伸ばす */
  function standPose(gait) {
    const A = gaitPose(gait, 'walk', 0), B = gaitPose(gait, 'walk', 0.5), P = {};
    for (const k of gait.names) P[k] = [0, 0, 0];
    for (let i = 0; i < 24; i++) { const Q = gaitPose(gait, 'walk', i / 24); for (const k of gait.names) P[k] = add(P[k], mul(Q[k], 1 / 24)); }
    for (const k of gait.names) { // 左右対称にする
      if (!k.includes('.L')) { if (!k.includes('.R')) P[k][0] = 0; continue; }
      const r = k.replace('.L', '.R'), m = [(P[k][0] - P[r][0]) / 2, (P[k][1] + P[r][1]) / 2, (P[k][2] + P[r][2]) / 2]; P[k] = m; P[r] = [-m[0], m[1], m[2]];
    }
    const thigh = len(sub(A['shin.L'], A['thigh.L'])), shin = len(sub(A['foot.L'], A['shin.L'])), ankle = 0.075, z = P['thigh.L'][2];
    const lift = ankle + shin + thigh - P['thigh.L'][1];
    for (const k of gait.names) if (!/thigh|shin|foot|heel|toe/.test(k)) P[k][1] += lift;
    for (const s of [1, -1]) { const e = s > 0 ? '.L' : '.R', x = P['thigh.L'][0];
      P['thigh' + e] = [s * x, ankle + shin + thigh, z]; P['shin' + e] = [s * (x - 0.012), ankle + shin, z + 0.012]; P['foot' + e] = [s * (x - 0.022), ankle, z - 0.012];
      P['heel' + e] = [s * (x - 0.022), 0.005, z - 0.045]; P['toe' + e] = [s * (x - 0.008), 0.02, z + 0.115]; P['toe' + e + '_end'] = [s * (x - 0.004), 0.015, z + 0.165]; }
    void B; return P;
  }
  function turnPose(P, angle) { const c = Math.cos(angle), s = Math.sin(angle), Q = {}; for (const k in P) { const p = P[k]; Q[k] = [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]; } return Q; }

  /** 骨盤と腰（ウエスト）の座標系。軸は [左, 上, 前] */
  function frames(P) {
    const ex = unit(sub(P['thigh.L'], P['thigh.R']));
    let f = sub(mul(add(P['asis.L'], P['asis.R']), 0.5), P.sacrum); f = unit(sub(f, mul(ex, f[0] * ex[0] + f[1] * ex[1] + f[2] * ex[2])));
    const up = cross(f, ex), waist = lerp(P.L3, P.L1, 0.25); let wy = unit(sub(P.L1, P.L5));
    const wx = unit(sub(ex, mul(wy, ex[0] * wy[0] + ex[1] * wy[1] + ex[2] * wy[2]))), wz = cross(wx, wy);
    return { pelvis: { o: P.hips, x: ex, y: up, z: f }, waist: { o: waist, x: wx, y: wy, z: wz } };
  }
  const at = (F, x, y, z) => [F.o[0] + F.x[0] * x + F.y[0] * y + F.z[0] * z, F.o[1] + F.x[1] * x + F.y[1] * y + F.z[1] * z, F.o[2] + F.x[2] * x + F.y[2] * y + F.z[2] * z];

  /** 丸い円錐の並び [a, b, 半径a, 半径b, 組]。組 0 = 胴、1 = 左脚、2 = 右脚、3 = 左腕、4 = 右腕。6 番目が true なら描画だけに使う */
  function flesh(P) {
    const { pelvis: H, waist: W } = frames(P), L = [];
    for (const s of [1, -1]) {
      const e = s > 0 ? '.L' : '.R', g = s > 0 ? 1 : 2;
      L.push([at(H, s * 0.062, 0.005, 0.0), at(W, s * 0.040, 0, 0.004), 0.093, 0.069, 0]);
      L.push([at(H, s * 0.055, -0.015, -0.040), at(H, s * 0.050, 0.055, -0.028), 0.082, 0.070, 0]);   // 臀部
      L.push([at(W, s * 0.040, 0, 0.004), lerp(P.lower_chest, at({ ...W, o: P.mid_chest }, s * 0.060, 0.02, 0.012), 0.9), 0.069, 0.080, 0]);
      const knee = P['shin' + e], hip = P['thigh' + e], ankle = P['foot' + e], ax = unit(sub(knee, hip));
      L.push([add(hip, mul(ax, 0.045)), knee, 0.080, 0.053, g]);
      const back = unit(cross(sub(ankle, knee), H.x)), calf = add(lerp(knee, ankle, 0.30), mul(back, 0.012));
      L.push([knee, calf, 0.053, 0.052, g]); L.push([calf, ankle, 0.052, 0.033, g]);
      L.push([lerp(P['heel' + e], ankle, 0.35), lerp(P['toe' + e], P['toe' + e + '_end'], 0.3), 0.034, 0.026, g]);
      L.push([P['upper_arm' + e], P['forearm' + e], 0.042, 0.034, g + 2, true]); L.push([P['forearm' + e], P['hand' + e], 0.034, 0.024, g + 2, true]); L.push([P['hand' + e], P['hand' + e + '_end'], 0.026, 0.018, g + 2, true]);
      L.push([at({ ...W, o: P.chest }, s * 0.035, 0.03, 0), P['upper_arm' + e], 0.055, 0.044, 0, true]);
      L.push([lerp(P.lower_chest, at({ ...W, o: P.mid_chest }, s * 0.060, 0.02, 0.012), 0.9), at({ ...W, o: P.chest }, s * 0.055, 0.02, 0.005), 0.080, 0.068, 0, true]);
L.push([at({ ...W, o: P.mid_chest }, s * 0.052, 0.045, 0.028), at({ ...W, o: P.lower_chest }, s * 0.046, 0.0, 0.016), 0.074, 0.062, 0, true]);
    }
    L.push([P.neck, P.head, 0.045, 0.042, 0, true]); const hc = lerp(P.head, P.head_end, 0.55);
    L.push([add(lerp(P.head, P.head_end, 0.15), [0, 0, 0.012]), hc, 0.058, 0.078, 0, true]);
    return L;
  }

  /** 距離関数と接触点の速度。prims0 → prims1 を dt 秒で動いた速さを使う */
  function Shape(blend, everything) {
    const k = blend === undefined ? 0.035 : blend; let cur = [], vel = [], pre = [];
    const g = { d: 0, x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 };
    function set(prims, prev, h) {
      const use = p => everything || !p[5]; cur = prims.filter(use); const old = prev ? prev.filter(use) : null;
      vel = cur.map((p, i) => old ? [mul(sub(p[0], old[i][0]), 1 / h), mul(sub(p[1], old[i][1]), 1 / h)] : [[0, 0, 0], [0, 0, 0]]);
      pre = cur.map(p => { const ba = sub(p[1], p[0]), l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2, rr = p[2] - p[3]; return { a: p[0], b: p[1], ba, l2, l: Math.sqrt(l2), rr, s: Math.sqrt(Math.max(0, l2 - rr * rr)) / Math.sqrt(l2), ra: p[2], rb: p[3], g: p[4] }; });
    }
    function cone(i, x, y, z, out) {
      const c = pre[i], px = x - c.a[0], py = y - c.a[1], pz = z - c.a[2], q = px * c.ba[0] + py * c.ba[1] + pz * c.ba[2], tx = px - c.ba[0] * q / c.l2, ty = py - c.ba[1] * q / c.l2, tz = pz - c.ba[2] * q / c.l2;
      const rad = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-9, ax = q / c.l, sn = c.rr / c.l;
      const foot = (ax - rad * sn / c.s) / c.l; // 表面の法線を軸まで延ばした位置
      let t = foot; if (t < 0) t = 0; else if (t > 1) t = 1;
      if (foot > 0 && foot < 1) { out.d = rad * c.s + ax * sn - c.ra; out.x = tx / rad * c.s + c.ba[0] / c.l * sn; out.y = ty / rad * c.s + c.ba[1] / c.l * sn; out.z = tz / rad * c.s + c.ba[2] / c.l * sn; }
      else { const ex = t ? x - c.b[0] : px, ey = t ? y - c.b[1] : py, ez = t ? z - c.b[2] : pz, e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9; out.d = e - (t ? c.rb : c.ra); out.x = ex / e; out.y = ey / e; out.z = ez / e; }
      const v = vel[i]; out.a = v[0][0] + (v[1][0] - v[0][0]) * t; out.b = v[0][1] + (v[1][1] - v[0][1]) * t; out.c = v[0][2] + (v[1][2] - v[0][2]) * t;
    }
    const tmp = { ...g }, G = [0, 1, 2, 3, 4].map(() => ({ ...g })), trunk = { ...g }, mix = (p, q, kk) => { // 多項式の滑らかな最小値
      const e = Math.max(0, kk - Math.abs(p.d - q.d)) / kk; let w = e / 2; if (q.d < p.d) w = 1 - w; const d = Math.min(p.d, q.d) - e * e * kk / 4;
      p.x += (q.x - p.x) * w; p.y += (q.y - p.y) * w; p.z += (q.z - p.z) * w; p.a += (q.a - p.a) * w; p.b += (q.b - p.b) * w; p.c += (q.c - p.c) * w; p.d = d; };
    function query(x, y, z, reach, out) {
      const lim = reach + 0.03; let any = false; for (const q of G) q.d = 1e3;
      for (let i = 0; i < pre.length; i++) { const c = pre[i], dx = x - (c.a[0] + c.b[0]) / 2, dy = y - (c.a[1] + c.b[1]) / 2, dz = z - (c.a[2] + c.b[2]) / 2, R = c.l / 2 + Math.max(c.ra, c.rb) + lim + 0.03; if (dx * dx + dy * dy + dz * dz > R * R) continue;
        cone(i, x, y, z, tmp); const q = G[c.g]; if (q.d > 100) Object.assign(q, tmp); else mix(q, tmp, c.g ? 0.010 : k); any = true; }
      if (!any) return false; const T = G[0]; let r = null;
      if (T.d < 100) Object.assign(trunk, T);
      for (let q = 1; q < 5; q++) { const A = G[q]; if (A.d > 100) continue; if (trunk.d < 100 && T.d < 100) mix(A, trunk, k); if (!r || A.d < r.d) r = A; }
      if (!r || (T.d < 100 && T.d < r.d)) r = T;
      if (r.d >= reach) { out.d = r.d; return false; }
      const l = Math.sqrt(r.x * r.x + r.y * r.y + r.z * r.z) || 1; out.d = r.d; out.nx = r.x / l; out.ny = r.y / l; out.nz = r.z / l; out.vx = r.a; out.vy = r.b; out.vz = r.c; out.mu = 1; return true;
    }
    return { set, query, mu: 1 };
  }

  /** 描画用の表面。円錐ごとの網目を、滑らかにつないだ表面まで押し出す。[x,y,z,nx,ny,nz] の列 */
  const SEG = 20, RING = 11;
  function skin(prims, blend) {
    const S = Shape(blend, true), hit = {}, out = new Float32Array(prims.length * (RING + 1) * SEG * 6); S.set(prims); let o = 0;
    for (const [a, b, ra, rb] of prims) {
      const ax = unit(sub(b, a)), u = unit(cross(ax, Math.abs(ax[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1])), v = cross(ax, u);
      for (let i = 0; i <= RING; i++) { // 両端は半球
        const q = i / RING; let c, r; if (i < 3) { const t = (i / 3) * PI2; c = add(a, mul(ax, -ra * Math.cos(t))); r = ra * Math.sin(t); } else if (i > RING - 3) { const t = ((RING - i) / 3) * PI2; c = add(b, mul(ax, rb * Math.cos(t))); r = rb * Math.sin(t); } else { const t = (i - 3) / (RING - 6); c = lerp(a, b, t); r = ra + (rb - ra) * t; } void q;
        for (let k = 0; k < SEG; k++) {
          const w = 2 * Math.PI * k / SEG, cw = Math.cos(w) * r, sw = Math.sin(w) * r; let x = c[0] + u[0] * cw + v[0] * sw, y = c[1] + u[1] * cw + v[1] * sw, z = c[2] + u[2] * cw + v[2] * sw;
          for (let it = 0; it < 6; it++) { S.query(x, y, z, 9, hit); if (Math.abs(hit.d) < 1e-4 || (!it && hit.d < -0.045)) break; // 深く埋まった点は隠れるので動かさない
            x -= hit.d * hit.nx; y -= hit.d * hit.ny; z -= hit.d * hit.nz; }
          if (i < 3 || i > RING - 3) { x -= 8e-4 * hit.nx; y -= 8e-4 * hit.ny; z -= 8e-4 * hit.nz; } // 端の半球は隣の部位にわずかに沈め、面の重なりを避ける
          out[o++] = x; out[o++] = y; out[o++] = z; out[o++] = hit.nx; out[o++] = hit.ny; out[o++] = hit.nz;
        }
      }
    }
    return out;
  }
  function skinIndex(count) { const id = []; for (let p = 0; p < count; p++) { const o = p * (RING + 1) * SEG; for (let i = 0; i < RING; i++) for (let k = 0; k < SEG; k++) { const a = o + i * SEG + k, b = o + i * SEG + (k + 1) % SEG; id.push(a, b, b + SEG, a, b + SEG, a + SEG); } } return id; }

  /** ウエスト面で体表の輪郭を取り、周長が均等になるよう n 点に割る。[左, 前] の局所座標 [m] */
  function waistCurve(P, ease, height) {
    const W = frames(P).waist, S = Shape(); S.set(flesh(P)); const M = 360, r = [], hit = {}, y0 = height || 0;
    for (let i = 0; i < M; i++) { const a = 2 * Math.PI * i / M - Math.PI / 2, c = Math.cos(a), s = Math.sin(a); let q = 0.30; for (let k = 0; k < 60; k++) { const p = at(W, c * q, y0, s * q); S.query(...p, 9, hit); q -= hit.d * 0.9; if (Math.abs(hit.d) < 1e-5) break; } r.push([c * (q + ease), s * (q + ease)]); }
    const cum = [0]; for (let i = 0; i < M; i++) cum.push(cum[i] + Math.hypot(r[(i + 1) % M][0] - r[i][0], r[(i + 1) % M][1] - r[i][1]));
    const girth = cum[M];
    /** f = 0 が後ろ中心、右回りに 1 周（上から見て左へ回る） */
    const point = f => { const s = ((f % 1) + 1) % 1 * girth; let i = 0, j = M; while (j - i > 1) { const m = (i + j) >> 1; if (cum[m] <= s) i = m; else j = m; } const u = (s - cum[i]) / (cum[i + 1] - cum[i]), a = r[i], b = r[(i + 1) % M]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
    return { girth, point };
  }
  /** 水平断面の周長 [m]（採寸用）。体の前後左右から包んだひもの長さではなく、輪郭の長さ */
  function girthAt(P, y, group) {
    const S = Shape(); S.set(flesh(P).filter(p => group === undefined || p[4] === group)); const c0 = group ? null : P.hips, hit = {}, M = 360; const cx = c0 ? c0[0] : 0, cz = c0 ? c0[2] : 0; const pts = [];
    for (let i = 0; i < M; i++) { const a = 2 * Math.PI * i / M; let q = 0.4; for (let k = 0; k < 80; k++) { S.query(cx + Math.cos(a) * q, y, cz + Math.sin(a) * q, 9, hit); q -= hit.d * 0.9; if (Math.abs(hit.d) < 1e-5) break; } pts.push([q * Math.cos(a), q * Math.sin(a)]); }
    let s = 0, w = 0, d = 0; pts.forEach((p, i) => { const b = pts[(i + 1) % M]; s += Math.hypot(b[0] - p[0], b[1] - p[1]); w = Math.max(w, Math.abs(p[0])); d = Math.max(d, Math.abs(p[1])); }); return { girth: s, halfWidth: w, halfDepth: d };
  }
  CP.body = { gaitPose, standPose, turnPose, frames, at, flesh, Shape, skin, skinIndex, waistCurve, girthAt, vec: { sub, add, mul, cross, len, unit, lerp } };
})(globalThis.CP = globalThis.CP || {});
