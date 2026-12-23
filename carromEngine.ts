// Carrom physics + rules + computer player. Pure TypeScript (no rendering) so it can be tested alone.
export type Kind = 'W' | 'B' | 'Q' | 'S';
export interface Body { id: number; kind: Kind; x: number; y: number; vx: number; vy: number; r: number; m: number; alive: boolean }
export type Side = 'W' | 'B';

export const HALF = 5;               // playing area is [-5,5] x [-5,5]
export const COIN_R = 0.235;
export const STRIKER_R = 0.31;
export const POCKET_R = 0.5;
export const POCKETS: [number, number][] = [[-4.62, -4.62], [4.62, -4.62], [4.62, 4.62], [-4.62, 4.62]];
export const BASE_Y = 3.4;          // human baseline (bottom, +y) ; computer uses -BASE_Y
export const BASE_X = 2.75;
export const MAX_SPEED = 26;
const FRIC = 1.45, STOP_DECEL = 0.45, STOP_V = 0.05;
const DT = 1 / 240;

export interface Ev { t: 'hit' | 'wall' | 'pocket' | 'striker'; v: number; x?: number; y?: number; k?: Kind }

export function makeCoins(): Body[] {
  const out: Body[] = []; let id = 1;
  const add = (kind: Kind, x: number, y: number) => out.push({ id: id++, kind, x, y, vx: 0, vy: 0, r: COIN_R, m: 1, alive: true });
  add('Q', 0, 0);
  const d1 = COIN_R * 2 + 0.004, d2 = COIN_R * 4 + 0.008, d3 = COIN_R * 2 * Math.sqrt(3) + 0.008;
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; add(k % 2 === 0 ? 'W' : 'B', Math.cos(a) * d1, Math.sin(a) * d1); }
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    add(k % 2 === 0 ? 'B' : 'W', Math.cos(a) * d2, Math.sin(a) * d2);
    const b = a + Math.PI / 6;
    add(k % 2 === 0 ? 'W' : 'B', Math.cos(b) * d3, Math.sin(b) * d3);
  }
  return out;
}
export const makeStriker = (side: Side, x = 0): Body => ({ id: 0, kind: 'S', x, y: side === 'W' ? BASE_Y : -BASE_Y, vx: 0, vy: 0, r: STRIKER_R, m: 3, alive: true });
export const clone = (bs: Body[]): Body[] => bs.map((b) => ({ ...b }));

export function step(bs: Body[], dt: number, ev?: Ev[]) {
  // move
  for (const b of bs) {
    if (!b.alive) continue;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      let ns = sp * Math.exp(-FRIC * dt) - STOP_DECEL * dt;
      if (ns < STOP_V) ns = 0;
      const k = ns / sp; b.vx *= k; b.vy *= k;
    }
  }
  // pockets
  for (const b of bs) {
    if (!b.alive) continue;
    for (const [px, py] of POCKETS) {
      if (Math.hypot(b.x - px, b.y - py) < POCKET_R) { b.alive = false; b.vx = b.vy = 0; ev?.push({ t: b.kind === 'S' ? 'striker' : 'pocket', v: 1, x: px, y: py, k: b.kind }); break; }
    }
  }
  // walls
  for (const b of bs) {
    if (!b.alive) continue;
    const lim = HALF - b.r;
    if (b.x > lim) { b.x = lim; if (b.vx > 0) { ev?.push({ t: 'wall', v: b.vx }); b.vx = -b.vx * 0.82; } }
    else if (b.x < -lim) { b.x = -lim; if (b.vx < 0) { ev?.push({ t: 'wall', v: -b.vx }); b.vx = -b.vx * 0.82; } }
    if (b.y > lim) { b.y = lim; if (b.vy > 0) { ev?.push({ t: 'wall', v: b.vy }); b.vy = -b.vy * 0.82; } }
    else if (b.y < -lim) { b.y = -lim; if (b.vy < 0) { ev?.push({ t: 'wall', v: -b.vy }); b.vy = -b.vy * 0.82; } }
  }
  // collisions
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i]; if (!a.alive) continue;
    for (let j = i + 1; j < bs.length; j++) {
      const b = bs[j]; if (!b.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const over = rr - d, tm = a.m + b.m;
      a.x -= nx * over * (b.m / tm); a.y -= ny * over * (b.m / tm);
      b.x += nx * over * (a.m / tm); b.y += ny * over * (a.m / tm);
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const e = 0.9;
        const imp = (-(1 + e) * rv) / (1 / a.m + 1 / b.m);
        a.vx -= (imp / a.m) * nx; a.vy -= (imp / a.m) * ny;
        b.vx += (imp / b.m) * nx; b.vy += (imp / b.m) * ny;
        ev?.push({ t: 'hit', v: -rv, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
    }
  }
}
export const moving = (bs: Body[]) => bs.some((b) => b.alive && (b.vx !== 0 || b.vy !== 0));
export function shoot(s: Body, ang: number, power: number) {
  const v = MAX_SPEED * Math.max(0.05, Math.min(1, power));
  s.vx = Math.cos(ang) * v; s.vy = Math.sin(ang) * v;
}
export function simulate(bs: Body[], maxT = 12): { pocketed: Body[]; strikerOut: boolean; events: Ev[] } {
  const ev: Ev[] = [];
  let t = 0;
  while (moving(bs) && t < maxT) { step(bs, DT, ev); t += DT; }
  return { pocketed: [], strikerOut: false, events: ev };
}

// ---------------- rules ----------------
export interface GState {
  coins: Body[];                      // all coins (alive=false when pocketed)
  turn: Side;
  pocketedBy: { W: number[]; B: number[] }; // coin ids each side has pocketed (counts towards the opponent's colour too)
  queen: 'board' | 'pending' | 'W' | 'B';
  queenPendingFor: Side | null;
  winner: Side | null;
}
export const newGame = (): GState => ({ coins: makeCoins(), turn: 'W', pocketedBy: { W: [], B: [] }, queen: 'board', queenPendingFor: null, winner: null });
export const ownLeft = (g: GState, s: Side) => g.coins.filter((c) => c.kind === s && c.alive).length;
const other = (s: Side): Side => (s === 'W' ? 'B' : 'W');

function freeSpotNearCentre(g: GState): [number, number] {
  const tries: [number, number][] = [[0, 0]];
  for (let r = 0.45; r < 2.5; r += 0.45) for (let k = 0; k < 8; k++) tries.push([Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r]);
  for (const [x, y] of tries) if (g.coins.every((c) => !c.alive || Math.hypot(c.x - x, c.y - y) > COIN_R * 2 + 0.02)) return [x, y];
  return [0, 0];
}
function putBack(g: GState, c: Body) {
  const [x, y] = freeSpotNearCentre(g);
  c.x = x; c.y = y; c.vx = c.vy = 0; c.alive = true;
}

export interface Result { msg: string; foul: boolean; extra: boolean }
/** called after a shot has settled. `before` = ids alive before the shot, strikerOut = striker was pocketed */
export function resolve(g: GState, side: Side, aliveBefore: Set<number>, strikerOut: boolean): Result {
  const potted = g.coins.filter((c) => !c.alive && aliveBefore.has(c.id));
  const own = potted.filter((c) => c.kind === side);
  const opp = potted.filter((c) => c.kind === other(side));
  const queenPotted = potted.some((c) => c.kind === 'Q');
  let msg = ''; let foul = false; let extra = false;

  // coins pocketed count for the player who shot (queen handled below)
  // only your own coins score; an opponent's coin pocketed by mistake goes back to the centre
  const hadOwn = g.pocketedBy[side].length > 0;   // queen rule: need one of your own coins pocketed BEFORE this shot
  own.forEach((c) => g.pocketedBy[side].push(c.id));
  opp.forEach((c) => putBack(g, c));
  if (opp.length) msg = 'Wrong coin — returned to centre';

  // pending queen from previous shot: must be covered now
  if (g.queen === 'pending' && g.queenPendingFor === side) {
    if ((own.length > 0 || ownLeft(g, side) === 0) && !strikerOut) { g.queen = side; msg = 'Queen covered! +3'; }
    else { const q = g.coins.find((c) => c.kind === 'Q')!; putBack(g, q); g.queen = 'board'; g.queenPendingFor = null; msg = 'Queen not covered — back to the centre'; }
  }
  if (strikerOut) {
    foul = true; msg = 'Foul! Striker pocketed';
    // penalty: return one of own pocketed coins (this shot first, else earlier ones)
    const pool = g.coins.filter((c) => c.kind === side && !c.alive);
    if (pool.length) { const c = pool[pool.length - 1]; g.pocketedBy[side] = g.pocketedBy[side].filter((id) => id !== c.id); putBack(g, c); }
    if (queenPotted) { const q = g.coins.find((c) => c.kind === 'Q')!; putBack(g, q); g.queen = 'board'; g.queenPendingFor = null; }
  } else if (queenPotted && g.queen === 'board') {
    if (!hadOwn) { const q = g.coins.find((c) => c.kind === 'Q')!; putBack(g, q); msg = 'Queen needs one of your coins first — back to centre'; }
    else    if (own.length > 0 || ownLeft(g, side) === 0) { g.queen = side; msg = 'Queen secured +3'; extra = true; }
    else { g.queen = 'pending'; g.queenPendingFor = side; msg = 'Queen pocketed — cover it now!'; extra = true; }
  }
  if (!foul) {
    if (own.length > 0) extra = true;
    // clearing your last coin before the queen is secured is not allowed
    if (ownLeft(g, side) === 0 && g.queen !== side && g.queen !== other(side)) {
      const last = own[own.length - 1];
      if (last) { g.pocketedBy[side] = g.pocketedBy[side].filter((id) => id !== last.id); putBack(g, last); msg = 'Last coin needs the Queen first — coin returned'; extra = false; }
    }
  }
  if (!foul && ownLeft(g, side) === 0 && g.queen !== 'board' && g.queen !== 'pending') { g.winner = side; msg = side === 'W' ? 'You win! 🎉' : 'Computer wins'; }
  if (!foul && ownLeft(g, other(side)) === 0 && g.queen !== 'board' && g.queen !== 'pending') { g.winner = other(side); }
  if (!g.winner) g.turn = extra && !foul ? side : other(side);
  return { msg, foul, extra: extra && !foul };
}

export const score = (g: GState, s: Side) => g.pocketedBy[s].length + (g.queen === s ? 3 : 0);

// ---------------- computer player ----------------
export type Level = 'easy' | 'medium' | 'hard';
export interface Shot { x: number; ang: number; power: number }

function clear(bs: Body[], x1: number, y1: number, x2: number, y2: number, rad: number, skip: number[]): boolean {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  for (const c of bs) {
    if (!c.alive || skip.includes(c.id)) continue;
    const t = Math.max(0, Math.min(1, ((c.x - x1) * dx + (c.y - y1) * dy) / L2));
    if (Math.hypot(c.x - (x1 + dx * t), c.y - (y1 + dy * t)) < c.r + rad - 0.01) return false;
  }
  return true;
}

export function candidates(g: GState, side: Side): (Shot & { score: number })[] {
  const out: (Shot & { score: number })[] = [];
  const baseY = side === 'W' ? BASE_Y : -BASE_Y;
  const mustOwn = g.queen === 'pending' && g.queenPendingFor === side;
  const targets = g.coins.filter((c) => c.alive && (c.kind === side || (c.kind === 'Q' && !mustOwn)));
  const alive = g.coins.filter((c) => c.alive);
  for (let sx = -BASE_X; sx <= BASE_X + 1e-6; sx += BASE_X / 5) {
    for (const t of targets) {
      for (const [px, py] of POCKETS) {
        const dxp = px - t.x, dyp = py - t.y, dp = Math.hypot(dxp, dyp);
        const ux = dxp / dp, uy = dyp / dp;
        const gx = t.x - ux * (t.r + STRIKER_R), gy = t.y - uy * (t.r + STRIKER_R);
        if (Math.abs(gx) > HALF - 0.2 || Math.abs(gy) > HALF - 0.2) continue;
        const sdx = gx - sx, sdy = gy - baseY, sd = Math.hypot(sdx, sdy);
        if (sd < 0.01) continue;
        // direction of travel must be towards the board (away from own baseline)
        if ((side === 'W' && sdy > -0.05) || (side === 'B' && sdy < 0.05)) continue;
        const cos = (sdx * ux + sdy * uy) / sd;
        if (cos < 0.45) continue;                         // too thin a cut
        if (!clear(alive, sx, baseY, gx, gy, STRIKER_R, [t.id])) continue;
        if (!clear(alive, t.x, t.y, px, py, t.r, [t.id])) continue;
        const power = Math.min(1, 0.22 + (sd + dp) * 0.055);
        out.push({ x: sx, ang: Math.atan2(sdy, sdx), power, score: cos * 3 - dp * 0.25 - sd * 0.08 + (t.kind === 'Q' ? 0.4 : 0) });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

function evaluate(g: GState, side: Side, s: Shot): number {
  const bs = clone(g.coins); const st = makeStriker(side, s.x); bs.push(st);
  shoot(st, s.ang, s.power);
  const before = new Set(bs.filter((b) => b.alive && b.kind !== 'S').map((b) => b.id));
  simulate(bs);
  let v = 0;
  for (const b of bs) {
    if (b.kind === 'S') { if (!b.alive) v -= 6; continue; }
    if (!b.alive && before.has(b.id)) v += b.kind === side ? 3 : b.kind === 'Q' ? 2 : -2.5;
  }
  return v;
}

export function chooseShot(g: GState, side: Side, level: Level): Shot {
  const cands = candidates(g, side);
  const baseY = side === 'W' ? BASE_Y : -BASE_Y;
  const rnd = (a: number) => (Math.random() * 2 - 1) * a;
  let best: Shot | null = null;
  if (cands.length) {
    if (level === 'easy') best = cands[Math.floor(Math.random() * Math.min(5, cands.length))];
    else {
      const n = level === 'hard' ? 10 : 4;
      let bv = -1e9;
      for (const c of cands.slice(0, n)) { const v = evaluate(g, side, c) + c.score * 0.1; if (v > bv) { bv = v; best = c; } }
    }
  }
  if (!best) { // no clean shot: hit the pack
    const x = rnd(BASE_X);
    const ang = Math.atan2((side === 'W' ? -1 : 1) * (BASE_Y - 0.5), -x + rnd(1.2));
    best = { x, ang, power: 0.45 + Math.random() * 0.3 };
  }
  const noise = level === 'easy' ? 0.1 : level === 'medium' ? 0.035 : 0.008;
  return { x: best.x, ang: best.ang + rnd(noise), power: Math.max(0.1, Math.min(1, best.power * (1 + rnd(level === 'easy' ? 0.3 : level === 'medium' ? 0.1 : 0.03)))) };
}
export { baseYFor as _unused };
function baseYFor(s: Side) { return s === 'W' ? BASE_Y : -BASE_Y; }


// ---------------- online wire format ----------------
export interface Wire { c: number[][]; pb: { W: number[]; B: number[] }; q: GState['queen']; qp: Side | null }
export const packG = (g: GState): Wire => ({
  c: g.coins.map((c) => [c.id, Math.round(c.x * 1000) / 1000, Math.round(c.y * 1000) / 1000, c.alive ? 1 : 0]),
  pb: { W: [...g.pocketedBy.W], B: [...g.pocketedBy.B] }, q: g.queen, qp: g.queenPendingFor,
});
/** copies the server's positions into the SAME coin objects (the 3D scene keeps references to them) */
export function unpackG(g: GState, w: Wire | undefined | null) {
  if (!w) return;
  for (const [id, x, y, a] of w.c) { const c = g.coins.find((k) => k.id === id); if (c) { c.x = x; c.y = y; c.alive = a === 1; c.vx = c.vy = 0; } }
  g.pocketedBy = { W: [...w.pb.W], B: [...w.pb.B] }; g.queen = w.q; g.queenPendingFor = w.qp;
}
export const resetGame = (g: GState) => {
  const f = newGame(); g.coins.forEach((c, i) => { const n = f.coins[i]; c.x = n.x; c.y = n.y; c.vx = c.vy = 0; c.alive = true; });
  g.pocketedBy = { W: [], B: [] }; g.queen = 'board'; g.queenPendingFor = null; g.winner = null;
};
