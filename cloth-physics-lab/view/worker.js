/* 計算役。画面を止めないよう別スレッドで動く。GAIT は build.js が埋め込む */
(function (CP) {
  'use strict';
  let job = 0, scene = null, amount = 0, idle = false, busy = false;
  const send = (m, t) => self.postMessage(m, t || []);
  function meshMessage(id, cloth, mesh, extra) {
    return Object.assign({ type: 'mesh', id, n: cloth.n, tris: cloth.tris.slice(), uv: Float32Array.from(mesh.uv), color: cloth.fabric.color, weight: cloth.fabric.weight }, extra);
  }
  function wear(id, setting) {
    const w = CP.wear.dress(GAIT, setting), prims = CP.body.flesh(w.actor.pose(0));
    send(meshMessage(id, w.cloth, w.mesh, { index: CP.body.skinIndex(prims.length), weightN: w.weightN, girth: w.waist.girth, period: w.actor.period, frames: w.actor.frames, cyclic: w.actor.cyclic, speed: w.actor.speed, hem: w.hem, floor: 0, nodes: w.cloth.n }));
    let last = 0;
    const loop = () => {
      if (id !== job) return; const until = Date.now() + 24;
      try {
        do {
          const r = w.frame(), live = Date.now() - last > 90;
          if (r.frame || live) { last = Date.now(); const pos = Float32Array.from(w.cloth.x), field = CP.fields.sample(w.cloth), body = CP.body.skin(CP.body.flesh(r.pose), 0.035); send({ type: 'frame', id, pos, field, body, metric: r.frame || null, progress: r.progress }, [pos.buffer, field.buffer, body.buffer]); }
          if (r.done) { send({ type: 'done', id }); return; }
        } while (Date.now() < until);
      } catch (e) { send({ type: 'error', id, message: e.message }); return; }
      setTimeout(loop, 0);
    }; loop();
  }
  function play(id, name, o, a) {
    o.fabric = CP.fabric(o.fabric); scene = CP.scenes[name](o); amount = a; idle = false;
    const prims = scene.prims, skinned = prims.length > 0;
    send(meshMessage(id, scene.cloth, scene.mesh, { index: skinned ? CP.body.skinIndex(prims.length) : [], camera: scene.camera, floor: scene.floor, line: scene.line, disk: scene.disk, desk: scene.desk, nodes: scene.cloth.n }));
    let clock = Date.now(), quiet = 0, readAt = 0; const h = 1 / 120;
    const loop = () => {
      if (id !== job) { busy = false; return; } busy = true;
      try {
        let k = 0; const t0 = Date.now(), behind = Math.min(6, Math.max(1, Math.round((t0 - clock) / 1000 / h))); clock = t0;
        for (; k < behind && Date.now() - t0 < 60; k++) scene.step(h, amount);
        const now = Date.now(), pos = Float32Array.from(scene.cloth.x), field = CP.fields.sample(scene.cloth), body = skinned ? CP.body.skin(scene.prims, 0.02) : null, msg = { type: 'frame', id, pos, field, body, metric: null };
        if (now - readAt > 180) { msg.metric = scene.read(); if (scene.trace) msg.trace = scene.trace.slice(-1800); readAt = now; }
        send(msg, body ? [pos.buffer, field.buffer, body.buffer] : [pos.buffer, field.buffer]);
        quiet = scene.cloth.speed() < 0.006 ? quiet + 1 : 0;
        if (quiet > 40) { idle = true; busy = false; send({ type: 'rest', id, metric: scene.read() }); return; }
      } catch (e) { busy = false; send({ type: 'error', id, message: e.message }); return; }
      setTimeout(loop, 4);
    }; wake = () => { if (!busy && id === job) { clock = Date.now(); quiet = 0; idle = false; loop(); } }; loop();
  }
  let wake = () => {};
  self.onmessage = e => {
    const m = e.data;
    if (m.type === 'stop') { job = m.id; return; }
    if (m.type === 'amount') { if (m.id === job) { amount = m.value; wake(); } return; }
    job = m.id; setTimeout(() => { if (m.id !== job) return; try { if (m.type === 'wear') wear(m.id, m.setting); else play(m.id, m.name, m.options, m.amount); } catch (err) { send({ type: 'error', id: m.id, message: err.message }); } }, 0);
  };
  void idle; send({ type: 'ready' });
})(globalThis.CP);
