// 海と空。波の高さは sim.js と同じ式なので、見た目と浮き方が一致する。
import * as THREE from 'three';
import { WAVES } from './sim.js';

const f5 = (n) => n.toFixed(5);

const WAVE_GLSL = /* glsl */ `
vec3 wave(vec2 p, float t){
  vec3 r = vec3(0.);
  ${WAVES.map(
    (w) => `{ float f = dot(p, vec2(${f5(w.dx)}, ${f5(w.dz)})) * ${f5(w.k)} - ${f5(w.w)} * t; float c = cos(f) * ${f5(w.a * w.k)};
    r += vec3(sin(f) * ${f5(w.a)}, c * ${f5(w.dx)}, c * ${f5(w.dz)}); }`,
  ).join('\n  ')}
  return r;
}`;

const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uHorizon, uSunDir, uSunCol, uCloudLit, uCloudShade;
uniform float uStars;
uniform sampler2D uCloud;
vec3 skyBase(vec3 d){
  float y = clamp(d.y, 0., 1.);
  vec3 c = mix(uHorizon, uZenith, pow(y, .52));
  float s = max(dot(d, uSunDir), 0.);
  c += uSunCol * (pow(s, 900.) * 3. + pow(s, 40.) * .10 + pow(s, 7.) * .07);
  return c;
}
vec2 cloudUv(vec3 d){ return vec2(atan(d.x, -d.z) * .6366198 + .5, clamp(d.y / .36, 0., 1.)); }
vec3 withCloud(vec3 c, vec3 d, float bias){
  vec4 k = texture2D(uCloud, cloudUv(d), bias);
  vec3 cc = mix(uCloudShade, uCloudLit, smoothstep(.18, .92, k.r));
  cc = mix(uHorizon, cc, smoothstep(.0, .16, d.y) * .75 + .25);
  return mix(c, cc, k.a * smoothstep(.0, .03, d.y));
}`;

function tileNoise(size, period, seed) {
  const v = new Float32Array(period * period);
  let a = seed * 7919 + 13;
  for (let i = 0; i < v.length; i++) {
    a = (a * 16807) % 2147483647;
    v[i] = a / 2147483647;
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period;
      const fy = (y / size) * period;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      let tx = fx - ix;
      let ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const p = (i, j) => v[((iy + j) % period) * period + ((ix + i) % period)];
      out[y * size + x] = (p(0, 0) * (1 - tx) + p(1, 0) * tx) * (1 - ty) + (p(0, 1) * (1 - tx) + p(1, 1) * tx) * ty;
    }
  }
  return out;
}

// RG = 細かい波の傾き / B = 泡の網目 / A = むら
function detailTexture() {
  const S = 256;
  const h = new Float32Array(S * S);
  [[8, 1], [16, 0.55], [32, 0.3], [64, 0.14]].forEach(([p, a], i) => {
    const n = tileNoise(S, p, i + 3);
    for (let k = 0; k < h.length; k++) h[k] += n[k] * a;
  });
  const C = 9;
  const pts = [];
  let r = 4242;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < C * C; i++) pts.push([rnd(), rnd()]);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const gx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
      const gy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      const wob = (h[i] - 1) * 0.35;
      const cx = (x / S) * C + wob;
      const cy = (y / S) * C - wob;
      let d1 = 9;
      let d2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let k = -1; k <= 1; k++) {
          const ix = Math.floor(cx) + k;
          const iy = Math.floor(cy) + j;
          const p = pts[((iy + C * 2) % C) * C + ((ix + C * 2) % C)];
          const d = Math.hypot(ix + p[0] - cx, iy + p[1] - cy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      data[i * 4] = Math.max(0, Math.min(255, 128 + gx * 620));
      data[i * 4 + 1] = Math.max(0, Math.min(255, 128 + gy * 620));
      data[i * 4 + 2] = Math.max(0, 255 * (1 - Math.min(1, (d2 - d1) * 1.7)));
      data[i * 4 + 3] = Math.max(0, Math.min(255, h[i] * 128));
    }
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// 夏の入道雲。R = 日なた/日かげ、A = 濃さ
function cloudTexture() {
  const W = 2048;
  const H = 576;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  let r = 90210;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const dot = (x, y, rad, lit) => {
    for (const ox of [-W, 0, W]) {
      const cx = x + ox;
      if (cx + rad < 0 || cx - rad > W) continue;
      const gr = g.createRadialGradient(cx - rad * 0.16, y - rad * 0.2, 0, cx, y, rad);
      const v = Math.round(255 * Math.min(1, lit));
      const e = Math.round(255 * Math.min(1, lit * 0.8));
      gr.addColorStop(0, `rgba(${v},0,0,1)`);
      gr.addColorStop(0.5, `rgba(${v},0,0,.96)`);
      gr.addColorStop(0.8, `rgba(${e},0,0,.55)`);
      gr.addColorStop(1, `rgba(${e},0,0,0)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, y, rad, 0, 7);
      g.fill();
    }
  };
  // [中心x, 幅, 高さ, もこもこの数]
  const clouds = [
    [1120, 620, 330, 900],
    [560, 420, 170, 420],
    [1720, 460, 230, 520],
    [170, 380, 130, 300],
    [830, 240, 80, 160],
    [1440, 260, 90, 170],
  ];
  for (const [cx, w, h, n] of clouds) {
    const lumps = Array.from({ length: 6 }, () => [rnd() * 2 - 1, 0.45 + rnd() * 0.55]);
    const top = (u) => {
      let t = 0.2 * (1 - Math.pow(Math.abs(u), 3));
      for (const [lu, lh] of lumps) t = Math.max(t, lh * Math.exp(-Math.pow((u - lu * 0.6) / 0.2, 2)) * (1 - Math.abs(lu) * 0.45));
      return t * h;
    };
    const puffs = [];
    for (let i = 0; i < n; i++) {
      const u = (rnd() * 2 - 1) * (0.7 + rnd() * 0.3);
      const t = top(u);
      const y = Math.pow(rnd(), 0.55) * t;
      const rad = 9 + h * (0.055 + rnd() * 0.075) * (1.25 - 0.6 * (y / h));
      // 光は左上から。上のふくらみほど白く、下と右は青い影
      const side = 0.5 - 0.5 * u;
      const lit = 0.34 + 0.5 * Math.pow(y / (t + 1), 1.2) + 0.12 * side + 0.12 * (y / h) + (rnd() - 0.5) * 0.16;
      puffs.push([cx + (u * w) / 2, H - 20 - y, rad, lit]);
    }
    puffs.sort((p, q) => p[1] - q[1] + (rnd() - 0.5) * 40);
    for (const p of puffs) dot(...p);
  }
  // うすい筋雲
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W;
    const y = 30 + rnd() * 150;
    const w = 90 + rnd() * 220;
    for (const ox of [-W, 0, W]) {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(235,0,0,.34)');
      gr.addColorStop(1, 'rgba(235,0,0,0)');
      g.save();
      g.globalCompositeOperation = 'destination-over';
      g.translate(x + ox, y);
      g.rotate(-0.06);
      g.scale(w, 5 + rnd() * 6);
      g.fillStyle = gr;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.premultiplyAlpha = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

const c = (h) => new THREE.Color(h);
const PAL = {
  day: { zenith: c('#1673cf'), horizon: c('#bfe9f7'), sunCol: c('#fff0cf'), cloudLit: c('#ffffff'), cloudShade: c('#9fc3e4'), deep: c('#04618f'), shallow: c('#19b5bd'), sky: c('#d8efff'), ground: c('#3f8fa6'), sun: 2.7, hemi: 1.75, stars: 0, dir: [-0.62, 0.62, -0.42] },
  dusk: { zenith: c('#40509f'), horizon: c('#ffb978'), sunCol: c('#ff9d55'), cloudLit: c('#ffd2a0'), cloudShade: c('#a5658f'), deep: c('#17426f'), shallow: c('#5a83a8'), sky: c('#ffd4b8'), ground: c('#6a6596'), sun: 2.3, hemi: 1.5, stars: 0.1, dir: [-0.3, 0.2, -0.93] },
  night: { zenith: c('#07143a'), horizon: c('#35619a'), sunCol: c('#b9d3ff'), cloudLit: c('#7f9fd0'), cloudShade: c('#22386a'), deep: c('#06264c'), shallow: c('#13707f'), sky: c('#7d9fe0'), ground: c('#1c3866'), sun: 1.5, hemi: 1.35, stars: 1, dir: [0.42, 0.52, -0.74] },
};
const KEYS = [[0, 'day'], [110, 'day'], [180, 'dusk'], [250, 'dusk'], [320, 'night'], [430, 'night'], [500, 'dusk'], [560, 'day'], [720, 'day']];
const LOOP = 720;

export class Sea {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.sunDir = new THREE.Vector3(...PAL.day.dir).normalize();
    this.sun = new THREE.DirectionalLight(0xffffff, 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -6;
    sc.right = sc.top = 6;
    sc.near = 1;
    sc.far = 40;
    this.sun.shadow.radius = 3;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x3f8fa6, 1.7);
    // 正面（カメラ側）からの弱い光。逆光でも顔が見えるように
    this.fill = new THREE.DirectionalLight(0xffffff, 1.2);
    scene.add(this.sun, this.sun.target, this.hemi, this.fill, this.fill.target);

    const cloud = cloudTexture();
    this.sky = {
      uZenith: { value: c('#000') }, uHorizon: { value: c('#000') }, uSunDir: { value: this.sunDir }, uSunCol: { value: c('#fff') },
      uCloudLit: { value: c('#fff') }, uCloudShade: { value: c('#fff') }, uStars: { value: 0 }, uCloud: { value: cloud },
    };

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { ...this.sky, uT: { value: 0 } },
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */ `
          varying vec3 vD; uniform float uT; ${SKY_GLSL}
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main(){
            vec3 d = normalize(vD);
            vec3 col = skyBase(vec3(d.x, max(d.y, 0.), d.z));
            if (uStars > .01) {
              vec2 q = vec2(atan(d.x, -d.z) * 26., d.y * 34.);
              vec2 id = floor(q); float h = hash(id);
              vec2 o = fract(q) - .5 - (vec2(hash(id + 3.), hash(id + 7.)) - .5) * .7;
              float tw = .6 + .4 * sin(uT * (1. + h * 3.) + h * 40.);
              col += vec3(.9, .95, 1.) * smoothstep(.09, .0, length(o)) * step(.72, h) * tw * uStars * smoothstep(.05, .3, d.y);
            }
            float disc = smoothstep(.99925, .9995, dot(d, uSunDir));
            col = mix(col, uSunCol * 1.5 + .25, disc);
            col = withCloud(col, d, 0.);
            gl_FragColor = vec4(col, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.buildSim();
    this.buildWater(scene);
    this.setDay(0);
  }

  // さざ波と泡の計算。ボート・オール・サメが動いた所から本当に波が広がる
  buildSim() {
    const N = (this.simN = 256);
    this.simSize = 30;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = [new THREE.WebGLRenderTarget(N, N, opt), new THREE.WebGLRenderTarget(N, N, opt)];
    this.simCenter = new THREE.Vector2(0, 0);
    this.drops = [];
    this.simAcc = 0;
    const MAX = (this.maxDrops = 14);
    this.simMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uPx: { value: 1 / N },
        uDrop: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uDf: { value: new Float32Array(MAX) }, uN: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uPrev; uniform vec2 uShift; uniform float uPx;
        uniform vec4 uDrop[${MAX}]; uniform float uDf[${MAX}]; uniform int uN;
        void main(){
          vec2 uv = vUv + uShift;
          vec4 s = texture2D(uPrev, uv);
          vec4 l = texture2D(uPrev, uv - vec2(uPx, 0.)), r = texture2D(uPrev, uv + vec2(uPx, 0.));
          vec4 b = texture2D(uPrev, uv - vec2(0., uPx)), t = texture2D(uPrev, uv + vec2(0., uPx));
          float lap = l.r + r.r + b.r + t.r - 4. * s.r;
          float h = s.r + (s.r - s.g) * .985 + lap * .085;
          h *= .992;
          float foam = mix(s.b, (l.b + r.b + b.b + t.b) * .25, .10) * .9905 - .0006;
          for (int i = 0; i < ${MAX}; i++) {
            if (i >= uN) break;
            vec2 d = vUv - uDrop[i].xy;
            float g = exp(-dot(d, d) / (uDrop[i].z * uDrop[i].z));
            h += g * uDrop[i].w; foam += g * uDf[i];
          }
          vec2 e = smoothstep(vec2(0.), vec2(.05), vUv) * smoothstep(vec2(0.), vec2(.05), 1. - vUv);
          float k = e.x * e.y;
          gl_FragColor = vec4(clamp(h, -1., 1.) * k, clamp(s.r, -1., 1.) * k, clamp(foam, 0., 1.4) * k, 1.);
        }`,
    });
    this.simScene = new THREE.Scene();
    this.simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMat));
    this.simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  // 水面をゆらす。w = 強さ、foam = 泡の量
  poke(x, z, r, w, foam = 0) {
    if (this.drops.length < 60) this.drops.push([x, z, r, w, foam]);
  }

  stepSim(dt, cx, cz) {
    this.simAcc = Math.min(this.simAcc + dt, 0.05);
    const px = this.simSize / this.simN;
    while (this.simAcc >= 1 / 60) {
      this.simAcc -= 1 / 60;
      const u = this.simMat.uniforms;
      // 計算の範囲をボートについて行かせる（1マス単位でずらす）
      const nx = Math.round(cx / px) * px;
      const nz = Math.round(cz / px) * px;
      u.uShift.value.set((nx - this.simCenter.x) / this.simSize, (nz - this.simCenter.y) / this.simSize);
      this.simCenter.set(nx, nz);
      const list = this.drops.splice(0, this.maxDrops);
      u.uN.value = list.length;
      list.forEach(([x, z, r, w, f], i) => {
        u.uDrop.value[i].set((x - nx) / this.simSize + 0.5, (z - nz) / this.simSize + 0.5, r / this.simSize, w);
        u.uDf.value[i] = f;
      });
      u.uPrev.value = this.rt[0].texture;
      const old = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.rt[1]);
      this.renderer.render(this.simScene, this.simCam);
      this.renderer.setRenderTarget(old);
      this.rt.reverse();
    }
    const w = this.water.material.uniforms;
    w.uSim.value = this.rt[0].texture;
    w.uSimRect.value.set(this.simCenter.x, this.simCenter.y, this.simSize, 1 / this.simN);
  }

  clearSim() {
    this.drops.length = 0;
    for (const t of this.rt) {
      this.renderer.setRenderTarget(t);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
    }
    this.renderer.setRenderTarget(null);
  }

  buildWater(scene) {
    // 手前ほど細かい網目
    const N = 170;
    const pos = [];
    const idx = [];
    const g1 = (i) => {
      const s = (i / N) * 2 - 1;
      return Math.sign(s) * (Math.abs(s) * 14 + Math.pow(Math.abs(s), 5) * 386);
    };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(g1(i), 0, g1(j));
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);

    const uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...this.sky,
      uT: { value: 0 }, uSea: { value: 1 }, uOrigin: { value: new THREE.Vector2() },
      uTex: { value: detailTexture() }, uSim: { value: null }, uSimRect: { value: new THREE.Vector4(0, 0, 30, 1 / 256) },
      uDeep: { value: c('#000') }, uShallow: { value: c('#000') }, uAmb: { value: 1 },
      uShark: { value: new THREE.Vector4(0, 0, 1, 0) }, uSharkA: { value: 0 }, uSharkT: { value: 0 }, uSharkS: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      lights: true,
      uniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <shadowmap_pars_vertex>
        uniform float uT, uSea; uniform vec2 uOrigin; uniform sampler2D uSim; uniform vec4 uSimRect;
        varying vec3 vW; varying float vFade;
        ${WAVE_GLSL}
        void main(){
          vec3 p = position; p.xz += uOrigin;
          float d = length(p.xz - uOrigin);
          vFade = uSea * (1. - smoothstep(50., 170., d) * .85);
          p.y = wave(p.xz, uT).x * vFade;
          vec2 suv = (p.xz - uSimRect.xy) / uSimRect.z + .5;
          if (suv.x > 0. && suv.x < 1. && suv.y > 0. && suv.y < 1.) p.y += texture2D(uSim, suv).r * .55;
          vW = p;
          vec4 worldPosition = vec4(p, 1.);
          vec4 mvPosition = viewMatrix * worldPosition;
          vec3 transformedNormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);
          #include <shadowmap_vertex>
          gl_Position = projectionMatrix * mvPosition;
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <packing>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        varying vec3 vW; varying float vFade;
        uniform float uT, uAmb, uSharkA, uSharkT, uSharkS; uniform sampler2D uTex, uSim; uniform vec4 uSimRect, uShark; uniform vec3 uDeep, uShallow;
        ${SKY_GLSL}
        ${WAVE_GLSL}
        // 水の下のサメの影
        float sharkShape(vec2 p){
          vec2 q = p - uShark.xy;
          q = vec2(q.x * uShark.z - q.y * uShark.w, q.x * uShark.w + q.y * uShark.z) / uSharkS;
          float bt = smoothstep(-1.2, 2.3, q.y);
          q.x -= sin(uSharkT - q.y * 1.5) * .34 * bt * bt;
          float t = clamp((q.y + 2.1) / 4.1, 0., 1.);
          float w = .68 * pow(sin(3.1416 * pow(t, .62)), .8);
          float body = smoothstep(.16, -.12, abs(q.x) - w) * step(-2.15, q.y) * step(q.y, 2.0);
          vec2 f = vec2(abs(q.x), q.y);
          float fins = smoothstep(.12, -.05, abs(f.y - (-.35 + f.x * .55)) - .30 * (1.55 - f.x)) * smoothstep(1.62, 1.4, f.x);
          float tail = smoothstep(.10, -.05, abs(f.y - (1.85 + f.x * .7)) - .22) * smoothstep(.75, .6, f.x);
          return clamp(max(body, max(fins, tail)), 0., 1.);
        }
        void main(){
          vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
          vec3 w = wave(vW.xz, uT) * vFade;
          float near = 1. / (1. + dist * dist * .0016);
          vec2 d1 = texture2D(uTex, vW.xz * .085 + uT * vec2(.012, .022)).rg * 2. - 1.;
          vec2 d2 = texture2D(uTex, vW.zx * .21 - uT * vec2(.026, .010)).rg * 2. - 1.;
          vec2 g = w.yz * (1. / (1. + dist * .012)) + (d1 * .20 + d2 * .15) * near;
          vec2 suv = (vW.xz - uSimRect.xy) / uSimRect.z + .5; float e = uSimRect.w; vec4 s = vec4(0.);
          if (suv.x > 0. && suv.x < 1. && suv.y > 0. && suv.y < 1.) {
            s = texture2D(uSim, suv);
            vec2 r = vec2(texture2D(uSim, suv + vec2(e, 0.)).r - texture2D(uSim, suv - vec2(e, 0.)).r,
                          texture2D(uSim, suv + vec2(0., e)).r - texture2D(uSim, suv - vec2(0., e)).r);
            g += clamp(r * 3.2, -.9, .9);
          }
          vec3 N = normalize(vec3(-g.x, 1., -g.y));
          float nv = clamp(dot(N, V), 0., 1.);
          float F = .025 + .8 * pow(1. - nv, 4.6);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + .02; R = normalize(R);
          vec3 sky = withCloud(skyBase(R), R, 3.2);

          float shadow = mix(1., getShadowMask(), .75);
          float crest = clamp(w.x * 1.9 + .42 + s.r * 1.6, 0., 1.);
          float back = pow(clamp(dot(-V.xz, normalize(uSunDir.xz)) * .5 + .5, 0., 1.), 2.);
          vec3 body = mix(uDeep, uShallow, smoothstep(.25, 1., crest) * (.38 + .34 * back) + clamp(-g.y * .35, 0., .2));
          body *= uAmb * (.62 + .5 * clamp(dot(N, uSunDir), 0., 1.) * shadow);
          float sh = uSharkA > .01 ? sharkShape(vW.xz + g * .35) * uSharkA : 0.;
          body = mix(body, uDeep * .22, sh * .82);
          vec3 col = mix(body, sky, F * (1. - sh * .35) * mix(.62, 1., shadow));

          vec3 Hv = normalize(V + uSunDir);
          float nh = max(dot(N, Hv), 0.);
          col += uSunCol * (pow(nh, 420.) * 2.6 + pow(nh, 60.) * .16) * shadow;

          float web = texture2D(uTex, vW.xz * .34 + g * .03).b;
          float web2 = texture2D(uTex, vW.zx * .83 - g * .02).b;
          float pat = web * .62 + web2 * .38;
          float cap = smoothstep(.24, .42, w.x) * smoothstep(.52, .85, texture2D(uTex, vW.xz * .05 + uT * .01).a) * .42 * near;
          float fo = clamp(s.b + cap, 0., 1.25);
          float foam = smoothstep(1. - fo, 1.28 - fo, pat) * smoothstep(.02, .14, fo);
          vec3 fc = mix(uHorizon, vec3(1.), .72) * uAmb * mix(.62, 1.02, shadow);
          col = mix(col, fc, clamp(foam, 0., 1.) * .93);

          float fog = 1. - exp(-dist * dist * .000028);
          col = mix(col, skyBase(normalize(vec3(-V.x, .0, -V.z))), fog);
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.receiveShadow = true;
    this.water.frustumCulled = false;
    this.water.renderOrder = 5;
    scene.add(this.water);
  }

  // きょりに合わせて 昼 → 夕方 → 夜 → 朝
  setDay(dist) {
    const d = dist % LOOP;
    let i = 0;
    while (i < KEYS.length - 2 && d >= KEYS[i + 1][0]) i++;
    const [d0, a] = KEYS[i];
    const [d1, b] = KEYS[i + 1];
    let k = THREE.MathUtils.clamp((d - d0) / (d1 - d0), 0, 1);
    k = k * k * (3 - 2 * k);
    const A = PAL[a];
    const B = PAL[b];
    const mix = (out, key) => out.copy(A[key]).lerp(B[key], k);
    const num = (key) => A[key] + (B[key] - A[key]) * k;
    const s = this.sky;
    mix(s.uZenith.value, 'zenith');
    mix(s.uHorizon.value, 'horizon');
    mix(s.uSunCol.value, 'sunCol');
    mix(s.uCloudLit.value, 'cloudLit');
    mix(s.uCloudShade.value, 'cloudShade');
    s.uStars.value = num('stars');
    this.sunDir.set(...A.dir).lerp(new THREE.Vector3(...B.dir), k).normalize();
    const w = this.water.material.uniforms;
    mix(w.uDeep.value, 'deep');
    mix(w.uShallow.value, 'shallow');
    mix(this.sun.color, 'sunCol');
    this.sun.intensity = num('sun');
    mix(this.hemi.color, 'sky');
    mix(this.hemi.groundColor, 'ground');
    this.hemi.intensity = num('hemi');
    this.fill.intensity = 1.25 - s.uStars.value * 0.35;
    w.uAmb.value = 1 - s.uStars.value * 0.25;
    this.horizon = s.uHorizon.value;
  }

  update(t, sea, focus, cam) {
    const w = this.water.material.uniforms;
    w.uT.value = t;
    w.uSea.value = sea;
    w.uOrigin.value.set(focus.x, focus.z);
    this.dome.position.copy(cam.position);
    this.dome.material.uniforms.uT.value = t;
    this.sun.target.position.set(focus.x, 0, focus.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 18);
    this.fill.target.position.copy(this.sun.target.position);
    this.fill.position.set(focus.x + 3, 6, focus.z + 10);
  }
}
