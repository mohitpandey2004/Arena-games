import { Chess, Move } from 'chess.js';

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Piece-square tables (white's view, index 0 = a8 ... 63 = h1)
const PST: Record<string, number[]> = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};

let deadline = 0;
let timedOut = false;

function evaluate(chess: Chess): number {
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const base = VAL[p.type];
      if (p.color === 'w') score += base + PST[p.type][r * 8 + c];
      else score -= base + PST[p.type][(7 - r) * 8 + c];
    }
  }
  return chess.turn() === 'w' ? score : -score;
}

function order(moves: Move[]): Move[] {
  return moves
    .map((m) => ({ m, s: (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] : 0) + (m.promotion ? 800 : 0) + (m.san.includes('+') ? 50 : 0) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.m);
}

function negamax(chess: Chess, depth: number, alpha: number, beta: number, ply: number): number {
  if (performance.now() > deadline) { timedOut = true; return 0; }
  if (chess.isCheckmate()) return -100000 + ply;
  if (chess.isDraw()) return 0;
  if (depth === 0) return evaluate(chess);
  const moves = order(chess.moves({ verbose: true }));
  let best = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const s = -negamax(chess, depth - 1, -beta, -alpha, ply + 1);
    chess.undo();
    if (timedOut) return 0;
    if (s > best) best = s;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function search(chess: Chess, maxDepth: number, ms: number, noise: number) {
  deadline = performance.now() + ms;
  timedOut = false;
  const root = order(chess.moves({ verbose: true }));
  let bestMoves: { m: Move; s: number }[] = root.map((m) => ({ m, s: 0 }));
  for (let d = 1; d <= maxDepth; d++) {
    const scored: { m: Move; s: number }[] = [];
    let alpha = -Infinity;
    for (const m of root) {
      chess.move(m);
      const s = -negamax(chess, d - 1, -Infinity, -alpha, 1) + (noise ? Math.random() * noise : 0);
      chess.undo();
      if (timedOut) break;
      scored.push({ m, s });
      if (s > alpha && !noise) alpha = s;
    }
    if (timedOut) break;
    scored.sort((a, b) => b.s - a.s);
    bestMoves = scored;
    // search the best move first next round
    root.sort((a, b) => (a === scored[0].m ? -1 : b === scored[0].m ? 1 : 0));
    if (Math.abs(scored[0].s) > 90000) break;
  }
  return bestMoves;
}

self.onmessage = (e: MessageEvent) => {
  const { id, fen, level } = e.data as { id: number; fen: string; level: 'easy' | 'medium' | 'hard' | 'hint' };
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (!moves.length) { (self as any).postMessage({ id, move: null }); return; }
  let list: { m: Move; s: number }[];
  if (level === 'easy') {
    list = search(chess, 1, 500, 60);
    // Easy sometimes plays a random move
    if (Math.random() < 0.3) list = [{ m: moves[Math.floor(Math.random() * moves.length)], s: 0 }];
  } else if (level === 'medium') {
    list = search(chess, 3, 1200, 8);
  } else if (level === 'hint') {
    list = search(chess, 3, 1000, 0);
  } else {
    list = search(chess, 5, 2600, 0);
  }
  const m = list[0].m;
  (self as any).postMessage({ id, move: { from: m.from, to: m.to, promotion: m.promotion } });
};
