// 音はすべてその場で合成する（音源ファイルなし）
let ctx = null;
let out = null;
let noise = null;
let on = true;
let beatNext = 0;
let step = 0;
let seaGain = null;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    out = ctx.createGain();
    out.gain.value = on ? 0.8 : 0;
    out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sea();
  }
  if (ctx.state !== 'running') ctx.resume();
}

export function setSound(v) {
  on = v;
  if (out) out.gain.setTargetAtTime(v ? 0.8 : 0, ctx.currentTime, 0.03);
}

export function pause(hidden) {
  if (!ctx) return;
  if (hidden) ctx.suspend();
  else ctx.resume();
}

function sea() {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 520;
  seaGain = ctx.createGain();
  seaGain.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  const lg = ctx.createGain();
  lfo.frequency.value = 0.16;
  lg.gain.value = 0.025;
  lfo.connect(lg).connect(seaGain.gain);
  s.connect(f).connect(seaGain).connect(out);
  s.start();
  lfo.start();
}

function hiss(t, dur, f0, f1, vol, q = 0.9, type = 'bandpass', attack = 0.008) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 1.2, dur + 0.05);
}

function tone(t, dur, f0, f1, vol, type = 'sine', attack = 0.005) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const mallet = (t, f, vol) => {
  tone(t, 0.26, f, f, vol);
  tone(t, 0.07, f * 4, f * 4, vol * 0.3);
};

const S = {
  dip(t, { pow = 1, side = 0 }) {
    hiss(t, 0.26, 900 + side * 160, 420, 0.2 * pow, 0.8);
    tone(t + 0.02, 0.1, 210 + side * 24, 150, 0.05, 'triangle');
  },
  lift: (t) => hiss(t, 0.14, 2400, 3600, 0.035, 1.6),
  hit(t) {
    tone(t, 0.2, 190, 62, 0.5);
    tone(t, 0.07, 520, 260, 0.2, 'square');
    hiss(t, 0.22, 1500, 420, 0.24);
  },
  fish: (t) => [784, 988, 1318].forEach((f, i) => mallet(t + i * 0.07, f, 0.2)),
  throw(t) {
    tone(t, 0.34, 420, 1150, 0.13, 'triangle');
    [0.62, 0.86, 1.1, 1.34].forEach((d) => {
      tone(t + d, 0.08, 190, 95, 0.32);
      hiss(t + d, 0.05, 1900, 900, 0.09);
    });
  },
  mile: (t) => [523, 659, 784, 1047].forEach((f, i) => mallet(t + i * 0.09, f, 0.2)),
  best: (t) => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => mallet(t + i * 0.085, f, 0.21)),
  leap(t) {
    hiss(t, 0.75, 500, 2400, 0.42, 0.5, 'bandpass', 0.12);
    tone(t, 0.6, 70, 150, 0.4, 'sawtooth', 0.1);
  },
  lunge(t) {
    tone(t, 0.75, 62, 128, 0.34, 'sawtooth', 0.3);
    hiss(t + 0.5, 0.5, 500, 2100, 0.26, 0.5, 'bandpass', 0.06);
  },
  snap(t) {
    tone(t, 0.13, 330, 74, 0.55);
    hiss(t, 0.05, 3000, 1500, 0.3, 0.7);
  },
  plunge: (t) => hiss(t, 0.7, 1300, 300, 0.34, 0.45, 'bandpass', 0.02),
  chomp(t) {
    tone(t, 0.16, 300, 58, 0.75);
    hiss(t, 0.06, 3200, 1500, 0.4, 0.7);
    tone(t + 0.03, 0.3, 90, 42, 0.5);
  },
  splash(t) {
    hiss(t, 1.3, 1500, 240, 0.6, 0.4, 'bandpass', 0.02);
    tone(t, 0.5, 80, 34, 0.45);
  },
  munch(t) {
    tone(t, 0.08, 180, 90, 0.26);
    hiss(t, 0.06, 1700, 800, 0.08);
  },
  burp(t) {
    // げふっ
    const o = ctx.createOscillator();
    const m = ctx.createOscillator();
    const mg = ctx.createGain();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(118, t);
    o.frequency.linearRampToValueAtTime(74, t + 0.62);
    m.frequency.value = 31;
    mg.gain.value = 30;
    m.connect(mg).connect(o.frequency);
    f.type = 'lowpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(420, t);
    f.frequency.linearRampToValueAtTime(980, t + 0.16);
    f.frequency.linearRampToValueAtTime(320, t + 0.62);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42, t + 0.05);
    g.gain.setValueAtTime(0.42, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    m.start(t);
    o.stop(t + 0.75);
    m.stop(t + 0.75);
  },
  pop: (t) => tone(t, 0.09, 520, 1250, 0.24),
  tap: (t) => mallet(t, 660, 0.18),
};

export function play(name, data = {}) {
  if (!ctx || !on || ctx.state !== 'running') return;
  S[name](ctx.currentTime + 0.005, data);
}

// サメが近いほど速くなる、たいこと木琴の追いかけっこ
const BASS = [0, 0, 7, 0, 5, 5, 0, 7, 9, 9, 4, 9, 5, 5, 7, 7];
const TUNE = [12, null, 16, 19, null, 16, 12, null, 17, null, 21, 19, null, 17, 14, null, 16, null, 21, 24, null, 21, 16, null, 17, 21, 19, null, 23, 19, 14, null];
const hz = (n) => 130.81 * Math.pow(2, n / 12);

export function music(running, danger) {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (!running) {
    beatNext = 0;
    return;
  }
  if (!beatNext || beatNext < now - 0.3) {
    beatNext = now + 0.08;
    step = 0;
  }
  while (beatNext < now + 0.12) {
    const t = beatNext;
    const d8 = 60 / (118 + danger * 62) / 2;
    if (on) {
      const i = step % 32;
      if (i % 2 === 0) {
        const b = BASS[(i / 2) % 16];
        tone(t, 0.2, hz(b - 12), hz(b - 12), 0.17, 'triangle');
      }
      if (i % 4 === 0) tone(t, 0.13, 125, 52, 0.2 + danger * 0.2);
      if (i % 4 === 2 || danger > 0.6) hiss(t, 0.035, 5200, 6800, 0.022 + danger * 0.02, 1, 'highpass', 0.002);
      const n = TUNE[i];
      if (n !== null) mallet(t, hz(n + 12), 0.062);
    }
    step++;
    beatNext += d8;
  }
}
