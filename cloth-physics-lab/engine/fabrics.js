/* 実測された 12 種の布。すべて公開論文の測定値で、値は SOURCES.md の表と一致させてある。
   A: Petrak ほか 2021 (Materials 14, 6259)  F1–F9   KES と FAST、Cusick ドレープ係数
   B: Rudolf ら 2016 (Fibres & Textiles in Eastern Europe 24(6))  FB1–FB3   FAST、ドレープ係数、山の数
   weight g/m²、E100 % (98.07 N/m での伸び)、EM % (KES 最大荷重 490.3 N/m での伸び)、
   B µN·m、G N/m、dc はドレープ係数の実測 */
(function (CP) {
  'use strict';
  const rows = [
    // code, 組成と組織, 見立て, weight, E100 warp/weft, EM warp/weft, B_FAST warp/weft, B_KES warp/weft (cN·cm), G_FAST, dc, nodes, source, color
    ['F1', 'ポリエステル100% 3/1綾', 'ブラウス・裏地', 135.2, 1.1, 3.9, 2.75, 6.92, 4.5, 1.9, 0.0195, 0.0061, 23, 0.222, null, 'A', '#c9a7b5'],
    ['F2', 'ポリエステル100% 平', '薄手ブラウス', 83.7, 1.6, 18.0, 3.90, 31.28, 2.1, 1.1, 0.0085, 0.0033, 16, 0.227, null, 'A', '#d9c7a3'],
    ['F3', 'ポリエステル・レーヨン混 ストレッチ2/1綾', 'ストレッチ服地', 286.1, 11.9, 11.7, 21.54, 22.05, 7.7, 6.3, 0.0297, 0.0240, 27, 0.285, null, 'A', '#6f7f8f'],
    ['F4', 'ウール100% 平', '夏スーツ地', 161.8, 1.4, 4.9, 3.02, 9.58, 7.6, 3.9, 0.0324, 0.0161, 33, 0.319, null, 'A', '#7d8694'],
    ['F5', 'ウール75%混 ストレッチ2/1綾', 'スーツ地', 178.7, 4.9, 5.9, 9.05, 11.49, 5.7, 5.3, 0.0214, 0.0200, 24, 0.348, null, 'A', '#566273'],
    ['F6', 'ポリエステル100% 平', '中厚の服地', 159.8, 6.5, 5.1, 12.41, 9.63, 9.1, 9.3, 0.0362, null, 24, 0.403, null, 'A', '#a3b18a'],
    ['F7', 'ポリエステル97% ストレッチ平', '張りのある服地', 178.1, 3.2, 3.4, 7.02, 7.75, 11.9, 9.8, 0.0532, null, 38, 0.442, null, 'A', '#8a7f9e'],
    ['F8', '綿65%混 2/1綾', 'チノ・厚手綿', 253.4, 1.6, 10.6, 3.48, 21.15, 32.1, 10.3, 0.0743, 0.0370, 60, 0.548, null, 'A', '#b89b6e'],
    ['F9', 'ポリエステル・レーヨン 厚地平', 'コート地', 366.8, 1.5, 2.8, 3.97, 6.27, 94.3, 23.4, 0.3354, 0.0989, 67, 0.647, null, 'A', '#7a5c4d'],
    ['FB1', 'ウール100% 綾', 'スーツ地（綾）', 175, 2.0, 13.5, null, null, 5.0, 3.7, null, null, 30, 0.244, 7, 'B', '#5f6b5c'],
    ['FB2', '綿100% 厚地綾', '硬い厚地デニム級', 506, 0.7, 0.6, null, null, 862.6, 621.3, null, null, 1054, 0.918, 9, 'B', '#3f5673'],
    ['FB3', 'ポリエステル100% 朱子', 'サテン', 76, 2.5, 6.7, null, null, 2.0, 1.4, null, null, 20, 0.304, 8, 'B', '#d6b8c8'],
  ];
  /* 引張は T = k ε + k₂ ε²（ε > 0）。E100 の実測点（98.07 N/m）を必ず通す。
     ごく低荷重での初期剛性 k は論文に無いので、600 N/m（割線剛性の半分がそれより低い布はその値）と仮定する。
     この仮定の感度は MECHANICS.md の 6 節。
     計算では、場面ごとの代表荷重 T でこの曲線から割線剛性 T/ε を取り、線形の膜として扱う（atLoad） */
  const LOAD = 98.0665, LOW = 600;
  function tensile(e100) { const a = e100 / 100, secant = LOAD / a, k = Math.min(LOW, secant / 2); return [k, (secant - k) / a]; }
  const fabrics = rows.map(r => {
    const [code, spec, use, w, eu, ev, mu, mv, b1, b2, k1, k2, g, dc, nodes, source, color] = r;
    const u = tensile(eu), v = tensile(ev);
    return { code, spec, use, color, source, weight: w / 1000, bendWarp: b1 * 1e-6, bendWeft: b2 * 1e-6, bendKES: k1 ? [k1 * 1e-4, k2 === null ? null : k2 * 1e-4] : null,
      shear: g, curveWarp: u, curveWeft: v, stretchWarp: u[0], stretchWeft: v[0], e100: [eu, ev], em: mu ? [mu, mv] : null, drape: dc, nodes };
  });
  /** 荷重 T [N/m] での割線剛性を使う布。T = 0 なら初期剛性 */
  function atLoad(fabric, T) {
    const secant = c => T > 0 ? T * 2 * c[1] / (Math.sqrt(c[0] * c[0] + 4 * c[1] * T) - c[0]) : c[0];
    return Object.assign({}, fabric, { stretchWarp: secant(fabric.curveWarp), stretchWeft: secant(fabric.curveWeft) });
  }
  CP.fabrics = fabrics; CP.atLoad = atLoad;
  CP.fabric = code => { const f = fabrics.find(x => x.code === code); if (!f) throw new Error('未登録の布: ' + code); return f; };
})(globalThis.CP = globalThis.CP || {});
