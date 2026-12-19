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
export const sfx = {
  // ---- Ludo ----
  diceRoll: () => { for (let i = 0; i < 9; i++) noise(0.05, 0.35, i * 0.085 + Math.random() * 0.02, 1800 + Math.random() * 1500, 7000); },
  diceLand: () => { tone(110, 0.12, 'sine', 0.45, 0, -50); noise(0.06, 0.3, 0, 900, 4000); },
  step: () => { tone(420, 0.05, 'triangle', 0.16, 0, 90); },
  six: () => { [659, 784, 988, 1318].forEach((f, i) => tone(f, 0.14, 'triangle', 0.2, i * 0.07)); },
  kill: () => { // dramatic: whoosh + boom + sad slide
    noise(0.28, 0.5, 0, 400, 3500);
    tone(180, 0.35, 'sawtooth', 0.32, 0.05, -140);
    tone(70, 0.5, 'square', 0.28, 0.08, -30);
    tone(330, 0.22, 'triangle', 0.18, 0.3, -140);
    tone(247, 0.3, 'triangle', 0.18, 0.46, -120);
  },
  home: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.2, 'sine', 0.22, i * 0.09)); tone(262, 0.5, 'triangle', 0.15, 0); },
  out: () => { tone(300, 0.1, 'triangle', 0.22, 0, 220); tone(600, 0.14, 'triangle', 0.2, 0.08); },
  pop: () => { tone(880, 0.06, 'sine', 0.14); tone(1320, 0.07, 'sine', 0.1, 0.05); },
  emoji: () => { tone(700, 0.07, 'sine', 0.15, 0, 300); },
  // ---- shared / chess ----
  move: () => { tone(220, 0.09, 'triangle', 0.25, 0, -60); },
  capture: () => { tone(150, 0.16, 'sawtooth', 0.22, 0, -90); tone(90, 0.2, 'square', 0.12, 0.02); },
  check: () => { tone(660, 0.12, 'square', 0.15); tone(880, 0.16, 'square', 0.15, 0.12); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, i * 0.14)); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.28, 'sine', 0.22, i * 0.2)); },
  select: () => { tone(520, 0.05, 'sine', 0.12); },
};
