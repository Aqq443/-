// 毛束の計算を、理論解・公表された実測値・解説の表と突き合わせる。追加のパッケージは不要（Node.js 18以降）
//   node --test hair-motion-lab/tests/engine.test.mjs
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const read = f => readFileSync(new URL('../'+f, import.meta.url), 'utf8');
const page = read('index.html'), doc = read('MECHANICS.md');
const source = page.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const load = code => new Function(code+'\nreturn HairLab;')();
const lab = load(source), {G, FPS, tress, simulate, timing, floquet, bounce} = lab;

const near = (a, b, rel, note = '') => assert.ok(Math.abs(a-b) <= rel*Math.abs(b), `${note} ${a} と ${b} の差が ${rel*100}% を超える`);
const range = x => Math.max(...x)-Math.min(...x);
const still = {p:[0,0,0], yaw:0, pitch:0, roll:0, q:[0,0,0], qyaw:0, qroll:0, wind:[0,0,0]};
const hang = o => tress({root:[0,0,0], dir:[0,-1,0], axis:[1,0,0], ...o});
const free = (o, move, seconds) => simulate({tresses:[hang(o)], move, seconds, free:true});
const tip = (r, j = 0) => r.tress[0].x.map(x => x[x.length-3+j]-x[j]);
const side = p => timing(simulate(p), 0, 'side').rows;
function peaks(x){
  const e = [];
  for(let i=1;i<x.length-1;i++) if((x[i]-x[i-1])*(x[i+1]-x[i]) < 0){
    const a = x[i-1], b = x[i], c = x[i+1], d = (a-c)/(2*(a-2*b+c));
    e.push({t:(i+d)/FPS, v:b-(a-c)*d/4});
  }
  return e;
}

// ───── 理論解
test('曲げの硬さがない毛束は、吊り鎖の固有振動数（ベッセル関数の零点）になる', () => {
  const o = hang({L:.25, seg:40, bind:1e-6});
  lab.J0ZERO.forEach((j,k) => near(o.modes[k].w, j/2*Math.sqrt(G/.25), [.001,.004,.012][k], `${k+1}次`));
});
test('重さを無視できるほど硬い毛束は、片持ち梁の固有振動数になる', () => {
  const o = hang({L:.02, seg:24, bind:50}), B = o.E*Math.PI*o.dia**4/64*50, lam = o.rho*Math.PI*o.dia**2/4;
  near(o.modes[0].w, 3.516*Math.sqrt(B/lam)/.02**2, .01);
});
test('真横に留めた短い毛のたわみは wL⁴/8B に合う', () => {
  const L = .012, hair = tress({L, seg:20, hairs:1, width:79e-6, bind:20, zeta:.5, root:[0,0,0], dir:[0,0,1], axis:[1,0,0]});
  const r = simulate({tresses:[hair], move:() => still, seconds:2, free:true}), B = hair.E*Math.PI*hair.dia**4/64*20;
  near(-tip(r,1).at(-1), hair.lam*G*L**4/(8*B), .02);
});
test('振り子のゆれの往復は、長い毛束で 4√長さ(cm) コマに近い', () => {
  for(const l of [40,60,75]) near(24/hang({L:l/100}).modes[0].f, 4*Math.sqrt(l), .03, l+' cm');
});
test('減衰も空気もないとき、計算の都合で失われる振れは減衰比 0.002 に満たない', () => {
  const o = hang({L:.3, seg:16, bind:1e-6, zeta:0, width:1e-7});
  const kick = t => ({...still, p:[t < 0 && t > -.4 ? .03*Math.sin(Math.PI*(t+.4)/.4)**2 : 0, 0, 0]});
  const x = tip(simulate({tresses:[o], move:kick, seconds:24, free:true})).map(Math.abs), most = (a,b) => Math.max(...x.slice(a*FPS,b*FPS));
  const lost = Math.log(most(3,6)/most(21,24)), swings = o.modes[0].f*18;
  assert.ok(lost/(2*Math.PI*swings) < .002, `減衰比 ${lost/(2*Math.PI*swings)}`);
});
test('一様な風の中では、重さと空気の力がつり合う角度で止まる', () => {
  for(const [hairs,width,U] of [[1,79e-6,1],[100,.0033,2.5],[9500,.032,5]]){
    const o = hang({L:.4, seg:20, hairs, width, bind:1e-4, zeta:.5});
    const x = simulate({tresses:[o], move:() => ({...still, wind:[U,0,0]}), seconds:6, free:true}).tress[0].x.at(-1), n = x.length;
    near(Math.atan2(x[n-3]-x[0], x[1]-x[n-2]), lab.windTilt(o,U), .04, `${hairs}本 ${U} m/s`);
  }
});
test('細い円柱の抵抗は、遅い流れの理論（Lamb）と2割以内で合う', () => {
  for(const Re of [.1,.2,.5]){
    const D = 79e-6, U = Re*lab.AIR.nu/D, force = lab.airForce(D, 1, 0,1,0, U,0,0, [0,0,0])[0];
    near(force/(.5*lab.AIR.rho*D*U*U), 8*Math.PI/(Re*(2.002-Math.log(Re))), .2, 'Re '+Re);
  }
});
test('巻き髪の上下のはずみの周期は 4√(2×自重での伸び/g)', () => {
  const bob = t => ({...still, p:[0, t < 0 && t > -.3 ? .002*Math.sin(Math.PI*(t+.3)/.3)**2 : 0, 0]});
  const e = peaks(tip(free({L:.26, seg:20, curl:.025, zeta:.03, bind:1e-6, width:1e-6}, bob, 3), 1)).filter(q => q.t > .6);
  near((e[6].t-e[0].t)/3, 4*Math.sqrt(2*.025/G), .03);
});
test('頭の上下だけで横ゆれが育つ長さは、ゆれ方1つずつの理論と全体の計算で一致する', () => {
  for(const mode of ['walk','run']){
    const koma = lab.MOTIONS[mode].def, b = bounce(mode, koma);
    for(const L of [10,20,25,35,40,50,60]){
      const r = simulate({style:'pony', motion:mode, koma, L, options:{lateral:false}});
      const theory = [0,1].some(k => floquet(r.specs[0], k, b.f, b.A) > 1);
      assert.equal(range(lab.track(r,0,1,'side')) > .03, theory, `${mode} ${L} cm`);
    }
  }
});

// ───── 公表された実測値。髪どうしの摩擦は計算で出せないので、弱まり方（減衰比 0.14）だけは実測に合わせてある
test('18 cmの毛束の振れる速さは、実測の 1.46 Hz と1割以内で合う', () => {
  const w = 2*Math.PI*1.4, stop = 6/1.4;
  const r = free({L:.18, hairs:3490, width:.018}, t => ({...still, roll:t < stop ? 30*lab.DEG*lab.smooth(t)*Math.sin(w*t) : 0}), 8);
  const e = peaks(tip(r)).filter(q => q.t > stop+.15), f = 2/(e[4].t-e[0].t), chain = lab.J0ZERO[0]/2*Math.sqrt(G/.18)/(2*Math.PI);
  near(f, 1.46, .1);
  assert.ok(chain < 1.46 && 1.46 < f, '実測は、曲げの硬さなしとありの間に入る');
  const decrement = Math.log(e[0].v/e[2].v);
  assert.ok(decrement > .8 && decrement < 1, '対数減衰率 '+decrement);
});
test('27 cmの毛束を左右 3 cm で揺らすと、速いときだけS字になる', () => {
  const bow = f => {                                       // 根元と毛先を結ぶ線からのふくらみ ÷ 長さ
    const r = free({L:.27, hairs:1570, width:.018}, t => ({...still, p:[.03*lab.smooth((t+3)/2)*Math.sin(2*Math.PI*f*t),0,0]}), 4), n = r.specs[0].N;
    let most = 0;
    for(const x of r.tress[0].x.slice(-2*FPS)) for(let i=1;i<n;i++) most = Math.max(most, Math.abs(x[3*i]-x[0]-(x[3*n]-x[0])*i/n)/.27);
    return most;
  };
  assert.ok(bow(1) < .05); assert.ok(bow(3) > .15);
});
test('止まるまでの時間は、実測の約8秒〜約4秒を減衰比 0.07〜0.14 で再現する', () => {
  const time = zeta => {
    const w = 2*Math.PI*1.2, end = 5/1.2;
    const x = tip(free({L:.27, hairs:1570, width:.018, zeta}, t => ({...still, p:[t > 0 && t < end ? .05*(1-Math.cos(w*t)) : 0,0,0]}), 15));
    return x.findLastIndex(v => Math.abs(v) > .001)/FPS-end;
  };
  near(time(.07), 8, .15); near(time(.14), 4, .15);
});

// ───── 全部の髪型 × 動き
test('力のつり合い、節の長さ、体へのめり込みを、全部の髪型と動きで確かめる', () => {
  for(const style of Object.keys(lab.STYLES)) for(const motion of Object.keys(lab.MOTIONS)){
    const r = simulate({style, motion, warm:4}), name = `${style} ${motion}`;
    let gap = 0, stretch = 0, deep = 0;
    r.tress.forEach((t,ti) => {
      const o = r.specs[ti];
      t.x.forEach((x,k) => {
        assert.ok(x.every(Number.isFinite), name);
        if(!o.k) for(let i=1;i<=o.N;i++) stretch = Math.max(stretch, Math.abs(Math.hypot(x[3*i]-x[3*i-3], x[3*i+1]-x[3*i-2], x[3*i+2]-x[3*i-1])/o.ds-1));
        for(const b of r.head[k].solid) for(let i=2;i<=o.N;i++){
          const u = lab.mv(b.Rt, [0,1,2].map(j => x[3*i+j]-b.c[j]));
          deep = Math.max(deep, 1-Math.hypot(...u.map((v,j) => v/b.s[j])));
        }
        const F = t.F[k];
        if(F) for(let i=1;i<=o.N;i++) for(let j=0;j<3;j++){
          const q = 3*i+j, sum = F.air[q]+F.inner[q]+F.pull[q]+F.touch[q]-(j === 1 ? o.m[i]*G : 0);
          gap = Math.max(gap, Math.abs(sum-o.m[i]*F.dv[q])/(o.m[i]*G));
        }
      });
    });
    assert.ok(gap < 1e-8, `${name} 力の差 ${gap}`);
    assert.ok(stretch < 1e-6, `${name} 伸び ${stretch}`);
    assert.ok(deep < .05, `${name} めり込み ${deep}`);
  }
});
test('左右対称の動きでは、左右の毛束も対称に動く', () => {
  const [a,b] = simulate({style:'twin', motion:'jump'}).tress;
  a.x.forEach((x,k) => x.forEach((v,q) => assert.ok(Math.abs((q%3 ? v : -v)-b.x[k][q]) < 1e-6)));
});
test('時間の刻みと節の数を変えても、毛先の答えは2%以内しか動かない', () => {
  const fine = load(source.replace(/SUB = \d+/, 'SUB = 32'));
  const ask = (L, p) => { const r = L.simulate(p), q = L.timing(r,0,'side').rows[4]; return r.loop ? q.range : Math.abs(q.over.m); };
  for(const motion of ['walk','turn']){
    const a = ask(lab, {style:'pony', motion});
    near(a, ask(fine, {style:'pony', motion}), .02, motion+' 時間');
    near(a, ask(lab, {tresses:lab.build('pony').map(o => tress({...o, seg:34})), motion}), .02, motion+' 節');
  }
});

// ───── 書き出し
test('BVHを読み戻すと、計算した毛束の位置に戻る。CSVとも一致する', () => {
  const r = simulate({style:'twin', motion:'walk'}), text = lab.toBVH(r).trim().split('\n'), split = text.indexOf('MOTION');
  const joints = [], stack = []; let next = null;
  for(const line of text.slice(1,split)){
    const w = line.trim().split(' ');
    if(['ROOT','JOINT','End'].includes(w[0])) next = {end:w[0] === 'End', parent:stack.at(-1)};
    else if(w[0] === '{'){ joints.push(next); stack.push(joints.length-1); }
    else if(w[0] === '}') stack.pop();
    else if(w[0] === 'OFFSET') joints.at(-1).off = w.slice(1).map(Number);
  }
  assert.equal(stack.length, 0);
  const rows = text.slice(split+3).map(l => l.split(' ').map(Number)), list = lab.komaList(r), n = r.specs[0].N+1;
  const csv = lab.toCSV(r,0).trim().split('\n').slice(1).map(l => l.split(',').map(Number));
  assert.equal(rows.length, 24); assert.equal(csv.length, 24);
  let worst = 0;
  rows.forEach((row,f) => {
    const P = [], M = []; let c = 3;
    joints.forEach((j,i) => {
      P[i] = j.parent == null ? row.slice(0,3) : lab.add(P[j.parent], lab.mv(M[j.parent], j.off));
      if(j.end) return;
      const [z,x,y] = row.slice(c,c+3).map(a => a*lab.DEG); c += 3;
      const R = lab.mm(lab.about([0,0,1],z), lab.mm(lab.about([1,0,0],x), lab.about([0,1,0],y)));
      M[i] = j.parent == null ? R : lab.mm(M[j.parent], R);
    });
    assert.equal(c, row.length);
    r.tress.forEach((t,ti) => { for(let i=0;i<n;i++) for(let j=0;j<3;j++) worst = Math.max(worst, Math.abs(P[1+ti*n+i][j]-100*t.x[list[f]][3*i+j])); });
    for(let i=0;i<3*n;i++) assert.ok(Math.abs(csv[f][5+i]-100*r.tress[0].x[list[f]][i]) < 1e-4);
  });
  assert.ok(worst < .01, `BVHの差 ${worst} cm`);
});

// ───── 解説の表と、画面の「見どころ」
const table = id => {
  const rows = doc.split(`<!-- 表:${id} -->`)[1].trim().split('\n\n')[0].split('\n').slice(2).map(l => l.split('|').slice(1,-1).map(c => c.trim()));
  assert.ok(rows.length > 2, id); return rows;
};
const same = (cell, value, digits) => assert.equal(cell, value.toFixed(digits));
test('解説の表は、いまの計算結果と同じ数字になっている', () => {
  for(const [l,f1,k1,f2,k2] of table('固有')){
    const [a,b] = hang({L:l/100}).modes; same(f1,a.f,2); same(k1,24/a.f,1); same(f2,b.f,2); same(k2,24/b.f,1);
  }
  for(const [l,w,d] of table('歩く')){ const q = side({style:'pony', motion:'walk', L:+l})[4]; same(w,q.range*100,1); same(d,q.lag,1); }
  for(const [k,a,b] of table('走る')){
    const m = bounce('run', parseInt(k)), band = i => {
      const u = []; for(let l=8;l<=75;l+=.5) if(floquet(lab.build('pony',{L:l})[0], i, m.f, m.A) > 1) u.push(l);
      return `${Math.round(u[0])}〜${Math.round(u.at(-1))}`; };
    assert.equal(a, band(0)); assert.equal(b, band(1));
  }
  const turn = side({style:'pony', motion:'turn'});
  table('振り向く').forEach(([,a,b,c,d],i) => { const q = turn[i+1]; same(a,q.peak.koma,1); same(b,Math.abs(q.peak.m)*100,1); same(c,q.over.koma,1); same(d,Math.abs(q.over.m)*100,1); });
  for(const [n,...deg] of table('風')){
    const hairs = +n.replace(/\D/g,''), o = hang({L:.3, hairs, width:hairs === 1 ? lab.HAIR.dia : .032*Math.sqrt(hairs/9500)});
    [1,2.5,5].forEach((U,i) => same(deg[i].replace('°',''), lab.windTilt(o,U)/lab.DEG, 0));
  }
});
test('見どころに書いたことが、計算でもそのとおりになる', () => {
  const walk = L => side({style:'pony', motion:'walk', L}), run = L => side({style:'pony', motion:'run', koma:8, L, options:{lateral:false}});
  assert.ok(walk(35)[4].range > 5*walk(35)[0].range); assert.ok(walk(15)[4].range < 2*walk(15)[0].range);
  assert.ok(run(20)[4].range > .2); assert.ok(run(35)[4].range < .001); assert.ok(run(50)[4].range > .1);
  const s = simulate({style:'pony', motion:'run', koma:8, L:50, options:{lateral:false}}), mid = lab.track(s,0,.5,'side'), end = lab.track(s,0,1,'side');
  assert.ok(mid.reduce((a,v,i) => a+v*end[i], 0) < 0, 'まん中と毛先が逆へ振れる');
  const t = side({style:'pony', motion:'turn', koma:15}).slice(1), over = t.map(q => q.over.koma);
  t.forEach((q,i) => assert.ok(!i || q.peak.koma > t[i-1].peak.koma, '根元から順に引かれる'));
  assert.ok(Math.min(...over) > 15 && range(over) < 2, '行きすぎる山はほぼそろう');
  const calm = 2.1*24, hair = side({style:'loose', motion:'wind'})[4], tail = side({style:'pony', motion:'wind'})[4];
  assert.ok(hair.settle-calm < 6); assert.ok(tail.settle-calm > 24);
});
test('ページは外と通信しない', () => {
  assert.match(page, /default-src 'none'/); assert.match(page, /connect-src 'none'/); assert.doesNotMatch(page, /src="https?:|<link/);
});
