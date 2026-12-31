// 水しぶき
import * as THREE from 'three';

export class Drops {
  constructor(scene, n = 900) {
    this.n = n;
    this.i = 0;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.a = new Float32Array(n * 2); // 大きさ, 透け具合
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.size = new Float32Array(n);
    this.soft = new Uint8Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('sa', new THREE.BufferAttribute(this.a, 2).setUsage(THREE.DynamicDrawUsage));
    this.uni = { uK: { value: 800 }, uCol: { value: new THREE.Color('#fff') } };
    this.mesh = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.uni,
        vertexShader: 'attribute vec2 sa; varying float vA; uniform float uK; void main(){ vA = sa.y; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = sa.x * uK / -m.z; }',
        fragmentShader: `varying float vA; uniform vec3 uCol;
          void main(){
            vec2 q = gl_PointCoord - .5; float d = length(q) * 2.;
            float soft = step(1., vA); float a = soft > .5 ? vA - 1. : vA;
            float m = soft > .5 ? pow(max(0., 1. - d), 1.4) * .55 : smoothstep(1., .72, d);
            vec3 c = uCol * (soft > .5 ? 1. : mix(.84, 1.06, smoothstep(.4, -.4, q.y + q.x * .4)));
            gl_FragColor = vec4(c, a * m);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    scene.add(this.mesh);
  }

  add(x, y, z, vx, vy, vz, size, life, soft = 0) {
    const i = this.i;
    this.i = (i + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.size[i] = size;
    this.life[i] = this.max[i] = life;
    this.soft[i] = soft;
  }

  burst(x, y, z, { n = 14, up = 2, out = 1, size = 0.07, life = 0.7, dx = 0, dz = 0, r = 0.1, mist = 0 }) {
    const R = Math.random;
    for (let k = 0; k < n; k++) {
      const a = R() * 6.283;
      const s = Math.sqrt(R());
      this.add(x + Math.cos(a) * r * s, y, z + Math.sin(a) * r * s, Math.cos(a) * out * s + dx * R(), up * (0.35 + R() * 0.75), Math.sin(a) * out * s + dz * R(), size * (0.35 + R() * R() * 1.3), life * (0.6 + R() * 0.7));
    }
    for (let k = 0; k < mist; k++) {
      const a = R() * 6.283;
      this.add(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, Math.cos(a) * out * 0.5, up * 0.42 * R() + 0.4, Math.sin(a) * out * 0.5, size * (7 + R() * 8), life * (0.6 + R() * 0.5), 1);
    }
  }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.a[i * 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      const soft = this.soft[i];
      this.v[k + 1] -= (soft ? 2.2 : 9.8) * dt;
      if (soft) {
        this.v[k] *= 1 - 1.8 * dt;
        this.v[k + 2] *= 1 - 1.8 * dt;
      }
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
      const t = Math.max(0, this.life[i] / this.max[i]);
      this.a[i * 2] = this.size[i] * (soft ? 1.6 - t * 0.6 : 1);
      this.a[i * 2 + 1] = soft ? 1 + Math.min(0.999, t) : Math.min(0.98, t * 2.2);
    }
    const g = this.mesh.geometry.attributes;
    g.position.needsUpdate = true;
    g.sa.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
  }
}
