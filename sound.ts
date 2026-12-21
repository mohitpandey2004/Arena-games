let ctx: AudioContext | null = null;
let enabled = true;
export function setSound(on: boolean) { enabled = on; }
function ac() {
  if (!ctx) {
    const C = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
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
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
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
  src.connect(f1); f1.connect(f2); f2.connect(g); g.connect(a.destination); src.start(t);
}
let slideNode: { g: GainNode; bp: BiquadFilterNode } | null = null;
function slideStop() { if (slideNode && ctx) slideNode.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
let stepN = 0, lastStep = 0;
let lastTick = 0;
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
  // ---- Carrom ----
  chit: (v: number) => { // wooden clack: sharp click + body resonance + low thump
    const k = Math.min(1, v / 14), r = 0.94 + Math.random() * 0.12;
    noise(0.018, 0.12 + k * 0.3, 0, 3500, 11000);
    tone(1450 * r, 0.09, 'sine', 0.05 + k * 0.16);
    tone(2300 * r, 0.05, 'triangle', 0.03 + k * 0.08);
    tone(200 * r, 0.07, 'sine', 0.06 + k * 0.14, 0, -60);
  },
  cwall: (v: number) => { const k = Math.min(1, v / 14); noise(0.05, 0.08 + k * 0.2, 0, 300, 1400); tone(150, 0.11, 'sine', 0.1 + k * 0.25, 0, -50); tone(420, 0.05, 'triangle', 0.03 + k * 0.06); },
  cpocket: () => { // hollow drop into the net + little rattle + soft ding
    tone(520, 0.22, 'sine', 0.3, 0, -380); noise(0.16, 0.2, 0, 200, 1100);
    tone(150, 0.25, 'sine', 0.3, 0.05, -60);
    noise(0.03, 0.08, 0.16, 1500, 5000); noise(0.03, 0.06, 0.23, 1500, 5000);
    tone(1320, 0.35, 'sine', 0.07, 0.12); tone(1980, 0.3, 'sine', 0.04, 0.14);
  },
  slide: (speed: number) => { // soft continuous sliding while pieces move
    if (!enabled) { slideStop(); return; }
    const a = ac(); if (!a) return;
    if (!slideNode) {
      const n = a.sampleRate * 2, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.6; bp.frequency.value = 900;
      const g = a.createGain(); g.gain.value = 0;
      src.connect(bp); bp.connect(g); g.connect(a.destination); src.start();
      slideNode = { g, bp };
    }
    const k = Math.min(1, speed / 18);
    slideNode.g.gain.setTargetAtTime(speed < 0.15 ? 0 : 0.015 + k * 0.1, a.currentTime, 0.06);
    slideNode.bp.frequency.setTargetAtTime(500 + k * 1400, a.currentTime, 0.08);
  },
  slideStop: () => slideStop(),
  cshoot: (p: number) => { tone(240 + p * 100, 0.09, 'sine', 0.28, 0, -150); noise(0.03, 0.22, 0, 2000, 9000); tone(1800, 0.04, 'triangle', 0.08 + p * 0.1); },
  // ---- shared / chess ----
  move: () => { tone(220, 0.09, 'triangle', 0.25, 0, -60); },
  capture: () => { tone(150, 0.16, 'sawtooth', 0.22, 0, -90); tone(90, 0.2, 'square', 0.12, 0.02); },
  check: () => { tone(660, 0.12, 'square', 0.15); tone(880, 0.16, 'square', 0.15, 0.12); },
  win: () => { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'triangle', 0.22, i * 0.13)); [262, 330, 392].forEach((f) => tone(f, 0.9, 'sine', 0.12, 0.7)); noise(0.5, 0.15, 0.9, 4000, 9000); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.28, 'sine', 0.22, i * 0.2)); },
  select: () => { tone(520, 0.05, 'sine', 0.12); },
};
