import { Chess, Move } from 'chess.js';

export type PType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PColor = 'w' | 'b';
export interface PieceData { id: number; type: PType; color: PColor; square: string; dead: boolean; }

let nextId = 1;

export function piecesFromChess(chess: Chess): PieceData[] {
  const out: PieceData[] = [];
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      out.push({ id: nextId++, type: p.type as PType, color: p.color as PColor, square: 'abcdefgh'[c] + (8 - r), dead: false });
    }
  }
  return out;
}

export function applyMove(pieces: PieceData[], m: Move): PieceData[] {
  const next = pieces.map((p) => ({ ...p }));
  const live = (sq: string) => next.find((p) => !p.dead && p.square === sq);
  if (m.captured) {
    const capSq = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
    const victim = live(capSq);
    if (victim) victim.dead = true;
  }
  const mover = live(m.from);
  if (mover) {
    mover.square = m.to;
    if (m.promotion) mover.type = m.promotion as PType;
  }
  if (m.flags.includes('k') || m.flags.includes('q')) {
    const rank = m.color === 'w' ? '1' : '8';
    const [rf, rt] = m.flags.includes('k') ? ['h', 'f'] : ['a', 'd'];
    const rook = live(rf + rank);
    if (rook) rook.square = rt + rank;
  }
  return next;
}

export function squareToXZ(sq: string): [number, number] {
  const file = sq.charCodeAt(0) - 97; // 0..7
  const rank = parseInt(sq[1], 10); // 1..8
  return [file - 3.5, 3.5 - (rank - 1)];
}

export function findKing(chess: Chess, color: PColor): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = board[r][c];
    if (p && p.type === 'k' && p.color === color) return 'abcdefgh'[c] + (8 - r);
  }
  return null;
}
