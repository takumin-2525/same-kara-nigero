import * as THREE from 'three';
import './style.css';
import { Sim, DT, waveH, MAX_FISH, EAT_GAP, MAX_GAP, SNAP_TIME, SNAP_BITE } from './sim.js';
import { Sea } from './sea.js';
import { Drops } from './fx.js';
import { buildBoat, buildKid, buildShark, buildCap, buildFlag, buildIsland, fishGeometry, rockGeometries } from './models.js';
import * as audio from './audio.js';
import fontUrl from './assets/mochi.woff2?inline';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const ease = (t) => t * t * (3 - 2 * t);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FISH_SVG = '<svg viewBox="0 0 64 40"><path d="M4 20C14 4 34 4 46 17l13-10c2 8 2 18 0 26L46 23C34 36 14 36 4 20z" fill="#ff8a1f" stroke="#0d2b52" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/><circle cx="17" cy="17" r="3.600" fill="#0d2b52"/></svg>';

const store = {
  get: () => {
    try {
      return Number(localStorage.getItem('same-best')) || 0;
    } catch {
      return 0;
    }
  },
  set: (v) => {
    try {
      localStorage.setItem('same-best', String(v));
    } catch {
      /* 保存できない環境では、開いている間だけ覚える */
    }
  },
};

function textTexture(text, { w, h, bg, fg, size, stroke }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  g.font = `${size}px Mochi, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = size * 0.18;
    g.strokeText(text, w / 2, h / 2 + size * 0.04);
  }
  g.fillStyle = g.strokeStyle = fg;
  g.lineWidth = size * 0.09;
  g.strokeText(text, w / 2, h / 2 + size * 0.04);
  g.fillText(text, w / 2, h / 2 + size * 0.04);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

async function start() {
  // 旗や船の数字にも同じ文字を使うので、先に読みこむ
  try {
    document.fonts.add(await new FontFace('Mochi', `url(${fontUrl})`).load());
  } catch {
    /* 読めなくても標準の文字で遊べる */
  }

  const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
  const sea = new Sea(renderer, scene);
  scene.fog = new THREE.FogExp2(0xbfe9f7, 0.0042);
  const drops = new Drops(scene);

  const sim = new Sim((Math.random() * 1e6) | 0);
  let best = store.get();

  // ---- 登場するもの ----
  const boat = buildBoat(textTexture('3', { w: 128, h: 128, fg: '#0d2b52', size: 112 }));
  const kid = buildKid();
  boat.add(kid);
  scene.add(boat);
  const shark = buildShark();
  shark.rotation.order = 'YXZ';
  scene.add(shark);
  const S = shark.userData;

  const rockGeos = rockGeometries();
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const fishGeo = fishGeometry();
  const fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  const rocks = new Map();
  const fishes = new Map();
  const thrown = new THREE.Mesh(fishGeo, fishMat);
  thrown.visible = false;
  scene.add(thrown);
  const cap = buildCap();
  cap.visible = false;
  scene.add(cap);

  const flags = new Map();
  const islands = [
    [-120, -250, 46, 20],
    [165, -300, 70, 30],
    [40, -360, 34, 11],
  ].map(([x, z, r, h]) => {
    const m = buildIsland();
    m.scale.set(r, h, r * 0.7);
    m.userData.off = [x, z];
    scene.add(m);
    return m;
  });

  // ---- 画面の大きさ ----
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- 表示 ----
  const setMode = (m) => (document.body.dataset.mode = m);
  let popT = 0;
  function pop(text, color = '#fff') {
    const p = $('pop');
    p.textContent = text;
    p.style.color = color;
    p.classList.remove('go');
    void p.offsetWidth;
    p.classList.add('go');
    popT = 1.2;
  }
  const showBest = () => {
    $('best').hidden = best <= 0;
    $('bestN').textContent = best;
  };
  let bagN = -1;
  function bag(n) {
    if (n === bagN) return;
    const el = $('bag');
    if (n > bagN && bagN >= 0) el.insertAdjacentHTML('beforeend', FISH_SVG);
    else el.innerHTML = FISH_SVG.repeat(n);
    bagN = n;
  }

  // ---- 操作 ----
  const pads = [$('padL'), $('padR')];
  const held = new Map();
  function down(key, side) {
    audio.unlock();
    if (held.has(key)) return;
    held.set(key, side);
    pads[side].classList.add('on');
    sim.press(side);
  }
  function up(key) {
    if (!held.has(key)) return;
    const side = held.get(key);
    held.delete(key);
    if (![...held.values()].includes(side)) {
      pads[side].classList.remove('on');
      sim.release(side);
    }
  }
  const isUi = (e) => e.target.closest && e.target.closest('button');
  window.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (isUi(e)) return;
    e.preventDefault();
    down(`p${e.pointerId}`, e.clientX < window.innerWidth / 2 ? 0 : 1);
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => up(`p${e.pointerId}`));
  const KEYS = { KeyF: 0, KeyJ: 1, ArrowLeft: 0, ArrowRight: 1, KeyA: 0, KeyD: 1 };
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code in KEYS) {
      e.preventDefault();
      down(e.code, KEYS[e.code]);
    } else if ((e.code === 'Space' || e.code === 'Enter') && document.body.dataset.mode === 'result') {
      e.preventDefault();
      restart();
    }
  });
  window.addEventListener('keyup', (e) => up(e.code));
  window.addEventListener('blur', () => [...held.keys()].forEach(up));
  // 連打で拡大・スクロール・長押しメニューが出ないように
  for (const t of ['gesturestart', 'contextmenu', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(t, (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchend', (e) => !isUi(e) && e.cancelable && e.preventDefault(), { passive: false });
  document.addEventListener('visibilitychange', () => audio.pause(document.hidden));

  let sound = true;
  $('snd').addEventListener('click', () => {
    sound = !sound;
    $('snd').classList.toggle('off', !sound);
    audio.setSound(sound);
  });
  $('again').addEventListener('click', () => restart());

  // ---- できごと ----
  const tmp = v3();
  const tmp2 = v3();
  const te = { snap: true, lunge: 0, resultAt: 0, look: v3(), chomped: false, splashed: false, burped: false, munch: 0, base: v3(), h: 0, result: false, capV: v3() };
  let throwT = -1;
  const throwFrom = v3();

  function bladeAt(i, out, d = 1.7) {
    boat.userData.oarPoint(i, d, out);
    return boat.localToWorld(out);
  }

  function onEvent(e) {
    if (e.type === 'start') {
      setMode('run');
    } else if (e.type === 'dip') {
      audio.play('dip', e);
      bladeAt(e.side, tmp);
      const y = waveH(tmp.x, tmp.z, sim.t, sim.sea);
      drops.burst(tmp.x, y + 0.05, tmp.z, { n: 9, up: 1.9, out: 0.9, size: 0.085, life: 0.5, dz: 0.8 });
      sea.poke(tmp.x, tmp.z, 0.24, -0.16, 0.5);
    } else if (e.type === 'lift') {
      audio.play('lift');
      bladeAt(e.side, tmp);
      drops.burst(tmp.x, tmp.y + 0.1, tmp.z, { n: 10, up: 1.7, out: 0.6, size: 0.075, life: 0.5, dz: 1.8 });
      sea.poke(tmp.x, tmp.z, 0.36, 0.1, 0.75);
    } else if (e.type === 'hit') {
      audio.play('hit');
      pop('ゴツン！', '#ffd21f');
      drops.burst(e.x, 0.2, e.z, { n: 26, up: 3, out: 2, size: 0.11, life: 0.7, mist: 3 });
      sea.poke(e.x, e.z, 0.6, 0.35, 0.9);
      navigator.vibrate?.(40);
    } else if (e.type === 'fish') {
      audio.play('fish');
      pop('さかな ゲット！', '#ffb14d');
      drops.burst(e.x, 0.1, e.z, { n: 18, up: 3, out: 1.3, size: 0.09, life: 0.7 });
    } else if (e.type === 'throw') {
      audio.play('throw');
      pop('さかなを あげた！', '#ffb14d');
      throwT = 0;
      throwFrom.copy(boat.localToWorld(tmp.set(0, 1.0, 0.2)));
    } else if (e.type === 'lunge') {
      te.lunge = 1;
      audio.play('lunge');
    } else if (e.type === 'snap') {
      audio.play('snap');
      pop('がぶっ！', '#ffd21f');
      navigator.vibrate?.(30);
    } else if (e.type === 'mile') {
      if (popT < 0.5) pop(`${e.m}メートル！`);
      audio.play('mile');
    } else if (e.type === 'eaten') {
      setMode('eaten');
      thrown.visible = false;
      throwT = -1;
      $('pop').classList.remove('go');
      held.clear();
      pads.forEach((p) => p.classList.remove('on'));
      audio.play('leap');
      Object.assign(te, { snap: true, chomped: false, splashed: false, burped: false, munch: 0, result: false, h: sim.boat.h });
      te.base.set(sim.boat.x, 0, sim.boat.z);
      // 横からの見せ場に岩が入りこまないように片付ける
      sim.rocks = sim.rocks.filter((r) => Math.hypot(r.x - te.base.x, r.z - te.base.z) > 9);
      drops.burst(te.base.x, 0.1, te.base.z + 1.9, { n: 70, up: 5, out: 2, size: 0.13, life: 0.9, r: 0.6, mist: 6 });
      sea.poke(te.base.x, te.base.z + 1.9, 0.9, 0.5, 1);
    }
  }

  function restart() {
    // 連打のいきおいで結果をとばさないよう、出てすぐは押せない
    if (document.body.dataset.mode !== 'result' || performance.now() - te.resultAt < 900) return;
    audio.unlock();
    audio.play('tap');
    $('flash').classList.remove('go');
    void $('flash').offsetWidth;
    $('flash').classList.add('go');
    sim.reset();
    for (const map of [rocks, fishes, flags]) {
      for (const m of map.values()) scene.remove(m);
      map.clear();
    }
    drops.clear();
    sea.clearSim();
    boat.visible = true;
    boat.scale.setScalar(1);
    cap.visible = false;
    thrown.visible = false;
    throwT = -1;
    S.uni.uFull.value = 0;
    te.snap = true;
    te.result = false;
    showBest();
    setMode('ready');
    view.ready = true;
  }

  // ---- 毎フレームの見た目 ----
  const hands = [v3(), v3()];
  const cam = { p: v3(), l: v3(), fov: 50 };
  const sharkRot = { y: 0 };
  const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

  function oarAngles(i) {
    const o = sim.oars[i];
    const A = 0.78;
    const B = -0.62;
    if (o.st === 1) {
      const p = clamp(o.p, 0, 1);
      return [lerp(A, B, ease(p)), 0.4 * Math.min(1, p * 6) * (p > 0.86 ? (1 - p) / 0.14 : 1) + 0.02];
    }
    if (o.st === 2) return [lerp(B, A, ease(clamp(o.p, 0, 1))), 0.02 - 0.16 * Math.sin(Math.PI * clamp(o.p, 0, 1))];
    return [A, 0.04 + 0.03 * Math.sin(sim.t * 2 + i)];
  }

  function placeBoat(danger) {
    const b = sim.boat;
    boat.rotation.order = 'YXZ';
    boat.position.set(b.x, b.y - 0.02, b.z);
    boat.rotation.set(b.p, b.h, b.q);
    let lean = 0;
    for (let i = 0; i < 2; i++) {
      const [a, d] = oarAngles(i);
      boat.userData.setOar(i, a, d);
      boat.userData.oarPoint(i, -0.5, hands[i]);
      lean += a / 2;
    }
    boat.updateMatrixWorld(true);
    const [a0] = oarAngles(0);
    const [a1] = oarAngles(1);
    kid.userData.pose({ hands, lean: lean * 0.42 + 0.05, twist: (a1 - a0) * 0.22, fear: danger, t: sim.t });
  }

  function sync(map, list, make, place) {
    const seen = new Set();
    for (const o of list) {
      seen.add(o.id);
      let m = map.get(o.id);
      if (!m) {
        m = make(o);
        map.set(o.id, m);
        scene.add(m);
      }
      place(m, o);
    }
    for (const [id, m] of map) {
      if (!seen.has(id)) {
        scene.remove(m);
        map.delete(id);
      }
    }
  }

  function placeWorld() {
    const t = sim.t;
    sync(
      rocks,
      sim.rocks,
      (o) => {
        const m = new THREE.Mesh(rockGeos[Math.floor(o.seed * 4) % 4], rockMat);
        m.scale.set(o.rad * 1.16, o.rad * (0.78 + o.seed * 0.4), o.rad * 1.12);
        m.rotation.y = o.seed * 40;
        m.position.set(o.x, -0.12, o.z);
        m.castShadow = m.receiveShadow = true;
        return m;
      },
      (m, o) => {
        // 岩のまわりの白い波
        if (Math.abs(o.z - sim.boat.z) < 13 && Math.random() < 0.22) {
          const a = Math.random() * 6.283;
          sea.poke(o.x + Math.cos(a) * o.rad * 1.06, o.z + Math.sin(a) * o.rad * 1.06, 0.24, 0.02, 0.32);
        }
      },
    );
    sync(
      fishes,
      sim.fishes,
      () => {
        const m = new THREE.Mesh(fishGeo, fishMat);
        m.castShadow = true;
        m.scale.setScalar(1.55);
        return m;
      },
      (m, o) => {
        // ぴょんぴょん跳ねて「ここにいるよ」と知らせる
        const p = ((t * 0.85 + o.ph) % 1.25) / 1.25;
        const was = m.userData.p ?? p;
        m.userData.p = p;
        const y = waveH(o.x, o.z, t, sim.sea);
        const dx = lerp(-0.55, 0.55, p);
        m.position.set(o.x + dx, y - 0.35 + Math.sin(p * Math.PI) * 1.5, o.z);
        m.rotation.set(0, -Math.PI / 2, 0);
        m.rotateX(lerp(1.1, -1.1, p));
        const near = Math.abs(o.z - sim.boat.z) < 14;
        if (near && ((was < 0.1 && p >= 0.1) || (was < 0.9 && p >= 0.9))) {
          drops.burst(m.position.x, y + 0.05, o.z, { n: 9, up: 1.8, out: 0.8, size: 0.07, life: 0.45 });
          sea.poke(m.position.x, o.z, 0.28, 0.22, 0.3);
        }
      },
    );

    // 50メートルごとの旗と、さいこうきろくの旗
    const list = [];
    const at0 = Math.max(50, Math.ceil((sim.dist - 14) / 50) * 50);
    for (let d = at0; d < sim.dist + 80; d += 50) list.push({ id: `m${d}`, d, best: false });
    if (best >= 20 && best > sim.dist - 14 && best < sim.dist + 80) list.push({ id: 'best', d: best, best: true });
    sync(
      flags,
      list,
      (o) => {
        const tex = o.best
          ? textTexture('さいこう！', { w: 512, h: 276, bg: '#ffd21f', fg: '#0d2b52', size: 92 })
          : textTexture(`${o.d}m`, { w: 512, h: 276, bg: '#ffffff', fg: '#e8452f', size: 176 });
        const m = buildFlag(tex, o.best ? '#ffb400' : '#e8452f');
        m.userData.x = sim.boat.x + (o.best ? -3.6 : 3.6);
        m.scale.setScalar(1.25);
        return m;
      },
      (m, o) => {
        const z = -o.d;
        // 遠いうちは船の進む向きに合わせて横へずらし、ぶつからない位置で止める
        if (o.d - sim.dist > 13) m.userData.x += (sim.boat.x + (o.best ? -3.6 : 3.6) - m.userData.x) * 0.03;
        m.visible = sim.mode !== 'eaten';
        m.position.set(m.userData.x, waveH(m.userData.x, z, t, sim.sea), z);
        m.rotation.z = Math.sin(t * 1.3 + o.d) * 0.07;
        m.userData.t.value = t;
      },
    );
    for (const m of islands) m.position.set(sim.boat.x * 0.9 + m.userData.off[0], -0.4, sim.boat.z * 0.97 + m.userData.off[1] - 10);
  }

  function setShark(x, y, z, yaw, pitch, roll = 0, shade = 0.9, scale = 1) {
    shark.scale.setScalar(scale);
    sea.water.material.uniforms.uSharkS.value = scale;
    shark.position.set(x, y, z);
    shark.rotation.set(pitch, yaw, roll);
    const w = sea.water.material.uniforms;
    w.uShark.value.set(x, z, Math.cos(yaw), Math.sin(yaw));
    w.uSharkA.value = shade;
    w.uSharkT.value = S.uni.uSwim.value;
  }

  let swim = 0;
  function placeShark(dt) {
    const s = sim.shark;
    const t = sim.t;
    if (sim.mode === 'eaten') return placeEaten(dt);
    const sp = Math.hypot(s.vx || 0, s.vz || 0);
    const eating = s.eat > 0;
    swim += dt * (eating ? 3 : 4 + sp * 1.6);
    S.uni.uSwim.value = swim;
    S.uni.uBend.value = 0.34;
    if (sp > 0.3 && !eating) sharkRot.y = angLerp(sharkRot.y, Math.atan2(-s.vx, -s.vz), Math.min(1, dt * (sim.runT < 2 ? 5 : 7)));
    const run = sim.mode === 'run';
    const near = run ? clamp((5.6 - sim.gap) / 3, 0, 1) : 0;
    const merge = run ? ease(clamp(sim.runT / 1.5, 0, 1)) : 0;
    const up = eating ? 0.85 : ease(near);

    // ふだんの追いかけ方: 蛇行しながら、背びれがいつも画面に入る近さで泳ぐ。近づくほど大きく、口も開く
    const wv = Math.sin(t * 1.15) * lerp(1.15, 0.55, near) * merge * (eating ? 0 : 1);
    const back = Math.max(0, s.z - sim.boat.z - EAT_GAP);
    let nx = s.x + wv;
    let nz = s.z - back * 0.7 * merge;
    let yaw = sharkRot.y - Math.cos(t * 1.15) * 0.42 * merge * (eating ? 0 : 1);
    let y = lerp(-0.7, -0.16, up) + Math.sin(t * 2.1) * 0.04;
    let pitch = up * 0.3 + Math.sin(t * 1.4) * 0.03;
    let roll = Math.sin(swim) * 0.05;
    let open = near * (0.45 + 0.5 * Math.max(0, Math.sin(t * 8)));
    const size = lerp(1, 1.25, merge * Math.max(near, eating ? 0.6 : 0.25));

    // とびつき: 横から顔が見える向きで、船のすぐ後ろをねらって口をあける
    const k = s.snapT;
    if (k >= 0) {
      const w = ease(clamp(k / 0.4, 0, 1)) * (1 - ease(clamp((k - 1.4) / (SNAP_TIME - 1.4), 0, 1)));
      const rise = ease(clamp((k - 0.5) / (SNAP_BITE - 0.5), 0, 1));
      const fall = clamp((k - SNAP_BITE - 0.08) / 0.42, 0, 1);
      const zb = 2.15 + clamp((sim.gap - 2) * 0.12, 0, 0.6);
      const px = s.side * (lerp(2.7, 0.2, rise) - fall * 1.5);
      const pz = lerp(3.3, zb, rise) + fall * 1.1;
      nx = lerp(nx, sim.boat.x + px, w);
      nz = lerp(nz, sim.boat.z + pz, w);
      yaw = lerp(yaw, s.side * 1.36, w);
      y = lerp(y, lerp(-0.72, 0.42, Math.sin((rise * Math.PI) / 2)) - 1.5 * fall * fall, w);
      pitch = lerp(pitch, 0.3 * Math.sin(rise * Math.PI * 0.75) - fall * 0.6, w);
      roll = lerp(roll, -s.side * 0.92 * rise * (1 - fall), w);
      open = lerp(open, k < SNAP_BITE ? ease(clamp((k - 0.48) / 0.25, 0, 1)) : clamp(1 - (k - SNAP_BITE) * 16, 0, 1), w);
    }

    // 鼻先が (nx, nz) に来るように胴体を置く
    const cx = nx + Math.sin(yaw) * 2.1 * size;
    const cz = nz + Math.cos(yaw) * 2.1 * size;
    const h = waveH(cx, cz, t, sim.sea);
    setShark(cx, y + h * 0.8, cz, yaw, pitch, roll, 0.92, size);
    if (eating) {
      const e = 2.1 - s.eat;
      S.face(e < 0.55 ? ease(clamp(e / 0.3, 0, 1)) : Math.max(0, Math.sin((e - 0.55) * 13)) * 0.22, e < 0.55 ? 0 : 1);
    } else S.face(open, -1);

    // 背びれが切る波
    if (sp > 0.4 && !eating) {
      const fx = cx - Math.sin(yaw) * 0.1;
      const fz = cz - Math.cos(yaw) * 0.1;
      sea.poke(fx, fz, 0.2, 0.05, 0.1);
      sea.poke(cx + Math.sin(yaw) * 0.7, cz + Math.cos(yaw) * 0.7, 0.34, -0.035, 0.06);
      if (Math.random() < dt * 16) drops.burst(fx, h + 0.12, fz, { n: 2, up: 1.3, out: 0.7, size: 0.06, life: 0.4 });
    }
    if (near > 0.3 || (k > 0.5 && k < 1.2)) {
      sea.poke(nx, nz + 0.3, 0.5, 0.05, 0.12);
      if (Math.random() < dt * 34) drops.burst(nx + (Math.random() - 0.5), h + 0.1, nz + 0.4, { n: 3, up: 2.2, out: 1.2, size: 0.09, life: 0.5 });
    }
    // 水から飛び出す・落ちるときのしぶき
    if (k >= 0.6 && te.lunge === 1) {
      te.lunge = 2;
      drops.burst(cx, h + 0.1, cz, { n: 46, up: 3.8, out: 1.8, size: 0.12, life: 0.8, r: 0.9, mist: 5 });
      sea.poke(cx, cz, 0.9, 0.4, 0.8);
    } else if (k >= 1.32 && te.lunge === 2) {
      te.lunge = 0;
      audio.play('plunge');
      drops.burst(cx, h + 0.1, cz, { n: 80, up: 4.6, out: 2.4, size: 0.13, life: 0.95, r: 1, mist: 8 });
      sea.poke(cx, cz, 1, -0.6, 1);
      sea.poke(nx, nz, 0.7, 0.3, 0.9);
    }
  }

  // 食べられる場面: ざばーん → ぱくっ → もぐもぐ → げふっ（ぼうしが出てくる）
  function placeEaten(dt) {
    const e = sim.eatenT;
    const { x, z } = te.base;
    const h = waveH(x, z, sim.t, 1) * 0.6;
    const toCam = Math.atan2(-(camera.position.x - x), -(camera.position.z - z));
    swim += dt * 5;
    S.uni.uSwim.value = swim;
    if (e < 0.42) {
      const k = e / 0.42;
      const q = 1 - (1 - k) * (1 - k);
      setShark(x, lerp(-0.7, 0.72, q), z + lerp(3.9, 1.5, q), 0, lerp(0.75, 0.16, k), 0, 1 - q);
      S.face(ease(clamp(k * 1.8, 0, 1)), -1);
    } else if (e < 1.0) {
      const k = (e - 0.42) / 0.58;
      setShark(x, 0.72 + 1.5 * k - 3.3 * k * k, z + lerp(1.5, -1.4, k), 0, lerp(0.16, -0.7, k), 0, k);
      S.face(Math.max(0, 1 - k * 9), 0);
      S.uni.uFull.value = ease(clamp(k * 2.5, 0, 1));
    } else {
      const k = ease(clamp((e - 1.0) / 0.55, 0, 1));
      const bob = Math.sin(sim.t * 2.2) * 0.06;
      const burp = e > 3.0 ? clamp((e - 3.0) / 0.12, 0, 1) * (1 - clamp((e - 3.5) / 0.25, 0, 1)) : 0;
      const yaw = angLerp(0, toCam, k);
      const cx = x + Math.sin(yaw) * 1.3 * k;
      const cz = z - 1.4 * (1 - k) + Math.cos(yaw) * 1.3 * k;
      setShark(cx, lerp(-1.1, -0.12, k) + h + bob, cz, yaw, lerp(-0.7, 0.34, k) + burp * 0.16, Math.sin(sim.t * 1.6) * 0.05, 0.9);
      S.uni.uBend.value = 0.2;
      const chew = e > 1.5 && e < 2.8;
      S.face(chew ? Math.max(0, Math.sin((e - 1.5) * 14.5)) * 0.24 : burp * 0.62 + (e > 3.75 ? 0.14 : 0), e > 1.5 ? 1 : 0);
      if (e > 3.0) S.uni.uFull.value = lerp(S.uni.uFull.value, 0.45, Math.min(1, dt * 6));
      if (chew && e - te.munch > 0.433) {
        te.munch = e;
        audio.play('munch');
      }
      sea.poke(cx, cz, 0.75, 0.012, 0.035);
    }

    // ボートはまるごと口の中へ
    const sw = clamp((e - 0.27) / 0.17, 0, 1);
    if (sw > 0 && boat.visible) {
      shark.updateMatrixWorld();
      shark.localToWorld(tmp.set(0, -0.15, -1.15));
      boat.position.set(sim.boat.x, sim.boat.y, sim.boat.z).lerp(tmp, ease(sw));
      boat.scale.setScalar(1 - ease(sw) * 0.72);
      if (sw >= 1) boat.visible = false;
    }
    if (e > 0.44 && !te.chomped) {
      te.chomped = true;
      audio.play('chomp');
      pop('ぱくっ！', '#ffd21f');
      navigator.vibrate?.([60, 40, 120]);
      drops.burst(x, 0.7, z, { n: 40, up: 3.4, out: 3, size: 0.12, life: 0.8, r: 0.6 });
    }
    if (e > 0.86 && !te.splashed) {
      te.splashed = true;
      audio.play('splash');
      drops.burst(x, 0.1, z - 1.2, { n: 230, up: 7.5, out: 3.6, size: 0.17, life: 1.35, r: 1.1, mist: 26 });
      for (let i = 0; i < 9; i++) sea.poke(x + (Math.random() - 0.5) * 2.4, z - 1 + (Math.random() - 0.5) * 2.4, 0.9, i ? 0.12 : -0.8, 0.8);
    }
    if (e > 3.05 && !te.burped) {
      te.burped = true;
      audio.play('burp');
      pop('げふっ', '#c9f27a');
      cap.visible = true;
      shark.localToWorld(cap.position.set(0, 0, -2.2));
      const d = tmp2.set(camera.position.x - cap.position.x, 0, camera.position.z - cap.position.z).normalize();
      te.capV.set(d.x * 2.1 - d.z * 0.9, 2.5, d.z * 2.1 + d.x * 0.9);
    }
    if (cap.visible) {
      const wy = waveH(cap.position.x, cap.position.z, sim.t, 1);
      if (cap.position.y > wy + 0.02 || te.capV.y > 0) {
        te.capV.y -= 9.8 * dt;
        cap.position.addScaledVector(te.capV, dt);
        cap.rotation.x += dt * 7;
        cap.rotation.z += dt * 4;
        if (cap.position.y <= wy + 0.02 && te.capV.y < 0) {
          audio.play('pop');
          drops.burst(cap.position.x, wy, cap.position.z, { n: 14, up: 2.2, out: 1, size: 0.08, life: 0.6 });
          sea.poke(cap.position.x, cap.position.z, 0.4, -0.4, 0.5);
          te.capV.set(0, 0, 0);
        }
      } else {
        cap.position.y = wy;
        cap.rotation.x = lerp(cap.rotation.x % 6.283, 0.12 + Math.sin(sim.t * 1.8) * 0.14, Math.min(1, dt * 7));
        cap.rotation.z = lerp(cap.rotation.z % 6.283, Math.sin(sim.t * 1.4) * 0.14, Math.min(1, dt * 7));
      }
    }
    if (e > 1.75 && !te.result) {
      te.result = true;
      te.resultAt = performance.now();
      const d = Math.floor(sim.dist);
      const isBest = d > best;
      $('oN').textContent = d;
      $('oBest').hidden = !isBest;
      if (isBest) {
        best = d;
        store.set(best);
        audio.play('best');
      }
      setMode('result');
    }
  }

  function placeThrown(dt) {
    if (throwT < 0) return;
    throwT += dt;
    const k = clamp(throwT / 0.5, 0, 1);
    thrown.visible = k < 1;
    shark.localToWorld(tmp.set(0, 0, -1.6));
    thrown.position.lerpVectors(throwFrom, tmp, k);
    thrown.position.y += Math.sin(k * Math.PI) * 1.3;
    thrown.rotation.x += dt * 13;
    thrown.scale.setScalar(1.5);
    if (k >= 1) throwT = -1;
  }

  const view = { ready: true };
  function placeCamera(dt, danger) {
    const b = sim.boat;
    const a = window.innerWidth / window.innerHeight;
    const tall = clamp((1.15 - a) / 0.6, 0, 1); // 0 = 横長, 1 = 縦長
    if (sim.mode === 'eaten') {
      const { x, z } = te.base;
      const e = sim.eatenT;
      const k = ease(clamp((e - 1.0) / 2.4, 0, 1));
      // 横長は真横から、縦長は正面寄りから（どちらもサメの口が大きく見える角度）
      const r = lerp(6.4, 7.3, tall) * lerp(1, 0.84, k);
      cam.p.set(x - r * lerp(0.84, 0.46, tall), lerp(1.9, 2.5, tall) - k * 0.35, z - r * lerp(0.62, 0.89, tall));
      cam.l.set(x + 0.15 * tall, lerp(0.95, 0.7, tall) + k * lerp(0.32, -0.1, tall), z + lerp(0.35, 0.9, tall) * (1 - k));
      cam.fov = lerp(44, 58, tall);
    } else {
      // タイトルでは空を広く、こぎ出したら後ろのサメまで見える高さへ
      const go = sim.mode === 'run' ? ease(clamp(sim.runT / 1.6, 0, 1)) : 0;
      const D = lerp(9.3, 8.9, tall) + go * lerp(1.7, 1.3, tall) + danger * 0.5;
      const H = lerp(4.3, 5.1, tall) + go * lerp(1.6, 1.5, tall) + danger * 0.5;
      const ty = 0.6;
      const lz = lerp(6.4, 7.4, tall) - go * lerp(3.4, 4.0, tall) - danger * 0.8;
      const px = b.x + Math.sin(b.h) * 1.1;
      const lx = b.x - Math.sin(b.h) * 1.4;
      const k = te.snap ? 1 : 1 - Math.exp(-dt * 4.2);
      cam.p.x = lerp(cam.p.x, px, k);
      cam.p.y = lerp(cam.p.y, H, k);
      cam.p.z = te.snap ? b.z + D : lerp(cam.p.z, b.z + D, 1 - Math.exp(-dt * 9));
      cam.l.x = lerp(cam.l.x, lx, k);
      cam.l.y = ty;
      cam.l.z = te.snap ? b.z - lz : lerp(cam.l.z, b.z - lz, 1 - Math.exp(-dt * 9));
      cam.fov = lerp(47, 58, tall) + go * 5;
      te.snap = false;
    }
    camera.position.copy(cam.p);
    camera.lookAt(cam.l);
    if (Math.abs(camera.fov - cam.fov) > 0.01) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    drops.uni.uK.value = (window.innerHeight * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }

  let acc = 0;
  let shownM = -1;
  let fear = 0;
  let scare = 0;
  function tick(dt) {
    // ぱくっの直前だけ、すこしゆっくり
    const slow = sim.mode === 'eaten' && sim.eatenT > 0.1 && sim.eatenT < 0.44 ? 0.5 : 1;
    acc += dt * slow;
    while (acc >= DT) {
      sim.step(DT);
      acc -= DT;
    }
    popT = Math.max(0, popT - dt);
    const danger = sim.mode === 'run' ? clamp((6.2 - sim.gap) / (6.2 - EAT_GAP), 0, 1) * (sim.shark.eat > 0 ? 0.25 : 1) : sim.mode === 'eaten' ? 1 : 0.15;
    fear += (danger - fear) * Math.min(1, dt * 6);
    const snapping = sim.mode === 'run' && sim.shark.snapT >= 0;
    scare += ((snapping ? 1 : fear) - scare) * Math.min(1, dt * 7);

    if (sim.mode !== 'eaten' || sim.eatenT < 0.5) placeBoat(Math.max(fear, scare));
    const ev = sim.events.splice(0);
    ev.forEach(onEvent);
    placeWorld();
    placeShark(dt * slow);
    placeThrown(dt);
    placeCamera(dt, sim.mode === 'run' ? fear : 0);
    camera.updateMatrixWorld();

    // 船のあとに残る波
    const b = sim.boat;
    if (boat.visible) {
      const sp = Math.max(0, b.u);
      const fx = -Math.sin(b.h);
      const fz = -Math.cos(b.h);
      if (sp > 0.25) {
        sea.poke(b.x + fx * 1.15, b.z + fz * 1.15, 0.3, 0.03 * Math.min(sp, 4), 0.026 * sp);
        sea.poke(b.x - fx * 1.35, b.z - fz * 1.35, 0.3, -0.022 * Math.min(sp, 4), 0.029 * sp);
      } else sea.poke(b.x, b.z, 0.8, 0.004 * Math.sin(sim.t * 5), 0.012);
      if (sp > 2 && Math.random() < dt * sp * 5) drops.burst(b.x + fx * 1.4, b.y + 0.12, b.z + fz * 1.4, { n: 2, up: 1.2, out: 1.4, size: 0.06, life: 0.4 });
    }

    const eaten = sim.mode === 'eaten';
    sea.setDay(sim.dist);
    scene.fog.color.copy(sea.horizon);
    drops.uni.uCol.value.copy(sea.horizon).lerp(new THREE.Color('#fff'), 0.75);
    sea.update(sim.t, sim.sea, eaten ? te.base : b, camera);
    sea.stepSim(dt, eaten ? te.base.x : b.x, (eaten ? te.base.z : b.z) + (eaten ? 0 : 2.5));
    drops.update(dt * slow);

    const m = Math.floor(sim.dist);
    if (m !== shownM) {
      shownM = m;
      $('m').textContent = m;
    }
    bag(Math.min(sim.fish, MAX_FISH));
    if (sim.mode === 'run') {
      const k = clamp((MAX_GAP - sim.gap) / (MAX_GAP - EAT_GAP), 0, 1);
      $('fin').style.left = `${k * 66}%`;
      document.body.dataset.danger = sim.gap < 4 || snapping ? '1' : '0';
    }
    audio.music(sim.mode === 'run', Math.max(fear, scare * 0.6));
    renderer.render(scene, camera);
  }

  // 動きが重い端末では、画質を少し下げてなめらかさを優先
  let slowFrames = 0;
  let last = performance.now();
  function frame(now) {
    const raw = (now - last) / 1000;
    last = now;
    if (raw > 0.024 && raw < 0.2) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 0.5);
    if (slowFrames > 50 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.35);
      slowFrames = 0;
      resize();
    }
    if (!debug.hold) tick(Math.min(0.05, Math.max(0.001, raw)));
    requestAnimationFrame(frame);
  }

  const debug = { hold: false, sim, sea, tick, camera, renderer, scene, shark, boat, cam, view, restart };
  if (location.hash === '#debug') window.__game = debug;

  showBest();
  setMode('ready');
  requestAnimationFrame(frame);
}

start();
