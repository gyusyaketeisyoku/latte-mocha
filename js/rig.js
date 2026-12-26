/* 写真を網目状に変形させて動かす描画部(WebGL2)。
 *  - photo: 1枚の写真のまま、頭・耳・胸・足先を部分的に動かす
 *  - walk : 頭・胴・脚4本・しっぽの部品を関節でつないで歩かせる */
(function (root) {
  'use strict';
  const N = 26; // 写真の網目の細かさ
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const wave = (t, a, b) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4;

  const VS = `#version 300 es
  in vec2 pos, uv; uniform vec2 size; out vec2 v;
  void main() { v = uv; gl_Position = vec4(pos / size * 2. - 1., 0, 1) * vec4(1, -1, 1, 1); }`;
  const FS = `#version 300 es
  precision mediump float; in vec2 v; out vec4 o;
  uniform sampler2D a, b; uniform float lid, alpha, light, dark;
  void main() { vec4 c = mix(texture(a, v, -.4), texture(b, v, -.4), lid);
    c.rgb *= light; if (dark > 0.) c.rgb = vec3(.08, .04, .02) * c.a; o = c * alpha; }`;

  const images = {};
  function load(name, url) {
    if (images[name]) return;
    const im = images[name] = new Image();
    im.src = url;
  }

  // 本物の猫の足の運び。マイブリッジの連続写真(1887年、Animal Locomotion 図版717、著作権切れ)から関節の位置を読み取った。
  // 足を浮かせている間: [進み具合, 前後(1 = 後ろ, -1 = 前), 浮く高さ, 手首・かかとの前後(足先から見て前が正), 同じく高さ]
  // 着地している間: [進み具合, 手首・かかとの前後, 高さ]。前後の動きは体の速さに合わせる(床を滑らない)
  const STEP = {
    fore: {
      swing: [[0, 1, 0, 8, 46], [0.1, 1.02, 0.24, 58, 26], [0.28, 0.48, 0.35, 56, 28], [0.42, -0.1, 0.26, 32, 50], [0.75, -0.94, 0.26, -46, 34], [0.88, -1.04, 0.16, -54, 34], [1, -1, 0, -56, 38]],
      stance: [[0, -56, 38], [0.4, -48, 50], [0.8, -28, 50], [1, 8, 46]],
    },
    hind: {
      swing: [[0, 1, 0, 14, 60], [0.12, 1.02, 0.15, 46, 58], [0.3, 0.64, 0.28, 18, 62], [0.5, -0.36, 0.24, -22, 52], [0.75, -0.94, 0.13, -50, 46], [1, -1, 0, -44, 54]],
      stance: [[0, -44, 54], [0.35, -78, 48], [0.7, -62, 52], [1, 14, 60]],
    },
  };
  // 全力疾走の体の動き(同じ図版の13〜20コマ目)。1周を8つに分け、後ろ足の着地から始まる
  // [肩の高さのずれ(下が正), 腰の高さのずれ, 背中の丸まり, 体の伸び縮み]
  const SPINE = [[-22, -10, 20, 0.94], [-38, 36, 0, 1], [-37, 26, -14, 1.06], [-27, -10, -10, 1.07], [-8, -24, 0, 1.04], [16, -15, 10, 1], [42, -10, 24, 0.95], [50, 5, 28, 0.92]];
  /** 1周で元に戻る表を、なめらかにつないで読む。 */
  function loop(tab, t) {
    const n = tab.length, f = ((t % 1) + 1) % 1 * n, i = Math.floor(f), k = f - i, at = j => tab[(i + j + n) % n], [z, a, b, y] = [at(-1), at(0), at(1), at(2)];
    return a.map((v, q) => v + 0.5 * k * (b[q] - z[q] + k * (2 * z[q] - 5 * v + 4 * b[q] - y[q] + k * (3 * (v - b[q]) + y[q] - z[q]))));
  }
  /** 表の間をなめらかにつなぐ(エルミート補間)。 */
  function sample(tab, k) {
    let i = 0;
    while (i < tab.length - 2 && k > tab[i + 1][0]) i++;
    const a = tab[i], b = tab[i + 1], z = tab[i - 1] || a, y = tab[i + 2] || b, h = b[0] - a[0], t = clamp((k - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return a.slice(1).map((_, q) => {
      q++;
      const ma = (b[q] - z[q]) / (b[0] - z[0]) * h, mb = (y[q] - a[q]) / (y[0] - a[0]) * h;
      return (2 * t3 - 3 * t2 + 1) * a[q] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[q] + (t3 - t2) * mb;
    });
  }

  class CatView {
    constructor(canvas, id, spec, src) {
      this.canvas = canvas; this.id = id; this.spec = spec;
      this.gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: true });
      this.setup();
      // スマホでは、ほかのアプリに切り替えると描画の準備が捨てられることがある。戻ったら作りなおす
      canvas.addEventListener('webglcontextlost', e => e.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => this.setup());
      const names = ['rig-head', 'rig-head-closed', 'rig-torso', 'rig-leg', 'rig-hind', 'rig-neck', 'rig-tail'].map(n => `${id}-${n}`);
      for (const q of Object.values(spec.poses)) { names.push(q.img); if (q.closed) names.push(q.img + '-closed'); }
      names.forEach(n => load(n, src(n)));
      this.now = null; this.old = null; this.t = 1; this.time = Math.random() * 50;
      this.cycle = 0; this.speed = 0; this.gallop = 0; this.look = [0, 0]; this.earT = 2; this.ear = 0; this.earSide = 0;
      this.crouch = 0; this.reach = 0; this.nod = 0; this.rear = 0; this.hop = 0; this.jig = 0; this.jigV = 0;
    }
    setup() {
      const gl = this.gl;
      if (!gl) throw new Error('WebGL2 が使えません');
      this.tex = {}; // 前の画像は使えないので、読みなおす
      const p = this.prog = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
        const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p); gl.useProgram(p);
      this.u = {}; for (const n of ['size', 'a', 'b', 'lid', 'alpha', 'light', 'dark']) this.u[n] = gl.getUniformLocation(p, n);
      gl.uniform1i(this.u.a, 0); gl.uniform1i(this.u.b, 1);
      this.vbo = gl.createBuffer(); this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      for (const [n, off] of [['pos', 0], ['uv', 8]]) { const l = gl.getAttribLocation(p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 16, off); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    texture(name) {
      const gl = this.gl;
      if (this.tex[name]) return this.tex[name];
      const im = images[name];
      if (!im || !im.complete || !im.naturalWidth) return null;
      const t = this.tex[name] = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      t.w = im.naturalWidth; t.h = im.naturalHeight;
      return t;
    }
    /** rows × cols の網を描く。f(u, v) は体の座標 [x, y](足元の中央が原点、左向き、y は下が正)を返す。 */
    mesh(name, cols, rows, f, opt = {}) {
      const gl = this.gl, a = this.texture(name), b = opt.lid > 0 ? this.texture(name + '-closed') : null;
      if (!a) return;
      const data = new Float32Array((cols + 1) * (rows + 1) * 4), idx = new Uint16Array(cols * rows * 6), M = this.m;
      let k = 0;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const u = i / cols, v = j / rows, p = f(u, v);
        const x = p[0] * M.sx, y = p[1] * M.sy;
        data[k++] = M.ox + (x * M.c - y * M.s) * M.k * M.flip; data[k++] = M.oy + (x * M.s + y * M.c) * M.k;
        data[k++] = u; data[k++] = v;
      }
      k = 0;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const q = j * (cols + 1) + i, r = q + cols + 1;
        idx[k++] = q; idx[k++] = q + 1; idx[k++] = r; idx[k++] = q + 1; idx[k++] = r + 1; idx[k++] = r;
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b || a);
      gl.uniform1f(this.u.lid, b ? opt.lid : 0); gl.uniform1f(this.u.alpha, this.alpha * (opt.alpha || 1));
      gl.uniform1f(this.u.light, opt.light || 1); gl.uniform1f(this.u.dark, opt.dark ? 1 : 0);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }
    /** 点列 [x, y, 半幅] に沿って帯を曲げて描く。 */
    strip(name, pts, opt) {
      const rows = 30, p = [ext(pts[0], pts[1]), ...pts, ext(pts[pts.length - 1], pts[pts.length - 2])], fine = [];
      for (let i = 1; i < p.length - 2; i++) for (let j = 0; j < 12; j++) fine.push(spline(p, i, j / 12));
      fine.push(pts[pts.length - 1]);
      const len = [0];
      for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
      const c = []; let j = 0;
      for (let i = 0; i <= rows; i++) {
        const want = len[len.length - 1] * i / rows;
        while (j < len.length - 2 && len[j + 1] < want) j++;
        const t = clamp((want - len[j]) / (len[j + 1] - len[j] || 1), 0, 1);
        c.push([0, 1, 2].map(q => mix(fine[j][q], fine[j + 1][q], t)));
      }
      const n = c.map((_, i) => { const a = c[Math.max(0, i - 2)], b = c[Math.min(rows, i + 2)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d]; });
      this.mesh(name, 4, rows, (u, v) => { const i = Math.round(v * rows), q = c[i], s = (1 - u * 2) * q[2]; return [q[0] - n[i][0] * s, q[1] - n[i][1] * s]; }, opt);
    }

    /** s: { act, speed(画面高/秒), dir, look:[x,y], shut, H, dt, sink, squint } */
    update(s) {
      const dt = s.dt, k = Math.min(1, dt * 7);
      this.time += dt * (s.act === 'sleep' ? 0.6 : 1);
      this.look[0] += (s.look[0] - this.look[0]) * k; this.look[1] += (s.look[1] - this.look[1]) * k;
      this.lid = clamp((this.lid || 0) + (s.shut ? dt : -dt) * 11, 0, 1);
      if (s.act !== this.act && s.act === 'relax') this.perch = !!this.spec.poses.perch && Math.random() < 0.5; // くつろぎ方を変える
      const kind = { walk: 'walk', chase: 'walk', eat: 'walk', sniff: 'walk', scratch: 'walk', wait: 'beg', punch: 'walk', relax: this.perch ? 'perch' : 'loaf', sleep: 'sleep', belly: 'belly',
        grumpy: this.spec.poses.grumpy ? 'grumpy' : 'loaf', demand: 'beg', beg: 'beg', yawn: this.spec.poses.yawn ? 'yawn' : 'sit',
        hide: this.id === 'latte' ? 'beg' : 'sit', box: this.id === 'latte' ? 'beg' : 'sit' }[s.act] ||
        (s.act === 'play' ? (this.id === 'mocha' ? 'belly' : 'walk') : 'sit');
      if (this.now !== kind) { this.old = this.now; this.now = kind; this.t = this.old ? 0 : 1; }
      this.t = Math.min(1, this.t + dt / 0.28);
      // 耳をときどきピクッと動かす
      if ((this.earT -= dt) < 0) { this.earT = 1.5 + Math.random() * 5; this.earSide = Math.random() < 0.5 ? 0 : 1; this.ear = 1; }
      this.ear = Math.max(0, this.ear - dt * 3.2);

      // 歩幅と足の回転を実際の速さから決める(足が床を滑らない)
      const R = this.spec.rig, v = s.speed / R.scale;
      this.speed += (v - this.speed) * Math.min(1, dt * 12);
      const q = clamp(this.speed / 1700, 0, 1);
      this.gallop += ((this.speed > 1000 ? 1 : 0) - this.gallop) * Math.min(1, dt * 6);
      this.duty = mix(0.68, 0.38, q) + R.gait.plod;
      let f = mix(0.9, 2.3, q) / R.gait.stride;
      this.amp = this.speed * this.duty / (2 * f);
      const cap = mix(105, 175, this.gallop) * R.gait.stride;
      if (this.amp > cap) { f *= this.amp / cap; this.amp = cap; }
      this.cycle += f * dt * (this.speed > 15 ? 1 : 0);
      this.moving = clamp(this.speed / 120, 0, 1);
      const to = (key, val, r) => { this[key] += (val - this[key]) * Math.min(1, dt * r); };
      to('nod', s.act === 'eat' ? 1 : s.act === 'sniff' ? 0.8 : 0, 6);
      to('rear', s.act === 'scratch' ? 1 : 0, 7);
      to('crouch', (s.act === 'chase' && this.moving < 0.4) || (s.act === 'play' && this.id === 'latte') ? 1 : 0, 6);
      to('reach', s.act === 'punch' ? 1 : s.act === 'play' ? 0.7 : s.act === 'chase' && this.moving < 0.4 ? 0.8 : 0, 10);
      // お腹の揺れ(ばね)
      const push = Math.sin(this.cycle * Math.PI * 4) * this.moving * (1 + this.gallop) * 16 * R.jiggle;
      this.jigV += ((push - this.jig) * 160 - this.jigV * 9) * dt; this.jig += this.jigV * dt;
      this.act = s.act;
    }
    draw(s) {
      const gl = this.gl, W = this.canvas.width, H = this.canvas.height, px = W / s.w;
      gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(this.u.size, s.w, s.h);
      if (s.sink > 0.01) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.round((s.h - s.ground) * px), W, H); }
      const squash = this.t < 1 ? Math.sin(this.t * Math.PI) * 0.07 : 0;
      const layer = (kind, alpha) => {
        if (!kind || alpha <= 0) return;
        this.alpha = alpha;
        const p = this.spec.poses[kind], right = p && p.right;
        const face = Math.abs(s.face) < 0.2 ? 0.2 * Math.sign(s.face || 1) : s.face;
        const rot = p && p.rot ? -p.rot * Math.PI / 180 : 0;
        this.m = { ox: s.w / 2, oy: s.ground + s.sink * s.H + (p && p.foot ? p.foot * p.h * s.H : 0), k: p ? p.h * s.H : this.spec.rig.scale * s.H, flip: right ? face : -face,
          c: Math.cos(rot), s: Math.sin(rot), sx: 1 + squash * 0.6, sy: 1 - squash };
        if (p) this.photo(p); else this.walk();
      };
      layer(this.old, this.t < 1 ? 1 - ease((this.t - 0.45) / 0.55) : 0);
      layer(this.now, this.t < 1 ? ease(this.t / 0.55) : 1);
    }

    photo(p) {
      const t = this.time, w = p.w, [hx, hy, hrx, hry] = p.head, act = this.act;
      const asleep = act === 'sleep', sway = asleep ? 0.15 : 1;
      const breath = Math.sin(t * (asleep ? 1.9 : 2.4)) * (asleep ? 0.016 : 0.009);
      const beg = act === 'demand' || act === 'beg' ? 1 : act === 'yawn' ? 0.5 : 0;
      const call = beg * Math.max(0, Math.sin(t * 5.5)); // 訴えるように伸び上がる
      const tilt = (wave(t, 0.7, 1.13) * 0.05 + this.look[0] * 0.05 + beg * Math.sin(t * 2.7) * 0.06) * sway;
      const lx = this.look[0] * 0.035 * sway, ly = (this.look[1] * 0.02 - call * 0.02) * sway;
      const wag = p.wag || [], kick = act === 'play' ? 2.6 : act === 'grumpy' ? 1.8 : asleep ? 0.25 : 1;
      const bell = (x, y, cx, cy, rx, ry) => ease(1.25 - Math.hypot((x - cx) / rx, (y - cy) / ry));
      const c = Math.cos(tilt), sn = Math.sin(tilt), nx = p.neck[0] * w, ny = p.neck[1];
      this.mesh(p.img, N, N, (u, v) => {
        let x = u * w, y = v;
        const X = x, Y = y, still = p.bed ? ease((0.27 - v) / 0.05) : 1; // 写真のスツールは動かさない
        if (!still) return [x - w / 2, y - 1];
        // 呼吸: 胸を中心にふくらむ
        const b = bell(X, Y, p.chest[0] * w, p.chest[1], w * (p.bed ? 0.3 : 0.55), p.bed ? 0.16 : 0.5) * (p.bed ? 1.4 : 1);
        x += (X - p.chest[0] * w) * breath * b; y += (Y - p.chest[1]) * breath * b * 0.7 - breath * 0.35 * b;
        // 足先・しっぽ
        wag.forEach(([ax, ay, r], i) => {
          const g = bell(X, Y, ax * w, ay, r * 1.15, r * 1.15);
          x += g * 0.028 * kick * Math.sin(t * (1.6 + i * 0.35) * (act === 'play' ? 3 : 1) + i * 2.1);
          y += g * 0.014 * kick * Math.sin(t * (1.3 + i * 0.3) * (act === 'play' ? 3 : 1) + i);
        });
        // 頭: 首を軸に傾け、顔の中心ほど大きくずらして向きを変える
        const d = Math.hypot((X - hx * w) / (hrx * w), (Y - hy) / hry), g = ease(1.55 - d);
        if (g > 0) {
          const dx = x - nx, dy = y - ny;
          x += (dx * c - dy * sn - dx) * g; y += (dx * sn + dy * c - dy) * g;
          const near = Math.max(0, 1 - d * d);
          x += lx * (g * 0.6 + near * 0.7); y += ly * (g * 0.6 + near * 0.7);
        }
        p.ears.forEach(([ex, ey], i) => {
          if (i !== this.earSide || !this.ear) return;
          const e = bell(X, Y, ex * w, ey, 0.085, 0.085) * Math.sin(this.ear * Math.PI * 3) * this.ear;
          x += e * 0.018 * (i ? 1 : -1); y += e * 0.02;
        });
        y -= call * 0.025 * (1 - Y);
        return [mix(X, x, still) - w / 2, mix(Y, y, still) - 1];
      }, { lid: this.lid });
    }

    walk() {
      const R = this.spec.rig, t = this.time, cy = this.cycle, m = this.moving, G = this.gallop, id = this.id;
      const TAU = Math.PI * 2;
      // 着地の順番。歩き: 左後→左前→右後→右前、走り: 後ろ2本→前2本
      const legs = [
        { near: true, hind: true, ph: mix(0, 0, G) }, { near: true, hind: false, ph: mix(0.75, 0.62, G) },
        { near: false, hind: true, ph: mix(0.5, 0.05, G) }, { near: false, hind: false, ph: mix(0.25, 0.74, G) },
      ];
      const bob = -Math.cos(cy * TAU * 2) * 7 * R.gait.bob * m * (1 - G);
      const run = loop(SPINE, cy).map((v, i) => (i < 3 ? v * G * m : 1 + (v - 1) * G * m)), stretch = run[3];
      const breath = Math.sin(t * 2.4);
      const crouch = this.crouch * 60 + this.nod * 34;
      const wiggle = this.crouch * (1 - m) * Math.sin(t * 13) * 9;
      const rear = this.rear, fy = -150 * rear + bob + run[0] + crouch + Math.sin(cy * TAU * 2 + 0.9) * 5 * R.gait.sway * m * (1 - G); // 肩の上下
      const hy = bob + run[1] + this.crouch * 14 + Math.sin(cy * TAU * 2 - 0.9) * 5 * R.gait.sway * m * (1 - G); // 腰の上下
      const arch = run[2]; // 走るときの背中の曲げ伸ばし
      const top = -R.belly - R.bottom; // 胴の画像の上端

      const leg = L => {
        const ph = ((cy + 1 - L.ph) % 1 + 1) % 1, D = this.duty;
        const S = STEP[L.hind ? 'hind' : 'fore'], g = R.gait, air = ph >= D;
        const k = air ? (ph - D) / (1 - D) : ph / D;
        let fx, lift = 0, ax, ay;
        if (air) [fx, lift, ax, ay] = sample(S.swing, k); else { fx = mix(-1, 1, k); [ax, ay] = sample(S.stance, k); }
        lift = Math.max(0, lift) * g.lift;
        ax = mix(-46, ax, m); ay = mix(50, ay, m);
        const rest = L.near ? 0 : -34;
        const rx = (L.hind ? R.hindX : R.frontX) * stretch + rest * 0.6 + wiggle * (L.hind ? 1 : 0.2), ry = (L.hind ? hy : fy) - R.belly - (L.hind ? 150 : 120);
        let X = rx + rest * 0.4 + fx * this.amp * m + (L.hind ? 22 : -6), Y = -lift * mix(170, 260, G) * m;
        let curl = lift * m;
        // ねこパンチ
        const hit = !L.hind && L.near ? this.reach * Math.max(0, Math.sin(t * 9)) : 0;
        if (rear > 0.02 && !L.hind) { // 爪とぎ: 立ち上がって、両前足を交互に引きおろす
          const pull = ((t * 2.6 + (L.near ? 0 : 0.5)) % 1), up = pull < 0.75 ? 1 - pull / 0.75 : (pull - 0.75) / 0.25;
          X -= rear * 175; Y -= rear * (330 + up * 130); ax = mix(ax, -14, rear); ay = mix(ay, -46, rear);
        }
        if (hit) { X -= hit * 150; Y -= hit * 190; curl = Math.max(curl, hit * 0.4); }
        const w = id === 'mocha' ? 1.08 : 1, hw = 52 * w;
        const toe = [X - 36, Y - hw * 0.62, hw * 0.98];
        const wrist = [toe[0] - ax, toe[1] - ay, hw * 0.86];
        const len = ry - wrist[1];
        let pts;
        if (L.hind) pts = [[rx + 6, ry - 95, 135 * w], [rx - 4 - curl * 34, ry + 40, 120 * w], [mix(rx, wrist[0], 0.72) + 26 + curl * 26, mix(ry, wrist[1], 0.66), 66 * w], wrist, toe];
        else pts = [[rx, ry - 85, 92 * w], [rx + 10 + curl * 24, ry - len * 0.38, 74 * w], [mix(rx, wrist[0], 0.7) + 4 - curl * 12, ry - len * 0.72, 58 * w], wrist, toe];
        this.strip(`${id}-rig-${L.hind ? 'hind' : 'leg'}`, pts, { light: L.near ? 1 : 0.7 });
      };
      legs.filter(L => !L.near).forEach(leg);

      // しっぽ: 付け根から先へ波が伝わる
      const pts = []; let a = mix(-0.5, 0.05, G * m) + (this.act === 'play' ? 0.1 : 0), tx = 395 * stretch + wiggle, ty = top + 150 + hy, seg = R.tail / 6;
      for (let i = 0; i <= 6; i++) {
        pts.push([tx, ty, mix(50, 32, i / 6)]);
        a -= mix(0.2, 0.05, G * m) - i * 0.045 + Math.sin(t * (m > 0.3 ? 4.2 : 2.3) - i * 0.75) * 0.13 * (0.4 + i * 0.2);
        tx += Math.cos(a) * seg; ty += Math.sin(a) * seg;
      }
      this.strip(`${id}-rig-tail`, pts, { light: 0.95 });

      // 胴
      const T = this.texture(`${id}-rig-torso`), tw = T ? T.w : 900, th = T ? T.h : 520;
      this.mesh(`${id}-rig-torso`, 18, 10, (u, v) => {
        const bend = Math.sin(u * Math.PI), under = ease((v - 0.45) / 0.5);
        return [(u - 0.5) * tw * stretch + wiggle * u,
          top + v * th + mix(fy, hy, ease(u)) - arch * bend * (1 - v * 0.4) + under * bend * (this.jig + breath * 4) - (1 - v) * bend * breath * 2];
      });
      legs.filter(L => L.near).forEach(leg);

      // 頭: 体の上下を打ち消して、なるべく同じ高さに保つ
      const Hd = this.texture(`${id}-rig-head`); if (!Hd) return;
      const nod = this.nod, chew = this.act === 'eat' ? nod * (Math.sin(t * 9) * 13 + Math.max(0, Math.sin(t * 1.7)) * 10) : nod * Math.sin(t * 16) * 5;
      const cx = R.headAt[0] - (stretch - 1) * 420 - nod * 70 - G * m * 25 + wiggle * 0.2, cyy = R.headAt[1] + fy * 0.55 + nod * 292 + chew - rear * 40 + crouch * 0.5 + Math.sin(cy * TAU * 2 + 1.6) * 4 * m;
      const tilt = wave(t, 0.8, 1.3) * 0.035 + this.look[0] * 0.05 - nod * 0.22 + this.look[1] * -0.05 + G * m * 0.05, c = Math.cos(tilt), sn = Math.sin(tilt);
      const sc = R.head, lk = this.look[1] * 14 + nod * 26, yaw = this.look[0] * 0.22;
      const headAt = (ox, oy) => (u, v) => {
        let x = (u - 0.5) * Hd.w, y = (v - 0.5) * Hd.h * (1 - 0.1 * nod); // 下を向くと縦に縮む
        // 視線に合わせて、顔の中心を少しずらす
        const px = x, py = y, r = 200, d = Math.min(1, Math.hypot(x / r, y / r)), g = 1 - d * d;
        x += yaw * r * 0.42 * g; y += lk * g;
        const e = this.ear ? Math.sin(this.ear * Math.PI * 3) * this.ear * ease(1 - Math.hypot(px - R.ear[0], py - R.ear[1]) / 110) : 0;
        x += e * 9; y += e * 10;
        return [cx + ox + (x * c - y * sn) * sc, cyy + oy + (x * sn + y * c) * sc];
      };
      const nh = id === 'mocha' ? 165 : 142, sx0 = -215 * stretch, sy0 = top + th * 0.42 + fy; // 首: 肩から頭の後ろへ
      this.strip(`${id}-rig-neck`, [[sx0, sy0, nh], [mix(sx0, cx, 0.55), mix(sy0, cyy, 0.5) + nod * -25, nh * 0.92], [cx + 25, cyy + 30, nh * 0.86]], {});
      // 体に落ちる影。すでに描かれた体の上にだけ重ねる
      const gl = this.gl;
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      for (const o of [10, 20, 30]) this.mesh(`${id}-rig-head`, 1, 1, headAt(o, o), { dark: true, alpha: 0.045 });
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.mesh(`${id}-rig-head`, 32, 32, headAt(0, 0), { lid: this.lid });
    }
  }
  const ext = (a, b) => a.map((v, i) => 2 * v - b[i]);
  function spline(p, i, t) {
    const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
  }
  root.CatView = CatView;
})(window);
