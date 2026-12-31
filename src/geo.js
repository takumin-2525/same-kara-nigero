// 形を作る小道具。断面の輪をつないで、なめらかな立体にする。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const col = (hex) => new THREE.Color(hex);

// rows[i][j] = Vector3。closed なら輪、そうでなければ帯
export function skin(rows, closed = true, flip = false) {
  const m = rows[0].length;
  const pos = [];
  const idx = [];
  for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
  const w = closed ? m : m - 1;
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < w; j++) {
      const a = i * m + j;
      const b = i * m + ((j + 1) % m);
      const c = a + m;
      const d = b + m;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// sec: [z, y, rx, top, bot] の列。z が増える順に並べる
export function loft(sec, seg = 36, sub = 5) {
  const rows = [];
  const cr = (k, i, t) => {
    const g = (n) => sec[Math.min(sec.length - 1, Math.max(0, n))][k];
    const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    if (t === 0) return b;
    const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const lo = Math.min(b, c);
    const hi = Math.max(b, c);
    return Math.min(hi + 0.02, Math.max(lo - 0.02, v));
  };
  for (let i = 0; i < sec.length - 1; i++) {
    for (let s = 0; s < sub + (i === sec.length - 2 ? 1 : 0); s++) {
      const t = s / sub;
      const z = lerp(sec[i][0], sec[i + 1][0], t);
      const y = cr(1, i, t);
      const rx = Math.max(0.001, cr(2, i, t));
      const top = Math.max(0.001, cr(3, i, t));
      const bot = Math.max(0.001, cr(4, i, t));
      const ring = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const sn = Math.sin(a);
        ring.push(new THREE.Vector3(Math.cos(a) * rx, y + sn * (sn >= 0 ? top : bot), z));
      }
      rows.push(ring);
    }
  }
  return skin(rows);
}

// 根元から先へ細くなるひれ。+Y に伸び、+Z に流れる
export function fin({ root, tip, span, sweep, thick, n = 9, seg = 18, curve = 1.35 }) {
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const e = Math.sqrt(Math.max(0, 1 - Math.pow(t, 5)));
    const chord = Math.max(0.004, lerp(root, tip, Math.pow(t, 0.85)) * (0.35 + 0.65 * e) * 0.5);
    const th = Math.max(0.003, thick * (1 - t * 0.75) * 0.5 * (0.3 + 0.7 * e));
    const oz = sweep * Math.pow(t, curve);
    const ring = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      ring.push(new THREE.Vector3(Math.cos(a) * th, t * span, oz - Math.sin(a) * chord));
    }
    rows.push(ring);
  }
  const last = rows[n];
  const c = last.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / seg);
  rows.push(last.map(() => c.clone()));
  return skin(rows);
}

// 頂点に色を付けて、1つにまとめられる形へそろえる
export function tint(geo, color, kind = 0) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const c = new Float32Array(p.count * 3);
  const f = new Float32Array(p.count).fill(kind);
  for (let i = 0; i < p.count; i++) {
    const v = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : color;
    c[i * 3] = v.r;
    c[i * 3 + 1] = v.g;
    c[i * 3 + 2] = v.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(f, 1));
  return g;
}

export function at(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, sx, sy, sz } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx ?? s, sy ?? s, sz ?? s),
  );
  geo.applyMatrix4(m);
  return geo;
}

export const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
export const merge = (list) => mergeGeometries(list, false);

// 2点の間に置く、丸い棒
export function limb(r0, r1, color) {
  const g = tint(new THREE.CapsuleGeometry(1, 1, 6, 14), color);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = THREE.MathUtils.clamp(y + 0.5, 0, 1);
    const r = lerp(r0, r1, t);
    const over = y > 0.5 ? y - 0.5 : y < -0.5 ? y + 0.5 : 0;
    p.setXYZ(i, p.getX(i) * r, t - 0.5, p.getZ(i) * r);
    if (over) p.setY(i, t - 0.5 + over * 0.0001);
  }
  return g;
}

const Y = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
export function between(mesh, a, b) {
  tmp.subVectors(b, a);
  const l = tmp.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.scale.set(1, l, 1);
  mesh.quaternion.setFromUnitVectors(Y, tmp.divideScalar(l));
}
