/* 三角形ごとの量を節点に配り、色分けに使う。単位つき */
(function (CP) {
  'use strict';
  const FIELDS = [
    { key: 'tension', name: '張力', unit: 'N/m', note: '布 1 m 幅あたりの引っ張り。最大主張力' },
    { key: 'shear', name: 'せん断', unit: '°', note: 'たて糸とよこ糸の直角からのずれ' },
    { key: 'bend', name: '曲がり', unit: '1/m', note: '曲率。10 なら半径 10 cm、100 なら 1 cm' },
    { key: 'press', name: '体の圧力', unit: 'Pa', note: '体の表面が布を押す圧力' },
  ];
  function sample(cloth) {
    const n = cloth.n, out = new Float32Array(4 * n), w = new Float64Array(n);
    for (let t = 0; t < cloth.nt; t++) {
      const a = cloth.area[t], T = Math.max(0, CP.scenes.principal(cloth, t).max), g = Math.abs(Math.asin(Math.max(-1, Math.min(1, cloth.tension[3 * t + 2] / cloth.fabric.shear)))) * 180 / Math.PI, k = cloth.curvature(t);
      for (let q = 0; q < 3; q++) { const i = cloth.tris[3 * t + q]; w[i] += a; out[4 * i] += a * T; out[4 * i + 1] += a * g; out[4 * i + 2] += a * k; }
    }
    for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) out[4 * i + q] /= w[i]; out[4 * i + 3] = cloth.pressure[i]; }
    return out;
  }
  CP.fields = { FIELDS, sample };
})(globalThis.CP = globalThis.CP || {});
