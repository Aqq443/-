(function () {
  'use strict';
  const CP = globalThis.CP, $ = id => document.getElementById(id), GAIT = JSON.parse($('gait').textContent), DRAPE = JSON.parse($('drape').textContent);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fix = (v, d) => v === null || v === undefined || !Number.isFinite(v) ? '–' : (Math.abs(v) < 0.5 * Math.pow(10, -(d || 0)) ? 0 : v).toFixed(d === undefined ? 1 : d).replace('-', '−');
  const DEG = 180 / Math.PI;

  // ---- 計算役 ----
  let worker = null, job = 0, ready = false;
  function start() {
    const src = $('engine').textContent + '\n;const GAIT=' + $('gait').textContent + ';\n' + $('worker').textContent, url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    worker = new Worker(url); worker.onmessage = receive; worker.onerror = e => note('計算を始められませんでした（' + (e.message || 'Worker が使えません') + '）。ブラウザを新しくすると動くことがあります。');
  }
  const stage = Stage($('view'));

  // ---- 状態 ----
  const S = { tab: 'wear', fabric: 'F4', map: -1, wear: { motion: 'walk', angle: 180, length: 0.55, wind: 0, windFrom: 0, airLayer: 0.06, mu: 0.35, h: 0.024 }, fold: 'elbow', amount: 0.75, grain: { pull: 45, cowl: 45 }, slack: 0.3, girth: 0.40, test: 'drapeTest', overhang: null, drapeStart: 6, stripGrain: 0, strip: 0.40, air: false };
  let mesh = null, frames = [], shown = 0, playing = false, rate = 0.25, finished = false, latest = null, past = null, quantity = 'yaw', scaleTop = [1, 1, 1, 1], trace = null, lastMetric = null, clock = 0, dirty = true, runLabel = '';
  const FOLDS = {
    elbow: { name: '肘の内側', slider: '曲げる', start: 0.75, out: m => fix(m.angle, 0) + '°' },
    pull: { name: '引きつれ', slider: 'ずらす', start: 0.6, out: m => fix(m.shift * 1000, 1) + ' mm' },
    stack: { name: '裾だまり', slider: '下ろす', start: 0.6, out: m => fix(m.extra * 100, 1) + ' cm' },
    twist: { name: 'ねじり', slider: 'ひねる', start: 0.7, out: m => fix(m.angle, 0) + '°' },
    cowl: { name: '吊りしわ', slider: '寄せる', start: 0.7, out: m => fix(m.gap * 100, 0) + ' cm' },
  };
  const TESTS = { drapeTest: 'ドレープ', cantilever: '曲げ', swing: '揺れ' };
  const SHAPES = [[90, '台形', '1/4円'], [180, '半円', '1/2円'], [360, '全円', 'サーキュラー']];

  function note(text) { $('status').textContent = text; }
  function fabricName(code) { const f = CP.fabric(code); return f.use; }

  // ---- 計算の依頼 ----
  let timer = 0;
  function run(delay) { clearTimeout(timer); timer = setTimeout(launch, delay || 0); dirty = true; }
  function launch() {
    if (!ready || !stage) return; job++; const id = job; finished = false; trace = null; lastMetric = null; mesh = null;
    if (S.tab === 'wear') {
      if (frames.length && frames[0].metric && S.lastTab === 'wear') past = { label: runLabel, metrics: frames.map(f => f.metric), weightN: S.weightN };
      frames = []; playing = false; runLabel = fabricName(S.fabric) + ' ' + SHAPES.find(s => s[0] === S.wear.angle)[1] + Math.round(S.wear.length * 100) + 'cm' + (S.wear.wind ? ' 風' + S.wear.wind : '') + ' ' + CP.wear.MOTIONS[S.wear.motion];
      note('布をなじませています'); worker.postMessage({ type: 'wear', id, setting: Object.assign({ fabric: S.fabric }, S.wear) });
    } else {
      frames = []; const name = S.tab === 'fold' ? S.fold : S.test, o = { fabric: S.fabric };
      if (name === 'pull' || name === 'cowl') o.grain = S.grain[name]; if (name === 'elbow') o.ease = S.slack; if (name === 'stack') o.girth = S.girth;
      if (name === 'drapeTest') o.start = S.drapeStart; if (name === 'cantilever') { o.grain = S.stripGrain; if (S.overhang) o.overhang = S.overhang; } if (name === 'swing') { o.length = S.strip; o.air = S.air; }
      note(''); worker.postMessage({ type: 'scene', id, name, options: o, amount: S.amount });
    }
    S.lastTab = S.tab; panel();
  }

  function receive(e) {
    const m = e.data;
    if (m.type === 'ready') { ready = true; launch(); return; } if (m.id !== job) return;
    if (m.type === 'mesh') {
      mesh = m; scaleTop = [1e-6, 1e-6, 1e-6, 1e-6]; m.h = 0.02; let a = 0; for (let t = 0; t < m.uv.length; t += 6) a += Math.abs((m.uv[t + 2] - m.uv[t]) * (m.uv[t + 5] - m.uv[t + 1]) - (m.uv[t + 4] - m.uv[t]) * (m.uv[t + 3] - m.uv[t + 1])) / 2; m.h = Math.sqrt(a / (m.tris.length / 3) * 2.31); m.areaM2 = a;
      stage.setMesh(m); if (m.weightN) S.weightN = m.weightN; if (m.camera && S.cameraFor !== S.tab + S.fold + S.test) { Object.assign(stage.cam, m.camera, { target: m.camera.target.slice() }); S.cameraFor = S.tab + S.fold + S.test; }
      if (!m.camera && S.cameraFor !== 'wear') { Object.assign(stage.cam, { yaw: 0.85, pitch: 0.06, distance: 2.3, target: [0, 0.74, 0] }); S.cameraFor = 'wear'; } return;
    }
    if (m.type === 'frame') {
      if (S.tab === 'wear' && m.metric && !frames.length) scaleTop = [1e-6, 1e-6, 1e-6, 1e-6]; latest = m; grow(m.field); if (m.trace) trace = m.trace; if (m.metric) lastMetric = m.metric;
      if (S.tab === 'wear') { if (m.metric) { frames.push(m); shown = frames.length - 1; } if (!finished) note('計算中 ' + Math.round(m.progress * 100) + '%' + (m.metric ? '（記録中）' : '（なじませています）')); }
      else if (m.metric) scenePanel(m.metric);
      dirty = true;
    }
    if (m.type === 'rest') { if (S.tab !== 'wear') { lastMetric = m.metric; scenePanel(m.metric, true); } }
    if (m.type === 'done') { finished = true; note(''); shown = 0; clock = 0; playing = !matchMedia('(prefers-reduced-motion:reduce)').matches; wearPanel(); dirty = true; }
    if (m.type === 'error') { finished = true; note('この条件では計算が続きませんでした（' + m.message + '）。変形量を小さくするか、別の布で試してください。'); }
  }
  /* 色の上限。飛び値に引きずられないよう上位 1% を除いた最大に合わせる */
  function grow(field) { for (let q = 0; q < 4; q++) { const v = []; for (let i = q; i < field.length; i += 12) v.push(field[i]); v.sort((a, b) => a - b); scaleTop[q] = Math.max(scaleTop[q], v[Math.floor(v.length * 0.985)]); } }
  const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-6)))); for (const k of [1, 1.5, 2, 3, 5, 7, 10]) if (v <= k * p) return k * p; return v; };

  // ---- 選択欄 ----
  function group(host, title, items, value, pick) {
    const h = document.createElement('h2'); h.textContent = title; const g = document.createElement('div'); g.className = 'group'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', title);
    for (const [v, label, small] of items) { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = esc(label) + (small ? '<small>' + esc(small) + '</small>' : ''); b.setAttribute('aria-pressed', v === value); b.onclick = () => { for (const c of g.children) c.setAttribute('aria-pressed', c === b); pick(v); }; g.append(b); } host.append(h, g);
  }
  function slide(host, label, min, max, step, value, show, set, hint) {
    const d = document.createElement('div'); d.className = 'slide'; const id = 's' + Math.random().toString(36).slice(2); d.innerHTML = '<label for="' + id + '">' + esc(label) + '</label><output for="' + id + '">' + esc(show(value)) + '</output><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '">' + (hint ? '<small>' + esc(hint) + '</small>' : '');
    const i = d.querySelector('input'), o = d.querySelector('output'); i.oninput = () => { o.textContent = show(+i.value); }; i.onchange = () => { set(+i.value); run(120); }; host.append(d);
  }
  function build() {
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === S.tab));
    const c = $('choices'), p = $('params'); c.replaceChildren(); p.replaceChildren(); const w = S.wear;
    if (S.tab === 'wear') {
      group(c, '動き', [['walk', '歩行'], ['run', '走行'], ['turn', '一回転'], ['stand', '立って風']], w.motion, v => { w.motion = v; if (v === 'stand' && !w.wind) w.wind = 3; if (v !== 'stand' && w.wind === 3) w.wind = 0; build(); run(); });
      group(p, 'スカートの型紙', SHAPES, w.angle, v => { w.angle = v; run(); });
      slide(p, '丈', 35, 85, 5, Math.round(w.length * 100), v => v + ' cm', v => { w.length = v / 100; });
      slide(p, '風', 0, 8, 1, w.wind, v => v + ' m/s', v => { w.wind = v; }, w.motion === 'walk' || w.motion === 'run' ? '進む速さの向かい風は、0 m/s でも自動で入ります。' : '');
      const d = document.createElement('details'); d.innerHTML = '<summary>風向き・空気・摩擦・細かさ</summary>'; p.append(d);
      slide(d, '風が来る向き', 0, 180, 45, w.windFrom, v => ['前', '斜め前', '横', '斜め後ろ', '後ろ'][v / 45], v => { w.windFrom = v; });
      slide(d, '一緒に動く空気の厚み', 0, 15, 1, Math.round(w.airLayer * 100), v => v + ' cm', v => { w.airLayer = v / 100; }, '布が揺れると、周りの空気も連れて動きます。0にすると真空に近い揺れ方です。実測のない仮定値です。');
      slide(d, '体との摩擦係数', 0, 0.8, 0.05, w.mu, v => v.toFixed(2), v => { w.mu = v; });
      slide(d, '網目の間隔', 1.6, 3.2, 0.2, w.h * 100, v => v.toFixed(1) + ' cm', v => { w.h = v / 100; }, '細かいほどひだの形が正確になり、計算は長くなります。');
    } else if (S.tab === 'fold') {
      group(c, 'しわの種類', Object.entries(FOLDS).map(([k, f]) => [k, f.name]), S.fold, v => { S.fold = v; S.amount = FOLDS[v].start; build(); run(); });
      if (S.fold === 'pull') group(p, '布目の向き', [[0, 'たて地', '線がずれと直角'], [45, 'バイアス', '線が45°']], S.grain.pull, v => { S.grain.pull = v; run(); });
      if (S.fold === 'cowl') group(p, '布目の向き', [[0, 'たて地'], [45, 'バイアス']], S.grain.cowl, v => { S.grain.cowl = v; run(); });
      if (S.fold === 'elbow') slide(p, '袖のゆとり', 10, 70, 10, Math.round(S.slack * 100), v => '腕まわりの ' + v + '%', v => { S.slack = v / 100; });
      if (S.fold === 'stack') slide(p, '裾幅（一周）', 34, 52, 2, Math.round(S.girth * 100), v => v + ' cm', v => { S.girth = v / 100; });
      $('amount').value = S.amount * 100; $('amountName').textContent = FOLDS[S.fold].slider;
    } else {
      group(c, '試験', Object.entries(TESTS), S.test, v => { S.test = v; build(); run(); });
      if (S.test === 'drapeTest') slide(p, '落とし始めの波の数', 3, 10, 1, S.drapeStart, v => v + '', v => { S.drapeStart = v; }, '同じ布でも、落とし方で最後の山の数が変わります。');
      if (S.test === 'cantilever') { group(p, '帯の向き', [[0, 'たて'], [1, 'よこ']], S.stripGrain, v => { S.stripGrain = v; S.overhang = null; build(); run(); }); const f = CP.fabric(S.fabric), cl = CP.theory.bendingLength(S.stripGrain ? f.bendWeft : f.bendWarp, f.weight) * 100; slide(p, '張り出し', +(cl).toFixed(1), +(cl * 4).toFixed(1), 0.1, +((S.overhang || cl / 50) * 100).toFixed(1), v => v.toFixed(1) + ' cm', v => { S.overhang = v / 100; }); }
      if (S.test === 'swing') { slide(p, '吊る長さ', 20, 90, 5, Math.round(S.strip * 100), v => v + ' cm', v => { S.strip = v / 100; }); group(p, '空気', [[false, 'なし', '理論と比べる'], [true, 'あり']], S.air, v => { S.air = v; run(); }); }
    }
    $('transport').hidden = S.tab !== 'wear'; $('amountRow').hidden = S.tab !== 'fold'; spec(); explain();
  }
  function fabrics() {
    const host = $('fabrics'); host.replaceChildren();
    for (const f of CP.fabrics) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', f.code === S.fabric); b.innerHTML = '<i style="background-color:' + f.color + '"></i><b>' + esc(f.use) + '</b><span>' + Math.round(f.weight * 1000) + ' g/m²</span>'; b.onclick = () => { S.fabric = f.code; S.overhang = null; for (const c of host.children) c.setAttribute('aria-pressed', c === b); build(); run(); }; host.append(b); if (f.code === S.fabric) requestAnimationFrame(() => { host.scrollLeft = b.offsetLeft - host.offsetLeft - 40; }); }
  }
  function spec() {
    const f = CP.fabric(S.fabric), c = CP.theory.bendingLength(Math.sqrt(f.bendWarp * f.bendWeft), f.weight) * 100, fall = CP.theory.terminal(f.weight);
    $('spec').innerHTML = '<div class="wide">' + esc(f.spec) + '</div><dt>曲げ たて/よこ</dt><dd>' + fix(f.bendWarp * 1e6, 1) + ' / ' + fix(f.bendWeft * 1e6, 1) + ' µN·m</dd><dt>せん断</dt><dd>' + fix(f.shear, 0) + ' N/m</dd><dt>曲げ長さ</dt><dd>' + fix(c, 2) + ' cm</dd><dt>落ちる速さ</dt><dd>' + fix(fall, 1) + ' m/s</dd>';
  }

  // ---- 結果の欄 ----
  const figure = (name, value, unit, sub) => '<div><dt>' + esc(name) + '</dt><dd>' + value + '<small>' + esc(unit || '') + '</small>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</dd></div>';
  const wave = (v, k) => { let c = 0, s = 0; v.forEach((q, i) => { const a = 2 * Math.PI * k * i / v.length; c += q * Math.cos(a); s += q * Math.sin(a); }); return { amp: 2 * Math.hypot(c, s) / v.length, phase: Math.atan2(s, c) }; };
  const unwrap = a => { const o = [a[0]]; for (let i = 1; i < a.length; i++) { let d = a[i] - a[i - 1]; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); o.push(o[i - 1] + d); } return o; };
  function panel() { $('graphBox').hidden = $('ledger').hidden = true; $('results').innerHTML = S.tab === 'wear' ? '' : '<dl class="figures"></dl>'; $('validation').hidden = !(S.tab === 'test' && S.test === 'drapeTest'); if (!$('validation').hidden) validate(); }
  function summary(list) {
    const yaw = unwrap(list.map(m => m.yaw)), hem = unwrap(list.map(m => m.hemYaw)), rel = list.map(m => ({ f: (m.front[1] + m.back[1]) / 2 - m.waist[1] })), y = rel.map(r => r.f);
    return { yaw, hem, A: wave(yaw, 1), B: wave(hem, 1), bounce: Math.max(...y) - Math.min(...y), wide: Math.max(...list.map(m => m.wide)), start: list[0].wide, twist: Math.max(...yaw.map((v, i) => Math.abs(v - hem[i]))) };
  }
  function wearPanel() {
    const list = frames.map(f => f.metric), s = summary(list), w = S.wear, T = mesh.period, cyc = mesh.cyclic; let lag = (s.B.phase - s.A.phase); lag -= 2 * Math.PI * Math.round(lag / (2 * Math.PI)); const ms = lag / (2 * Math.PI) * T * 1000, air = Math.max(...list.map(m => Math.hypot(...m.air))) / mesh.weightN, contact = Math.max(...list.map(m => Math.hypot(...m.body))) / mesh.weightN;
    let h = '<dl class="figures">' + figure('スカートの重さ', fix(mesh.weightN / CP.G0 * 1000, 0), 'g', '布 ' + fix(mesh.areaM2, 2) + ' m²・裾まわり ' + fix((mesh.girth + w.angle * Math.PI / 180 * w.length) * 100, 0) + ' cm');
    let say;
    if (cyc) {
      h += figure('裾の回り', '±' + fix(s.B.amp * DEG, 1), '°', '骨盤は ±' + fix(s.A.amp * DEG, 1) + '°') + figure('裾の遅れ', fix(ms, 0), 'ミリ秒', (ms < 0 ? '負は骨盤より先。' : '') + '周期ごとに±20ほど変わる') + figure('裾の上下', fix(s.bounce * 100, 1), 'cm', 'ウエストから見た動き');
      const g = s.B.amp / s.A.amp; { const y = list.map(m => m.pin[1] / mesh.weightN); say = '裾は骨盤の約' + fix(g, 1) + '倍の大きさで回ります。ウエストが布を引き上げる力は、重さの' + fix(Math.min(...y), 1) + '倍から' + fix(Math.max(...y), 1) + '倍まで変わります' + (Math.min(...y) < 0 ? '（負の間は、布が体を押し上げています）。' : '。') + (air > 0.35 ? '空気から受ける力は最大で重さの' + fix(air * 100, 0) + '%あり、この布の動きは空気が大きく左右しています。' : '空気から受ける力は最大でも重さの' + fix(air * 100, 0) + '%で、布の重さが動きを決めています。'); }
    } else if (w.motion === 'turn') {
      h += figure('いちばん広がった半径', fix(s.wide * 100, 0), 'cm', '回り始めは ' + fix(s.start * 100, 0) + ' cm') + figure('腰に対する裾のねじれ', fix(s.twist * DEG, 0), '°', '最大') + figure('空気の力', fix(air * 100, 0), '%', '服の重さに対する最大');
      const k = s.hem.reduce((b, v, i) => v > s.hem[b] ? i : b, 0); say = '腰が1秒で一回転する間に、裾は最大' + fix(s.twist * DEG, 0) + '°遅れます。腰が止まった後も回り続け、行き過ぎは' + fix((s.hem[k] - s.yaw[s.yaw.length - 1]) * DEG, 0) + '°です。';
    } else {
      h += figure('いちばん広がった半径', fix(s.wide * 100, 0), 'cm') + figure('空気の力', fix(air * 100, 0), '%', '服の重さに対する最大') + figure('体が押す力', fix(contact * 100, 0), '%', '服の重さに対する最大'); say = '風 ' + w.wind + ' m/s の中で、風上側の布は体に貼り付き、風下側だけがはためきます。';
    }
    $('results').innerHTML = h + '</dl><p class="finding">' + esc(say) + '</p><div class="actions"><button type="button" id="csv">数値をCSVで保存</button><button type="button" id="obj">このコマをOBJで保存</button></div>';
    $('csv').onclick = saveCSV; $('obj').onclick = saveOBJ; $('graphBox').hidden = $('ledger').hidden = false; $('graphBox').querySelector('h2').textContent = cyc ? '1周期の動き' : '時間の経過'; $('scrub').max = frames.length - 1; graph();
  }

  // ---- グラフ ----
  const xyz = (m, k, a) => m[k][a];
  const QUANT = {
    yaw: { name: '向き（骨盤と裾）', unit: '°', lines: [['骨盤', '--s1', m => m.yaw * DEG], ['裾', '--s2', m => m.hemYaw * DEG]], turn: true, note: '左向きが正。裾の線が右へずれている分が、布の遅れです。' },
    z: { name: '裾の前後', unit: 'cm', lines: [['前の裾', '--s1', m => (m.front[2] - m.waist[2]) * 100], ['後ろの裾', '--s2', m => (m.back[2] - m.waist[2]) * 100]], note: 'ウエスト中心から見た位置。前が正。' },
    y: { name: '裾の高さ', unit: 'cm', lines: [['前の裾', '--s1', m => m.front[1] * 100], ['後ろの裾', '--s2', m => m.back[1] * 100]], note: '床からの高さ。' },
    fy: { name: '上下の力', unit: '重さ比', lines: [['ウエスト', '--s1', (m, w) => m.pin[1] / w], ['体', '--s2', (m, w) => m.body[1] / w], ['空気', '--s3', (m, w) => m.air[1] / w]], note: '上向きが正。スカートの重さを1とします。ウエストが1を超える瞬間は、落ちてくる布を引き上げています。' },
    fz: { name: '前後の力', unit: '重さ比', lines: [['ウエスト', '--s1', (m, w) => m.pin[2] / w], ['体', '--s2', (m, w) => m.body[2] / w], ['空気', '--s3', (m, w) => m.air[2] / w]], note: '前向きが正。体の山は、膝や腿が前の布を押し出す瞬間です。' },
  };
  function series(q, list, w) { return QUANT[q].lines.map(l => { const v = list.map(m => l[2](m, w)); return QUANT[q].turn ? unwrap(v.map(a => a / DEG)).map(a => a * DEG) : v; }); }
  let plot = null;
  function graph() {
    const q = QUANT[quantity], list = frames.map(f => f.metric), W = Math.max(300, $('graph').clientWidth || 340), H = W > 700 ? 230 : 190, L = 40, R = 8, Tp = 10, Bt = 24, data = series(quantity, list, mesh.weightN), old = past && past.metrics.length > 1 ? series(quantity, past.metrics, past.weightN) : [], all = data.concat(old).flat(); let lo = Math.min(...all), hi = Math.max(...all); const step = (() => { const r = (hi - lo) / 4 || 1, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].find(k => k * p >= r) * p; })(); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const X = (i, n) => L + (W - L - R) * i / (n - 1), Y = v => Tp + (H - Tp - Bt) * (hi - v) / (hi - lo); let s = '<svg class="plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(q.name) + '">'; const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    for (let v = lo; v <= hi + step / 2; v += step) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fix(v, dec) + '</text>';
    for (let k = 0; k <= 4; k++) s += '<text x="' + (L + (W - L - R) * k / 4) + '" y="' + (H - 5) + '" text-anchor="' + (k === 0 ? 'start' : k === 4 ? 'end' : 'middle') + '">' + (mesh.cyclic ? k * 25 + '%' : fix(mesh.period * k / 4, 1) + '秒') + '</text>';
    const path = (v, col, dash) => '<polyline fill="none" stroke="var(' + col + ')" stroke-width="' + (dash ? 1.5 : 2) + '"' + (dash ? ' stroke-dasharray="5 4" opacity=".55"' : '') + ' stroke-linejoin="round" points="' + v.map((a, i) => X(i, v.length).toFixed(1) + ',' + Y(a).toFixed(1)).join(' ') + '"/>';
    old.forEach((v, i) => { s += path(v, q.lines[i][1], true); }); data.forEach((v, i) => { s += path(v, q.lines[i][1]); }); s += '<line id="cursor" y1="' + Tp + '" y2="' + (H - Bt) + '" stroke="var(--soft)"/></svg>'; $('graph').innerHTML = s; plot = { X, data, W, L, R }; cursor();
    $('graphNote').textContent = q.note + '単位は' + (q.unit === '重さ比' ? '服の重さに対する比' : q.unit) + '。' + (mesh.cyclic ? '0%は左足の接地。' : '') + (old.length ? '破線は1つ前の計算（' + past.label + '）。' : '布や丈を変えて計算すると、いまの線が破線で残り、比べられます。');
  }
  function cursor() { if (!plot || $('graphBox').hidden || !finished) return; const c = $('cursor'); if (!c) return; const x = plot.X(shown, frames.length); c.setAttribute('x1', x); c.setAttribute('x2', x); const q = QUANT[quantity]; $('legend').innerHTML = q.lines.map((l, i) => '<span><i style="border-color:var(' + l[1] + ')"></i>' + l[0] + ' ' + fix(plot.data[i][shown], q.unit === '重さ比' ? 2 : 1) + (q.unit === '重さ比' ? '' : ' ' + q.unit) + '</span>').join(''); }
  function ledger() {
    if (!finished || !frames.length) return; const m = frames[shown].metric, rows = [['ウエストが引く', m.pin], ['体が押す', m.body], ['空気', m.air], ['重力', m.gravity]], sum = [0, 1, 2].map(a => rows.reduce((t, r) => t + r[1][a], 0)), cell = v => '<td>' + fix(v[1], 3) + '</td><td>' + fix(v[2], 3) + '</td><td>' + fix(v[0], 3) + '</td>', diff = Math.hypot(...sum.map((v, a) => v - m.inertia[a]));
    $('ledger').innerHTML = '<h2>この瞬間の力を検算</h2><div class="scroll"><table><thead><tr><th>スカート全体にかかる力（N）</th><th>上</th><th>前</th><th>左</th></tr></thead><tbody>' + rows.map(r => '<tr><th>' + r[0] + '</th>' + cell(r[1]) + '</tr>').join('') + '<tr class="sum"><th>合計</th>' + cell(sum) + '</tr><tr class="sum"><th>質量 × 加速度</th>' + cell(m.inertia) + '</tr></tbody></table></div><p class="hint">4つの力は別々に求めています。合計が質量×加速度と一致するのが運動方程式で、差は ' + (diff * 1000).toFixed(1) + ' mN（服の重さの ' + (diff / mesh.weightN * 100).toFixed(1) + '%）。連立方程式を途中で打ち切った分の誤差です。</p>';
  }

  // ---- しわ・試験の数値 ----
  function scenePanel(m, rest) {
    const F = CP.fabric(S.fabric); let h = '', say = ''; const f = (...a) => { h += figure(...a); };
    if (S.tab === 'fold') {
      $('amountOut').textContent = FOLDS[S.fold].out(m);
      if (S.fold === 'pull') { f('引っ張る力', fix(m.tension, 1), 'N/m', '中央部の最大主張力'); f('しわの間隔（計算）', m.wave ? fix(m.wave * 1000, 0) : '–', 'mm', 'しわに直角に測った値'); f('しわの間隔（目安の式）', m.theory ? fix(m.theory * 1000, 0) : '–', 'mm', '2√π (B/T)^¼ √L'); f('しわの高さ', fix(m.amplitude * 1000, 1), 'mm'); say = S.grain.pull ? 'バイアスに裁つと、ずれの方向がたて糸そのものになります。糸は伸びないので張力が跳ね上がり、細い引きつれが走ります。' : 'たて地では、糸が互いに傾くだけでずれを吸収できます。同じずれでも張力は小さく、しわは太く浅くなります。'; if (m.theory && m.theory < 0.026) say += '理論の間隔が網目に近いので、計算のしわは実際より太く出ています。'; }
      if (S.fold === 'elbow') { f('肘の角度', fix(m.angle, 0), '°'); f('いちばん鋭い折れ', fix(m.radius * 1000, 1), 'mm', '曲率半径（鋭い側2%の境）'); f('内側で余る長さ', fix(m.spare * 100, 1), 'cm', '筒の直径と曲げ角から'); f('布どうしの接触', String(m.pairs), '組'); say = '肘を曲げると、内側の道のりは外側より' + fix(m.spare * 100, 1) + 'cm短くなります。布は縮めないので、余りは必ず内側の折れに変わります。外側は張って、しわが消えます。'; }
      if (S.fold === 'stack') { f('余った丈', fix(m.extra * 100, 1), 'cm'); f('いちばん鋭い折れ', fix(m.radius * 1000, 1), 'mm', '曲率半径'); f('靴と床が支える力', fix(m.body / m.weight * 100, 0), '%', 'ズボン片脚分の重さに対して'); f('上端を引く力', fix(m.pin / m.weight * 100, 0), '%', '負なら上から押し下げている'); say = '裾が甲で止まると、筒は上から押しつぶされます。筒は真っ直ぐには縮めないので、折れ目を互い違いに作って短くなります。'; }
      if (S.fold === 'twist') { f('ねじり', fix(m.angle, 0), '°'); f('布目の傾き', fix(m.shear, 0), '°', '筒の周と高さから'); f('必要な力', fix(m.torque, 2), 'N·m', 'ひねる力のモーメント'); f('体を締める圧力', fix(m.pressure, 0), 'Pa', '最大。100 Pa は約 1 gf/cm²'); say = 'ねじると、らせんの片方の対角線だけが伸び、もう片方が縮みます。伸びた方向に張り、縮んだ方向に折れるので、しわは必ずらせんになります。'; }
      if (S.fold === 'cowl') { f('つり点の間隔', fix(m.gap * 100, 0), 'cm'); f('中央のたるみ', fix(m.sag * 100, 1), 'cm'); f('つり点の力', fix(m.pull / m.weight * 100, 0), '%', '片側、布の重さに対して'); f('布目のずれ', fix(m.shear, 0), '°', '最大'); say = S.grain.cowl ? 'バイアスでは糸の格子がひし形につぶれて縁が縮むので、たるみは浅く、折れは丸くなります。' : 'たて地では縁の長さが変わらないので、余りがそのまま深くとがった折れになります。'; }
    } else if (S.test === 'drapeTest') {
      f('ドレープ係数（計算）', fix(m.dc, 3), ''); f('実測', fix(m.measured, 3), '', '同じ布の論文値'); f('山の数（計算）', String(m.folds), '', m.measuredFolds ? '実測は ' + m.measuredFolds : '実測の記載なし'); f('蓄えた曲げのエネルギー', fix(m.energy.bend * 1000, 2), 'mJ', 'せん断は ' + fix(m.energy.shear * 1000, 3) + ' mJ'); say = m.settled || rest ? 'ドレープ係数は、台からはみ出した輪のうち影になって残った割合です。0ならだらりと垂れ、1なら板のように張り出します。' : '重力をゆっくりかけています。落ち着くまで待ってください。';
    } else if (S.test === 'cantilever') {
      f('たれ角（計算）', fix(m.angle, 1), '°'); f('たれ角（理論）', fix(m.theory, 1), '°', '重い弾性線の厳密解'); f('曲げ長さ', fix(m.c * 100, 2), 'cm', '(B / 重さ)^⅓'); f('張り出し', fix(m.length * 100, 1), 'cm', '曲げ長さの ' + fix(m.length / m.c, 2) + ' 倍'); say = '橙の線が理論です。張り出しが曲げ長さのちょうど2倍になると、たれ角は41.5°になります。剛軟度試験の斜面が41.5°なのは、読んだ長さを半分にするだけで曲げ長さになるからです。';
    } else {
      f('周期（計算）', m.period ? fix(m.period, 2) : '測定中', m.period ? '秒' : ''); f('周期（空気なしの理論）', fix(m.theory, 2), '秒', '5.23 √(長さ/g)'); f('歩行1周期', fix(GAIT.clips.walk.frames / 60, 2), '秒', 'このラボの歩行モデル'); f('吊った長さ', fix(m.length * 100, 0), 'cm'); const T = GAIT.clips.walk.frames / 60, L = CP.G0 * (T / 5.2254) ** 2 * 100; say = '布の重さも硬さも周期には入りません。空気がなければ、決めるのは長さだけです。歩行の1周期と揃うのは約' + fix(L, 0) + 'cm。' + (S.air ? '空気を入れると、軽い布ほど周期が延び、早く止まります。' : '');
    }
    const box = $('results').querySelector('.figures'); if (box) box.innerHTML = h; let p = $('results').querySelector('.finding'); if (!p) { p = document.createElement('p'); p.className = 'finding'; $('results').append(p); } if (p.textContent !== say) p.textContent = say; if (S.test === 'swing' && S.tab === 'test' && trace) swingPlot(); void F;
  }
  function swingPlot() { let g = $('trace'); if (!g) { g = document.createElement('div'); g.id = 'trace'; $('results').append(g); } const W = Math.max(300, g.clientWidth), H = 120, t = trace.filter((_, i) => i % 3 === 0), t1 = Math.max(4, t[t.length - 1][0]), t0 = t[0][0], a = Math.max(...t.map(p => Math.abs(p[1])), 0.01); g.innerHTML = '<svg class="plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="裾の位置の時間変化"><line class="grid" x1="0" x2="' + W + '" y1="50" y2="50"/><polyline fill="none" stroke="var(--s1)" stroke-width="2" points="' + t.map(p => ((p[0] - t0) / (t1 - t0) * W).toFixed(1) + ',' + (50 - 42 * p[1] / a).toFixed(1)).join(' ') + '"/><text x="0" y="114">裾の振れ（最大 ' + fix(a * 100, 1) + ' cm）</text><text x="' + W + '" y="114" text-anchor="end">' + fix(t1, 0) + ' 秒</text></svg>'; }

  /* 実測と予測。1 行 1 布、棒は曲げ剛性の測定法による予測の幅 */
  function validate() {
    const rows = DRAPE.rows.slice().sort((a, b) => a.measured - b.measured), W = Math.max(300, document.querySelector('main').clientWidth - (innerWidth >= 900 ? 82 : 32)), L = W > 600 ? 150 : 104, R = 14, rh = 27, H = rows.length * rh + 34, X = v => L + (W - L - R) * v; let s = '<svg class="plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="12布のドレープ係数。予測と実測">';
    for (let k = 0; k <= 5; k++) s += '<line class="grid" x1="' + X(k / 5) + '" x2="' + X(k / 5) + '" y1="4" y2="' + (H - 26) + '"/><text x="' + X(k / 5) + '" y="' + (H - 8) + '" text-anchor="middle">' + (k / 5).toFixed(1) + '</text>';
    rows.forEach((r, i) => { const y = 18 + i * rh, on = r.code === S.fabric; s += '<text x="0" y="' + (y + 4) + '" style="fill:var(--ink);font-weight:' + (on ? 700 : 400) + '">' + esc(CP.fabric(r.code).use) + '</text>'; if (r.kes) s += '<line x1="' + X(r.kes.dc) + '" x2="' + X(r.fast.dc) + '" y1="' + y + '" y2="' + y + '" stroke="var(--s1)" stroke-width="6" opacity=".28" stroke-linecap="round"/><circle cx="' + X(r.kes.dc) + '" cy="' + y + '" r="4.5" fill="var(--sheet)" stroke="var(--s1)" stroke-width="2"/>'; s += '<circle cx="' + X(r.fast.dc) + '" cy="' + y + '" r="4.5" fill="var(--s1)" stroke="var(--sheet)" stroke-width="1.5"/><path d="M' + X(r.measured) + ' ' + (y - 8) + 'v16" stroke="var(--s2)" stroke-width="3.5" stroke-linecap="round"/><title>' + r.code + '</title>'; });
    s += '</svg>'; $('validation').innerHTML = '<h2>12布の予測と実測</h2><div class="legend"><span><i style="border-color:var(--s2);border-top-width:4px"></i>実測</span><span>● FAST法の曲げ剛性で予測</span><span>○ KES法の曲げ剛性で予測</span></div>' + s + '<p class="finding">' + esc(DRAPE.finding) + '</p><details><summary>数値の表</summary><div class="scroll"><table><thead><tr><th>布</th><th>実測</th><th>FAST</th><th>KES</th><th>山 実測</th><th>山 計算</th></tr></thead><tbody>' + rows.map(r => '<tr><th>' + r.code + ' ' + esc(CP.fabric(r.code).use) + '</th><td>' + fix(r.measured, 3) + '</td><td>' + fix(r.fast.dc, 3) + '</td><td>' + (r.kes ? fix(r.kes.dc, 3) : '–') + '</td><td>' + (r.measuredFolds || '–') + '</td><td>' + r.fast.folds + '</td></tr>').join('') + '</tbody></table></div></details><p class="hint">' + esc(DRAPE.method) + '</p>';
  }

  // ---- 解説 ----
  const WHY = /*WHY*/{};
  function explain() { const key = S.tab === 'wear' ? S.wear.motion : S.tab === 'fold' ? S.fold : S.test, w = WHY[key]; $('why').innerHTML = w ? '<h2>' + esc(w[0]) + '</h2>' + w.slice(1).map(p => '<p>' + esc(p) + '</p>').join('') : ''; }

  // ---- 書き出し ----
  function save(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  const fileName = () => 'cloth_' + S.fabric + '_' + S.wear.motion + '_' + S.wear.angle + '_' + Math.round(S.wear.length * 100);
  function saveCSV() { const keys = ['front', 'back', 'gravity', 'air', 'body', 'pin', 'inertia'], head = ['frame', 't_s', 'pelvis_yaw_deg', 'hem_yaw_deg', 'hem_low_m', 'hem_top_m', 'hem_radius_m', 'body_pressure_max_Pa', ...keys.flatMap(k => ['x', 'y', 'z'].map(a => k + '_' + a + (k === 'front' || k === 'back' ? '_m' : '_N')))]; const list = frames.map(f => f.metric); save(fileName() + '.csv', '\ufeff' + head.join(',') + '\n' + list.map((m, i) => [i, (i / 60).toFixed(4), m.yaw * DEG, m.hemYaw * DEG, m.low, m.top, m.wide, m.pmax, ...keys.flatMap(k => m[k])].map(v => typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(5) : v).join(',')).join('\n') + '\n', 'text/csv'); }
  function saveOBJ() { const p = frames[shown].pos, out = ['# cloth-physics-lab ' + runLabel + ' frame ' + shown + ' / unit m, Y up, +Z front, UV m (U weft, V warp)']; for (let i = 0; i < p.length; i += 3) out.push('v ' + p[i].toFixed(5) + ' ' + p[i + 1].toFixed(5) + ' ' + p[i + 2].toFixed(5)); for (let i = 0; i < mesh.uv.length; i += 2) out.push('vt ' + mesh.uv[i + 1].toFixed(5) + ' ' + (-mesh.uv[i]).toFixed(5)); for (let t = 0; t < mesh.tris.length; t += 3) out.push('f ' + [0, 1, 2].map(k => (mesh.tris[t + k] + 1) + '/' + (t + k + 1)).join(' ')); save(fileName() + '_f' + shown + '.obj', out.join('\n') + '\n', 'text/plain'); }

  // ---- 描画ループ ----
  const rgb = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 1.0));
  function arrows(m) {
    if (!m || !finished || S.tab !== 'wear' || S.map >= 0) return ''; const W = $('stage').clientWidth, H = $('stage').clientHeight, k = 0.26 / mesh.weightN, o = m.waist, mid = [o[0], o[1] - S.wear.length * 0.45, o[2]]; let s = '';
    for (const [name, from, f, col] of [['ウエスト', o, m.pin, '#7fb4ff'], ['重力', mid, m.gravity, '#c5b8ff'], ['体', mid, m.body, '#ffa377'], ['空気', mid, m.air, '#6fe0b4']]) { const a = stage.project(from), b = stage.project([0, 1, 2].map(i => from[i] + f[i] * k)), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 9) continue; const ux = dx / l, uy = dy / l; s += '<g stroke="' + col + '" fill="' + col + '"><line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + (b[0] - 7 * ux) + '" y2="' + (b[1] - 7 * uy) + '" stroke-width="3"/><path stroke="none" d="M' + b[0] + ' ' + b[1] + 'L' + (b[0] - 10 * ux - 5 * uy) + ' ' + (b[1] - 10 * uy + 5 * ux) + 'L' + (b[0] - 10 * ux + 5 * uy) + ' ' + (b[1] - 10 * uy - 5 * ux) + 'Z"/></g><text x="' + Math.max(4, Math.min(W - 48, b[0] + 6)) + '" y="' + Math.max(12, Math.min(H - 4, b[1] + (uy > 0 ? 14 : -4))) + '">' + name + '</text>'; } return s;
  }
  let lastTime = 0, lastLedger = -1;
  function tick(now) {
    requestAnimationFrame(tick); const dt = Math.min(0.1, (now - lastTime) / 1000); lastTime = now;
    if (S.tab === 'wear' && finished && playing && frames.length) { clock += dt * rate * 60; const n = frames.length, i = Math.floor(clock) % n; if (i !== shown) { shown = i; dirty = true; } }
    if (!dirty || !mesh || !latest) return; dirty = false; const f = S.tab === 'wear' && finished && frames.length ? frames[shown] : latest; if (f.pos.length !== mesh.n * 3) return;
    stage.update(f.pos, f.field, S.map, f.body); const box = $('piece').getBoundingClientRect(), st = $('stage').getBoundingClientRect(), F = CP.fabric(S.fabric);
    stage.draw({ back: [0.094, 0.129, 0.227], floor: [0.20, 0.26, 0.40], color: rgb(F.color), map: S.map >= 0, top: nice(scaleTop[Math.max(0, S.map)]), lines: true, body: !!f.body, pattern: { x: box.left - st.left + 4, y: st.bottom - box.bottom + 4, w: box.width - 8, h: box.height - 8 } });
    $('overlay').innerHTML = arrows(f.metric);
    if (S.tab === 'wear' && finished) { $('scrub').value = shown; $('frameNo').textContent = 'コマ ' + shown + ' / ' + (frames.length - 1) + '　' + (mesh.cyclic ? '周期の ' + Math.round(shown / frames.length * 100) + '%' : fix(shown / 60, 2) + ' 秒'); cursor(); if (!playing || now - lastLedger > 250) { ledger(); lastLedger = now; } }
    if (S.map >= 0) $('scaleMax').textContent = fix(nice(scaleTop[S.map]), 0) + ' ' + CP.fields.FIELDS[S.map].unit;
  }

  // ---- 操作 ----
  function maps() { const host = $('maps'); [['布地', -1], ...CP.fields.FIELDS.map((f, i) => [f.name, i])].forEach(([n, i]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', i === S.map); b.onclick = () => { S.map = i; for (const c of host.children) c.setAttribute('aria-pressed', c === b); $('scale').hidden = i < 0; if (i >= 0) $('scaleName').textContent = CP.fields.FIELDS[i].name; note(i >= 0 ? CP.fields.FIELDS[i].note : ''); dirty = true; }; host.append(b); }); }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; if (S.tab === 'fold') S.amount = FOLDS[S.fold].start; past = S.tab === 'wear' ? past : null; build(); run(); });
  document.querySelectorAll('[data-angle]').forEach(b => b.onclick = () => { stage.cam.yaw = +b.dataset.angle; dirty = true; });
  $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? '止める' : '再生'; clock = shown; dirty = true; }; setInterval(() => { const t = playing ? '止める' : '再生'; if ($('play').textContent !== t) $('play').textContent = t; $('play').disabled = !finished; }, 200);
  $('scrub').oninput = () => { playing = false; shown = +$('scrub').value; clock = shown; dirty = true; }; $('rate').value = '0.25'; $('rate').onchange = () => { rate = +$('rate').value; };
  $('amount').oninput = () => { S.amount = $('amount').value / 100; worker.postMessage({ type: 'amount', id: job, value: S.amount }); };
  for (const k in QUANT) $('quantity').add(new Option(QUANT[k].name, k)); $('quantity').onchange = () => { quantity = $('quantity').value; if (finished) graph(); };
  const pick = e => { if (!plot || !finished) return; const r = $('graph').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * plot.W; playing = false; shown = Math.max(0, Math.min(frames.length - 1, Math.round((x - plot.L) / (plot.W - plot.L - plot.R) * (frames.length - 1)))); clock = shown; dirty = true; };
  $('graph').onpointerdown = pick; $('graph').onpointermove = e => { if (e.buttons || e.pointerType === 'touch') pick(e); };
  $('about').onclick = () => $('guide').showModal(); $('closeGuide').onclick = () => $('guide').close(); $('guide').onclick = e => { if (e.target === $('guide')) $('guide').close(); };
  (function orbit() { const c = $('view'), P = new Map(); let gap = 0; c.onpointerdown = e => { P.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); gap = 0; }; const up = e => { P.delete(e.pointerId); gap = 0; }; c.onpointerup = c.onpointercancel = up;
    c.onpointermove = e => { const a = P.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) { stage.cam.yaw -= dx * 0.0085; if (e.pointerType === 'mouse') stage.cam.pitch = Math.max(-0.35, Math.min(1.45, stage.cam.pitch + dy * 0.006)); } else { const q = [...P.values()], d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]); if (gap) stage.cam.distance *= Math.max(0.9, Math.min(1.1, gap / d)); gap = d; stage.cam.pitch = Math.max(-0.35, Math.min(1.45, stage.cam.pitch + dy * 0.003)); } dirty = true; };
    c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.altKey) return; e.preventDefault(); stage.cam.distance *= Math.exp(e.deltaY * 0.004); dirty = true; }, { passive: false }); })();
  document.addEventListener('keydown', e => { if (S.tab !== 'wear' || !finished || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || $('guide').open) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { playing = false; shown = (shown + (e.key === 'ArrowRight' ? 1 : -1) + frames.length) % frames.length; clock = shown; dirty = true; e.preventDefault(); } });
  let wide = 0; new ResizeObserver(() => { dirty = true; const w = document.body.clientWidth; if (w === wide) return; wide = w; if (finished && !$('graphBox').hidden) graph(); if (!$('validation').hidden) validate(); }).observe(document.body);
  $('foot').innerHTML = '計算の式と検証は <a href="https://github.com/Aqq443/-/tree/main/cloth-physics-lab">cloth-physics-lab</a> にあります。歩行と走行の骨格は <a href="https://github.com/na-bey/gait-motion-lab">gait-motion-lab</a>（na-bey、MIT）で作ったものです。教育用の計算で、製品の品質や安全の判断には使えません。';
  if (!stage) { note('この端末では立体表示（WebGL2）が使えません。'); return; }
  window.__lab = { S, get frames() { return frames; }, get finished() { return finished; }, get metric() { return lastMetric; }, stage, run, redraw() { dirty = true; }, show(i) { playing = false; shown = i; clock = i; dirty = true; } };
  maps(); fabrics(); build(); start(); requestAnimationFrame(tick);
})();
