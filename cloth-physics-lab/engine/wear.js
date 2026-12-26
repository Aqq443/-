/* 着て動く。スカートを体にはかせ、歩行・走行・ターン・風の中で動かして 1 周期を記録する。 */
(function (CP) {
  'use strict';
  const B = () => CP.body, V = () => CP.body.vec;
  const MOTIONS = { walk: '歩行', run: '走行', turn: '一回転', stand: '立位' };
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10);

  /** motion ごとの姿勢。t は動き始めてからの秒 */
  function actor(gait, motion) {
    const stand = B().standPose(gait);
    if (motion === 'walk' || motion === 'run') {
      const c = gait.clips[motion], T = c.frames / 60;
      return { period: T, frames: c.frames, cyclic: true, speed: c.speed, pose: t => B().gaitPose(gait, motion, ((t / T) % 1 + 1) % 1) };
    }
    const TURN = 1.0;
    return { period: motion === 'turn' ? 2.6 : 2, frames: motion === 'turn' ? 156 : 120, cyclic: false, speed: 0, turnTime: TURN,
      pose: motion === 'turn' ? t => B().turnPose(stand, 2 * Math.PI * smooth(t / TURN)) : () => stand };
  }

  function dress(gait, setting) {
    const o = Object.assign({ motion: 'walk', fabric: 'F4', angle: 180, length: 0.55, h: 0.024, wind: 0, windFrom: 0, airLayer: 0.06, mu: 0.35, rate: 120, cycles: 3 }, setting || {});
    const fabric = CP.atLoad(typeof o.fabric === 'string' ? CP.fabric(o.fabric) : o.fabric, 3), act = actor(gait, o.motion), { add, sub, mul } = V();
    const P0 = act.pose(0), wc = B().waistCurve(B().standPose(gait), 0.004), theta = o.angle * Math.PI / 180, girth = wc.girth;
    const sin = Math.min(0.999, theta / (2 * Math.PI)), cos = Math.sqrt(1 - sin * sin);
    const W0 = B().frames(P0).waist;
    const mesh = CP.mesh.flare(theta, girth, o.length, o.h, (s, f) => { // 円すいの形で始める
      const p = wc.point(f), r = Math.hypot(p[0], p[1]), grow = 1 + s * sin / r, mean = girth / (2 * Math.PI), q = (mean + s * sin) / mean;
      const k = Math.min(1, s / 0.25), g = grow * (1 - k) + q * mean / r * k; return B().at(W0, p[0] * g, -s * cos, p[1] * g);
    });
    // 歩く人から見た風: 前へ進む分だけ、前から風が当たる
    const a = o.windFrom * Math.PI / 180, wind = [-o.wind * Math.sin(a), 0, -o.wind * Math.cos(a) - act.speed];
    const cloth = CP.Cloth(mesh, fabric, { wind: [0, 0, 0], airLayer: o.airLayer, mu: o.mu, gap: 0.003, contact: 100, tol: 4e-4, maxIter: 300, self: true, selfGap: 0.65 * o.h });
    const shape = B().Shape(); let clock = -1.4, prims = B().flesh(P0); shape.set(prims); cloth.bodies.push(shape);
    const waistRow = mesh.rows[0], h = 1 / o.rate; let phase = 0;
    // 静止で 1 秒なじませてから、0.4 秒で通常の速さまで立ち上げる（一回転は立位から始まる）
    const ramp = t => t < 0 ? 0 : t < 0.4 ? t * t / 0.8 : t - 0.2;
    function advance() {
      clock += h; const s = act.cyclic ? ramp(clock + 0.4) : Math.max(0, clock); phase = s;
      const P = act.pose(s), next = B().flesh(P); shape.set(next, prims, h); prims = next; const W = B().frames(P).waist;
      waistRow.forEach(i => { const p = wc.point(mesh.sf[i][1]), q = B().at(W, p[0], 0, p[1]); cloth.pin(i, q[0], q[1], q[2]); });
      const g = Math.min(1, Math.max(0, clock + 0.6) / 0.6); for (let k = 0; k < 3; k++) cloth.options.wind[k] = wind[k] * g;
      cloth.options.drag = clock < -0.4 ? 3 : 0; cloth.step(h); return P;
    }
    /* 1 コマ分進める。{done, progress, frame} を返す。frame は記録区間に入ってから */
    const warm = act.cyclic ? o.cycles * act.period + 0.2 : 0; let recorded = 0, total = Math.round((1.4 + warm) * 60) + act.frames, count = 0;
    // 周期の頭（左足接地）から記録を始める
    function frame() {
      let P; for (let k = 0; k < o.rate / 60; k++) P = advance(); count++;
      const ready = act.cyclic ? phase >= o.cycles * act.period - 1e-6 && (recorded > 0 || Math.abs(((phase / act.period) % 1 + 1e-6) % 1) < 1.01 / act.frames) : clock >= -1e-6;
      if (!ready || recorded >= act.frames) return { progress: Math.min(0.99, count / total), pose: P, done: recorded >= act.frames };
      recorded++; return { progress: Math.min(1, count / total), pose: P, done: recorded === act.frames, frame: measure(P) };
    }

    const hem = mesh.rows[mesh.rows.length - 1];
    function measure(P) {
      const F = B().frames(P), W = F.waist, x = cloth.x; let front = [0, 0, 0, 0], back = [0, 0, 0, 0], c = 0, s = 0, top = -1e9, low = 1e9, wide = 0;
      const yawP = Math.atan2(F.pelvis.z[0], F.pelvis.z[2]); let cx = 0, cz = 0; for (const i of hem) { cx += x[3 * i] / hem.length; cz += x[3 * i + 2] / hem.length; }
      for (const i of hem) {
        const f = mesh.sf[i][1], X = x[3 * i], Y = x[3 * i + 1], Z = x[3 * i + 2]; top = Math.max(top, Y); low = Math.min(low, Y); wide = Math.max(wide, Math.hypot(X - W.o[0], Z - W.o[2]));
        const w = Math.cos(2 * Math.PI * (f - 0.5)); const T = w > 0.8 ? front : w < -0.8 ? back : null; if (T) { T[0] += X; T[1] += Y; T[2] += Z; T[3]++; }
        // 裾の向き: 型紙上の位置に対する、裾の重心から見た方位のずれの平均
        const a0 = 2 * Math.PI * f - Math.PI / 2, a1 = Math.atan2(Z - cz, X - cx), r = Math.hypot(X - cx, Z - cz); c += r * Math.cos(a0 - a1); s += r * Math.sin(a0 - a1);
      }
      for (const T of [front, back]) for (let k = 0; k < 3; k++) T[k] /= T[3];
      const st = cloth.stats, N = k => st[k].slice(); let pmax = 0, touch = 0; for (let i = 0; i < cloth.n; i++) { if (cloth.pressure[i] > pmax) pmax = cloth.pressure[i]; if (cloth.pressure[i] > 0) touch += cloth.nodeArea[i]; }
      return { waist: W.o.slice(), yaw: yawP, hemYaw: Math.atan2(s, c), front: front.slice(0, 3), back: back.slice(0, 3), center: [cx, cz], low, top, wide, gravity: N('gravity'), air: N('air'), body: N('body'), pin: N('pin'), inertia: N('inertia'), residual: N('residual'), pmax, touch };
    }
    return { cloth, mesh, options: o, actor: act, waist: wc, frame, hem, fabric, weightN: cloth.mass.reduce((a, b) => a + b, 0) * CP.G0, get clock() { return clock; } };
  }
  CP.wear = { MOTIONS, actor, dress };
})(globalThis.CP = globalThis.CP || {});
