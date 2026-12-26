/* 布の力学。質量 kg、長さ m、力 N、時間 s。
   膜: たて・よこの伸び、せん断（三角形ごと、布目座標）
   曲げ: 三角形とその隣 3 枚から曲率テンソルを求める回転自由度なしの要素。布目方向ごとに剛さが違う
   空気: 面に垂直な抗力、接線方向の摩擦、一緒に動く空気の質量
   接触: 体（距離関数）と布どうし。クーロン摩擦
   時間: 2 次の後退差分（BDF2）。連立方程式は前処理つき共役勾配法 */
(function (CP) {
  'use strict';
  const G0 = 9.80665, RHO_AIR = 1.2;

  function Cloth(mesh, fabric, options) {
    const o = Object.assign({ gravity: G0, wind: [0, 0, 0], cn: 1.2, ct: 0.02, airLayer: 0, lossShear: 0.02, lossBend: 0.02, lossStretch: 0.0,
      mu: 0.4, contact: 400, gap: 0.002, self: false, selfGap: 0, muSelf: 0.3, newton: 1, tol: 1e-4, maxIter: 300, drag: 0 }, options || {});
    const n = mesh.x.length / 3, tris = mesh.tris, nt = tris.length / 3, uv = mesh.uv;
    const x = Float64Array.from(mesh.x), v = new Float64Array(3 * n), xp = Float64Array.from(x), vp = new Float64Array(3 * n);
    const mass = new Float64Array(n), nodeArea = new Float64Array(n), area = new Float64Array(nt);
    const gb = new Float64Array(3 * nt), gc = new Float64Array(3 * nt);     // 形状関数の u, v 微分
    for (let t = 0; t < nt; t++) {
      const u0 = uv[6 * t], v0 = uv[6 * t + 1], u1 = uv[6 * t + 2], v1 = uv[6 * t + 3], u2 = uv[6 * t + 4], v2 = uv[6 * t + 5];
      const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (!(Math.abs(d) > 1e-14)) throw new Error('つぶれた三角形があります: ' + t);
      area[t] = Math.abs(d) / 2;
      gb[3 * t] = (v1 - v2) / d; gb[3 * t + 1] = (v2 - v0) / d; gb[3 * t + 2] = (v0 - v1) / d;
      gc[3 * t] = (u2 - u1) / d; gc[3 * t + 1] = (u0 - u2) / d; gc[3 * t + 2] = (u1 - u0) / d;
      for (let k = 0; k < 3; k++) nodeArea[tris[3 * t + k]] += area[t] / 3;
    }
    for (let i = 0; i < n; i++) mass[i] = fabric.weight * nodeArea[i];
    const adj = CP.mesh.adjacency(tris);

    // ---- 疎行列の骨組み（膜: 3×3 ブロック、曲げ: スカラー） ----
    const edgeId = new Map(), ei = [], ej = [], triEdge = new Int32Array(3 * nt), triFlip = new Uint8Array(3 * nt);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const a = tris[3 * t + k], b = tris[3 * t + (k + 1) % 3], lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 1048576 + hi;
      let e = edgeId.get(key); if (e === undefined) { e = ei.length; edgeId.set(key, e); ei.push(lo); ej.push(hi); }
      triEdge[3 * t + k] = e; triFlip[3 * t + k] = a === lo ? 0 : 1;
    }
    const ne = ei.length, EI = Int32Array.from(ei), EJ = Int32Array.from(ej), D = new Float64Array(9 * n), O = new Float64Array(9 * ne);

    /* 曲率。各辺で「自分と隣の勾配の平均」を取り、三角形の周りで法線方向に足し合わせる（発散定理）。
       κ_ab = (1/A) Σ_辺 L n_b · ½(∂x/∂a|自分 + ∂x/∂a|隣)。自分の分は閉曲線なので消える。
       隣の布目座標が違うとき（縫い目）は、共有する辺が重なるように回してから足す。 */
    const patchNode = new Int32Array(6 * nt).fill(-1), patchW = new Float64Array(18 * nt);
    /* mesh.clamped: 平らな台に固定した節点。台に載った三角形は曲がらず、縁の傾きは平均ではなく台の傾きそのものになる。
       これを入れないと台の内側まで曲がり、張り出しが網目の 4 割ほど長い布と同じ結果になる */
    const held = mesh.clamped ? Uint8Array.from({ length: nt }, (_, t) => mesh.clamped[tris[3 * t]] && mesh.clamped[tris[3 * t + 1]] && mesh.clamped[tris[3 * t + 2]] ? 1 : 0) : new Uint8Array(nt);
    (function buildCurvature() {
      for (let t = 0; t < nt; t++) {
        for (let k = 0; k < 3; k++) patchNode[6 * t + k] = tris[3 * t + k];
        if (held[t]) continue;
        for (let k = 0; k < 3; k++) {
          const nb = adj.opp[3 * t + k]; if (nb < 0) continue;
          const kb = adj.oppV[3 * t + k]; patchNode[6 * t + 3 + k] = tris[3 * nb + kb];
          const a = (k + 1) % 3, b = (k + 2) % 3;
          const eu = uv[6 * t + 2 * b] - uv[6 * t + 2 * a], ev = uv[6 * t + 2 * b + 1] - uv[6 * t + 2 * a + 1];
          // 外向き法線 × 長さ
          let nu = ev, nv = -eu; const cu = uv[6 * t + 2 * k] - uv[6 * t + 2 * a], cv = uv[6 * t + 2 * k + 1] - uv[6 * t + 2 * a + 1];
          if (nu * cu + nv * cv > 0) { nu = -nu; nv = -nv; }
          // 隣の側で同じ辺を探し、回転を求める
          let a2 = -1, b2 = -1;
          for (let q = 0; q < 3; q++) { if (q === kb) continue; if (tris[3 * nb + q] === tris[3 * t + a] && a2 < 0) a2 = q; else b2 = q; }
          const fu = uv[6 * nb + 2 * b2] - uv[6 * nb + 2 * a2], fv = uv[6 * nb + 2 * b2 + 1] - uv[6 * nb + 2 * a2 + 1], ff = fu * fu + fv * fv;
          const c = (eu * fu + ev * fv) / ff, s = (ev * fu - eu * fv) / ff;
          for (let q = 0; q < 3; q++) {
            const gu = gb[3 * nb + q], gv = gc[3 * nb + q], Gu = c * gu - s * gv, Gv = s * gu + c * gv, f = (held[nb] ? 2 : 1) / (2 * area[t]);
            const id = q === kb ? 3 + k : (q === a2 ? a : b);
            patchW[18 * t + 3 * id] += f * Gu * nu; patchW[18 * t + 3 * id + 1] += f * Gv * nv;
            patchW[18 * t + 3 * id + 2] += f * 0.5 * (Gu * nv + Gv * nu);
          }
          // 自由端のある三角形では自分の勾配も完全には消えないので、隣のある辺についてだけ引く
          for (let q = 0; q < 3; q++) {
            const gu = gb[3 * t + q], gv = gc[3 * t + q], f = (held[nb] ? -2 : -1) / (2 * area[t]);
            patchW[18 * t + 3 * q] += f * gu * nu; patchW[18 * t + 3 * q + 1] += f * gv * nv; patchW[18 * t + 3 * q + 2] += f * 0.5 * (gu * nv + gv * nu);
          }
        }
      }
    })();
    const pairId = new Map(), bi = [], bj = [], KB = [], KBd = new Float64Array(n);
    (function buildBending() {
      const B1 = fabric.bendWarp, B2 = fabric.bendWeft, Bt = fabric.bendTwist === undefined ? 0.5 * Math.sqrt(B1 * B2) : fabric.bendTwist;
      for (let t = 0; t < nt; t++) for (let p = 0; p < 6; p++) {
        const i = patchNode[6 * t + p]; if (i < 0) continue;
        const a0 = patchW[18 * t + 3 * p], a1 = patchW[18 * t + 3 * p + 1], a2 = patchW[18 * t + 3 * p + 2];
        for (let q = p; q < 6; q++) {
          const j = patchNode[6 * t + q]; if (j < 0) continue;
          const w = area[t] * (B1 * a0 * patchW[18 * t + 3 * q] + B2 * a1 * patchW[18 * t + 3 * q + 1] + 4 * Bt * a2 * patchW[18 * t + 3 * q + 2]);
          if (i === j) { KBd[i] += p === q ? w : 2 * w; continue; }
          const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * 1048576 + hi; let e = pairId.get(key);
          if (e === undefined) { e = bi.length; pairId.set(key, e); bi.push(lo); bj.push(hi); KB.push(0); }
          KB[e] += w;
        }
      }
    })();
    const nb2 = bi.length, BI = Int32Array.from(bi), BJ = Int32Array.from(bj), KBo = Float64Array.from(KB);

    // ---- 作業領域 ----
    const f = new Float64Array(3 * n), rhs = new Float64Array(3 * n), dv = new Float64Array(3 * n), r = new Float64Array(3 * n), z = new Float64Array(3 * n), p = new Float64Array(3 * n), Ap = new Float64Array(3 * n), P = new Float64Array(9 * n);
    const xh = new Float64Array(3 * n), vh = new Float64Array(3 * n), x0 = new Float64Array(3 * n), v0 = new Float64Array(3 * n), pinned = new Uint8Array(n), pinX = new Float64Array(3 * n);
    const fAir = new Float64Array(3 * n), fBody = new Float64Array(3 * n), fPin = new Float64Array(3 * n), fSelf = new Float64Array(3 * n), pressure = new Float64Array(n);
    const Ma = new Float64Array(9 * n), HA = new Float64Array(9 * n), HB = new Float64Array(9 * n), aH = new Float64Array(3 * n);
    const tension = new Float64Array(3 * nt);          // たて張力、よこ張力、せん断力 [N/m]
    let time = 0, dtPrev = 0, steps = 0, iterations = 0, contacts = 0, pairs = new Int32Array(2048), pairK = new Float64Array(9 * 1024), nPairs = 0;
    const bodies = [];
    const stats = { gravity: [0, 0, 0], air: [0, 0, 0], body: [0, 0, 0], pin: [0, 0, 0], inertia: [0, 0, 0], momentum: [0, 0, 0], residual: [0, 0, 0] };

    const kuT = fabric.stretchWarp, kvT = fabric.stretchWeft, Gs = fabric.shear;

    /** 位置 X と速度 V での力 f と、行列 (γ²K + γC) を組む */
    function assemble(X, V, gam) {
      f.fill(0); D.fill(0); O.fill(0); fAir.fill(0); fBody.fill(0); fSelf.fill(0); pressure.fill(0); Ma.fill(0); HA.fill(0); HB.fill(0);
      const g2 = gam * gam, ls = o.lossShear, lt = o.lossStretch, cAdd = RHO_AIR * o.airLayer;
      const wx = o.wind[0], wy = o.wind[1], wz = o.wind[2];
      for (let t = 0; t < nt; t++) {
        const A = area[t], i0 = 3 * tris[3 * t], i1 = 3 * tris[3 * t + 1], i2 = 3 * tris[3 * t + 2];
        const b0 = gb[3 * t], b1 = gb[3 * t + 1], b2 = gb[3 * t + 2], c0 = gc[3 * t], c1 = gc[3 * t + 1], c2 = gc[3 * t + 2];
        const x00 = X[i0], x01 = X[i0 + 1], x02 = X[i0 + 2], x10 = X[i1], x11 = X[i1 + 1], x12 = X[i1 + 2], x20 = X[i2], x21 = X[i2 + 1], x22 = X[i2 + 2];
        const ux = b0 * x00 + b1 * x10 + b2 * x20, uy = b0 * x01 + b1 * x11 + b2 * x21, uz = b0 * x02 + b1 * x12 + b2 * x22;
        const wvx = c0 * x00 + c1 * x10 + c2 * x20, wvy = c0 * x01 + c1 * x11 + c2 * x21, wvz = c0 * x02 + c1 * x12 + c2 * x22;
        const lu = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-9, lv = Math.sqrt(wvx * wvx + wvy * wvy + wvz * wvz) || 1e-9;
        const nux = ux / lu, nuy = uy / lu, nuz = uz / lu, nvx = wvx / lv, nvy = wvy / lv, nvz = wvz / lv;
        const eu = lu - 1, ev = lv - 1, s = ux * wvx + uy * wvy + uz * wvz;
        const v00 = V[i0], v01 = V[i0 + 1], v02 = V[i0 + 2], v10 = V[i1], v11 = V[i1 + 1], v12 = V[i1 + 2], v20 = V[i2], v21 = V[i2 + 1], v22 = V[i2 + 2];
        const s0x = b0 * wvx + c0 * ux, s0y = b0 * wvy + c0 * uy, s0z = b0 * wvz + c0 * uz;
        const s1x = b1 * wvx + c1 * ux, s1y = b1 * wvy + c1 * uy, s1z = b1 * wvz + c1 * uz;
        const s2x = b2 * wvx + c2 * ux, s2y = b2 * wvy + c2 * uy, s2z = b2 * wvz + c2 * uz;
        const sd = s0x * v00 + s0y * v01 + s0z * v02 + s1x * v10 + s1y * v11 + s1z * v12 + s2x * v20 + s2y * v21 + s2z * v22;
        let Tu = kuT * eu, Tv = kvT * ev; const Ku = kuT, Kv = kvT;
        tension[3 * t] = Tu; tension[3 * t + 1] = Tv; tension[3 * t + 2] = Gs * s;
        if (lt) {
          Tu += lt * Ku * (nux * (b0 * v00 + b1 * v10 + b2 * v20) + nuy * (b0 * v01 + b1 * v11 + b2 * v21) + nuz * (b0 * v02 + b1 * v12 + b2 * v22));
          Tv += lt * Kv * (nvx * (c0 * v00 + c1 * v10 + c2 * v20) + nvy * (c0 * v01 + c1 * v11 + c2 * v21) + nvz * (c0 * v02 + c1 * v12 + c2 * v22));
        }
        const S = Gs * (s + ls * sd), aU = A * Tu, aV = A * Tv, aS = A * S;
        f[i0] -= aU * b0 * nux + aV * c0 * nvx + aS * s0x; f[i0 + 1] -= aU * b0 * nuy + aV * c0 * nvy + aS * s0y; f[i0 + 2] -= aU * b0 * nuz + aV * c0 * nvz + aS * s0z;
        f[i1] -= aU * b1 * nux + aV * c1 * nvx + aS * s1x; f[i1 + 1] -= aU * b1 * nuy + aV * c1 * nvy + aS * s1y; f[i1 + 2] -= aU * b1 * nuz + aV * c1 * nvz + aS * s1z;
        f[i2] -= aU * b2 * nux + aV * c2 * nvx + aS * s2x; f[i2 + 1] -= aU * b2 * nuy + aV * c2 * nvy + aS * s2y; f[i2 + 2] -= aU * b2 * nuz + aV * c2 * nvz + aS * s2z;
        // 接線剛性。圧縮側の幾何剛性は正定値を保つため落とす（力は厳密なまま）
        const gu = Tu > 0 ? Tu / lu : 0, gv = Tv > 0 ? Tv / lv : 0, wS = g2 + gam * lt, kU = A * (wS * Ku - g2 * gu), kV = A * (wS * Kv - g2 * gv), kS = A * Gs * (g2 + gam * ls), dU = A * g2 * gu, dV = A * g2 * gv;
        const uxx = nux * nux, uxy = nux * nuy, uxz = nux * nuz, uyy = nuy * nuy, uyz = nuy * nuz, uzz = nuz * nuz;
        const vxx = nvx * nvx, vxy = nvx * nvy, vxz = nvx * nvz, vyy = nvy * nvy, vyz = nvy * nvz, vzz = nvz * nvz;
        for (let k = 0; k < 3; k++) {
          const k1 = k === 2 ? 0 : k + 1;
          const bp = k === 0 ? b0 : k === 1 ? b1 : b2, cp = k === 0 ? c0 : k === 1 ? c1 : c2, sx = k === 0 ? s0x : k === 1 ? s1x : s2x, sy = k === 0 ? s0y : k === 1 ? s1y : s2y, sz = k === 0 ? s0z : k === 1 ? s1z : s2z;
          let q = 3 * (k === 0 ? i0 : k === 1 ? i1 : i2), cu = bp * bp, cv = cp * cp, iso = dU * cu + dV * cv, U = kU * cu, W = kV * cv;
          D[q] += iso + U * uxx + W * vxx + kS * sx * sx; const xy = U * uxy + W * vxy + kS * sx * sy, xz = U * uxz + W * vxz + kS * sx * sz, yz = U * uyz + W * vyz + kS * sy * sz;
          D[q + 1] += xy; D[q + 2] += xz; D[q + 3] += xy; D[q + 4] += iso + U * uyy + W * vyy + kS * sy * sy; D[q + 5] += yz; D[q + 6] += xz; D[q + 7] += yz; D[q + 8] += iso + U * uzz + W * vzz + kS * sz * sz;
          // 辺 (k, k1)
          let bq = k1 === 0 ? b0 : k1 === 1 ? b1 : b2, cq = k1 === 0 ? c0 : k1 === 1 ? c1 : c2, tx = k1 === 0 ? s0x : k1 === 1 ? s1x : s2x, ty = k1 === 0 ? s0y : k1 === 1 ? s1y : s2y, tz = k1 === 0 ? s0z : k1 === 1 ? s1z : s2z;
          let ax = sx, ay = sy, az = sz;
          if (triFlip[3 * t + k]) { ax = tx; ay = ty; az = tz; tx = sx; ty = sy; tz = sz; }
          cu = bp * bq; cv = cp * cq; iso = dU * cu + dV * cv; U = kU * cu; W = kV * cv; q = 9 * triEdge[3 * t + k];
          const mxy = U * uxy + W * vxy, mxz = U * uxz + W * vxz, myz = U * uyz + W * vyz;
          O[q] += iso + U * uxx + W * vxx + kS * ax * tx; O[q + 1] += mxy + kS * ax * ty; O[q + 2] += mxz + kS * ax * tz;
          O[q + 3] += mxy + kS * ay * tx; O[q + 4] += iso + U * uyy + W * vyy + kS * ay * ty; O[q + 5] += myz + kS * ay * tz;
          O[q + 6] += mxz + kS * az * tx; O[q + 7] += myz + kS * az * ty; O[q + 8] += iso + U * uzz + W * vzz + kS * az * tz;
        }
        // 空気
        if (o.cn || cAdd) {
          const e1x = x10 - x00, e1y = x11 - x01, e1z = x12 - x02, e2x = x20 - x00, e2y = x21 - x01, e2z = x22 - x02;
          let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-12, As = nl / 2; nx /= nl; ny /= nl; nz /= nl;
          const rx = wx - (v00 + v10 + v20) / 3, ry = wy - (v01 + v11 + v21) / 3, rz = wz - (v02 + v12 + v22) / 3;
          const rn = rx * nx + ry * ny + rz * nz, rr = Math.sqrt(rx * rx + ry * ry + rz * rz), cN = 0.5 * RHO_AIR * o.cn * Math.abs(rn) * As / 3, cT = 0.5 * RHO_AIR * o.ct * rr * As / 3;
          const fx = cN * rn * nx + cT * (rx - rn * nx), fy = cN * rn * ny + cT * (ry - rn * ny), fz = cN * rn * nz + cT * (rz - rn * nz);
          const hN = gam * (2 * cN - cT) / 1, hT = gam * cT, mA = cAdd * As / 3;
          for (let k = 0; k < 3; k++) {
            const i = k === 0 ? i0 : k === 1 ? i1 : i2, q = 3 * i;
            fAir[i] += fx; fAir[i + 1] += fy; fAir[i + 2] += fz;
            const xx = nx * nx, xy = nx * ny, xz = nx * nz, yy = ny * ny, yz = ny * nz, zz = nz * nz;
            HA[q] += hT + hN * xx; HA[q + 1] += hN * xy; HA[q + 2] += hN * xz; HA[q + 3] += hN * xy; HA[q + 4] += hT + hN * yy; HA[q + 5] += hN * yz; HA[q + 6] += hN * xz; HA[q + 7] += hN * yz; HA[q + 8] += hT + hN * zz;
            if (mA) { Ma[q] += mA * xx; Ma[q + 1] += mA * xy; Ma[q + 2] += mA * xz; Ma[q + 3] += mA * xy; Ma[q + 4] += mA * yy; Ma[q + 5] += mA * yz; Ma[q + 6] += mA * xz; Ma[q + 7] += mA * yz; Ma[q + 8] += mA * zz; }
          }
        }
      }
      // 曲げ（x について線形なので行列は一定）
      const lb = o.lossBend;
      for (let e = 0; e < nb2; e++) {
        const i = 3 * BI[e], j = 3 * BJ[e], k = KBo[e];
        for (let a = 0; a < 3; a++) { const xi = X[i + a] + lb * V[i + a], xj = X[j + a] + lb * V[j + a]; f[i + a] -= k * xj; f[j + a] -= k * xi; }
      }
      for (let i = 0; i < n; i++) { const k = KBd[i]; for (let a = 0; a < 3; a++) f[3 * i + a] -= k * (X[3 * i + a] + lb * V[3 * i + a]); }
      const wB = g2 + gam * lb; for (let i = 0; i < n; i++) { const k = wB * KBd[i], q = 9 * i; D[q] += k; D[q + 4] += k; D[q + 8] += k; }
      for (let i = 0; i < 3 * n; i++) f[i] += fAir[i];
      for (let i = 0; i < n; i++) f[3 * i + 1] -= mass[i] * o.gravity;
      if (o.drag) for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { f[3 * i + a] -= o.drag * mass[i] * V[3 * i + a]; D[9 * i + 4 * a] += gam * o.drag * mass[i]; }
      contactBody(X, V, gam); if (o.self) contactSelf(X, V, gam);
      for (let i = 0; i < 9 * n; i++) D[i] += HA[i] + HB[i];
      return wB;
    }

    const hit = { d: 0, nx: 0, ny: 0, nz: 0, vx: 0, vy: 0, vz: 0, mu: 1 }, vEps = 0.004;
    /* 体との接触。布が gap より近づくと contact [Pa/mm] の硬さで押し返し、正則化したクーロン摩擦を加える */
    function contactBody(X, V, gam) {
      contacts = 0; if (!bodies.length) return;
      const g2 = gam * gam;
      for (let i = 0; i < n; i++) {
        if (pinned[i]) continue;
        const a = 3 * i;
        for (const body of bodies) {
          if (!body.query(X[a], X[a + 1], X[a + 2], o.gap, hit)) continue;
          const pen = o.gap - hit.d; if (pen <= 0) continue;
          contacts++;
          // すき間の幅だけ 2 次で立ち上げる。折れ線のばねだと、軽い布は 1 ステップごとに離れて触れてを繰り返す
          const full = o.contact * 1000 * nodeArea[i], band = o.gap, N = pen < band ? full * pen * pen / (2 * band) : full * (pen - band / 2), k = full * Math.min(1, pen / band), nx = hit.nx, ny = hit.ny, nz = hit.nz; pressure[i] += N / nodeArea[i];
          let rx = V[a] - hit.vx, ry = V[a + 1] - hit.vy, rz = V[a + 2] - hit.vz; const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz;
          const vt = Math.sqrt(rx * rx + ry * ry + rz * rz), c = o.mu * hit.mu * N / Math.max(vt, vEps), cn = 2 * Math.sqrt(k * mass[i]) * 0.5, damp = rn < 0 ? -cn * rn : 0;
          const Fx = (N + damp) * nx - c * rx, Fy = (N + damp) * ny - c * ry, Fz = (N + damp) * nz - c * rz;
          fBody[a] += Fx; fBody[a + 1] += Fy; fBody[a + 2] += Fz; f[a] += Fx; f[a + 1] += Fy; f[a + 2] += Fz;
          const hT = gam * c, hN = g2 * k + (rn < 0 ? gam * cn : 0) - hT, q = 9 * i;
          HB[q] += hT + hN * nx * nx; HB[q + 1] += hN * nx * ny; HB[q + 2] += hN * nx * nz; HB[q + 3] += hN * nx * ny; HB[q + 4] += hT + hN * ny * ny; HB[q + 5] += hN * ny * nz; HB[q + 6] += hN * nx * nz; HB[q + 7] += hN * ny * nz; HB[q + 8] += hT + hN * nz * nz;
        }
      }
    }

    // 布どうし。型紙上で離れている節点の組が selfGap より近づいたら押し返す
    const head = new Int32Array(16384), next = new Int32Array(n), cell = new Int32Array(3 * n);
    const ring = (function () { if (!o.self) return null; const list = Array.from({ length: n }, (_, i) => new Set([i])); for (let pass = 0; pass < 2; pass++) { const copy = list.map(s => [...s]); for (let e = 0; e < ne; e++) { for (const k of copy[EI[e]]) list[EJ[e]].add(k); for (const k of copy[EJ[e]]) list[EI[e]].add(k); } } return list; })();
    function contactSelf(X, V, gam) {
      nPairs = 0; const d0 = o.selfGap || 0.9 * mesh.h, inv = 1 / d0, g2 = gam * gam; head.fill(-1);
      const hash = (a, b, c) => ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) & 16383;
      for (let i = 0; i < n; i++) {
        const a = Math.floor(X[3 * i] * inv), b = Math.floor(X[3 * i + 1] * inv), c = Math.floor(X[3 * i + 2] * inv);
        cell[3 * i] = a; cell[3 * i + 1] = b; cell[3 * i + 2] = c;
        for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) {
          for (let j = head[hash(a + da, b + db, c + dc)]; j >= 0; j = next[j]) {
            if (cell[3 * j] !== a + da || cell[3 * j + 1] !== b + db || cell[3 * j + 2] !== c + dc) continue;
            let nx = X[3 * i] - X[3 * j], ny = X[3 * i + 1] - X[3 * j + 1], nz = X[3 * i + 2] - X[3 * j + 2]; const d2 = nx * nx + ny * ny + nz * nz;
            if (d2 >= d0 * d0 || d2 < 1e-14 || ring[i].has(j)) continue;
            const d = Math.sqrt(d2); nx /= d; ny /= d; nz /= d;
            const full = 0.25 * o.contact * 1000 * Math.min(nodeArea[i], nodeArea[j]), pen = d0 - d, band = 0.3 * d0, N = pen < band ? full * pen * pen / (2 * band) : full * (pen - band / 2), k = full * Math.min(1, pen / band);
            let rx = V[3 * i] - V[3 * j], ry = V[3 * i + 1] - V[3 * j + 1], rz = V[3 * i + 2] - V[3 * j + 2]; const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz;
            const vt = Math.sqrt(rx * rx + ry * ry + rz * rz), c1 = o.muSelf * N / Math.max(vt, vEps), cn = Math.sqrt(k * Math.min(mass[i], mass[j]));
            const F = [(N - cn * rn) * nx - c1 * rx, (N - cn * rn) * ny - c1 * ry, (N - cn * rn) * nz - c1 * rz];
            for (let q = 0; q < 3; q++) { fSelf[3 * i + q] += F[q]; fSelf[3 * j + q] -= F[q]; f[3 * i + q] += F[q]; f[3 * j + q] -= F[q]; }
            if (2 * nPairs + 2 > pairs.length) { const a1 = new Int32Array(2 * pairs.length); a1.set(pairs); pairs = a1; const a3 = new Float64Array(2 * pairK.length); a3.set(pairK); pairK = a3; }
            const hT = gam * c1, hN = g2 * k + gam * cn - hT, m = [hT + hN * nx * nx, hN * nx * ny, hN * nx * nz, hN * nx * ny, hT + hN * ny * ny, hN * ny * nz, hN * nx * nz, hN * ny * nz, hT + hN * nz * nz];
            pairs[2 * nPairs] = i; pairs[2 * nPairs + 1] = j; for (let q = 0; q < 9; q++) { pairK[9 * nPairs + q] = m[q]; D[9 * i + q] += m[q]; D[9 * j + q] += m[q]; } nPairs++;
          }
        }
        const hh = hash(a, b, c); next[i] = head[hh]; head[hh] = i;
      }
    }

    function multiply(q, out, wB) {
      for (let i = 0; i < n; i++) {
        const a = 3 * i, k = 9 * i, q0 = q[a], q1 = q[a + 1], q2 = q[a + 2];
        out[a] = P0[k] * q0 + P0[k + 1] * q1 + P0[k + 2] * q2; out[a + 1] = P0[k + 3] * q0 + P0[k + 4] * q1 + P0[k + 5] * q2; out[a + 2] = P0[k + 6] * q0 + P0[k + 7] * q1 + P0[k + 8] * q2;
      }
      for (let e = 0; e < ne; e++) {
        const i = 3 * EI[e], j = 3 * EJ[e], k = 9 * e, a = O[k], b = O[k + 1], c = O[k + 2], d = O[k + 3], g = O[k + 4], h = O[k + 5], l = O[k + 6], m = O[k + 7], w = O[k + 8];
        const i0 = q[i], i1 = q[i + 1], i2 = q[i + 2], j0 = q[j], j1 = q[j + 1], j2 = q[j + 2];
        out[i] += a * j0 + b * j1 + c * j2; out[i + 1] += d * j0 + g * j1 + h * j2; out[i + 2] += l * j0 + m * j1 + w * j2;
        out[j] += a * i0 + d * i1 + l * i2; out[j + 1] += b * i0 + g * i1 + m * i2; out[j + 2] += c * i0 + h * i1 + w * i2;
      }
      for (let e = 0; e < nb2; e++) {
        const i = 3 * BI[e], j = 3 * BJ[e], k = wB * KBo[e];
        out[i] += k * q[j]; out[i + 1] += k * q[j + 1]; out[i + 2] += k * q[j + 2]; out[j] += k * q[i]; out[j + 1] += k * q[i + 1]; out[j + 2] += k * q[i + 2];
      }
      for (let e = 0; e < nPairs; e++) {
        const i = 3 * pairs[2 * e], j = 3 * pairs[2 * e + 1], k = 9 * e;
        for (let a = 0; a < 3; a++) { out[i + a] -= pairK[k + 3 * a] * q[j] + pairK[k + 3 * a + 1] * q[j + 1] + pairK[k + 3 * a + 2] * q[j + 2]; out[j + a] -= pairK[k + 3 * a] * q[i] + pairK[k + 3 * a + 1] * q[i + 1] + pairK[k + 3 * a + 2] * q[i + 2]; }
      }
      for (let i = 0; i < n; i++) if (pinned[i]) { out[3 * i] = out[3 * i + 1] = out[3 * i + 2] = 0; }
    }
    const P0 = new Float64Array(9 * n);
    function precondition() {
      for (let i = 0; i < n; i++) {
        const q = 9 * i, a = P0[q], b = P0[q + 1], c = P0[q + 2], d = P0[q + 4], e = P0[q + 5], g = P0[q + 8];
        const A = d * g - e * e, B = c * e - b * g, C = b * e - c * d, det = a * A + b * B + c * C, s = 1 / det;
        P[q] = A * s; P[q + 1] = P[q + 3] = B * s; P[q + 2] = P[q + 6] = C * s; P[q + 4] = (a * g - c * c) * s; P[q + 5] = P[q + 7] = (b * c - a * e) * s; P[q + 8] = (a * d - b * b) * s;
      }
    }
    function applyP(a, out) {
      for (let i = 0; i < n; i++) { const k = 3 * i, q = 9 * i; if (pinned[i]) { out[k] = out[k + 1] = out[k + 2] = 0; continue; } const x0 = a[k], x1 = a[k + 1], x2 = a[k + 2]; out[k] = P[q] * x0 + P[q + 1] * x1 + P[q + 2] * x2; out[k + 1] = P[q + 3] * x0 + P[q + 4] * x1 + P[q + 5] * x2; out[k + 2] = P[q + 6] * x0 + P[q + 7] * x1 + P[q + 8] * x2; }
    }
    const dot = (a, b) => { let s = 0; for (let i = 0; i < 3 * n; i++) s += a[i] * b[i]; return s; };

    /** h 秒進める。固定点の目標は pinX に入れておく */
    function step(h) {
      const first = steps === 0 || Math.abs(dtPrev - h) > 1e-12, gam = first ? h : 2 * h / 3;
      for (let i = 0; i < 3 * n; i++) {
        xh[i] = first ? x[i] : (4 * x[i] - xp[i]) / 3; vh[i] = first ? v[i] : (4 * v[i] - vp[i]) / 3; v0[i] = v[i];
      }
      for (let i = 0; i < n; i++) if (pinned[i]) for (let a = 3 * i; a < 3 * i + 3; a++) v0[a] = (pinX[a] - xh[a]) / gam;
      time += h; for (const b of bodies) if (b.advance) b.advance(time, h);
      let wB = 0;
      for (let it = 0; it < o.newton; it++) {
        for (let i = 0; i < 3 * n; i++) x0[i] = xh[i] + gam * v0[i];
        wB = assemble(x0, v0, gam); P0.set(D); for (let i = 0; i < 9 * n; i++) P0[i] += Ma[i];
        for (let i = 0; i < n; i++) { P0[9 * i] += mass[i]; P0[9 * i + 4] += mass[i]; P0[9 * i + 8] += mass[i]; }
        for (let i = 0; i < n; i++) {
          const a = 3 * i, q = 9 * i, d0 = vh[a] - v0[a], d1 = vh[a + 1] - v0[a + 1], d2 = vh[a + 2] - v0[a + 2];
          rhs[a] = mass[i] * d0 + gam * f[a] + Ma[q] * d0 + Ma[q + 1] * d1 + Ma[q + 2] * d2;
          rhs[a + 1] = mass[i] * d1 + gam * f[a + 1] + Ma[q + 3] * d0 + Ma[q + 4] * d1 + Ma[q + 5] * d2;
          rhs[a + 2] = mass[i] * d2 + gam * f[a + 2] + Ma[q + 6] * d0 + Ma[q + 7] * d1 + Ma[q + 8] * d2;
        }
        precondition(); dv.fill(0);
        for (let i = 0; i < n; i++) { const a = 3 * i; r[a] = rhs[a]; r[a + 1] = rhs[a + 1]; r[a + 2] = rhs[a + 2]; if (pinned[i]) r[a] = r[a + 1] = r[a + 2] = 0; }
        applyP(r, z); p.set(z); let rz = dot(r, z); const stop = Math.max(rz * o.tol * o.tol, 1e-22); let k = 0;
        for (; k < o.maxIter && rz > stop; k++) {
          multiply(p, Ap, wB); const al = rz / dot(p, Ap);
          for (let i = 0; i < 3 * n; i++) { dv[i] += al * p[i]; r[i] -= al * Ap[i]; }
          applyP(r, z); const rn = dot(r, z), be = rn / rz; rz = rn; for (let i = 0; i < 3 * n; i++) p[i] = z[i] + be * p[i];
        }
        iterations = k; for (let i = 0; i < 3 * n; i++) v0[i] += dv[i];
      }
      if (!Number.isFinite(v0[0] + dot(v0, v0))) throw new Error('計算が発散しました');
      // 線形化した最終の力。固定点では、つり合いの残りがそのまま支点の反力になる
      multiplyAll(dv, Ap, wB);
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
        const k = 3 * i + a; aH[k] = (v0[k] - vh[k]) / gam; fPin[k] = 0;
        if (pinned[i]) fPin[k] = (Ap[k] - rhs[k]) / gam;
      }
      xp.set(x); vp.set(v); for (let i = 0; i < 3 * n; i++) { x[i] = xh[i] + gam * v0[i]; v[i] = v0[i]; }
      dtPrev = h; steps++; account(gam);
    }
    function multiplyAll(q, out, wB) { const keep = pinned.slice(); pinned.fill(0); multiply(q, out, wB); pinned.set(keep); }

    /* 服全体の力の収支: 重力 + 空気 + 体からの力 + 支点 = 質量 × 加速度。
       空気と接触は速度で線形化して解いたので、同じ線形化で「解いた後の値」に直してから足す */
    let total = 0; for (let i = 0; i < n; i++) total += mass[i];
    function account(gam) {
      for (const k in stats) stats[k] = [0, 0, 0];
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
        const j = 3 * i, k = j + a, q = 9 * i + 3 * a, d0 = dv[j], d1 = dv[j + 1], d2 = dv[j + 2];
        fAir[k] -= (HA[q] * d0 + HA[q + 1] * d1 + HA[q + 2] * d2) / gam + Ma[q] * aH[j] + Ma[q + 1] * aH[j + 1] + Ma[q + 2] * aH[j + 2];
        fBody[k] -= (HB[q] * d0 + HB[q + 1] * d1 + HB[q + 2] * d2) / gam;
        stats.inertia[a] += mass[i] * aH[k]; stats.pin[a] += fPin[k]; stats.momentum[a] += mass[i] * v[k]; stats.air[a] += fAir[k]; stats.body[a] += fBody[k];
      }
      stats.gravity[1] = -o.gravity * total;
      stats.residual = [0, 1, 2].map(a => stats.gravity[a] + stats.air[a] + stats.body[a] + stats.pin[a] - stats.inertia[a]);
    }

    function pin(i, X, Y, Z) { pinned[i] = 1; pinX[3 * i] = X; pinX[3 * i + 1] = Y; pinX[3 * i + 2] = Z; }
    function release(i) { pinned[i] = 0; }
    function rest() { v.fill(0); vp.fill(0); xp.set(x); steps = 0; }
    function energy() {
      let bend = 0, stretch = 0, shear = 0, kin = 0, pot = 0;
      for (let i = 0; i < n; i++) { const a = 3 * i; bend += 0.5 * KBd[i] * (x[a] * x[a] + x[a + 1] * x[a + 1] + x[a + 2] * x[a + 2]); kin += 0.5 * mass[i] * (v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2]); pot += mass[i] * o.gravity * x[a + 1]; }
      for (let e = 0; e < nb2; e++) { const i = 3 * BI[e], j = 3 * BJ[e]; bend += KBo[e] * (x[i] * x[j] + x[i + 1] * x[j + 1] + x[i + 2] * x[j + 2]); }
      for (let t = 0; t < nt; t++) { const s = strain(t); stretch += area[t] * 0.5 * (kuT * s[0] * s[0] + kvT * s[1] * s[1]); shear += area[t] * 0.5 * Gs * s[2] * s[2]; }
      return { bend, stretch, shear, kinetic: kin, potential: pot };
    }
    function strain(t) {
      const u = [0, 0, 0], w = [0, 0, 0];
      for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const q = x[3 * tris[3 * t + k] + a]; u[a] += gb[3 * t + k] * q; w[a] += gc[3 * t + k] * q; }
      return [Math.hypot(...u) - 1, Math.hypot(...w) - 1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2]];
    }
    /** 三角形ごとの曲率ベクトルの大きさ [1/m]（主曲率の二乗和平方根） */
    function curvature(t) {
      let s = 0;
      for (let a = 0; a < 3; a++) { let uu = 0, vv = 0, uv2 = 0; for (let q = 0; q < 6; q++) { const i = patchNode[6 * t + q]; if (i < 0) continue; const X = x[3 * i + a]; uu += patchW[18 * t + 3 * q] * X; vv += patchW[18 * t + 3 * q + 1] * X; uv2 += patchW[18 * t + 3 * q + 2] * X; } s += uu * uu + vv * vv + 2 * uv2 * uv2; }
      return Math.sqrt(s);
    }
    return { n, nt, mesh, fabric, options: o, x, v, mass, nodeArea, area, tris, tension, pressure, stats, bodies, fPin, fAir, fBody, pinned, adj,
      step, pin, release, rest, energy, strain, curvature,
      get time() { return time; }, set time(t) { time = t; }, get iterations() { return iterations; }, get contacts() { return contacts; }, get selfPairs() { return nPairs; },
      speed() { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.hypot(v[3 * i], v[3 * i + 1], v[3 * i + 2])); return m; }, rms() { let s = 0, w = 0; for (let i = 0; i < n; i++) { s += mass[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2); w += mass[i]; } return Math.sqrt(s / w); } };
  }
  CP.Cloth = Cloth; CP.G0 = G0; CP.RHO_AIR = RHO_AIR;
})(globalThis.CP = globalThis.CP || {});
