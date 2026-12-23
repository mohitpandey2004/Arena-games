let ctx: AudioContext | null = null;
let enabled = true;
export function setSound(on: boolean) { enabled = on; }
let master: AudioNode | null = null;
function ac() {
  if (!ctx) {
    const C = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    const c = ctx!.createDynamicsCompressor(); c.threshold.value = -18; c.ratio.value = 5; c.attack.value = 0.003; c.release.value = 0.15;
    const lp = ctx!.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 11000; lp.Q.value = 0.4;
    const g = ctx!.createGain(); g.gain.value = 0.85;
    lp.connect(c); c.connect(g); g.connect(ctx!.destination); master = lp;
  }
  if (ctx!.state === 'suspended') ctx!.resume();
  return ctx;
}
function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slide = 0) {
  if (!enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master || a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol: number, delay = 0, hp = 1500, lp = 6000) {
  if (!enabled) return;
  const a = ac(); if (!a) return;
  const n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource(); src.buffer = buf;
  const f1 = a.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp;
  const f2 = a.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp;
  const g = a.createGain(); const t = a.currentTime + delay;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f1); f1.connect(f2); f2.connect(g); g.connect(master || a.destination); src.start(t);
}

function fnoise(dur: number, vol: number, delay: number, type: BiquadFilterType, freq: number, q = 1) {
  if (!enabled) return;
  const a = ac(); if (!a) return;
  const n = Math.max(8, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); const t = a.currentTime + delay;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master || a.destination); src.start(t);
}
function drop(from: number, to: number, dur: number, vol: number, type: OscillatorType, delay = 0) {
  if (!enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.6);
  o.connect(g); g.connect(master || a.destination); o.start(t); o.stop(t + dur * 1.6 + 0.02);
}

// decaying-noise burst with an instant attack (decay is baked into the samples, so there is no tonal ramp at all)
function cnoise(dur: number, tau: number, vol: number, delay: number, chain: Array<[BiquadFilterType, number, number]>) {
  if (!enabled) return;
  const a = ac(); if (!a) return;
  const n = Math.max(8, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * tau));
  const src = a.createBufferSource(); src.buffer = buf;
  let node: AudioNode = src;
  for (const [type, f, q] of chain) { const bq = a.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q; node.connect(bq); node = bq; }
  const g = a.createGain(); g.gain.value = vol; node.connect(g); g.connect(master || a.destination); src.start(a.currentTime + delay);
}
// broadband "tak": measured from the reference game — flat 300Hz-8kHz, 3-5ms long, no pitch
function tak(vol: number, delay = 0, r = 1) {
  cnoise(0.02, 0.001, vol, delay, [['highpass', 350 * r, 0.7], ['lowpass', 6000 * r, 0.7]]);
  cnoise(0.03, 0.0025, vol * 1.4, delay, [['bandpass', 1300 * r, 0.8]]);
}
let slideNode: { g: GainNode; bp: BiquadFilterNode } | null = null;
function slideStop() { if (slideNode && ctx) slideNode.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
let stepN = 0, lastStep = 0;
let lastAim = 0, lastTick = 0, lastChit = 0, lastWall = 0, lastPocket = 0;
export const sfx = {
  // ---- Ludo ----
  diceRoll: () => { for (let i = 0; i < 9; i++) noise(0.05, 0.35, i * 0.085 + Math.random() * 0.02, 1800 + Math.random() * 1500, 7000); },
  diceLand: () => { tone(110, 0.12, 'sine', 0.45, 0, -50); noise(0.06, 0.3, 0, 900, 4000); },
  step: () => {
    const now = performance.now(); if (now - lastStep > 700) stepN = 0; lastStep = now; stepN++;
    const f = 360 + Math.min(stepN, 12) * 32;
    tone(f, 0.07, 'triangle', 0.2, 0, 70); tone(f * 2, 0.03, 'sine', 0.08); noise(0.025, 0.1, 0, 2200, 7000);
  },
  turn: () => { tone(784, 0.12, 'sine', 0.18); tone(1175, 0.18, 'sine', 0.16, 0.1); },
  tick: () => { const now = performance.now(); if (now - lastTick < 700) return; lastTick = now; tone(1000, 0.05, 'square', 0.12); },
  six: () => { [659, 784, 988, 1318].forEach((f, i) => tone(f, 0.14, 'triangle', 0.2, i * 0.07)); },
  kill: () => { // dramatic: whoosh up, impact boom, falling "wah-wah"
    noise(0.35, 0.45, 0, 300, 5000);
    tone(120, 0.7, 'sawtooth', 0.28, 0, 700);
    tone(55, 0.7, 'sine', 0.55, 0.28, -20); noise(0.18, 0.6, 0.28, 100, 1800);
    [466, 392, 330, 262].forEach((f, i) => tone(f, 0.26, 'sawtooth', 0.14, 0.5 + i * 0.2, -40));
    tone(1760, 0.1, 'square', 0.1, 0.3); tone(220, 0.5, 'square', 0.12, 0.35, -120);
  },
  home: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.2, 'sine', 0.22, i * 0.09)); tone(262, 0.5, 'triangle', 0.15, 0); },
  out: () => { tone(300, 0.1, 'triangle', 0.22, 0, 220); tone(600, 0.14, 'triangle', 0.2, 0.08); },
  pop: () => { tone(880, 0.06, 'sine', 0.14); tone(1320, 0.07, 'sine', 0.1, 0.05); },
  emoji: () => { tone(700, 0.07, 'sine', 0.15, 0, 300); },
  // ---- Carrom: short, crisp "tak" clicks like the reference game (no hiss, no rumble) ----
  chit: (v: number) => {
    const now = performance.now(); if (now - lastChit < 25) return; lastChit = now;
    const k = Math.min(1, v / 14), r = 0.88 + Math.random() * 0.24;
    tak(0.12 + k * 0.5, 0, r);
    if (k > 0.55) tak(0.05 + k * 0.12, 0.004 + Math.random() * 0.004, r * 1.1);   // hard hits "double click"
  },
  cwall: (v: number) => {
    const now = performance.now(); if (now - lastWall < 60) return; lastWall = now;
    const k = Math.min(1, v / 14), r = 0.92 + Math.random() * 0.16;
    cnoise(0.05, 0.005, 0.25 + k * 0.5, 0, [['bandpass', 900 * r, 0.6]]);                  // wooden "tok"
    cnoise(0.02, 0.0017, 0.1 + k * 0.2, 0, [['highpass', 1500, 0.7]]);
  },
  cpocket: () => {
    const now = performance.now(); if (now - lastPocket < 100) return; lastPocket = now;
    cnoise(0.05, 0.006, 0.3, 0, [['bandpass', 650, 0.6]]);                                  // soft rim knock
    for (let i = 0; i < 3; i++) cnoise(0.02, 0.003, 0.07 + Math.random() * 0.06, 0.05 + i * (0.03 + Math.random() * 0.035), [['bandpass', 1000 + Math.random() * 500, 0.7]]);   // coin settling in the net
  },
  place: () => { cnoise(0.03, 0.007, 0.35, 0, [['lowpass', 220, 0.7]]); cnoise(0.012, 0.0015, 0.06, 0, [['bandpass', 1500, 0.8]]); },
  aimTick: (p: number) => { const now = performance.now(); if (now - lastAim < 35) return; lastAim = now; cnoise(0.006, 0.0012, 0.05 + p * 0.06, 0, [['highpass', 3000, 0.7]]); },
  slide: (_speed: number) => { slideStop(); },
  slideStop: () => slideStop(),
  cshoot: (p: number) => { noise(0.16, 0.06 + p * 0.12, 0, 700, 5200); noise(0.018, 0.12 + p * 0.12, 0, 1800, 9000); tone(1500, 0.03, 'sine', 0.07 + p * 0.06); tone(300, 0.05, 'sine', 0.08 + p * 0.05, 0, -100); },
  // ---- shared / chess ----
  move: () => { tone(220, 0.09, 'triangle', 0.25, 0, -60); },
  capture: () => { tone(150, 0.16, 'sawtooth', 0.22, 0, -90); tone(90, 0.2, 'square', 0.12, 0.02); },
  check: () => { tone(660, 0.12, 'square', 0.15); tone(880, 0.16, 'square', 0.15, 0.12); },
  win: () => { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'triangle', 0.22, i * 0.13)); [262, 330, 392].forEach((f) => tone(f, 0.9, 'sine', 0.12, 0.7)); noise(0.5, 0.15, 0.9, 4000, 9000); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.28, 'sine', 0.22, i * 0.2)); },
  select: () => { tone(520, 0.05, 'sine', 0.12); },
};
