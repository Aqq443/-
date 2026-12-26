/* WebGL2 の描画。布は描画のときだけ 1 回細分して滑らかにする（計算結果は変えない） */
function Stage(canvas) {
  'use strict';
  const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const COMMON = `vec3 ramp(float t){t=clamp(t,0.,1.);vec3 a=vec3(.24,.29,.47),b=vec3(.62,.27,.47),c=vec3(.93,.55,.33),d=vec3(1.,.94,.68);return t<.34?mix(a,b,t/.34):t<.68?mix(b,c,(t-.34)/.34):mix(c,d,(t-.68)/.32);}`;
  const VS = `#version 300 es
  layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec2 uv;layout(location=3) in vec2 q;
  uniform mat4 V,L;out vec3 w,m;out vec2 g;out vec4 s;out vec2 f;void main(){w=p;m=n;g=uv;f=q;s=L*vec4(p,1.);gl_Position=V*vec4(p,1.);}`;
  const FS = `#version 300 es
  precision highp float;in vec3 w,m;in vec2 g;in vec4 s;in vec2 f;out vec4 o;uniform vec3 eye,col,lit,back;uniform float kind,map,top,lines;uniform highp sampler2DShadow sh;
  ${COMMON}
  float shade(vec3 N){vec3 c=s.xyz/s.w*.5+.5;if(any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.))))return 1.;float b=.0012+.003*(1.-abs(dot(N,lit))),r=0.;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)r+=texture(sh,vec3(c.xy+vec2(i,j)*.0011,c.z-b));return r/9.;}
  float thread(float x,float step,float wide){float d=abs(fract(x/step-.5)-.5)*step,a=fwidth(x);return 1.-smoothstep(wide,wide+a*1.2,d);}
  void main(){
    vec3 N=normalize(m),E=normalize(eye-w);if(kind<2.5&&dot(N,E)<0.)N=-N;
    float k=max(dot(N,lit),0.),S=shade(N);vec3 c=col;
    if(kind>2.5){ // 床: 薄い方眼と影
      float r=length(w.xz);float l=max(thread(w.x,.1,.0006),thread(w.z,.1,.0006))*.10;c=mix(back,col,.55*(1.-smoothstep(.2,1.5,r)))+l*(1.-smoothstep(.3,1.3,r));c*=mix(.55,1.,S);o=vec4(c,1.);return;}
    float rim=pow(1.-max(dot(N,E),0.),3.);
    if(kind>1.5){ // 布
      if(map>.5)c=ramp(f.x/top);bool back=!gl_FrontFacing;if(back&&map<.5)c*=.82;
      float warp=thread(g.y,.04,.0007),weft=thread(g.x,.04,.0004);if(lines>.5)c=mix(c,map>.5?vec3(0.05,.07,.13):vec3(1.),(warp*.55+weft*.20)*(map>.5?.45:1.));
      float cav=clamp(f.y,-1.,1.)*(back?-1.:1.);float amb=.36+.15*N.y+.20*cav;float d=.86*k*S;vec3 H=normalize(lit+E);float sp=pow(max(dot(N,H),0.),18.)*.07*S;
      if(map>.5)c=c*(.62+.30*amb+.28*k*mix(.5,1.,S));else c=c*(amb*vec3(.93,.97,1.1)+d*vec3(1.06,1.,.93))+sp+rim*.05;o=vec4(c,1.);
    }else{float amb=.36+.14*N.y;c=c*(amb*vec3(.90,.96,1.12)+.72*k*mix(.25,1.,S)*vec3(1.05,1.,.95))+rim*.10*vec3(.7,.8,1.);o=vec4(c,1.);}
  }`;
  const DV = `#version 300 es
  layout(location=0) in vec3 p;uniform mat4 L;void main(){gl_Position=L*vec4(p,1.);}`, DF = `#version 300 es
  precision mediump float;void main(){}`;
  const PV = `#version 300 es
  layout(location=2) in vec2 uv;layout(location=3) in vec2 q;uniform vec4 box;out vec2 g,f;void main(){g=uv;f=q;gl_Position=vec4((uv.y-box.y)*box.z,-(uv.x-box.x)*box.w,0.,1.);}`;
  const PF = `#version 300 es
  precision highp float;in vec2 g,f;out vec4 o;uniform vec3 col;uniform float map,top;${COMMON}
  float thread(float x,float step,float wide){float d=abs(fract(x/step-.5)-.5)*step,a=fwidth(x);return 1.-smoothstep(wide,wide+a*1.2,d);}
  void main(){vec3 c=map>.5?ramp(f.x/top):col*.92;float w=thread(g.y,.10,.0006);o=vec4(mix(c,map>.5?vec3(.05,.07,.13):vec3(1.),w*.45),1.);}`;
  const LV = `#version 300 es
  layout(location=0) in vec3 p;uniform mat4 V;void main(){gl_Position=V*vec4(p,1.);}`, LF = `#version 300 es
  precision mediump float;uniform vec3 col;out vec4 o;void main(){o=vec4(col,1.);}`;
  function program(v, f) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; }
  const main = program(VS, FS), depth = program(DV, DF), flat = program(PV, PF), wire = program(LV, LF);
  const SM = 1536, shadow = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, shadow); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const buf = () => gl.createBuffer();
  function object(stride, parts) { const vao = gl.createVertexArray(), vb = buf(), ib = buf(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const [loc, size, off] of parts) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(null); return { vao, vb, ib, count: 0 }; }
  const cloth = object(10, [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 2, 8]]), body = object(6, [[0, 3, 0], [1, 3, 3]]), ground = object(6, [[0, 3, 0], [1, 3, 3]]), prop = object(6, [[0, 3, 0], [1, 3, 3]]), line = object(3, [[0, 3, 0]]);
  const fill = (o, v, i, mode) => { gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, o.vb); gl.bufferData(gl.ARRAY_BUFFER, v, mode || gl.STATIC_DRAW); if (i) { gl.bindVertexArray(o.vao); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); gl.bindVertexArray(null); o.count = i.length; } };

  // ---- 細分（Loop） ----
  let sub = null, mesh = null, scene = { floor: null };
  function setMesh(m) {
    mesh = m; const nt = m.tris.length / 3, n = m.n, edges = new Map(), tri = m.tris, mid = new Int32Array(3 * nt);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = tri[3 * t + k], b = tri[3 * t + (k + 1) % 3], key = Math.min(a, b) * 1048576 + Math.max(a, b); let e = edges.get(key); if (!e) { e = { a, b, opp: [], id: n + edges.size }; edges.set(key, e); } e.opp.push(tri[3 * t + (k + 2) % 3]); mid[3 * t + k] = e.id; }
    const total = n + edges.size, start = [0], from = [], w = [], ring = Array.from({ length: n }, () => []), rim = Array.from({ length: n }, () => []);
    for (const e of edges.values()) { ring[e.a].push(e.b); ring[e.b].push(e.a); if (e.opp.length < 2) { rim[e.a].push(e.b); rim[e.b].push(e.a); } }
    for (let i = 0; i < n; i++) { if (rim[i].length === 2) { from.push(i, rim[i][0], rim[i][1]); w.push(0.75, 0.125, 0.125); } else if (rim[i].length || !ring[i].length) { from.push(i); w.push(1); } else { const q = ring[i].length, b = q === 3 ? 3 / 16 : 3 / (8 * q); from.push(i); w.push(1 - q * b); for (const j of ring[i]) { from.push(j); w.push(b); } } start.push(from.length); }
    for (const e of edges.values()) { if (e.opp.length === 2) { from.push(e.a, e.b, e.opp[0], e.opp[1]); w.push(0.375, 0.375, 0.125, 0.125); } else { from.push(e.a, e.b); w.push(0.5, 0.5); } start.push(from.length); }
    const lin = new Int32Array(2 * total); for (let i = 0; i < n; i++) lin[2 * i] = lin[2 * i + 1] = i; for (const e of edges.values()) { lin[2 * e.id] = e.a; lin[2 * e.id + 1] = e.b; }
    // 縫い目では同じ点が 2 つの布目座標を持つので、描画用の点を分ける
    const ids = new Map(), node = [], uv = [], index = [], faces = []; let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    const vertex = (i, u, v) => { const key = i + '|' + Math.round(u * 1e4) + '|' + Math.round(v * 1e4); let id = ids.get(key); if (id === undefined) { id = node.length; ids.set(key, id); node.push(i); uv.push(u, v); bx0 = Math.min(bx0, u); bx1 = Math.max(bx1, u); by0 = Math.min(by0, v); by1 = Math.max(by1, v); } return id; };
    for (let t = 0; t < nt; t++) {
      const c = [0, 1, 2].map(k => [m.uv[6 * t + 2 * k], m.uv[6 * t + 2 * k + 1]]), h = [0, 1, 2].map(k => [(c[k][0] + c[(k + 1) % 3][0]) / 2, (c[k][1] + c[(k + 1) % 3][1]) / 2]);
      const V = [0, 1, 2].map(k => vertex(tri[3 * t + k], ...c[k])), M = [0, 1, 2].map(k => vertex(mid[3 * t + k], ...h[k]));
      index.push(V[0], M[0], M[2], M[0], V[1], M[1], M[2], M[1], V[2], M[0], M[1], M[2]);
      faces.push(tri[3 * t], mid[3 * t], mid[3 * t + 2], mid[3 * t], tri[3 * t + 1], mid[3 * t + 1], mid[3 * t + 2], mid[3 * t + 1], tri[3 * t + 2], mid[3 * t], mid[3 * t + 1], mid[3 * t + 2]);
    }
    const nbr = new Float32Array(total); sub = { total, start: Int32Array.from(start), from: Int32Array.from(from), w: Float32Array.from(w), lin, node: Int32Array.from(node), uv: Float32Array.from(uv), faces: Int32Array.from(faces), P: new Float32Array(3 * total), N: new Float32Array(3 * total), A: new Float32Array(3 * total), C: nbr, data: new Float32Array(10 * node.length), box: [bx0, by0, bx1, by1] };
    fill(cloth, sub.data, Uint32Array.from(index), gl.DYNAMIC_DRAW);
    if (m.index && m.index.length) { gl.bindVertexArray(body.vao); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(m.index), gl.STATIC_DRAW); gl.bindVertexArray(null); body.count = m.index.length; } else body.count = 0;
    scene.floor = m.floor === undefined || m.floor === null ? null : m.floor;
    if (scene.floor !== null) { const y = scene.floor, r = 3, v = []; for (const [a, b] of [[-r, -r], [r, -r], [r, r], [-r, r]]) v.push(a, y, b, 0, 1, 0); fill(ground, Float32Array.from(v), Uint32Array.from([0, 1, 2, 0, 2, 3])); }
    prop.count = 0; if (m.disk) cylinder(m.disk); if (m.desk) desk(m.desk);
    line.count = 0; if (m.line) { gl.bindBuffer(gl.ARRAY_BUFFER, line.vb); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(m.line.flat()), gl.STATIC_DRAW); line.count = m.line.length; }
    has = false;
  }
  function cylinder(d) { const v = [], id = [], S = 72, y1 = d.y, y0 = d.y - 0.16, R = d.r - 0.002; v.push(0, y1, 0, 0, 1, 0); for (let i = 0; i < S; i++) { const a = 2 * Math.PI * i / S, c = Math.cos(a), s = Math.sin(a); v.push(c * R, y1, s * R, 0, 1, 0, c * 0.03, y1, s * 0.03, c, 0, s, c * 0.03, y0, s * 0.03, c, 0, s); } for (let i = 0; i < S; i++) { const a = 1 + 3 * i, b = 1 + 3 * ((i + 1) % S); id.push(0, b, a, a + 1, b + 1, b + 2, a + 1, b + 2, a + 2); } fill(prop, Float32Array.from(v), Uint32Array.from(id)); }
  function desk(d) { const v = [], id = [], x0 = -d.l, x1 = 0, y0 = -0.05, y1 = -0.0006, z = d.w * 1.6; const quad = (a, b, c, e, n) => { const o = v.length / 6; for (const p of [a, b, c, e]) v.push(...p, ...n); id.push(o, o + 1, o + 2, o, o + 2, o + 3); }; quad([x0, y1, -z], [x0, y1, z], [x1, y1, z], [x1, y1, -z], [0, 1, 0]); quad([x1, y0, -z], [x1, y1, -z], [x1, y1, z], [x1, y0, z], [1, 0, 0]); quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1]); quad([x0, y0, -z], [x0, y1, -z], [x1, y1, -z], [x1, y0, -z], [0, 0, -1]); fill(prop, Float32Array.from(v), Uint32Array.from(id)); }

  let has = false;
  function update(pos, field, channel, skin) {
    if (!sub) return; const { total, start, from, w, lin, node, uv, faces, P, N, A, C, data } = sub;
    for (let i = 0; i < total; i++) { let x = 0, y = 0, z = 0; for (let k = start[i]; k < start[i + 1]; k++) { const j = 3 * from[k], q = w[k]; x += q * pos[j]; y += q * pos[j + 1]; z += q * pos[j + 2]; } P[3 * i] = x; P[3 * i + 1] = y; P[3 * i + 2] = z; }
    N.fill(0); A.fill(0); C.fill(0);
    for (let t = 0; t < faces.length; t += 3) {
      const a = 3 * faces[t], b = 3 * faces[t + 1], c = 3 * faces[t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; }
      for (const [q, r, s] of [[a, b, c], [b, c, a], [c, a, b]]) { A[q] += P[r] + P[s] - 2 * P[q]; A[q + 1] += P[r + 1] + P[s + 1] - 2 * P[q + 1]; A[q + 2] += P[r + 2] + P[s + 2] - 2 * P[q + 2]; C[q / 3] += 2; }
    }
    for (let i = 0; i < node.length; i++) {
      const j = node[i], q = 3 * j, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1, nx = N[q] / l, ny = N[q + 1] / l, nz = N[q + 2] / l, o = 10 * i;
      data[o] = P[q]; data[o + 1] = P[q + 1]; data[o + 2] = P[q + 2]; data[o + 3] = nx; data[o + 4] = ny; data[o + 5] = nz; data[o + 6] = uv[2 * i]; data[o + 7] = uv[2 * i + 1];
      data[o + 8] = channel < 0 ? 0 : (field[4 * lin[2 * j] + channel] + field[4 * lin[2 * j + 1] + channel]) / 2;
      const edge = mesh.h || 0.01; data[o + 9] = -(A[q] * nx + A[q + 1] * ny + A[q + 2] * nz) / C[j] / edge * 9; // くぼみを暗く、山を明るく
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, cloth.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    if (skin) { gl.bindBuffer(gl.ARRAY_BUFFER, body.vb); gl.bufferData(gl.ARRAY_BUFFER, skin, gl.DYNAMIC_DRAW); } has = true;
  }

  const cam = { yaw: 0.6, pitch: 0.08, distance: 2, target: [0, 0.7, 0] }; let view = new Float32Array(16);
  const mulM = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function look(eye, to, up) { const z = norm([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]), x = norm(cross(up, z)), y = cross(z, x); return Float32Array.from([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
  function draw(o) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr); if (!W || !H) return; if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const cp = Math.cos(cam.pitch), eye = [cam.target[0] + cam.distance * Math.sin(cam.yaw) * cp, cam.target[1] + cam.distance * Math.sin(cam.pitch), cam.target[2] + cam.distance * Math.cos(cam.yaw) * cp];
    const near = cam.distance * 0.1, far = cam.distance * 6 + 3, aspect = W / H, ff = 1 / Math.tan(0.5 * 0.55) * Math.min(1, aspect / 0.8), proj = Float32Array.from([ff / aspect, 0, 0, 0, 0, ff, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); view = mulM(proj, look(eye, cam.target, [0, 1, 0]));
    const a = cam.yaw - 0.75, lit = norm([Math.sin(a) * 0.62, 0.74, Math.cos(a) * 0.62]), R = cam.distance * 0.52, c = cam.target, LP = look([c[0] + lit[0] * 3 * R, c[1] + lit[1] * 3 * R, c[2] + lit[2] * 3 * R], c, [0, 1, 0]), LO = Float32Array.from([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / (6 * R), 0, 0, 0, -1, 1]), L = mulM(LO, LP);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.L, false, L); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    const solid = q => { if (!q.count) return; gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, 0); }; if (has) { solid(cloth); if (o.body) solid(body); solid(prop); } gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); const bg = o.back; gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!has) return;
    gl.useProgram(main.p); const u = main.u; gl.uniformMatrix4fv(u.V, false, view); gl.uniformMatrix4fv(u.L, false, L); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.lit, lit); gl.uniform3fv(u.back, bg); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadow); gl.uniform1i(u.sh, 0);
    if (scene.floor !== null) { gl.uniform1f(u.kind, 3); gl.uniform3fv(u.col, o.floor); solid(ground); }
    gl.uniform1f(u.kind, 1); gl.uniform3fv(u.col, [0.80, 0.78, 0.75]); if (o.body) solid(body); gl.uniform3fv(u.col, [0.52, 0.56, 0.63]); solid(prop);
    gl.uniform1f(u.kind, 2); gl.uniform1f(u.map, o.map ? 1 : 0); gl.uniform1f(u.top, o.top || 1); gl.uniform1f(u.lines, o.lines ? 1 : 0); gl.uniform3fv(u.col, o.color); solid(cloth);
    if (line.count) { gl.useProgram(wire.p); gl.uniformMatrix4fv(wire.u.V, false, view); gl.uniform3fv(wire.u.col, [1, 0.72, 0.35]); gl.bindVertexArray(line.vao); gl.drawArrays(gl.LINE_STRIP, 0, line.count); }
    if (o.pattern) { // 型紙。たて糸が縦になるように置く
      const p = o.pattern, x = Math.round(p.x * dpr), y = Math.round(p.y * dpr), w = Math.round(p.w * dpr), h = Math.round(p.h * dpr); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); gl.viewport(x, y, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(flat.p); const [x0, y0, x1, y1] = sub.box, s = 1.86 * Math.min(w / (y1 - y0), h / (x1 - x0)); gl.uniform4f(flat.u.box, (x0 + x1) / 2, (y0 + y1) / 2, s / w, s / h); gl.uniform1f(flat.u.map, o.map ? 1 : 0); gl.uniform1f(flat.u.top, o.top || 1); gl.uniform3fv(flat.u.col, o.color); solid(cloth); gl.disable(gl.SCISSOR_TEST);
    }
    gl.bindVertexArray(null);
  }
  function project(p) { const x = view[0] * p[0] + view[4] * p[1] + view[8] * p[2] + view[12], y = view[1] * p[0] + view[5] * p[1] + view[9] * p[2] + view[13], w = view[3] * p[0] + view[7] * p[1] + view[11] * p[2] + view[15]; return [(x / w + 1) / 2 * canvas.clientWidth, (1 - y / w) / 2 * canvas.clientHeight]; }
  return { setMesh, update, draw, cam, project };
}
