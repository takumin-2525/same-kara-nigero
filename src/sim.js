// ゲームのルールと物理。描画には依存しないので Node からも動かせる（scripts/balance.mjs）。
// 座標: 前 = -Z、右 = +X、単位はメートルと秒。

export const DT = 1 / 120;
export const PULL = 0.3; // オールをかく時間
export const BACK = 0.2; // もどす時間
export const EAT_GAP = 1.75; // サメの鼻先がここまで来たら食べられる
export const MAX_GAP = 7;
export const SNAP_TIME = 1.95; // とびつき1回の長さ
export const SNAP_BITE = 0.95; // 口をとじる瞬間
export const MAX_FISH = 3;

const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const WAVES = [
  [0.25, -0.97, 0.15, 12.0],
  [-0.62, -0.78, 0.085, 7.3],
  [0.83, -0.56, 0.045, 4.4],
  [-0.2, 0.98, 0.025, 2.9],
].map(([dx, dz, a, len]) => {
  const n = Math.hypot(dx, dz);
  const k = (2 * Math.PI) / len;
  return { dx: dx / n, dz: dz / n, a, k, w: Math.sqrt(G * k) * 0.75 };
});

export function waveH(x, z, t, sea = 1) {
  let h = 0;
  for (const w of WAVES) h += w.a * Math.sin((x * w.dx + z * w.dz) * w.k - w.w * t);
  return h * sea;
}

function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const newOar = () => ({ st: 0, p: 0, pow: 1, queue: false });

export class Sim {
  constructor(seed = 1) {
    this.seed = seed;
    this.t = 0;
    this.reset();
  }

  reset() {
    this.rand = mulberry(this.seed++);
    this.mode = 'ready'; // ready → run → eaten
    this.runT = 0;
    this.eatenT = 0;
    this.dist = 0;
    this.sea = 1;
    this.fish = 0;
    this.mile = 0;
    this.hitCool = 0;
    this.boat = { x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0, u: 0, y: 0, vy: 0, p: 0, pv: 0, q: 0, qv: 0 };
    this.oars = [newOar(), newOar()];
    this.hold = [false, false];
    this.avg = 2.4;
    this.gap = 6.5;
    this.shark = { x: 0, z: 9, eat: 0, orbit: 0.6, snapT: -1, side: this.rand() < 0.5 ? 1 : -1, next: 3, bit: false };
    this.rocks = [];
    this.fishes = [];
    this.nextRow = -17;
    this.rowNo = 0;
    this.events = [];
    this.id = 0;
    while (this.nextRow > -70) this.spawnRow();
  }

  emit(type, data) {
    this.events.push({ type, ...data });
  }

  // side: 0 = 左, 1 = 右
  press(side) {
    this.hold[side] = true;
    if (this.mode === 'eaten') return;
    if (this.mode === 'ready') {
      this.mode = 'run';
      this.emit('start');
    }
    const o = this.oars[side];
    if (o.st === 0) this.stroke(side, 1);
    else o.queue = true;
  }

  release(side) {
    this.hold[side] = false;
  }

  stroke(side, pow) {
    const o = this.oars[side];
    o.st = 1;
    o.p = 0;
    o.pow = pow;
    o.queue = false;
    this.emit('dip', { side, pow });
  }

  spawnRow() {
    const z = this.nextRow;
    const far = -z;
    const n = this.rowNo++;
    const r = this.rand;
    const cx = this.boat.x;
    if (n === 0) {
      // さいしょは正面に魚。取ると助かることをここで覚える
      this.fishes.push({ id: this.id++, x: cx, z, ph: r() * 6 });
    } else {
      const pRock = clamp(0.26 + far / 900, 0.26, 0.52);
      const fishSlot = n % 4 === 0 ? Math.round((r() - 0.5) * 2) : null;
      for (let s = -3; s <= 3; s++) {
        const x = cx + s * 4.6 + (r() - 0.5) * 2.2;
        if (s === fishSlot) {
          this.fishes.push({ id: this.id++, x, z: z + (r() - 0.5) * 2, ph: r() * 6 });
        } else if (r() < pRock) {
          this.rocks.push({ id: this.id++, x, z: z + (r() - 0.5) * 3.5, rad: 0.6 + r() * 0.65, seed: r() });
        }
      }
    }
    this.nextRow -= clamp(13.5 - far / 120, 9, 13.5);
  }

  step(dt) {
    this.t += dt;
    const b = this.boat;
    const run = this.mode === 'run';
    if (run) this.runT += dt;
    if (this.mode === 'eaten') this.eatenT += dt;
    this.sea = 1 + Math.min(this.dist / 400, 0.8);
    this.hitCool = Math.max(0, this.hitCool - dt);

    // --- オール ---
    let thrust = 0;
    let moment = 0;
    let fx = -Math.sin(b.h);
    let fz = -Math.cos(b.h);
    let rx = Math.cos(b.h);
    let rz = -Math.sin(b.h);
    let u = b.vx * fx + b.vz * fz;
    let v = b.vx * rx + b.vz * rz;
    for (let i = 0; i < 2; i++) {
      const o = this.oars[i];
      const s = i ? 1 : -1;
      if (o.st === 1) {
        o.p += dt / PULL;
        // 水かきの速さとボートの速さの差（すべり）の2乗で進む力が出る
        const blade = 12.5 * o.pow * (0.6 + 0.4 * Math.sin(Math.PI * clamp(o.p, 0, 1)));
        const slip = blade - (u + s * b.r * 1.3);
        const f = 4.4 * slip * Math.abs(slip);
        thrust += f;
        moment += s * 1.25 * f;
        b.pv += 0.5 * dt * o.pow;
        b.qv -= s * 1.6 * dt * o.pow;
        if (o.p >= 1) {
          o.st = 2;
          o.p = 0;
          this.emit('lift', { side: i });
        }
      } else if (o.st === 2) {
        o.p += dt / BACK;
        if (o.p >= 1) {
          o.st = 0;
          o.p = 0;
          if (this.mode === 'run') {
            if (o.queue) this.stroke(i, 1);
            else if (this.hold[i]) this.stroke(i, 0.74);
          }
        }
      }
    }

    // --- ボートの運動 ---
    const t = this.t;
    const sea = this.sea;
    const H = (dx, dz) => waveH(b.x + dx, b.z + dz, t, sea);
    const hb = H(fx * 1.3, fz * 1.3);
    const hs = H(-fx * 1.2, -fz * 1.2);
    const hr = H(rx * 0.6, rz * 0.6);
    const hl = H(-rx * 0.6, -rz * 0.6);
    u += ((thrust - 20 * u * Math.abs(u) - 14 * u) / 160 - ((G * (hb - hs)) / 2.5) * 0.3) * dt;
    v -= v * 3.2 * dt;
    b.r += (moment / 300 - b.r * 2.5 - 0.95 * Math.sin(b.h) * (run ? 1 : 0.4)) * dt;
    b.h = clamp(b.h + b.r * dt, -1.15, 1.15);
    fx = -Math.sin(b.h);
    fz = -Math.cos(b.h);
    rx = Math.cos(b.h);
    rz = -Math.sin(b.h);
    b.vx = fx * u + rx * v;
    b.vz = fz * u + rz * v;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.u = u;

    // 浮力: 船首・船尾・左右の水面の高さにばねで追従
    b.vy += (60 * ((hb + hs + hr + hl) / 4 - b.y) - 9 * b.vy) * dt;
    b.y += b.vy * dt;
    b.pv += (55 * (Math.atan2(hb - hs, 2.5) - b.p) - 7 * b.pv) * dt;
    b.p += b.pv * dt;
    b.qv += (60 * (Math.atan2(hr - hl, 1.2) - b.q) - 5 * b.qv) * dt;
    b.q += b.qv * dt;

    if (run) {
      this.dist = Math.max(this.dist, -b.z);
      this.collide();
      const m = Math.floor(this.dist / 50);
      if (m > this.mile) {
        this.mile = m;
        this.emit('mile', { m: m * 50 });
      }
      while (this.nextRow > b.z - 70) this.spawnRow();
      this.rocks = this.rocks.filter((o) => o.z < b.z + 14);
      this.fishes = this.fishes.filter((o) => o.z < b.z + 14);
    }
    this.stepShark(dt);
  }

  collide() {
    const b = this.boat;
    const fx = -Math.sin(b.h);
    const fz = -Math.cos(b.h);
    for (const o of this.rocks) {
      if (Math.abs(o.z - b.z) > 4 || Math.abs(o.x - b.x) > 4) continue;
      for (const s of [0.95, 0, -0.85]) {
        const px = b.x + fx * s;
        const pz = b.z + fz * s;
        let nx = px - o.x;
        let nz = pz - o.z;
        const d = Math.hypot(nx, nz) || 0.001;
        const over = o.rad + 0.5 - d;
        if (over <= 0) continue;
        nx /= d;
        nz /= d;
        b.x += nx * over;
        b.z += nz * over;
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.5 * vn * nx;
          b.vz -= 1.5 * vn * nz;
          b.vx *= 0.7;
          b.vz *= 0.7;
          // 岩の横をすり抜ける向きに船首を逃がす
          b.r += clamp((fx * nz - fz * nx) * s * -1.6, -1.2, 1.2);
          if (this.hitCool === 0) {
            this.hitCool = 0.6;
            b.qv += (nx > 0 ? -1 : 1) * 2.6;
            b.pv += 1.6;
            this.emit('hit', { x: o.x + nx * o.rad, z: o.z + nz * o.rad, v: -vn });
          }
        }
      }
    }
    for (const f of this.fishes) {
      if (!f.got && Math.hypot(f.x - b.x, f.z - b.z) < 1.75) {
        f.got = true;
        if (this.fish < MAX_FISH) this.fish++;
        this.emit('fish', { x: f.x, z: f.z });
      }
    }
    this.fishes = this.fishes.filter((f) => !f.got);
  }

  stepShark(dt) {
    const b = this.boat;
    const s = this.shark;
    if (this.mode === 'ready') {
      // スタート前はボートのまわりをぐるぐる
      s.orbit += dt * 0.42;
      s.x = b.x + Math.cos(s.orbit) * 4.6;
      s.z = b.z + Math.sin(s.orbit) * 4.6 + 0.4;
      s.vx = -Math.sin(s.orbit) * 1.9;
      s.vz = Math.cos(s.orbit) * 1.9;
      return;
    }
    if (this.mode !== 'run') return;

    const fwd = -b.vz;
    this.avg += (Math.max(fwd, 0) - this.avg) * dt * 0.3;
    if (s.eat > 0) {
      s.eat -= dt;
      this.gap += Math.max(fwd, 0) * dt;
      if (s.eat <= 0) s.next = 2.2;
    } else {
      // 遊ぶ子の速さに半分だけ合わせる。ゆっくりでもすぐには終わらず、うまい子は遠くまで行ける
      const pace = 2.25 + this.runT * 0.03;
      const speed = (0.5 * this.avg + 0.5 * pace) * Math.min(1, 0.25 + this.runT / 8);
      this.gap += (fwd - speed) * dt;
    }
    this.gap = Math.min(this.gap, MAX_GAP);

    if (this.fish > 0 && s.eat <= 0 && this.gap < 3.1) {
      this.fish--;
      s.eat = 2.1;
      s.snapT = -1;
      this.emit('throw');
    }

    // 左右かわりばんこに、船のすぐ後ろへとびついてくる（近いほど何度も）
    if (s.snapT >= 0) {
      s.snapT += dt;
      if (!s.bit && s.snapT >= SNAP_BITE) {
        s.bit = true;
        this.emit('snap', { side: s.side });
      }
      if (s.snapT >= SNAP_TIME) s.snapT = -1;
    } else if (s.eat <= 0) {
      s.next -= dt * (this.gap < 4.5 ? 1.8 : 1);
      if (s.next <= 0) {
        s.next = 3.4 + this.rand() * 1.8;
        s.snapT = 0;
        s.bit = false;
        s.side = -s.side;
        this.emit('lunge', { side: s.side });
      }
    }
    const tx = b.x;
    const tz = b.z + this.gap;
    const px = s.x;
    const pz = s.z;
    // 追いつくほど素直に真後ろへ。スタート直後は輪から自然に合流する
    const k = Math.min(1, dt * (this.runT < 2 ? 2.2 : 5));
    s.x += (tx - s.x) * Math.min(1, dt * 2.4);
    s.z += (tz - s.z) * (this.runT < 2 ? k : 1);
    s.vx = (s.x - px) / dt;
    s.vz = (s.z - pz) / dt;

    if (this.gap <= EAT_GAP) {
      this.mode = 'eaten';
      this.eatenT = 0;
      this.hold = [false, false];
      this.emit('eaten');
    }
  }
}
