/* 型紙メッシュ。頂点は 3D 位置、三角形は「自分の布目座標 uv」を別に持つ。
   縫い目の両側で布目の向きが変わる型紙（半円スカートなど）を、そのまま扱うため。
   長さは m。u = たて糸方向、v = よこ糸方向。 */
(function (CP) {
  'use strict';

  /** 三角形の隣接関係。opp[3t+k] は辺 k（頂点 k の対辺）を共有する隣の三角形、なければ -1 */
  function adjacency(tris) {
    const nt = tris.length / 3, map = new Map(), opp = new Int32Array(3 * nt).fill(-1), oppV = new Int32Array(3 * nt).fill(-1);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const a = tris[3 * t + (k + 1) % 3], b = tris[3 * t + (k + 2) % 3];
      const key = a < b ? a * 1048576 + b : b * 1048576 + a;
      const other = map.get(key);
      if (other === undefined) map.set(key, 3 * t + k);
      else {
        const t2 = Math.floor(other / 3);
        opp[3 * t + k] = t2; oppV[3 * t + k] = other % 3;
        opp[other] = t; oppV[other] = k;
      }
    }
    return { opp, oppV, edgeCount: map.size };
  }

  function pack(x, tris, uv, extra) {
    return Object.assign({ x: Float64Array.from(x), tris: Int32Array.from(tris), uv: Float64Array.from(uv) }, extra || {});
  }

  /** 正三角形に近い格子の長方形。lu × lv [m]、grain は布目の回転 [rad]。place(p,q) → 3D */
  function sheet(lu, lv, h, place, grain) {
    const nu = Math.max(2, Math.round(lu / h)), nv = Math.max(2, Math.round(lv / (h * 0.8660254)));
    const x = [], pq = [], rows = [], tris = [], uv = [];
    for (let j = 0; j <= nv; j++) {
      const row = [], q = lv * j / nv, odd = j & 1, n = odd ? nu + 1 : nu;
      for (let i = 0; i <= n; i++) {
        const p = odd ? (i === 0 ? 0 : i === n ? lu : (i - 0.5) * lu / nu) : i * lu / nu;
        row.push(pq.length); pq.push([p, q]); x.push(...place(p, q));
      }
      rows.push(row);
    }
    for (let j = 0; j < nv; j++) stitch(rows[j], rows[j + 1], id => pq[id][0], false, tris);
    const c = Math.cos(grain || 0), s = Math.sin(grain || 0);
    for (const id of tris) { const [p, q] = pq[id]; uv.push(c * p + s * q, -s * p + c * q); }
    return pack(x, tris, uv, { pq, rows, h: lu / nu });
  }

  /** 二つの頂点列の間を、進み具合をそろえながら三角形で埋める */
  function stitch(a, b, key, wrap, tris) {
    const na = a.length, nb = b.length, ea = wrap ? na : na - 1, eb = wrap ? nb : nb - 1;
    let i = 0, j = 0;
    const ka = m => m < na ? key(a[m], 0) : key(a[m - na], 1), kb = m => m < nb ? key(b[m], 0) : key(b[m - nb], 1);
    while (i < ea || j < eb) {
      const stepA = j >= eb || (i < ea && ka(i + 1) + ka(i) <= kb(j + 1) + kb(j));
      if (stepA) { tris.push(a[i % na], a[(i + 1) % na], b[j % nb]); i++; }
      else { tris.push(a[i % na], b[(j + 1) % nb], b[j % nb]); j++; }
    }
  }

  /** 円板。中心から同心円状に、どこでもほぼ同じ間隔 h */
  function disk(R, h, place, grain) {
    const nr = Math.max(3, Math.round(R / h)), pq = [[0, 0]], rings = [[0]], tris = [], uv = [], x = [];
    for (let i = 1; i <= nr; i++) {
      const r = R * i / nr, n = 6 * i, ring = [], turn = (i & 1) * 0.5;
      for (let k = 0; k < n; k++) { const a = 2 * Math.PI * (k + turn) / n; ring.push(pq.length); pq.push([r * Math.cos(a), r * Math.sin(a), a]); }
      rings.push(ring);
    }
    for (let k = 0; k < 6; k++) tris.push(0, rings[1][k], rings[1][(k + 1) % 6]);
    for (let i = 1; i < nr; i++) stitch(rings[i], rings[i + 1], (id, w) => pq[id][2] + w * 2 * Math.PI, true, tris);
    for (const p of pq) x.push(...place(p[0], p[1]));
    const c = Math.cos(grain || 0), s = Math.sin(grain || 0);
    for (const id of tris) { const p = pq[id]; uv.push(c * p[0] + s * p[1], -s * p[0] + c * p[1]); }
    return pack(x, tris, uv, { pq, rings, h: R / nr });
  }

  /** 扇形の型紙を閉じた筒（スカート、袖、パンツ脚）。
      angle: 扇の中心角 [rad]（0 なら長方形＝まっすぐな筒）、top: 上端の周長、len: 丈。
      place(s, f) は上端からの距離 s と周方向の割合 f から 3D 位置を返す。
      布目は扇の中央線（前中心）がたて糸。縫い目は f = 0。 */
  function flare(angle, top, len, h, place) {
    const r0 = angle > 1e-6 ? top / angle : 0, nr = Math.max(3, Math.round(len / (h * 0.8660254)));
    const rows = [], sf = [], x = [], tris = [], uv = [];
    for (let i = 0; i <= nr; i++) {
      const s = len * i / nr, girth = top + angle * s, n = Math.max(8, Math.round(girth / h)), row = [], turn = (i & 1) * 0.5;
      for (let k = 0; k < n; k++) { const f = (k + turn) / n; row.push(sf.length); sf.push([s, f]); x.push(...place(s, f)); }
      rows.push(row);
    }
    const flat = (s, f) => {
      if (!(angle > 1e-6)) return [s, f * top];
      const a = (f - 0.5) * angle, r = r0 + s; return [r * Math.cos(a), r * Math.sin(a)];
    };
    for (let i = 0; i < nr; i++) stitch(rows[i], rows[i + 1], (id, w) => sf[id][1] + w, true, tris);
    for (let t = 0; t < tris.length; t += 3) {
      const f = [0, 1, 2].map(k => sf[tris[t + k]][1]);
      const m = Math.max(...f);
      for (let k = 0; k < 3; k++) uv.push(...flat(sf[tris[t + k]][0], m - f[k] > 0.5 ? f[k] + 1 : f[k]));
    }
    return pack(x, tris, uv, { sf, rows, h, r0, angle, top, len });
  }

  CP.mesh = { adjacency, sheet, disk, flare };
})(globalThis.CP = globalThis.CP || {});
