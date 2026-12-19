// Ludo rules engine (pure logic, no rendering).
// Colours/seats: 0 red (top-left), 1 green (top-right), 2 yellow (bottom-right), 3 blue (bottom-left).
// A piece position: -1 = in yard, 0..50 = on the main ring (relative to its own start),
// 51..55 = home column, 56 = finished.

export const COLORS = ['Red', 'Green', 'Yellow', 'Blue'];
export const HEX = ['#e53935', '#2fa84f', '#fbc02d', '#1e88e5'];

// 52 ring cells as [col,row] on a 15x15 grid, clockwise, index 0 = red start.
export const RING: [number, number][] = (() => {
  const r: [number, number][] = [];
  for (let c = 1; c <= 5; c++) r.push([c, 6]);
  for (let y = 5; y >= 0; y--) r.push([6, y]);
  r.push([7, 0], [8, 0]);
  for (let y = 1; y <= 5; y++) r.push([8, y]);
  for (let c = 9; c <= 14; c++) r.push([c, 6]);
  r.push([14, 7], [14, 8]);
  for (let c = 13; c >= 9; c--) r.push([c, 8]);
  for (let y = 9; y <= 14; y++) r.push([8, y]);
  r.push([7, 14], [6, 14]);
  for (let y = 13; y >= 9; y--) r.push([6, y]);
  for (let c = 5; c >= 0; c--) r.push([c, 8]);
  r.push([0, 7], [0, 6]);
  return r;
})();

export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface LState {
  seats: number[]; // active colours in turn order
  turn: number; // colour whose turn it is
  dice: number | null;
  sixes: number; // consecutive sixes by current player
  pos: number[][]; // pos[colour][piece]
  winner: number | null;
  seq: number;
}

export function initState(seats: number[]): LState {
  return {
    seats: [...seats].sort((a, b) => a - b),
    turn: seats[0],
    dice: null,
    sixes: 0,
    pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
    winner: null,
    seq: 0,
  };
}

export const absIndex = (c: number, rel: number) => (13 * c + rel) % 52;

export function legalMoves(s: LState, dice: number): number[] {
  const out: number[] = [];
  s.pos[s.turn].forEach((r, i) => {
    if (r === 56) return;
    if (r === -1) { if (dice === 6) out.push(i); return; }
    if (r + dice <= 56) out.push(i);
  });
  return out;
}

export function nextSeat(s: LState, from: number): number {
  const i = s.seats.indexOf(from);
  return s.seats[(i + 1) % s.seats.length];
}

/** after a die is rolled: should this turn simply pass (no legal move / third six)? */
export function mustPass(s: LState): boolean {
  if (s.dice === null) return false;
  if (s.dice === 6 && s.sixes >= 2) return true;
  return legalMoves(s, s.dice).length === 0;
}

export function passTurn(s: LState): LState {
  return { ...s, turn: nextSeat(s, s.turn), dice: null, sixes: 0, seq: s.seq + 1 };
}

export interface MoveInfo { state: LState; captured: { colour: number; piece: number }[]; finished: boolean; from: number; to: number }

export function applyMove(s: LState, piece: number): MoveInfo {
  const c = s.turn;
  const dice = s.dice as number;
  const pos = s.pos.map((a) => [...a]);
  const from = pos[c][piece];
  const to = from === -1 ? 0 : from + dice;
  pos[c][piece] = to;
  const captured: { colour: number; piece: number }[] = [];
  if (to <= 50) {
    const abs = absIndex(c, to);
    if (!SAFE.has(abs)) {
      for (const oc of s.seats) {
        if (oc === c) continue;
        pos[oc].forEach((r, i) => {
          if (r >= 0 && r <= 50 && absIndex(oc, r) === abs) { pos[oc][i] = -1; captured.push({ colour: oc, piece: i }); }
        });
      }
    }
  }
  const finished = to === 56;
  const won = pos[c].every((r) => r === 56);
  const extra = !won && (dice === 6 || captured.length > 0 || finished);
  const next: LState = {
    ...s, pos, dice: null, seq: s.seq + 1,
    winner: won ? c : null,
    turn: won || extra ? c : nextSeat(s, c),
    sixes: extra ? (dice === 6 ? s.sixes + 1 : 0) : 0,
  };
  return { state: next, captured, finished, from, to };
}

/** very small heuristic bot */
export function botPick(s: LState, moves: number[]): number {
  const dice = s.dice as number;
  const c = s.turn;
  let best = moves[0], bestScore = -1e9;
  for (const p of moves) {
    const r = s.pos[c][p];
    const info = applyMove(s, p);
    const to = info.to;
    let score = to; // prefer advancing
    if (info.finished) score += 200;
    if (info.captured.length) score += 120 + info.captured.length * 20;
    if (r === -1) score += 80;
    if (to <= 50 && SAFE.has(absIndex(c, to))) score += 25;
    if (r >= 51) score -= 10;
    // is the piece in danger now (opponent 1..6 behind)? moving it away helps
    if (r >= 0 && r <= 50 && !SAFE.has(absIndex(c, r))) {
      const a = absIndex(c, r);
      for (const oc of s.seats) {
        if (oc === c) continue;
        for (const orr of s.pos[oc]) {
          if (orr >= 0 && orr <= 50) {
            const d = (a - absIndex(oc, orr) + 52) % 52;
            if (d >= 1 && d <= 6) score += 30;
          }
        }
      }
    }
    // landing right in front of an opponent is risky
    if (to <= 50 && !SAFE.has(absIndex(c, to))) {
      const a = absIndex(c, to);
      for (const oc of s.seats) {
        if (oc === c) continue;
        for (const orr of s.pos[oc]) {
          if (orr >= 0 && orr <= 50) {
            const d = (a - absIndex(oc, orr) + 52) % 52;
            if (d >= 1 && d <= 6) score -= 25;
          }
        }
      }
    }
    score += Math.random() * 4;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  void dice;
  return best;
}

/** world x/z (cell size 1, board centred) for a piece */
const HOME_COL: ((k: number) => [number, number])[] = [
  (k) => [1 + k, 7], (k) => [7, 1 + k], (k) => [13 - k, 7], (k) => [7, 13 - k],
];
const FIN: [number, number][] = [[-0.85, 0], [0, -0.85], [0.85, 0], [0, 0.85]];
export const YARD_CENTER: [number, number][] = [[-4.5, -4.5], [4.5, -4.5], [4.5, 4.5], [-4.5, 4.5]];
const YARD_SPOT: [number, number][] = [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]];

export function cellXZ(colour: number, rel: number, piece: number): [number, number] {
  if (rel === -1) {
    const [cx, cz] = YARD_CENTER[colour];
    return [cx + YARD_SPOT[piece][0], cz + YARD_SPOT[piece][1]];
  }
  if (rel <= 50) { const [c, r] = RING[absIndex(colour, rel)]; return [c - 7, r - 7]; }
  if (rel <= 55) { const [c, r] = HOME_COL[colour](rel - 51); return [c - 7, r - 7]; }
  const [fx, fz] = FIN[colour];
  const off = (piece - 1.5) * 0.34;
  return fx === 0 ? [fx + off, fz] : [fx, fz + off];
}
