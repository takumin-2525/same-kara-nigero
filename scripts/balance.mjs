// 遊び方のちがう「子ども役」に何百回も遊ばせて、難しさを確かめる。
import { Sim, DT } from '../src/sim.js';

// rate: 1秒あたりのタップ数（左右合計） / steer: 岩や魚を見てよける上手さ 0..1
function play({ rate, steer, hold = false, idle = false }, seed) {
  const sim = new Sim(seed);
  let next = 0;
  let side = 0;
  let fish = 0;
  let hits = 0;
  sim.press(0);
  sim.release(0);
  while (sim.mode !== 'eaten' && sim.runT < 400) {
    sim.step(DT);
    for (const e of sim.events) {
      if (e.type === 'fish') fish++;
      if (e.type === 'hit') hits++;
    }
    sim.events.length = 0;
    if (idle) continue;
    if (hold) {
      if (!sim.hold[0]) sim.press(0);
      if (!sim.hold[1]) sim.press(1);
      continue;
    }
    next -= DT;
    if (next <= 0) {
      next += (1 / rate) * (0.75 + Math.random() * 0.5);
      side ^= 1;
      if (Math.random() < steer) {
        const b = sim.boat;
        let want = 0;
        for (const r of sim.rocks) {
          const dz = b.z - r.z;
          if (dz > 0 && dz < 9 && Math.abs(r.x - b.x) < r.rad + 1.3) want = r.x > b.x ? -1 : 1;
        }
        if (!want) for (const f of sim.fishes) {
          const dz = b.z - f.z;
          if (dz > 0 && dz < 14 && Math.abs(f.x - b.x) < 6) want = Math.abs(f.x - b.x) < 0.5 ? 0 : Math.sign(f.x - b.x);
        }
        // 右へ行きたい → 左のオール
        if (want) side = want > 0 ? 0 : 1;
        else if (Math.abs(b.h) > 0.15) side = b.h > 0 ? 0 : 1;
      }
      sim.press(side);
      sim.release(side);
    }
  }
  return { d: sim.dist, t: sim.runT, fish, hits };
}

const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
const kids = {
  '何もしない': { idle: true },
  '小さい子 (1.2回/秒)': { rate: 1.2, steer: 0.1 },
  '押しっぱなし': { hold: true },
  'ふつう (2.5回/秒)': { rate: 2.5, steer: 0.5 },
  '上手な子 (4回/秒)': { rate: 4, steer: 0.8 },
  '大人の本気 (6回/秒)': { rate: 6, steer: 0.95 },
};
for (const [name, k] of Object.entries(kids)) {
  const r = Array.from({ length: 200 }, (_, i) => play(k, i * 17 + 3));
  const d = r.map((x) => x.d);
  const t = r.map((x) => x.t);
  console.log(
    name.padEnd(16, '　'),
    `距離 ${q(d, 0.1).toFixed(0)} / ${q(d, 0.5).toFixed(0)} / ${q(d, 0.9).toFixed(0)} m`,
    `時間 ${q(t, 0.1).toFixed(0)} / ${q(t, 0.5).toFixed(0)} / ${q(t, 0.9).toFixed(0)} 秒`,
    `魚 ${(r.reduce((a, x) => a + x.fish, 0) / r.length).toFixed(1)}`,
    `衝突 ${(r.reduce((a, x) => a + x.hits, 0) / r.length).toFixed(1)}`,
  );
}
