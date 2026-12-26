/* 計算を確かめるための、独立した理論解。布ソルバーの関数は使わない。 */
(function (CP) {
  'use strict';
  const G0 = 9.80665;

  /** 重い弾性線（elastica）。長さ L、目付 w [kg/m²]、曲げ剛性 B [N·m] の水平な片持ち。
      B θ'' = w g (L−s) cosθ（θ は水平から上向きが正、解は負）,  θ(0)=0,  θ'(L)=0。戻り値は根元からの (x, y) 列とたれ角 */
  function cantilever(L, w, B, m) {
    m = m || 800; const h = L / m; let q = w * G0 / B;
    const run = k0 => { let th = 0, k = k0, x = 0, y = 0; const pts = [[0, 0]];
      const F = (s, t) => q * (L - s) * Math.cos(t);
      for (let i = 0; i < m; i++) { const s = i * h;
        const a1 = k, b1 = F(s, th), a2 = k + h * b1 / 2, b2 = F(s + h / 2, th + h * a1 / 2), a3 = k + h * b2 / 2, b3 = F(s + h / 2, th + h * a2 / 2), a4 = k + h * b3, b4 = F(s + h, th + h * a3);
        const mid = th + h * (a1 + a2) / 4, t2 = th + h * (a1 + 2 * a2 + 2 * a3 + a4) / 6; x += h * (Math.cos(th) + 4 * Math.cos(mid) + Math.cos(t2)) / 6; y += h * (Math.sin(th) + 4 * Math.sin(mid) + Math.sin(t2)) / 6;
        th = t2; k += h * (b1 + 2 * b2 + 2 * b3 + b4) / 6; pts.push([x, y]); }
      return { end: k, th, pts }; };
    // 長い布では境界条件を満たす解が複数ある。自重を 0 から少しずつ増やし、水平から連続につながる解を追う
    let k0 = 0; const full = q;
    for (let load = 1; load <= 40; load++) {
      q = full * load / 40;
      for (let it = 0; it < 40; it++) {
        const e = 1e-6 * (1 + Math.abs(k0)), a = run(k0), d = (run(k0 + e).end - a.end) / e, dk = a.end / d;
        k0 -= Math.max(-0.5 / L, Math.min(0.5 / L, dk)); if (Math.abs(dk) * L < 1e-10) break;
      }
    }
    q = full;
    const r = run(k0); const tip = r.pts[m];
    return { pts: r.pts, chord: Math.atan2(-tip[1], tip[0]), slope: -r.th };
  }
  /** Peirce の曲げ長さ c = (B / w g)^(1/3) [m] */
  const bendingLength = (B, w) => Math.cbrt(B / (w * G0));

  /** 吊るした帯の固有周期 [s]。J₀(2ω√(L/g)) = 0 の根。mode = 1, 2, 3 */
  const swingPeriod = (L, mode) => 4 * Math.PI * Math.sqrt(L / G0) / [2.404825558, 5.520078110, 8.653727913][(mode || 1) - 1];

  /** 0 次ベッセル関数。吊り布の 1 次モードの形 J₀(j₀₁√(下端からの距離/L)) に使う */
  function j0(x) { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= -x * x / 4 / (k * k); s += t; } return s; }
  const swingShape = q => j0(2.404825558 * Math.sqrt(q));

  /** 引張しわの波長 λ = 2√π (B/T)^(1/4) √L。Cerda & Mahadevan 2003 */
  const wrinkle = (B, T, L) => 2 * Math.sqrt(Math.PI) * Math.pow(B / T, 0.25) * Math.sqrt(L);

  /** 垂直に落ちる水平な布の終端速度 [m/s] */
  const terminal = (w, cn) => Math.sqrt(2 * w * G0 / (1.2 * (cn || 1.2)));

  /** 筒が周方向張力 T [N/m]、半径 r [m] で押す圧力 [Pa]（ラプラスの式） */
  const hoop = (T, r) => T / r;

  CP.theory = { cantilever, bendingLength, swingPeriod, swingShape, j0, wrinkle, terminal, hoop };
})(globalThis.CP = globalThis.CP || {});
