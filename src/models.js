// ボート・こども・サメ・魚・岩・旗。すべてコードで形を作る（外部の3D素材は使わない）。
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { skin, loft, fin, tint, at, ball, merge, limb, between, col } from './geo.js';

export const BLUE = '#1f6fd1';
export const RED = '#e8452f';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...o });
const cast = (m, receive = true) => {
  m.castShadow = true;
  m.receiveShadow = receive;
  return m;
};
const ss = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- ボート
const Z0 = -1.6;
const Z1 = 1.3;
const hull = (z) => {
  const t = (z - Z0) / (Z1 - Z0);
  return {
    b: 0.7 * Math.pow(Math.sin((Math.min(t * 1.35, 1) * Math.PI) / 2), 0.8) * (1 - 0.15 * ss(0.6, 1, t)),
    s: 0.36 + 0.22 * Math.pow(1 - t, 2.4) + 0.03 * t * t,
    k: -0.2 + 0.44 * Math.pow(1 - t, 5),
  };
};

export function buildBoat(numberTex) {
  const g = new THREE.Group();
  const M = 48;
  const K = 34;
  const row = (z, inset, lift) => {
    const { b, s, k } = hull(z);
    const r = [];
    for (let j = 0; j <= M; j++) {
      const a = (j / M - 0.5) * Math.PI;
      const sn = Math.sin(a);
      const x = Math.sign(sn) * Math.pow(Math.abs(sn), 0.72) * Math.max(0.004, b - inset);
      const y = s - (s - k - lift) * Math.pow(Math.max(0, Math.cos(a)), 0.8);
      r.push(V(x, y, z));
    }
    return r;
  };
  const outer = [];
  const inner = [];
  for (let i = 0; i <= K; i++) {
    const z = Z0 + (Z1 - Z0) * Math.pow(i / K, 1.25);
    outer.push(row(z, 0, 0));
    inner.push(row(Math.min(z + 0.05, Z1 - 0.05), 0.05, 0.07));
  }
  const paint = col('#ff5a45');
  const white = col('#fffaf0');
  const wood = col('#c98a4b');
  const parts = [
    tint(skin(outer, false), (x, y, z) => (y > hull(z).s - 0.105 ? white : paint)),
    tint(skin(inner, false, true), col('#f3e4c6')),
  ];
  const fan = (r, flip) => {
    const c = r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / r.length);
    return skin([r, r.map(() => c.clone())], false, flip);
  };
  parts.push(tint(fan(outer[K], false), paint), tint(fan(inner[K], true), col('#f3e4c6')));
  const rim = [];
  for (let i = K; i >= 0; i--) rim.push(outer[i][0].clone());
  for (let i = 1; i <= K; i++) rim.push(outer[i][M].clone());
  parts.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 130, 0.036, 8), white));
  parts.push(tint(new THREE.TubeGeometry(new THREE.LineCurve3(outer[K][0], outer[K][M]), 2, 0.036, 8), white));
  for (const z of [-0.98, -0.2, 0.86]) {
    parts.push(tint(at(new THREE.BoxGeometry((hull(z).b - 0.04) * 2, 0.045, 0.27), { y: z === -0.2 ? 0.2 : 0.17, z }), wood));
  }
  for (const s of [-1, 1]) {
    parts.push(tint(at(new THREE.CylinderGeometry(0.022, 0.03, 0.12, 10), { x: s * 0.7, y: 0.43, z: 0.2 }), col('#8b98a3')));
    parts.push(tint(at(new THREE.TorusGeometry(0.045, 0.014, 8, 16), { x: s * 0.7, y: 0.5, z: 0.2, ry: Math.PI / 2 }), col('#8b98a3')));
  }
  g.add(cast(new THREE.Mesh(merge(parts), mat({ roughness: 0.45 }))));

  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: numberTex, transparent: true, roughness: 0.5 }));
  plate.position.set(0, 0.1, Z1 + 0.012);
  g.add(plate);

  // ボートの中に海が映りこまないようにする「見えないふた」
  const lid = [];
  const c = V(0, 0.36, 0);
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i];
    const b = rim[(i + 1) % rim.length];
    lid.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lid, 3));
  const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  lm.renderOrder = 4;
  g.add(lm);

  // オール。先の色はボタンの色と同じ（左=青、右=赤）
  const oars = [BLUE, RED].map((hex, i) => {
    const blade = tint(at(ball(1, 22, 12), { x: 1.68, sx: 0.31, sy: 0.115, sz: 0.022 }), col(hex));
    const shaft = tint(at(new THREE.CylinderGeometry(0.022, 0.028, 2.0, 10), { x: 0.47, rz: -Math.PI / 2 }), col('#e3b071'));
    const grip = tint(at(new THREE.CylinderGeometry(0.034, 0.034, 0.17, 10), { x: -0.47, rz: -Math.PI / 2 }), col(hex));
    const o = cast(new THREE.Mesh(merge([blade, shaft, grip]), mat({ roughness: 0.5 })));
    o.position.set(i ? 0.7 : -0.7, 0.5, 0.2);
    g.add(o);
    return o;
  });
  const X = V(1, 0, 0);
  const dir = V(0, 0, 0);
  g.userData.setOar = (i, sweep, dip) => {
    const s = i ? 1 : -1;
    dir.set(s * Math.cos(sweep) * Math.cos(dip), -Math.sin(dip), -Math.sin(sweep) * Math.cos(dip));
    oars[i].quaternion.setFromUnitVectors(X, dir);
  };
  g.userData.oarPoint = (i, d, out) => out.set(d, 0, 0).applyQuaternion(oars[i].quaternion).add(oars[i].position);
  g.userData.oars = oars;
  return g;
}

// ---------------------------------------------------------------- こども
export function buildCap() {
  const y = col('#ffd21f');
  const dome = new THREE.SphereGeometry(0.3, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.46);
  const brim = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const r = [];
    for (let j = 0; j <= 18; j++) {
      const a = (j / 18 - 0.5) * 2.1;
      const rad = 0.285 + t * 0.15 * Math.pow(Math.cos(a * 0.7), 0.8);
      r.push(V(Math.sin(a) * rad, 0.045 + t * 0.035 - Math.pow(Math.abs(Math.sin(a)), 2) * 0.03 * t, Math.cos(a) * rad));
    }
    brim.push(r);
  }
  return cast(
    new THREE.Mesh(
      merge([
        tint(dome, y),
        tint(skin(brim, false), y),
        tint(skin(brim, false, true), col('#e0ab10')),
        tint(at(new THREE.TorusGeometry(0.296, 0.012, 6, 36), { y: 0.045, rx: Math.PI / 2 }), col('#e8b414')),
        tint(at(ball(0.028, 10, 8), { y: 0.3 }), y),
      ]),
      mat({ roughness: 0.75 }),
    ),
  );
}

export function buildKid() {
  const g = new THREE.Group();
  g.position.set(0, 0, -0.2);
  const skinC = col('#f8c79c');
  const navy = col('#27407a');
  const shirt = col('#ffffff');
  const vest = col('#ff6b1c');
  const hairC = col('#3a2519');

  // 足（ふんばっている）
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = V(s * 0.1, 0.29, 0.02);
    const knee = V(s * 0.16, 0.42, 0.36);
    const foot = V(s * 0.15, 0.1, 0.62);
    for (const [a, b, r0, r1, cc] of [[hip, knee, 0.095, 0.078, navy], [knee, foot, 0.062, 0.05, skinC]]) {
      const m = new THREE.Mesh(limb(r0, r1, cc));
      between(m, a, b);
      m.updateMatrix();
      legs.push(m.geometry.applyMatrix4(m.matrix));
    }
    legs.push(tint(at(ball(0.08), { x: knee.x, y: knee.y, z: knee.z }), navy));
    legs.push(tint(at(ball(0.085), { x: foot.x, y: foot.y, z: foot.z + 0.03, sx: 0.85, sy: 0.8, sz: 1.35 }), col('#ffffff')));
  }
  g.add(cast(new THREE.Mesh(merge(legs), mat())));

  // 上半身はこぐ動きで前後にたおれる
  const top = new THREE.Group();
  top.position.set(0, 0.26, 0);
  g.add(top);
  const pts = (a) => a.map(([r, y]) => new THREE.Vector2(r, y));
  const vestC = (x, y) => (Math.abs(y - 0.3) < 0.026 ? col('#fff3c4') : vest);
  const body = [
    tint(new THREE.LatheGeometry(pts([[0.001, 0], [0.15, 0.01], [0.17, 0.1], [0.15, 0.4], [0.1, 0.5], [0.06, 0.54]]), 26), shirt),
    tint(new THREE.LatheGeometry(pts([[0.17, 0.07], [0.215, 0.09], [0.228, 0.16], [0.226, 0.26], [0.222, 0.29], [0.22, 0.31], [0.214, 0.36], [0.185, 0.45], [0.12, 0.5], [0.09, 0.49]]), 30), vestC),
    tint(at(new THREE.BoxGeometry(0.018, 0.36, 0.02), { y: 0.27, z: 0.216 }), col('#23314f')),
  ];
  for (const y of [0.17, 0.375]) body.push(tint(at(new THREE.BoxGeometry(0.09, 0.034, 0.03), { y, z: y > 0.3 ? 0.207 : 0.224 }), col('#23314f')));
  top.add(cast(new THREE.Mesh(merge(body), mat({ roughness: 0.7 }))));

  const head = new THREE.Group();
  head.position.set(0, 0.76, 0.01);
  top.add(head);
  const hp = [
    tint(at(ball(0.27, 32, 22), { sy: 0.95, sz: 0.96 }), skinC),
    tint(at(ball(0.012, 8, 6), { y: -0.03, z: 0.262, s: 1.7 }), col('#eda97b')),
  ];
  for (const s of [-1, 1]) {
    hp.push(tint(at(ball(0.055), { x: s * 0.265, y: -0.02, sx: 0.55 }), skinC));
    hp.push(tint(at(ball(0.05), { x: s * 0.15, y: -0.075, z: 0.205, sz: 0.3, ry: s * 0.62 }), col('#ff9e8d')));
    hp.push(tint(at(ball(0.09), { x: s * 0.215, y: 0.02, z: -0.02, sx: 0.55, sy: 1.1 }), hairC));
  }
  const hair = new THREE.SphereGeometry(0.284, 30, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hp.push(tint(at(hair, { z: -0.03, rx: -0.74 }), hairC));
  head.add(cast(new THREE.Mesh(merge(hp), mat({ roughness: 0.72 }))));

  const dark = new THREE.MeshStandardMaterial({ color: '#241812', roughness: 0.25 });
  const whiteM = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyes = [];
  const brows = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(ball(0.041, 16, 12), dark);
    e.position.set(s * 0.1, 0.0, 0.243);
    e.scale.set(0.82, 1.2, 0.5);
    const hi = new THREE.Mesh(ball(0.014, 8, 6), whiteM);
    hi.position.set(-0.013, 0.017, 0.036);
    e.add(hi);
    head.add(e);
    eyes.push(e);
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.055, 4, 8), dark);
    b.position.set(s * 0.1, 0.075, 0.245);
    head.add(b);
    brows.push(b);
  }
  const mouth = new THREE.Mesh(ball(0.05, 18, 12), new THREE.MeshStandardMaterial({ color: '#8f2430', roughness: 0.6 }));
  mouth.position.set(0, -0.11, 0.228);
  head.add(mouth);

  const cap = buildCap();
  cap.position.set(0, 0.055, -0.03);
  cap.rotation.x = -0.3;
  head.add(cap);

  // うで: 肩から手までを毎回ひじで曲げてオールの持ち手に合わせる
  const arms = [-1, 1].map((s) => {
    const up = cast(new THREE.Mesh(limb(0.066, 0.056, shirt), mat()));
    const lo = cast(new THREE.Mesh(limb(0.046, 0.038, skinC), mat()));
    const el = cast(new THREE.Mesh(tint(ball(0.054), shirt), mat()));
    const ha = cast(new THREE.Mesh(tint(ball(0.058), skinC), mat()));
    g.add(up, lo, el, ha);
    return { s, up, lo, el, ha };
  });

  const sh = V(0, 0, 0);
  const el = V(0, 0, 0);
  const mid = V(0, 0, 0);
  const n = V(0, 0, 0);
  const L = 0.31;
  // hands: ボート座標での持ち手の位置
  g.userData.pose = ({ hands, lean, twist, fear, t }) => {
    top.rotation.set(lean, twist, 0);
    head.rotation.set(-lean * 0.7 - 0.05 + fear * 0.05, -twist * 0.6 + Math.sin(t * 9) * 0.03 * fear, 0);
    g.updateMatrixWorld(true);
    arms.forEach((a, i) => {
      sh.set(a.s * 0.19, 0.42, 0).applyEuler(top.rotation).add(top.position);
      const h = hands[i].sub(g.position);
      mid.addVectors(sh, h).multiplyScalar(0.5);
      const half = sh.distanceTo(h) / 2;
      const out = Math.sqrt(Math.max(0.0005, L * L - half * half));
      n.set(a.s * 0.85, -0.65, -0.15).normalize();
      el.copy(mid).addScaledVector(n, out);
      between(a.up, sh, el);
      between(a.lo, el, h);
      a.el.position.copy(el);
      a.ha.position.copy(h);
    });
    // こわいと目が大きく、口があく
    const f = fear;
    const blink = f < 0.4 && Math.sin(t * 1.7) > 0.985 ? 0.1 : 1;
    eyes.forEach((e) => e.scale.set(0.82 + f * 0.3, (1.2 + f * 0.35) * blink, 0.5));
    brows.forEach((b, i) => {
      b.position.y = 0.072 + f * 0.024;
      b.rotation.z = Math.PI / 2 + (i ? -1 : 1) * (f * 0.55 - 0.1);
    });
    mouth.scale.set(0.95 - f * 0.12, 0.34 + f * 0.95 + Math.sin(t * 17) * 0.1 * f, 0.4);
    mouth.position.y = -0.105 - f * 0.018;
  };
  g.userData.cap = cap;
  return g;
}

// ---------------------------------------------------------------- サメ
export function buildShark() {
  const root = new THREE.Group();
  const uni = { uSwim: { value: 0 }, uBend: { value: 0.34 }, uFull: { value: 0 }, uTop: { value: col('#3d6f99') }, uBelly: { value: col('#f7fbfc') } };
  const m = mat({ roughness: 0.38 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec3 vP; uniform float uSwim, uBend, uFull;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position; vP = position; vKind = kind;
         float bt = smoothstep(-1.2, 2.3, position.z);
         transformed.xy *= 1. + uFull * .42 * exp(-pow(position.z - .05, 2.) * 2.2) * step(.5, kind);
         transformed.x += sin(uSwim - position.z * 1.5) * uBend * bt * bt;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; varying vec3 vP; uniform vec3 uTop, uBelly;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if (vKind > .5) {
           float line = -.02 + .05 * sin(vP.z * 5.2) * smoothstep(-1.6, -.6, vP.z) - .06 * smoothstep(-.6, 1.6, vP.z) + .02 * sin(vP.z * 13.);
           diffuseColor.rgb = mix(uBelly, uTop * (.86 + .22 * smoothstep(.0, .55, vP.y)), smoothstep(line - .012, line + .012, vP.y));
         }`,
      );
  };
  const topC = col('#3d6f99');
  const finC = (x, y) => topC.clone().multiplyScalar(0.92 - 0.12 * Math.min(1, Math.abs(y)));
  const pink = col('#d9566c');
  const throat = col('#6b1526');
  const toothC = col('#fffdf5');

  const bodyG = loft(
    [
      [-2.12, 0.1, 0, 0, 0], [-2.05, 0.1, 0.15, 0.12, 0.07], [-1.87, 0.09, 0.3, 0.25, 0.1], [-1.6, 0.06, 0.44, 0.39, 0.11],
      [-1.3, 0.03, 0.54, 0.49, 0.11], [-1.02, 0, 0.61, 0.56, 0.1], [-0.98, 0, 0.615, 0.565, 0.5], [-0.6, 0, 0.65, 0.61, 0.57],
      [0, 0, 0.62, 0.61, 0.54], [0.6, 0, 0.5, 0.51, 0.44], [1.1, 0, 0.34, 0.37, 0.3], [1.5, 0.02, 0.2, 0.22, 0.18],
      [1.8, 0.03, 0.11, 0.13, 0.11], [1.95, 0.03, 0, 0, 0],
    ],
    44,
    5,
  );
  const isMouth = (x, y, z, ny, nz) => z < -0.94 && y < -0.005 && (ny < -0.55 || nz < -0.5) && Math.abs(x) < 0.52;
  const bg = tint(bodyG, (x, y, z, nx, ny, nz) => (isMouth(x, y, z, ny, nz) ? (z > -1.06 ? throat : pink) : topC), 1);
  {
    const p = bg.attributes.position;
    const nn = bg.attributes.normal;
    const k = bg.attributes.kind;
    for (let i = 0; i < p.count; i++) if (isMouth(p.getX(i), p.getY(i), p.getZ(i), nn.getY(i), nn.getZ(i))) k.setX(i, 0);
  }
  const parts = [
    bg,
    tint(at(fin({ root: 1.05, tip: 0.16, span: 0.86, sweep: 0.62, thick: 0.17 }), { y: 0.5, z: -0.05 }), finC),
    tint(at(fin({ root: 0.62, tip: 0.1, span: 1.05, sweep: 0.8, thick: 0.12 }), { y: 0.02, z: 1.72 }), finC),
    tint(at(fin({ root: 0.56, tip: 0.1, span: 0.78, sweep: 0.55, thick: 0.12 }), { y: 0.04, z: 1.72, rz: Math.PI }), finC),
    tint(at(fin({ root: 0.26, tip: 0.05, span: 0.22, sweep: 0.2, thick: 0.05 }), { y: 0.33, z: 1.12 }), finC),
  ];
  for (const s of [-1, 1]) {
    parts.push(tint(at(fin({ root: 0.76, tip: 0.13, span: 1.15, sweep: 0.62, thick: 0.13 }), { x: s * 0.46, y: -0.25, z: -0.35, rz: -s * 1.88 }), finC));
    parts.push(tint(at(fin({ root: 0.3, tip: 0.06, span: 0.3, sweep: 0.22, thick: 0.06 }), { x: s * 0.2, y: -0.3, z: 0.85, rz: -s * 2.3 }), finC));
    for (let i = 0; i < 4; i++) {
      const z = -0.62 + i * 0.1;
      parts.push(tint(at(ball(1, 10, 8), { x: s * 0.632, y: -0.02, z, sx: 0.03, sy: 0.17 - i * 0.012, sz: 0.014, rz: s * 0.08, rx: 0.22 }), col('#1d3f5c')));
    }
  }
  // 上の歯
  const tooth = (s = 1) => new THREE.ConeGeometry(0.056 * s, 0.15 * s, 4);
  for (let i = 0; i < 15; i++) {
    const a = ((i / 14) * 2 - 1) * 1.42;
    parts.push(tint(at(tooth(1.15 - Math.abs(a) * 0.25), { x: 0.5 * Math.sin(a), y: -0.135, z: -1.1 - 0.88 * Math.cos(a), rx: Math.PI, ry: -a }), toothC));
  }
  const body = cast(new THREE.Mesh(merge(parts), m), false);
  body.frustumCulled = false;
  root.add(body);

  // 下あご
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.1, -0.86);
  root.add(jaw);
  const jawG = loft(
    [
      [-1.0, 0, 0, 0, 0], [-0.94, 0, 0.17, 0.03, 0.09], [-0.76, 0, 0.31, 0.04, 0.18], [-0.5, 0, 0.43, 0.04, 0.27],
      [-0.2, 0, 0.53, 0.04, 0.37], [0.06, 0, 0.58, 0.04, 0.44], [0.25, 0, 0.52, 0.03, 0.42], [0.42, 0, 0, 0, 0],
    ],
    36,
    4,
  );
  const jp = [
    tint(jawG, (x, y, z, nx, ny) => (ny > 0.35 && y > -0.01 ? pink : col('#f7fbfc'))),
    tint(at(ball(1, 20, 12), { y: 0.03, z: -0.38, sx: 0.24, sy: 0.075, sz: 0.42 }), col('#ff8a98')),
  ];
  for (let i = 0; i < 13; i++) {
    const a = ((i / 12) * 2 - 1) * 1.36;
    jp.push(tint(at(tooth(1.05 - Math.abs(a) * 0.22), { x: 0.44 * Math.sin(a), y: 0.09, z: -0.14 - 0.77 * Math.cos(a), ry: -a }), toothC));
  }
  jaw.add(cast(new THREE.Mesh(merge(jp), mat({ roughness: 0.4 })), false));

  // 目とまゆ
  const eyeW = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25 });
  const eyeB = new THREE.MeshStandardMaterial({ color: '#0d1720', roughness: 0.15 });
  const browM = new THREE.MeshStandardMaterial({ color: '#21425f', roughness: 0.6 });
  const pupils = [];
  const brows = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(s * 0.35, 0.31, -1.42);
    e.add(cast(new THREE.Mesh(ball(0.15, 22, 16), eyeW), false));
    const p = new THREE.Mesh(ball(0.088, 18, 12), eyeB);
    e.add(p);
    const hi = new THREE.Mesh(ball(0.024, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' }));
    hi.position.set(-0.02, 0.045, -0.075);
    p.add(hi);
    pupils.push([p, s]);
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.2, 5, 10), browM);
    b.position.set(s * 0.03, 0.155, -0.06);
    e.add(b);
    brows.push([b, s]);
    root.add(e);
  }

  root.userData = {
    uni,
    jaw,
    // open 0..1 / mood -1=おこる 0 1=にっこり
    face(open, mood, look = 0) {
      jaw.rotation.x = -open * 1.05;
      for (const [p, s] of pupils) p.position.set(s * 0.055 + look * 0.03, 0.015 + mood * 0.012, -0.088);
      for (const [b, s] of brows) {
        b.rotation.set(0, 0, Math.PI / 2 + s * (0.42 - 0.62 * Math.max(0, mood)));
        b.position.y = 0.15 + Math.max(0, mood) * 0.06;
      }
    },
  };
  root.userData.face(0, -1);
  return root;
}

// ---------------------------------------------------------------- 魚・岩・旗
export function fishGeometry() {
  const o = col('#ff8a1f');
  const w = col('#fff6e6');
  const body = tint(at(ball(1, 24, 16), { sx: 0.11, sy: 0.17, sz: 0.3 }), (x, y, z) => (Math.abs(z + 0.11) < 0.035 || Math.abs(z - 0.09) < 0.03 ? w : y < -0.09 ? w : o));
  const parts = [
    body,
    tint(at(fin({ root: 0.12, tip: 0.05, span: 0.2, sweep: 0.13, thick: 0.03, n: 6, seg: 10 }), { z: 0.27, rx: 0.5 }), o),
    tint(at(fin({ root: 0.12, tip: 0.05, span: 0.2, sweep: 0.13, thick: 0.03, n: 6, seg: 10 }), { z: 0.27, rx: -0.5, rz: Math.PI }), o),
    tint(at(fin({ root: 0.24, tip: 0.05, span: 0.13, sweep: 0.09, thick: 0.03, n: 6, seg: 10 }), { y: 0.13, z: -0.02 }), o),
  ];
  for (const s of [-1, 1]) {
    parts.push(tint(at(ball(0.04, 12, 10), { x: s * 0.075, y: 0.04, z: -0.2 }), w));
    parts.push(tint(at(ball(0.024, 10, 8), { x: s * 0.1, y: 0.042, z: -0.212 }), col('#101820')));
  }
  return merge(parts);
}

export function rockGeometries() {
  return [1, 2, 3, 4].map((seed) => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 5).deleteAttribute('uv').deleteAttribute('normal'));
    const p = g.attributes.position;
    const v = V(0, 0, 0);
    const n3 = (x, y, z, f) => Math.sin(x * f + seed * 5.1) * Math.sin(y * f * 1.13 + seed * 2.7) * Math.sin(z * f * 0.93 + seed * 8.3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      let d = 1 + n3(v.x, v.y, v.z, 2.1) * 0.34 + n3(v.z, v.x, v.y, 4.6) * 0.14 + n3(v.y, v.z, v.x, 10) * 0.045;
      // 平らに割れた面を入れて岩らしく
      for (let k = 0; k < 5; k++) {
        const a = seed * 1.7 + k * 2.4;
        const q = Math.cos(a) * 0.8 * v.x + (0.35 + 0.3 * Math.sin(a * 3)) * v.y + Math.sin(a) * 0.8 * v.z;
        if (q * d > 0.72) d = 0.72 / q + (d - 0.72 / q) * 0.25;
      }
      p.setXYZ(i, v.x * d, v.y * d * 1.05, v.z * d);
    }
    g.computeVertexNormals();
    const a = col('#7d7468');
    const b = col('#b9ab95');
    const wet = col('#3a4240');
    const moss = col('#5f7a4a');
    return tint(g, (x, y, z, nx, ny) => {
      const r = a.clone().lerp(b, ss(0.1, 0.95, ny + n3(x, y, z, 7) * 0.7));
      r.lerp(moss, ss(0.5, 0.95, ny) * ss(0.0, 0.5, n3(x, z, y, 3.3) + 0.12) * 0.7);
      return r.lerp(wet, 1 - ss(0.12, 0.34, y + n3(x, y, z, 6) * 0.12));
    });
  });
}

export function buildFlag(tex, hex) {
  const g = new THREE.Group();
  const red = col(hex);
  const w = col('#ffffff');
  const base = merge([
    tint(at(ball(0.34, 26, 18), { sy: 0.8 }), (x, y) => (Math.abs(y - 0.02) < 0.07 ? w : red)),
    tint(at(new THREE.CylinderGeometry(0.028, 0.028, 1.7, 10), { y: 1.0 }), w),
    tint(at(ball(0.05, 12, 8), { y: 1.88 }), red),
  ]);
  g.add(cast(new THREE.Mesh(base, mat({ roughness: 0.45 }))));
  const cloth = new THREE.PlaneGeometry(1.15, 0.62, 14, 1).translate(0.6, 1.5, 0);
  const cm = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
  const t = { value: 0 };
  cm.onBeforeCompile = (s) => {
    s.uniforms.uT = t;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uT;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += sin(position.x * 5. - uT * 7.) * .09 * position.x; transformed.y += sin(position.x * 3. - uT * 5.) * .03 * position.x;');
  };
  g.add(cast(new THREE.Mesh(cloth, cm)));
  g.userData.t = t;
  return g;
}

// 遠くの島
export function buildIsland() {
  const g = mergeVertices(new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + 0.22 * Math.sin(x * 6 + 1) * Math.sin(z * 5) + 0.1 * Math.sin(x * 13 + z * 9);
    p.setXYZ(i, x * k, Math.pow(y, 1.25) * k * (1 + 0.35 * Math.sin(x * 3.4 + 0.6)), z * k);
  }
  g.computeVertexNormals();
  const sand = col('#f1dfae');
  const green = col('#4f9a4e');
  const dark = col('#2f7549');
  const m = new THREE.Mesh(tint(g, (x, y, z, nx, ny) => (y < 0.06 ? sand : dark.clone().lerp(green, ss(0.2, 0.9, ny)))), mat({ roughness: 0.9 }));
  return m;
}
