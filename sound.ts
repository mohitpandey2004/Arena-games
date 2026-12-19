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
export const sfx = {
  move: () => { tone(220, 0.09, 'triangle', 0.25, 0, -60); },
  capture: () => { tone(150, 0.16, 'sawtooth', 0.22, 0, -90); tone(90, 0.2, 'square', 0.12, 0.02); },
  check: () => { tone(660, 0.12, 'square', 0.15); tone(880, 0.16, 'square', 0.15, 0.12); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, i * 0.14)); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.28, 'sine', 0.22, i * 0.2)); },
  select: () => { tone(520, 0.05, 'sine', 0.12); },
};
