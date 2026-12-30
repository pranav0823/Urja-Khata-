/* The film: one continuous camera move through a foundry, driven by scroll.
   Gate (night) > melt floor > power cable > UrjaKhata Box > office (dawn) > monitor.
   Time t is measured in screens of scroll. window.Film = { init, render, resize, T } */
(function () {
  "use strict";
  const T = { gate: 0, melt: 2.5, wire: 3.9, box: 5.1, open: 5.5, shut: 7.0, office: 7.6, screen: 8.9, chap: 9.1, chapLen: 0.75, dive: 13.8, end: 15 };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), rad = d => d * Math.PI / 180;
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const sm = (v, a, b) => { const k = cl((v - a) / (b - a)); return k * k * (3 - 2 * k); };
  const MON = { x: -1.6, y: 1.3, z: -28.6, w: 0.8, h: 0.5 };
  const BOX = { x: 2.6, y: 1.6, z: -23.88 };
  let R, S, C, W = 1, H = 1, keys, slopes, G = {}, L = {}, labels = [], tex = {}, dpr = 1;

  /* ---------- camera: monotone cubic keys, so holds hold and nothing jerks ---------- */
  function viewFov(f) { const k = Math.min(1.9, Math.max(1, 1.45 / (W / H))); return 2 * Math.atan(Math.tan(rad(f) / 2) * k); }
  function monRect() {                       // where the monitor's screen should sit in the page while the ledger unlocks
    const wide = W > 860;
    const sw = wide ? Math.min(W * 0.6, H * 0.74 * 1.6) : W * 0.9;
    return { sw, cx: wide ? W - W * 0.045 - sw / 2 : W / 2, cy: wide ? H * 0.49 : 84 + sw * 0.3125 };
  }
  function monCam(sw, cx, cy) {              // exact frontal camera that puts the screen at that rectangle
    const f = viewFov(40), d = MON.w * H / (2 * Math.tan(f / 2) * sw), mpp = MON.w / sw;
    return [MON.x - (cx - W / 2) * mpp, MON.y + (cy - H / 2) * mpp, MON.z + d, 0, 0, 40];
  }
  function buildKeys() {
    const m = monRect(), a = monCam(m.sw, m.cx, m.cy), a0 = monCam(m.sw * 0.97, m.cx, m.cy);
    const cover = Math.max(W, H * 1.6) * 1.03, b = monCam(cover, W / 2, H / 2), nar = W < H;
    keys = [
      [-2, 0, 2.6, 41, 0, 5, 38], [0, 0, 2.5, 38, 0, 5, 38], [0.7, 0, 2.2, 28, 0, 3.5, 40], [1.6, 0, 1.9, 9, 0, 1, 46], [2.1, 0.2, 1.8, 1, 4, 0, 50],
      [2.7, 1.0, 1.8, -3.6, 34, 1, 50], [3.3, 1.5, 1.8, -5.6, 38, 2, 48], [4.1, 1.7, 1.75, -12, 12, 4, 48], [4.6, 2.3, 1.7, -18.5, 0, 0, 46],
      [5.2, 3.15, 1.7, nar ? -22.1 : -22.5, nar ? 18 : 25, -3, 42], [6.05, 3.3, 1.66, nar ? -21.75 : -21.95, nar ? 21.5 : 25, nar ? -6 : -3, 42], [6.45, 3.1, 1.66, nar ? -21.75 : -22, nar ? 17.5 : 21, nar ? -6 : -3, 42], [6.95, 2.1, 1.68, nar ? -22.1 : -22.5, -12, -2, 43],
      [7.5, 0.2, 1.62, -21.9, 6, 0, 46], [8.0, -1.35, 1.58, -23.2, 1, -1, 46],
      [T.screen, ...a0], [T.chap + 0.2, ...a], [T.dive - 0.25, ...a], [T.end, ...b], [T.end + 1, ...b]];
    const n = keys.length, ch = 6; slopes = keys.map(() => new Array(ch).fill(0));
    for (let c = 1; c <= ch; c++) {
      const h = [], d = []; for (let i = 0; i < n - 1; i++) { h[i] = keys[i + 1][0] - keys[i][0]; d[i] = (keys[i + 1][c] - keys[i][c]) / h[i]; }
      for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; slopes[i][c - 1] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
  }
  function camAt(t) {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], s = cl((t - a[0]) / h), s2 = s * s, s3 = s2 * s, o = [];
    for (let c = 1; c <= 6; c++) o.push((2 * s3 - 3 * s2 + 1) * a[c] + (s3 - 2 * s2 + s) * h * slopes[i][c - 1] + (-2 * s3 + 3 * s2) * b[c] + (s3 - s2) * h * slopes[i + 1][c - 1]);
    return o;
  }

  /* ---------- drawn textures ---------- */
  function cv(w, h, draw, rep) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function speck(g, w, h, n, a, r = 1.5) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() > .5 ? "255,255,255" : "0,0,0"},${rnd() * a})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, rnd() * r, 0, 7); g.fill(); } }
  function blot(g, w, h, n, col, r0, r1) { for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }
  const drawConcrete = (g, w, h) => { g.fillStyle = "#6d6a66"; g.fillRect(0, 0, w, h); blot(g, w, h, 40, "rgba(20,18,16,.28)", 20, 120); blot(g, w, h, 24, "rgba(190,180,165,.14)", 20, 90); speck(g, w, h, 6000, .16); g.strokeStyle = "rgba(20,18,16,.5)"; g.lineWidth = 2; g.strokeRect(0, 0, w, h); };
  const drawSheet = base => (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const n = 8, s = w / n; for (let i = 0; i < n; i++) { const q = g.createLinearGradient(i * s, 0, (i + 1) * s, 0); q.addColorStop(0, "rgba(0,0,0,.42)"); q.addColorStop(.3, "rgba(255,255,255,.12)"); q.addColorStop(.6, "rgba(255,255,255,.02)"); q.addColorStop(1, "rgba(0,0,0,.42)"); g.fillStyle = q; g.fillRect(i * s, 0, s, h); } blot(g, w, h, 6, "rgba(120,60,25,.22)", 20, 70); speck(g, w, h, 500, .1); };
  const drawBrick = (g, w, h) => { g.fillStyle = "#3a2d28"; g.fillRect(0, 0, w, h); const bh = h / 12, bw = w / 6; for (let r = 0; r < 12; r++) for (let i = -1; i < 7; i++) { const k = 70 + rnd() * 34; g.fillStyle = `rgb(${k + 34},${k * .62 + 10},${k * .5 + 8})`; g.fillRect(i * bw + (r % 2) * bw / 2 + 2, r * bh + 2, bw - 4, bh - 4); } speck(g, w, h, 1500, .16); };
  function fbm(w, h, oct) {                   // tiling value noise, for clouds and puddles
    const o = new Float32Array(w * h); let amp = .5, f = 4;
    for (let k = 0; k < oct; k++) {
      const gx = f * 2, gy = f, gr = Float32Array.from({ length: gx * gy }, rnd);
      for (let y = 0; y < h; y++) { const v = y / h * gy, y0 = v | 0, fy = v - y0, sy = fy * fy * (3 - 2 * fy), r0 = y0 * gx, r1 = ((y0 + 1) % gy) * gx;
        for (let x = 0; x < w; x++) { const u = x / w * gx, x0 = u | 0, fx = u - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % gx; o[y * w + x] += amp * ((gr[r0 + x0] * (1 - sx) + gr[r0 + x1] * sx) * (1 - sy) + (gr[r1 + x0] * (1 - sx) + gr[r1 + x1] * sx) * sy); } }
      amp *= .5; f *= 2;
    }
    return o;
  }
  function skyTex(noise, w, h, stops, cloudHi, cloudLo) {   // top half is sky, bottom half its reflection
    const lerp = (a, b, k) => a + (b - a) * k, hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), st = stops.map(s => [s[0], hex(s[1])]), hi = hex(cloudHi), lo = hex(cloudLo);
    return cv(w, h, g => {
      const im = g.createImageData(w, h), d = im.data;
      for (let y = 0; y < h; y++) { const up = cl(1 - Math.min(y, h - 1 - y) / (h / 2)); let i = 0; while (i < st.length - 2 && up > st[i + 1][0]) i++;
        const k = cl((up - st[i][0]) / (st[i + 1][0] - st[i][0])), base = [0, 1, 2].map(c => lerp(st[i][1][c], st[i + 1][1][c], k));
        const yf = Math.pow(up, .75) * (h - 20), yy = Math.floor(yf), yk = yf - yy;
        for (let x = 0; x < w; x++) { const n = noise[yy * w + x] * (1 - yk) + noise[(yy + 1) * w + x] * yk, c = sm(n, .44, .72) * sm(up, .02, .16), tn = sm(noise[Math.min(h - 1, yy + 14) * w + x] * (1 - yk) + noise[Math.min(h - 1, yy + 15) * w + x] * yk - n + .5, .38, .62), p = (y * w + x) * 4;
          for (let q = 0; q < 3; q++) d[p + q] = lerp(base[q], lerp(lo[q], hi[q], tn), c * .8); d[p + 3] = 255; } }
      g.putImageData(im, 0, 0);
    });
  }
  const glowTex = () => cv(128, 128, (g, w) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, "rgba(255,255,255,1)"); q.addColorStop(.25, "rgba(255,255,255,.45)"); q.addColorStop(.6, "rgba(255,255,255,.1)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.fillRect(0, 0, w, w); });

  function drawMeter(g, m, v) {
    const s = 384; g.fillStyle = "#17191c"; g.fillRect(0, 0, s, s); g.strokeStyle = "#3a3f44"; g.lineWidth = 6; g.strokeRect(10, 10, s - 20, s - 20);
    const q = g.createLinearGradient(0, 44, 0, 224); q.addColorStop(0, "#d6e2bd"); q.addColorStop(1, "#aebd93"); g.fillStyle = q; g.fillRect(36, 44, s - 72, 186);
    g.fillStyle = "#26321c"; g.font = "600 30px Archivo, Arial"; g.textAlign = "left"; g.fillText(m[0], 52, 84); g.textAlign = "right"; g.fillText("kW", s - 52, 212);
    g.font = "700 82px ui-monospace, Menlo, Consolas, monospace"; g.fillText(v.toFixed(1), s - 50, 168);
    g.fillStyle = "#454b50"; for (let i = 0; i < 4; i++) g.fillRect(56 + i * 72, 262, 50, 30);
    g.fillStyle = "#9aa1a7"; g.font = "600 24px Archivo, Arial"; g.textAlign = "center"; g.fillText(m[1], s / 2, 348);
  }
  const METERS = [["Furnace", "PM2230", 548.6], ["Incomer", "PM2220", 601.2], ["Compressor", "PM2220", 37.4]];

  /* ---------- instanced parts: one draw call per material and shape ---------- */
  const lists = new Map(), unit = {}, dm = {};
  function put(shape, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, parent = null) {
    const k = shape + mat.uuid + (parent ? parent.uuid : ""); if (!lists.has(k)) lists.set(k, { shape, mat, parent, m: [] });
    lists.get(k).m.push(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz)));
  }
  const bx = (m, x, y, z, w, h, d, rx, ry, rz, p) => put("box", m, x, y, z, w, h, d, rx, ry, rz, p);
  const cy = (m, x, y, z, r, h, rx, ry, rz, p) => put("cyl", m, x, y, z, r, h, r, rx, ry, rz, p);
  function bar(m, a, b, r, p) { const d = b.clone().sub(a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), k = "cyl" + m.uuid + (p ? p.uuid : ""); if (!lists.has(k)) lists.set(k, { shape: "cyl", mat: m, parent: p, m: [] }); lists.get(k).m.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), q, V(r, len, r))); }
  function flush() { for (const { shape, mat, parent, m } of lists.values()) { const I = new THREE.InstancedMesh(unit[shape], mat, m.length); m.forEach((x, i) => I.setMatrixAt(i, x)); I.castShadow = I.receiveShadow = !mat.isMeshBasicMaterial; I.frustumCulled = true; I.computeBoundingSphere(); (parent || S).add(I); } lists.clear(); }
  const plane = (m, x, y, z, w, h, rx = 0, ry = 0, rz = 0, p = S) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.receiveShadow = !m.isMeshBasicMaterial; p.add(o); return o; };
  const glow = (col, x, y, z, s, a = 1, p = S) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow, color: col, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); o.position.set(x, y, z); o.scale.set(s, s, 1); p.add(o); return o; };
  function panel(shape, m, depth, x, y, z, p = S) { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; }
  function round(w, h, r) { const s = new THREE.Shape(), a = -w / 2, b = -h / 2; s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.quadraticCurveTo(a + w, b, a + w, b + r); s.lineTo(a + w, b + h - r); s.quadraticCurveTo(a + w, b + h, a + w - r, b + h); s.lineTo(a + r, b + h); s.quadraticCurveTo(a, b + h, a, b + h - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b); return s; }

  function build() {
    unit.box = new THREE.BoxGeometry(1, 1, 1); unit.cyl = new THREE.CylinderGeometry(1, 1, 1, 28); unit.big = new THREE.CylinderGeometry(1, 1, 1, 56);
    const st = (color, rough = .7, metal = 0, x = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...x }), ba = (color, x = {}) => new THREE.MeshBasicMaterial({ color, ...x });
    tex.glow = glowTex();
    const floorT = cv(512, 512, drawConcrete, [6, 12]), sheetT = cv(256, 256, drawSheet("#5f6d70"), [1, .25]), roofT = cv(256, 256, drawSheet("#59625f"), [6, 2]), brickT = cv(256, 256, drawBrick, [.5, .5]);
    const M = {
      floor: st("#ffffff", .62, .05, { map: floorT }), sheet: st("#ffffff", .6, .35, { map: sheetT }), roof: st("#ffffff", .65, .3, { map: roofT, side: THREE.DoubleSide }), brick: st("#ffffff", .9, 0, { map: brickT }),
      steel: st("#4d5356", .5, .6), dark: st("#1d2022", .6, .4), beam: st("#38444a", .6, .4), grey: st("#c9ccc7", .45, .1), cab: st("#9fa6a4", .5, .2), sand: st("#2c2622", 1), wood: st("#8a5a34", .55), white: st("#e8e6e0", .8), wall: st("#8f9694", .9, 0, { map: cv(512, 512, (g, w, h) => { g.fillStyle = "#c4c4bd"; g.fillRect(0, 0, w, h); blot(g, w, h, 10, "rgba(60,50,40,.09)", 60, 160); speck(g, w, h, 3500, .1); }, [1, 1]) }),
      yellow: st("#e0a21a", .55, .1), copper: st("#c8713a", .3, .85), hot: ba("#ffb14a", { toneMapped: false }), hotter: ba("#ffe2a0", { toneMapped: false }), lamp: ba("#fff0d0", { toneMapped: false }), win: ba("#ffb765", { toneMapped: false }), black: st("#0c0d0f", .4, .3), plant: st("#3f6b45", .9),
    };
    L.win = M.win;
    const world = (m, sx, sy) => { m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      vec4 wq=vec4(position,1.);vec3 wn=normal;
      #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;wn=mat3(instanceMatrix)*wn;
      #endif
      wq=modelMatrix*wq;wn=abs(normalize(mat3(modelMatrix)*wn));
      vMapUv=(wn.y>.7?wq.xz:wn.x>.7?wq.zy:wq.xy)*vec2(${sx.toFixed(3)},${sy.toFixed(3)});`); }; m.map.repeat.set(1, 1); };
    world(M.brick, .55, .55); world(M.sheet, .5, .2); world(M.wall, .22, .22); world(M.floor, .2, .2);

    /* sky: night blends to dawn */
    const ns = fbm(2048, 1024, 6), nt = skyTex(ns, 2048, 1024, [[0, "#ffab5c"], [.12, "#f08a45"], [.22, "#b9654c"], [.33, "#5f5561"], [.48, "#264858"], [.72, "#12303e"], [1, "#091722"]], "#8a8f93", "#122833"),
      dn = skyTex(ns, 2048, 1024, [[0, "#ffe0ac"], [.16, "#ffd0a0"], [.34, "#d3cdbf"], [.55, "#93bccb"], [1, "#4d8aa8"]], "#fff3e2", "#c9a596");
    [nt, dn].forEach(t => { t.wrapS = THREE.RepeatWrapping; });
    G.sky = new THREE.Mesh(new THREE.SphereGeometry(150, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: nt }, b: { value: dn }, k: { value: 0 } },
      vertexShader: "varying vec2 u;void main(){u=vec2(uv.x*2.0+.12,uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "uniform sampler2D a,b;uniform float k;varying vec2 u;void main(){float y=.5+(u.y-.5)*1.9;y=clamp(y,.01,.99);gl_FragColor=vec4(mix(texture2D(a,vec2(u.x,y)).rgb,texture2D(b,vec2(u.x,y)).rgb,k),1.);\n#include <colorspace_fragment>\n}" }));
    G.sky.rotation.y = 0.4; G.sky.renderOrder = -10; S.add(G.sky);

    /* ---- outside ---- */
    const front = G.front = new THREE.Group(); S.add(front);
    const hill = (pts, col, z) => { const s = new THREE.Shape(); s.moveTo(-130, -1); pts.forEach(p => s.lineTo(p[0], p[1])); s.lineTo(130, -1); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), ba(col, { fog: false })); m.position.z = z; front.add(m); return m.material; };
    const ridge = (h, f, o) => Array.from({ length: 53 }, (_, i) => [-130 + i * 5, h + Math.sin(i * f + o) * h * .35 + Math.sin(i * f * 2.7 + o) * h * .18]);
    L.h1 = hill(ridge(11, .42, 1), "#2a4350", -105); L.h2 = hill(ridge(6.5, .6, 3), "#17303b", -90);
    // wordmark: stands behind the shed
    const wt = cv(2048, 420, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = "#fff"; g.textBaseline = "alphabetic"; g.textAlign = "center"; let f = 470; const face = p => `900 ${p}px Archivo, "Arial Narrow", Arial, sans-serif`; try { g.fontStretch = "extra-condensed"; } catch (e) { /* older browsers use normal width */ } g.font = face(f); const k = 2010 / g.measureText("URJAKHATA").width; g.save(); g.translate(w / 2, h - 14); const cap = f * .7; g.scale(k, (h - 28) / cap); g.fillText("URJAKHATA", 0, 0); g.restore(); });
    G.word = plane(ba("#f4efe6", { map: wt, transparent: true, fog: false, depthWrite: false }), 0, 0, -36, 40, 8.2, 0, 0, 0, front); G.word.renderOrder = -5;

    // gable front with door and windows
    const W2 = 8, E = 6, RG = 8.8, fr = new THREE.Shape(); fr.moveTo(-W2, 1.2); fr.lineTo(-2.6, 1.2); fr.lineTo(-2.6, 4.9); fr.lineTo(2.6, 4.9); fr.lineTo(2.6, 1.2); fr.lineTo(W2, 1.2); fr.lineTo(W2, E); fr.lineTo(0, RG); fr.lineTo(-W2, E); fr.closePath();
    const hole = (x, y, w, h) => { const p = new THREE.Path(); p.moveTo(x, y); p.lineTo(x + w, y); p.lineTo(x + w, y + h); p.lineTo(x, y + h); p.closePath(); fr.holes.push(p); };
    [-6.9, -4.6, 3.1, 5.4].forEach(x => { hole(x, 2.3, 1.5, 1.7); plane(M.win, x + .75, 3.15, -.18, 1.5, 1.7, 0, 0, 0, front); bx(M.dark, x + .75, 3.15, -.05, .06, 1.7, .08, 0, 0, 0, front); bx(M.dark, x + .75, 3.15, -.05, 1.5, .06, .08, 0, 0, 0, front); });
    hole(-1.1, 6, 2.2, 1.3); plane(M.win, 0, 6.65, -.18, 2.2, 1.3, 0, 0, 0, front); for (let i = 0; i < 4; i++) bx(M.dark, 0, 6.15 + i * .33, -.04, 2.2, .07, .1, .5, 0, 0, front);
    panel(fr, M.sheet, .16, 0, 0, -.16, front);
    [-1, 1].forEach(s => bx(M.brick, s * 5.3, .6, -.08, 5.4, 1.2, .24, 0, 0, 0, front));
    bx(M.beam, 0, 5.05, .1, 11.4, .16, .16, 0, 0, 0, front); bx(M.dark, 0, 5.4, .55, 6.4, .1, 1.2, .14, 0, 0, front);
    [-1, 1].forEach(s => { bar(M.beam, V(s * W2, 6.05, .25), V(0, 8.92, .25), .09, front); bx(M.beam, s * 7.95, 3, .02, .22, 6, .22, 0, 0, 0, front); });
    G.doors = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * 1.3, 0, .16); front.add(g); bx(M.beam, 0, 2.45, 0, 2.6, 4.9, .08, 0, 0, 0, g); for (let i = 0; i < 6; i++) bx(M.steel, -1.08 + i * .432, 2.45, .05, .08, 4.8, .05, 0, 0, 0, g); bx(M.yellow, 0, .5, .055, 2.5, .22, .03, 0, 0, 0, g); bx(M.dark, -s * 1.05, 1.6, .1, .08, .6, .08, 0, 0, 0, g); return g; });
    // wall lamps, side sheds, silo, stack
    [-3.4, 3.4].forEach(x => { bx(M.dark, x, 4.5, .3, .35, .16, .5, 0, 0, 0, front); plane(M.lamp, x, 4.41, .3, .3, .42, Math.PI / 2, 0, 0, front); glow("#ffb866", x, 4.35, .5, 2.4, .5, front); });
    [[-15.5, 9, 4.2, -5], [15.8, 10, 3.6, -7]].forEach(([x, w, h, z]) => { bx(M.sheet, x, h / 2, z, w, h, 8, 0, 0, 0, front); bx(M.dark, x, h + .12, z, w + .5, .24, 8.5, 0, 0, 0, front); for (let i = 0; i < 4; i++) plane(M.win, x - w / 2 + 1.3 + i * (w - 2.6) / 3, h * .6, z + 4.02, 1.1, .8, 0, 0, 0, front); });
    cy(M.steel, 11.2, 4.6, -9, 1.5, 9.2, 0, 0, 0, front); for (let i = 0; i < 5; i++) cy(M.dark, 11.2, 1.4 + i * 1.8, -9, 1.54, .1, 0, 0, 0, front);
    cy(M.brick, -11.5, 7, -14, .75, 14, 0, 0, 0, front); cy(M.dark, -11.5, 13.9, -14, .85, .4, 0, 0, 0, front);
    // yard: scrap bays and pallets
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1; bx(i % 3 ? M.steel : M.copper, s * (6.3 + rnd() * 5), .18 + rnd() * .55, 2 + rnd() * 2.6, .3 + rnd() * .8, .12 + rnd() * .3, .2 + rnd() * .6, rnd() * 2, rnd() * 3, rnd() * 2, front); }
    [-1, 1].forEach(s => { bx(M.brick, s * 9, .55, 1.3, 7, 1.1, .3, 0, 0, 0, front); });
    flush();
    // mirror image under a wet yard
    const mir = G.mir = front.clone(true); mir.scale.y = -1; S.add(mir); G.mdoors = mir.children.filter((_, i) => G.doors.includes(front.children[i])); G.mword = mir.children[front.children.indexOf(G.word)];
    const pn = fbm(512, 256, 5), alpha = cv(512, 256, (g, w, h) => { const im = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = 255 * (.5 + .46 * sm(pn[i], .42, .6)); im.data.set([v, v, v, 255], i * 4); } g.putImageData(im, 0, 0); }, [2, 2]); alpha.colorSpace = THREE.NoColorSpace;
    const yardT = cv(512, 512, drawConcrete, [14, 9]);
    G.yard = plane(st("#4c555a", .8, 0, { map: yardT, transparent: true, alphaMap: alpha }), 0, 0, 30, 120, 60, -Math.PI / 2);
    G.outer = [front, mir, G.yard];

    /* ---- inside the shed ---- */
    const inn = G.inn = new THREE.Group(); S.add(inn);
    plane(M.floor, 0, .004, -12, 16, 24, -Math.PI / 2, 0, 0, inn);
    [-1, 1].forEach(s => {
      const sl = Math.hypot(8, 2.8), r = plane(M.roof, s * 4, 7.4, -12, 24, sl, 0, 0, 0, inn); r.rotation.set(-Math.PI / 2, 0, 0); r.geometry.rotateZ(Math.PI / 2); r.rotation.set(-Math.PI / 2, s * Math.atan2(2.8, 8), 0); r.castShadow = false;
      bx(M.brick, s * 7.95, .9, -12, .2, 1.8, 24, 0, 0, 0, inn); bx(M.sheet, s * 7.98, 2.6, -12, .1, 1.6, 24, 0, 0, 0, inn); bx(M.sheet, s * 7.98, 5.5, -12, .1, 1, 24, 0, 0, 0, inn);
      const ww = plane(ba("#5d8794"), s * 7.9, 4.2, -12, 24, 1.6, 0, -s * Math.PI / 2, 0, inn); (L.side = L.side || []).push(ww.material);
      for (let i = 0; i <= 24; i++) bx(M.dark, s * 7.86, 4.2, -i, .06, 1.6, .06, 0, 0, 0, inn);
      bx(M.beam, s * 7.2, 5.1, -12, .3, .35, 24, 0, 0, 0, inn);
      for (let i = 0; i <= 5; i++) { const z = -.6 - i * 4.55; bx(M.beam, s * 7.55, 2.9, z, .28, 5.8, .34, 0, 0, 0, inn); bx(M.yellow, s * 7.55, .6, z, .3, 1.2, .36, 0, 0, 0, inn); }
    });
    for (let i = 0; i <= 5; i++) { const z = -.6 - i * 4.55; bar(M.beam, V(-7.6, 5.85, z), V(7.6, 5.85, z), .07, inn); [-1, 1].forEach(s => { bar(M.beam, V(s * 7.6, 5.9, z), V(0, 8.5, z), .07, inn); bar(M.beam, V(s * 5, 5.85, z), V(s * 3.6, 7.25, z), .04, inn); bar(M.beam, V(s * 2.4, 5.85, z), V(s * 3.6, 7.25, z), .04, inn); bar(M.beam, V(s * 2.4, 5.85, z), V(0, 8.4, z), .04, inn); }); }
    const coneT = cv(8, 128, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "#fff"); q.addColorStop(.5, "#444"); q.addColorStop(1, "#000"); g.fillStyle = q; g.fillRect(0, 0, w, h); });
    for (let i = 0; i < 5; i++) { const z = -2.9 - i * 4.55; [-2.6, 2.6].forEach(x => { bar(M.dark, V(x, 6.9, z), V(x, 5.5, z), .015, inn); put("cyl", M.dark, x, 5.42, z, .28, .2, .28, 0, 0, 0, inn); put("cyl", M.lamp, x, 5.31, z, .24, .02, .24, 0, 0, 0, inn); glow("#ffd9a0", x, 5.3, z, 1.5, .4, inn);
      const c = new THREE.Mesh(new THREE.ConeGeometry(1.9, 5.2, 24, 1, true), ba("#ffcf8a", { map: coneT, transparent: true, opacity: .05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); c.position.set(x, 2.7, z); inn.add(c); }); }
    // overhead crane
    bx(M.yellow, 0, 5.35, -11.6, 14.2, .5, .32, 0, 0, 0, inn); bx(M.yellow, 0, 5.35, -12.5, 14.2, .5, .32, 0, 0, 0, inn); bx(M.dark, 1.4, 5.75, -12.05, 1.2, .5, 1.3, 0, 0, 0, inn); bar(M.dark, V(1.35, 5.6, -12.05), V(1.35, 3.6, -12.05), .02, inn); bar(M.dark, V(1.5, 5.6, -12.05), V(1.5, 3.6, -12.05), .02, inn); bx(M.yellow, 1.42, 3.45, -12.05, .3, .36, .2, 0, 0, 0, inn);

    /* furnace, tilted and pouring */
    bx(M.dark, -5.3, 1.1, -9.3, 4.4, .16, 5.2, 0, 0, 0, inn); [[-3.2, -6.8], [-3.2, -11.8], [-7.3, -6.8], [-7.3, -11.8]].forEach(p => bx(M.beam, p[0], .55, p[1], .2, 1.1, .2, 0, 0, 0, inn));
    for (let i = 0; i < 6; i++) bx(M.dark, -4.2 - i * .02, .16 + i * .17, -6.1 - i * .12, 1.1, .05, .3, 0, 0, 0, inn);
    [[-3.15, -11.85, -3.15, -10.4], [-7.4, -6.75, -4.9, -6.75], [-7.4, -11.85, -3.15, -11.85], [-3.15, -8.1, -3.15, -6.75]].forEach(([a, b, c, d]) => { [1.65, 2.15].forEach(y => bar(M.yellow, V(a, y, b), V(c, y, d), .028, inn)); [[a, b], [c, d]].forEach(p => bar(M.yellow, V(p[0], 1.18, p[1]), V(p[0], 2.15, p[1]), .028, inn)); });
    const f = G.furn = new THREE.Group(); f.position.set(-4.15, 2.15, -9.25); f.rotation.z = rad(-52); inn.add(f);
    put("big", M.steel, 0, 0, 0, .74, 1.3, .74, 0, 0, 0, f); put("big", M.dark, 0, .66, 0, .82, .1, .82, 0, 0, 0, f); put("big", M.dark, 0, -.62, 0, .82, .1, .82, 0, 0, 0, f); for (let i = 0; i < 5; i++) put("big", M.copper, 0, -.4 + i * .2, 0, .765, .07, .765, 0, 0, 0, f); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .52; bx(M.dark, Math.cos(a) * .8, .02, Math.sin(a) * .8, .09, 1.24, .13, 0, -a, 0, f); } [-1, 1].forEach(s => { bx(M.steel, 0, 0, s * .9, .5, .5, .1, 0, 0, 0, f); cy(M.dark, 0, 0, s * .98, .13, .3, Math.PI / 2, 0, 0, f); }); bx(M.dark, .86, .63, 0, .5, .12, .36, 0, 0, 0, f);
    const mt = cv(256, 256, (g, w) => { const q = g.createRadialGradient(150, 120, 8, 128, 128, 128); q.addColorStop(0, "#fff3c4"); q.addColorStop(.35, "#ffc45e"); q.addColorStop(.75, "#ff8420"); q.addColorStop(1, "#b83a08"); g.fillStyle = q; g.fillRect(0, 0, w, w); blot(g, w, w, 14, "rgba(120,30,5,.4)", 8, 30); }), melt = ba("#ffffff", { map: mt, toneMapped: false }); { const d = new THREE.Mesh(new THREE.CircleGeometry(.6, 48), melt); d.rotation.x = -Math.PI / 2; d.position.y = .722; f.add(d); } bx(M.hotter, .84, .705, 0, .56, .04, .16, 0, 0, 0, f); [-1, 1].forEach(s => bx(M.steel, -4.15, 1.55, -9.25 + s * .98, .5, 1, .16, 0, 0, 0, inn));
    f.updateMatrixWorld(true); const sp = f.localToWorld(V(1.1, .7, 0)), la = V(sp.x + .34, .98, sp.z);
    const q = new THREE.CatmullRomCurve3([sp.clone().add(V(-.12, .1, 0)), sp, V(sp.x + .2, sp.y - .3, sp.z), V(sp.x + .32, (sp.y + la.y) / 2, sp.z), la]);
    G.stream = new THREE.Mesh(new THREE.TubeGeometry(q, 24, .05, 8), M.hotter); inn.add(G.stream);
    const lad = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.42, 0], [.52, .95], [.56, .95], [.56, 1.0], [.5, 1.0], [.44, .1], [0, .1]].map(p => new THREE.Vector2(p[0], p[1])), 56), M.dark); lad.position.set(la.x + .02, .22, la.z); inn.add(lad); lad.castShadow = true; { const d = new THREE.Mesh(new THREE.CircleGeometry(.5, 48), melt); d.rotation.x = -Math.PI / 2; d.position.set(la.x + .02, 1.03, la.z); inn.add(d); } bx(M.yellow, la.x + .02, .14, la.z, 1.5, .1, 1.2, 0, 0, 0, inn);
    [-1, 1].forEach(s => { bar(M.steel, V(la.x + .02, .8, la.z + s * .62), V(la.x + .02, 1.9, la.z + s * .62), .035, inn); }); bar(M.steel, V(la.x + .02, 1.9, la.z - .62), V(la.x + .02, 1.9, la.z + .62), .035, inn);
    G.fg = [glow("#ff7a22", la.x, 1.35, la.z + .3, 5.2, .75, inn), glow("#ffb45a", sp.x, sp.y, sp.z + .2, 2.2, .8, inn), glow("#ff6a1a", la.x + .2, .3, la.z + .7, 6, .22, inn)];
    // sparks
    const N = 220, pos = new Float32Array(N * 3), sd = new Float32Array(N * 4); for (let i = 0; i < N; i++) { pos.set([la.x, 1.05, la.z], i * 3); sd.set([rnd() * 6.283, .5 + rnd() * 1.6, 1 + rnd() * 2.6, rnd()], i * 4); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); sg.setAttribute("s", new THREE.BufferAttribute(sd, 4));
    G.sparks = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, px: { value: 1 } },
      vertexShader: "attribute vec4 s;uniform float t,px;varying float l;void main(){float a=fract(t*.55+s.w);l=1.-a;float q=a*1.5;vec3 p=position+vec3(cos(s.x)*s.y*q,s.z*q-3.2*q*q,sin(s.x)*s.y*q);p.y=max(p.y,.03);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*(1.+2.*l)*(7./-m.z);}",
      fragmentShader: "varying float l;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.45+.45*l,.12+.4*l*l,l*smoothstep(.5,.1,d));}" })); G.sparks.frustumCulled = false; inn.add(G.sparks);
    // moulding line on the right, some moulds still glowing
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) { const x = 5.1 + r * 1.35, z = -4.2 - i * 1.75; bx(M.steel, x, .42, z, 1.0, .34, 1.1, 0, 0, 0, inn); bx(M.sand, x, .62, z, .9, .1, 1.0, 0, 0, 0, inn); bx(M.dark, x, .14, z, 1.1, .2, 1.2, 0, 0, 0, inn); if (i < 6) { put("cyl", i < 3 ? M.hotter : M.hot, x - .15, .675, z, .09, .02, .09, 0, 0, 0, inn); put("cyl", M.hot, x + .25, .675, z + .25, .05, .02, .05, 0, 0, 0, inn); glow("#ff7a22", x, .78, z, .9, .45, inn); } }
    // castings on pallets and the converter cabinets
    for (let i = 0; i < 3; i++) { const z = -15 - i * 2.3; bx(M.wood, -4.2, .1, z, 1.3, .14, 1.2, 0, 0, 0, inn); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3 - i; c++) { cy(M.steel, -4.6 + a * .4, .28 + c * .22, z - .38 + b * .38, .17, .2, 0, 0, 0, inn); cy(M.dark, -4.6 + a * .4, .385 + c * .22, z - .38 + b * .38, .07, .02, 0, 0, 0, inn); } }
    for (let i = 0; i < 4; i++) { const z = -13.6 - i * 1.02; bx(M.cab, -7.2, 1.1, z, .8, 2.2, 1, 0, 0, 0, inn); bx(M.dark, -6.79, 1.75, z, .02, .3, .55, 0, 0, 0, inn); for (let k = 0; k < 5; k++) bx(M.dark, -6.79, .4 + k * .08, z, .02, .03, .6, 0, 0, 0, inn); }

    // end wall with an opening into the office
    const ew = new THREE.Shape(); ew.moveTo(-8, 0); ew.lineTo(-2.9, 0); ew.lineTo(-2.9, 2.5); ew.lineTo(-.3, 2.5); ew.lineTo(-.3, 0); ew.lineTo(8, 0); ew.lineTo(8, 6); ew.lineTo(0, 8.8); ew.lineTo(-8, 6); ew.closePath(); panel(ew, M.wall, .2, 0, 0, -24.2, inn);
    [[-2.95, 1.25, .1, 2.6], [-.25, 1.25, .1, 2.6], [-1.6, 2.55, 2.8, .1]].forEach(p => bx(M.beam, p[0], p[1], -24.0, p[2], p[3], .3, 0, 0, 0, inn)); bx(M.yellow, 0, .35, -23.98, 16, .06, .02, 0, 0, 0, inn);

    /* ---- the box: 500 x 400 x 200 mm, in layers that come apart ---- */
    const bg = G.box = new THREE.Group(); bg.position.set(BOX.x, BOX.y, BOX.z); inn.add(bg);
    const bodyM = st("#d3d6d1", .42, .15), hol = round(.5, .4, .012); const cut = new THREE.Path(); [[-.238, -.188], [-.238, .188], [.238, .188], [.238, -.188]].forEach((p, i) => i ? cut.lineTo(p[0], p[1]) : cut.moveTo(p[0], p[1])); cut.closePath(); hol.holes.push(cut);
    panel(hol, bodyM, .16, 0, 0, -.1, bg); bx(st("#b9bdb8", .6, .1), 0, 0, -.095, .48, .38, .01, 0, 0, 0, bg);
    const guts = G.guts = new THREE.Group(); bg.add(guts); [.075, -.095].forEach(y => bx(M.steel, 0, y, -.075, .44, .018, .02, 0, 0, 0, guts)); [.155, -.165].forEach(y => bx(M.white, 0, y, -.055, .45, .03, .06, 0, 0, 0, guts));
    for (let i = 0; i < 3; i++) { bx(M.white, -.2 + i * .03, .075, -.04, .026, .09, .06, 0, 0, 0, guts); bx(M.black, -.2 + i * .03, .08, -.006, .012, .02, .012, 0, 0, 0, guts); }
    const face = (w, h, fn) => cv(w, h, fn); const psT = face(384, 256, (g, w, h) => { g.fillStyle = "#f1f2ef"; g.fillRect(0, 0, w, h); g.fillStyle = "#24282b"; g.font = "700 44px Archivo, Arial"; g.fillText("Panel Server", 24, 74); g.fillStyle = "#6b7177"; g.font = "500 34px Archivo, Arial"; g.fillText("PAS600", 24, 122); g.fillStyle = "#35c46a"; [0, 1, 2].forEach(i => { g.beginPath(); g.arc(36 + i * 40, 186, 10, 0, 7); g.fill(); }); g.fillStyle = "#24282b"; g.fillRect(250, 160, 100, 60); });
    bx(M.white, -.02, .075, -.045, .15, .1, .065, 0, 0, 0, guts); plane(st("#fff", .6, 0, { map: psT }), -.02, .075, -.0118, .148, .098, 0, 0, 0, guts);
    bx(M.black, .15, .075, -.045, .1, .08, .05, 0, 0, 0, guts); [.11, .19].forEach(x => bar(M.black, V(x, .11, -.05), V(x, .185, -.05), .004, guts)); G.led = plane(ba("#35ff88", { toneMapped: false }), .115, .095, -.0195, .008, .008, 0, 0, 0, guts);
    const orM = st("#ff7a2a", .5); for (let i = 0; i < 15; i++) { bx(i % 3 === 2 ? orM : M.cab, -.2 + i * .0275, -.095, -.05, .023, .07, .045, 0, 0, 0, guts); bx(M.black, -.2 + i * .0275, -.075, -.026, .009, .009, .004, 0, 0, 0, guts); bx(M.black, -.2 + i * .0275, -.115, -.026, .009, .009, .004, 0, 0, 0, guts); }
    const wires = ["#c0392b", "#d9a520", "#2f6fb0"]; wires.forEach((c, i) => { const m = st(c, .5); for (let k = 0; k < 3; k++) { const x0 = -.2 + (i + k * 3) * .0275, cu = new THREE.CatmullRomCurve3([V(x0, -.06, -.04), V(x0 + .01, -.02, -.02), V(-.15 + k * .15 + i * .01, .01, -.015), V(-.15 + k * .15 + i * .012, .03, -.02)]); const o = new THREE.Mesh(new THREE.TubeGeometry(cu, 16, .0028, 6), m); guts.add(o); } });
    // door plate, with three cut-outs, brand plate and lock
    const door = G.door = new THREE.Group(); bg.add(door); const dsh = round(.49, .39, .012); [-.155, 0, .155].forEach(x => { const p = new THREE.Path(), a = .046; p.moveTo(x - a, .085 - a); p.lineTo(x + a, .085 - a); p.lineTo(x + a, .085 + a); p.lineTo(x - a, .085 + a); p.closePath(); dsh.holes.push(p); });
    const dg = new THREE.ExtrudeGeometry(dsh, { depth: .014, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 3 }), dMesh = new THREE.Mesh(dg, bodyM); dMesh.position.z = .06; dMesh.castShadow = dMesh.receiveShadow = true; door.add(dMesh);
    const plT = face(1024, 160, (g, w, h) => { g.fillStyle = "#16181b"; g.fillRect(0, 0, w, h); g.font = "800 82px Archivo, Arial"; g.fillStyle = "#f4f2ec"; g.fillText("Urja", 40, 96); const x = 40 + g.measureText("Urja").width; g.fillStyle = "#ff6a1a"; g.fillText("Khata", x, 96); g.fillStyle = "#98a0a6"; g.font = "500 28px Archivo, Arial"; g.fillText("Energy and carbon ledger · 415 V", 42, 138); ["#35c46a", "#35c46a", "#ff6a1a"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(780 + i * 78, 66, 15, 0, 7); g.fill(); g.fillStyle = "#98a0a6"; g.font = "500 24px Archivo, Arial"; g.textAlign = "center"; g.fillText(["Power", "Link", "Heat"][i], 780 + i * 78, 118); g.textAlign = "left"; }); });
    bx(M.black, 0, -.045, .079, .42, .066, .004, 0, 0, 0, door); plane(st("#fff", .45, .1, { map: plT }), 0, -.045, .0815, .418, .0645, 0, 0, 0, door);
    put("cyl", M.dark, .2, -.14, .08, .012, .012, .012, Math.PI / 2, 0, 0, door); for (let i = 0; i < 4; i++) bx(M.steel, -.09, -.115 - i * .016, .0785, .24, .004, .003, 0, 0, 0, door);
    const mets = G.mets = new THREE.Group(); bg.add(mets); G.lcd = METERS.map((m, i) => { const c = document.createElement("canvas"); c.width = c.height = 384; const g = c.getContext("2d"); drawMeter(g, m, m[2]); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const x = -.155 + i * .155; bx(M.black, x, .085, .05, .088, .088, .07, 0, 0, 0, mets); bx(M.black, x, .085, .083, .098, .098, .012, 0, 0, 0, mets); plane(st("#fff", .35, 0, { map: t, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: .35 }), x, .085, .0895, .095, .095, 0, 0, 0, mets); return { g, t, m }; });
    for (let i = 0; i < 4; i++) cy(M.black, -.15 + i * .1, -.215, 0, .014, .035, 0, 0, 0, bg);
    labels = [["2 × EasyLogic PM2220", "Incomer and compressor", mets, V(.18, .1, .09), 1, -1], ["EasyLogic PM2230", "Furnace feeder, Class 0.5S", mets, V(-.18, .1, .09), -1, -1], ["Panel Server PAS600", "Modbus in, HTTPS out", guts, V(-.06, .1, -.01), -1, 0], ["4G router", "Sends out only", guts, V(.17, .06, -.02), 1, 1], ["CT shorting terminals", "So a meter can be replaced safely", guts, V(-.19, -.1, -.02), -1, 0]].map(l => ({ t: l[0], s: l[1], o: l[2], p: l[3], sx: l[4], sy: l[5] }));

    /* the cable that ties it together: furnace > converter > wall tray > box > office > monitor */
    const run = [[-4.15, 1.3, -9.9], [-4.6, 1.02, -11], [-6.7, 1.02, -13], [-7.15, 2.3, -13.6], [-7.3, 3.35, -14.2], [-7.3, 3.38, -20], [-7.2, 3.38, -23.7], [-6, 3.38, -23.86], [1.6, 3.38, -23.86], [2.55, 3.2, -23.86], [2.6, 2.4, -23.86], [2.6, 1.75, -23.9]], out = [[2.42, 1.75, -23.9], [2.42, 2.3, -23.88], [2.42, 2.65, -23.88], [2.28, 2.8, -23.88], [1.5, 2.8, -23.88], [-.05, 2.8, -23.86], [-.12, 2.8, -24.1], [-.12, 2.8, -24.5], [-.12, 2.6, -28.4], [-.12, 1, -28.75], [-.4, .8, -28.8], [-1.3, .8, -28.8], [-1.55, .83, -28.75], [-1.6, 1.0, -28.68]];
    const pt = cv(256, 4, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, "#000"); l.addColorStop(.62, "#5a1c00"); l.addColorStop(.93, "#ff7a22"); l.addColorStop(.98, "#fff0c8"); l.addColorStop(1, "#000"); g.fillStyle = l; g.fillRect(0, 0, w, h); });
    G.pulse = [run, out].map((p, i) => { const c = new THREE.CatmullRomCurve3(p.map(a => V(...a)), false, "catmullrom", .12), n = 260; const o = new THREE.Mesh(new THREE.TubeGeometry(c, n, i ? .012 : .035, 8), M.black); inn.add(o); const t = pt.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(i ? 4 : 6, 1); t.needsUpdate = true; const g = new THREE.Mesh(new THREE.TubeGeometry(c, n, i ? .016 : .042, 8), ba("#ffffff", { map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); inn.add(g); return t; });
    bx(M.steel, -7.35, 3.28, -18.8, .3, .04, 10, 0, 0, 0, inn); bx(M.steel, -2.8, 3.28, -23.9, 9, .04, .22, 0, 0, 0, inn);

    /* ---- office at dawn ---- */
    const o = G.off = new THREE.Group(); S.add(o); const paint = st("#dcd8cf", .9), oak = st("#a87446", .5);
    plane(st("#8c7358", .6, 0, { map: cv(512, 512, (g, w, h) => { for (let i = 0; i < 8; i++) for (let k = -1; k < 4; k++) { const v = 165 + rnd() * 45; g.fillStyle = `rgb(${v},${v * .8},${v * .6})`; g.fillRect(i * 64, k * 171 + (i % 2) * 85, 63, 170); } speck(g, w, h, 900, .08); }, [3, 3]) }), -1.6, .005, -28.1, 8, 7.8, -Math.PI / 2, 0, 0, o);
    plane(M.white, -1.6, 3, -28.1, 8, 7.8, Math.PI / 2, 0, 0, o); [-1, 1].forEach(s => plane(paint, -1.6 + s * 4, 1.5, -28.1, 7.8, 3, 0, -s * Math.PI / 2, 0, o));
    const bw = new THREE.Shape(); bw.moveTo(-5.6, 0); bw.lineTo(2.4, 0); bw.lineTo(2.4, 3); bw.lineTo(-5.6, 3); bw.closePath(); const wh = new THREE.Path(); wh.moveTo(-5, .85); wh.lineTo(1.8, .85); wh.lineTo(1.8, 2.7); wh.lineTo(-5, 2.7); wh.closePath(); bw.holes.push(wh); panel(bw, paint, .15, 0, 0, -32.05, o);
    for (let i = 0; i <= 4; i++) bx(M.dark, -5 + i * 1.7, 1.77, -31.95, .05, 1.85, .06, 0, 0, 0, o); bx(M.dark, -1.6, 2.2, -31.95, 6.8, .04, .05, 0, 0, 0, o); bx(M.white, -1.6, .84, -31.8, 7, .05, .35, 0, 0, 0, o);
    // view: dawn hills and the shed roofs next door
    const hv = (h, c, z, fq, of) => { const s = new THREE.Shape(); s.moveTo(-60, -6); for (let i = 0; i <= 48; i++) s.lineTo(-60 + i * 2.5, h + Math.sin(i * fq + of) * h * .3); s.lineTo(60, -6); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), ba(c, { fog: false })); m.position.set(0, 0, z); o.add(m); (L.hv = L.hv || []).push([m.material, c]); }; hv(6, "#86a3a8", -90, .5, 0); hv(3, "#5f8583", -70, .7, 2); hv(1.1, "#456a5c", -56, .9, 4);
    G.sun = glow("#ffdca8", -7, 5.5, -88, 40, .75, o);
    // desk, monitor, phone, chair, lamp, shelf
    bx(oak, -1.6, .74, -28.55, 2.3, .05, .95, 0, 0, 0, o); [-1, 1].forEach(s => bx(M.dark, -1.6 + s * 1.05, .36, -28.55, .05, .72, .85, 0, 0, 0, o));
    const mz = MON.z; bx(M.black, MON.x, MON.y, mz - .018, MON.w + .036, MON.h + .036, .03, 0, 0, 0, o); bx(M.dark, MON.x, 1.0, mz - .06, .07, .5, .025, 0, 0, 0, o); bx(M.dark, MON.x, .772, mz - .03, .28, .012, .2, 0, 0, 0, o);
    G.scr = plane(ba("#ffffff", { toneMapped: false, fog: false }), MON.x, MON.y, mz, MON.w, MON.h, 0, 0, 0, o); new THREE.TextureLoader().load("tour/img/today.jpg", t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; G.scr.material.map = t; G.scr.material.needsUpdate = true; });
    bx(M.white, -1.62, .775, -28.2, .44, .015, .14, 0, 0, 0, o); bx(M.white, -1.25, .778, -28.2, .06, .02, .1, 0, 0, 0, o); cy(M.white, -2.35, .815, -28.35, .04, .1, 0, 0, 0, o); cy(M.dark, -.75, .775, -28.75, .08, .02, 0, 0, 0, o); bar(M.dark, V(-.75, .78, -28.75), V(-.72, 1.2, -28.8), .008, o); bar(M.dark, V(-.72, 1.2, -28.8), V(-.92, 1.36, -28.7), .008, o); put("cyl", M.yellow, -.93, 1.35, -28.7, .06, .08, .06, 0, 0, .7, o);
    for (let i = 0; i < 5; i++) bx([M.copper, M.steel, M.yellow, M.white, M.beam][i], -2.5 + i * .012, .79 + i * .032, -28.75, .24, .03, .18, 0, .1 * i, 0, o);
    bx(M.wood, -5.35, 1.1, -28.6, .4, 2.2, 1.7, 0, 0, 0, o); for (let k = 0; k < 4; k++) for (let i = 0; i < 12; i++) bx([M.copper, M.steel, M.beam, M.white, M.dark][(i * 7 + k * 3) % 5], -5.13, .35 + k * .5, -29.3 + i * .125, .06, .26 + (i % 3) * .04, .09, 0, 0, 0, o);
    
    flush();
    G.outN = [G.front]; // parts hidden once inside

    /* lights: four, one static shadow map */
    L.hemi = new THREE.HemisphereLight("#8fb0c0", "#2a211b", .7); S.add(L.hemi);
    L.dir = new THREE.DirectionalLight("#ffe3bd", 1.1); L.dir.position.set(6, 16, -4); L.dir.target.position.set(-1, 0, -13); L.dir.castShadow = true; const sc = L.dir.shadow; sc.mapSize.set(2048, 2048); Object.assign(sc.camera, { left: -13, right: 13, top: 20, bottom: -20, near: 1, far: 40 }); sc.bias = -.0006; sc.normalBias = .03; S.add(L.dir, L.dir.target);
    L.fire = new THREE.PointLight("#ff7a2a", 60, 26, 1.6); L.fire.position.set(la.x + .6, 1.9, la.z + .6); S.add(L.fire);
    L.key = new THREE.PointLight("#ffd2a0", 40, 16, 1.7); S.add(L.key);
  }

  function env() {                              // small studio for metal reflections
    const s = new THREE.Scene(), add = (c, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    add("#20292e", 0, 0, 0, 20, 12, 20); add(new THREE.Color(5, 4.4, 3.6), 0, 5.8, 0, 3, .1, 14); add(new THREE.Color(5, 1.8, .5), -9.7, -2, 0, .1, 3, 5); add(new THREE.Color(1.6, 2.2, 2.6), 9.7, 1, 0, .1, 4, 14);
    const p = new THREE.PMREMGenerator(R), t = p.fromScene(s, .04).texture; p.dispose(); return t;
  }

  /* ---------- per frame ---------- */
  const col = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
  let lastLcd = 0, fx = {};
  function draw(t, now, outro) {
    const s = now / 1000, k = outro ? 1 : sm(t, 6.6, 8.6), ins = !outro && t > 2.35;
    const o = camAt(outro ? 0 : t); C.position.set(o[0], o[1], o[2]); C.rotation.set(rad(o[4]), rad(o[3]), 0, "YXZ"); if (outro) { C.position.z += (1 - outro) * -9; C.position.y += (1 - outro) * 1.2; } else if (t < 2) { C.position.x += Math.sin(s * .25) * .12 * (1 - sm(t, .2, 1.8)); }
    C.fov = viewFov(o[5]) * 180 / Math.PI; C.updateProjectionMatrix(); C.updateMatrixWorld();
    // what is worth drawing from here
    G.front.visible = G.mir.visible = G.yard.visible = !ins; G.inn.visible = t < 8.75 || !!outro; G.off.visible = !outro && t > 1.2;
    const op = outro ? .5 : sm(t, .75, 1.7); [[G.doors, 1], [G.mdoors, 1]].forEach(([d]) => d.forEach((g, i) => { g.position.x = (i ? 1 : -1) * (1.3 + op * 2.55); }));
    const w = Math.min(1.78, 1.76 * 75 * Math.tan(viewFov(38) / 2) * C.aspect / 40), y0 = 7.6 + (1.78 - w) * 7.6; [G.word, G.mword].forEach(m => { m.scale.set(w, w, 1); m.position.y = y0 + 4.1 * w; m.material.color.set(outro ? "#16343f" : "#f4efe6"); });
    G.sky.material.uniforms.k.value = k; L.h1.color = col("#2a4350", "#8fa9ad", k); L.h2.color = col("#17303b", "#5c7f7c", k); L.win.color = col("#ffb765", "#ffd9a8", k * .6);
    S.fog.color = col("#1b2a32", outro ? "#c9b8a4" : "#3a4447", outro ? 1 : k); S.fog.density = ins ? .012 : .009;
    const fl = 1 + Math.sin(s * 11) * .05 + Math.sin(s * 23.7) * .04; L.fire.intensity = 85 * fl; G.fg.forEach((g, i) => { g.material.opacity = [.75, .8, .22][i] * fl; }); G.sparks.material.uniforms.t.value = s; G.stream.scale.set(1, 1, 1 + Math.sin(s * 17) * .06);
    L.hemi.intensity = outro ? 1.9 : .34 + k * 2.1 + (t < 2 ? .3 : 0) * (1 - sm(t, 1, 2)); L.dir.intensity = outro ? 2.2 : .42 + k * 1.1; L.side.forEach(m => { m.color = col("#1d3a47", "#b9d3d6", k); }); L.hv.forEach(([m, c], i) => { m.color = col(["#1a3541", "#142b35", "#0e2028"][i], c, k); }); G.sun.material.opacity = .75 * k;
    if (outro || t < 2.2) { L.key.position.set(0, 3.6, 5); L.key.intensity = 46; L.key.color.set("#ffb877"); } else { const a = sm(t, 4, 5), b = sm(t, 7.2, 8.3); L.key.position.set(1.5 + a * 1.9 - b * 3.6, 3.6 - a * 1 - b * .3, -8 - a * 13.2 - b * 5.9); L.key.intensity = 22 - a * 13 + b * 16; L.key.color.set(b > .5 ? "#fff1df" : "#ffe2bf"); }
    // the pulse runs with the scroll as well as the clock, so the eye follows it to the box
    G.pulse[0].offset.x = -(s * .22 + t * .5) % 1; G.pulse[1].offset.x = -(s * .3 + t * .5) % 1;
    // the box comes apart and closes again
    const e = sm(t, T.open - .15, 6.1) * (1 - sm(t, 6.3, 6.85)); fx.e = e;
    G.door.position.z = e * .3; G.mets.position.z = e * .62; G.guts.position.z = e * .1; G.mets.position.y = e * .17; G.door.position.y = -e * .3; G.led.visible = Math.sin(s * 7) > -.3;
    if (now - lastLcd > 900 && t > 4 && t < 8 && !outro) { lastLcd = now; G.lcd.forEach((l, i) => { drawMeter(l.g, l.m, l.m[2] * (1 + .012 * Math.sin(s * .9 + i * 2))); l.t.needsUpdate = true; }); }
    R.render(S, C);
  }

  function project(v) { const q = v.clone().project(C); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H, q.z]; }
  const Film = {
    T,
    init(canvas) {
      THREE.ColorManagement.enabled = true;
      R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
      S = new THREE.Scene(); S.fog = new THREE.FogExp2("#1b2a32", .009); C = new THREE.PerspectiveCamera(40, 1, .05, 400); S.environment = env(); build(); S.traverse(o => { if (o.material && o.material.isMeshStandardMaterial) o.material.envMapIntensity = .38; });
      dpr = Math.min(window.devicePixelRatio || 1, 1.75); Film.resize();
    },
    resize() { W = innerWidth; H = innerHeight; R.setPixelRatio(dpr); R.setSize(W, H, false); G.sparks.material.uniforms.px.value = dpr * H / 700; C.aspect = W / H; buildKeys(); },
    // upload every texture and compile every shader before the first scroll, so nothing hitches later
    warm() { R.shadowMap.needsUpdate = true; const all = []; S.traverse(o => { all.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); R.compile(S, C); R.render(S, C); all.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; }); R.shadowMap.needsUpdate = true; },
    render(t, now, outro) { draw(t, now, outro); },
    quality(q) { const n = cl(q, .55, Math.min(window.devicePixelRatio || 1, 1.75)); if (Math.abs(n - dpr) > .02) { dpr = n; Film.resize(); } return dpr; },
    rect() { const a = project(V(MON.x - MON.w / 2, MON.y + MON.h / 2, MON.z)), b = project(V(MON.x + MON.w / 2, MON.y - MON.h / 2, MON.z)); return { x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] }; },
    labels: () => labels, labelPos: l => project(l.o.localToWorld(l.p.clone())), explode: () => fx.e || 0, monRect, info: () => R.info.render
  };
  window.Film = Film;
})();
