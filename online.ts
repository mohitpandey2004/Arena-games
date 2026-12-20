import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

export interface RMove { from: string; to: string; promotion?: string | null; san?: string }
export interface Room {
  code: string;
  status: 'waiting' | 'playing' | 'finished';
  fen: string;
  moves: RMove[];
  white_name: string | null;
  black_name: string | null;
  winner: 'white' | 'black' | 'draw' | null;
  end_reason: string | null;
  state?: unknown;
  names?: Record<string, string>;
  max_players?: number;
}

export function getToken(): string {
  try {
    let t = localStorage.getItem('ag_token');
    if (!t) { t = crypto.randomUUID(); localStorage.setItem('ag_token', t); }
    return t;
  } catch { return (window as any).__agTok ??= crypto.randomUUID(); }
}
export const getName = () => { try { return localStorage.getItem('ag_name') || ''; } catch { return ''; } };
export const saveName = (n: string) => { try { localStorage.setItem('ag_name', n); } catch { /* ignore */ } };
export const saveRoom = (code: string | null) => {
  try { code ? localStorage.setItem('ag_room', code) : localStorage.removeItem('ag_room'); } catch { /* ignore */ }
};
export const savedRoom = () => { try { return localStorage.getItem('ag_room'); } catch { return null; } };

export async function createRoom(name: string, color: 'w' | 'b' | 'r') {
  const { data, error } = await supabase.rpc('create_room', { p_token: getToken(), p_name: name, p_color: color });
  if (error) throw new Error(error.message);
  return data as { code: string; color: 'w' | 'b' };
}
export async function joinRoom(code: string, name: string) {
  const { data, error } = await supabase.rpc('join_room', { p_code: code, p_token: getToken(), p_name: name });
  if (error) throw new Error(error.message);
  return data as { code: string; color: 'w' | 'b' };
}
export async function fetchRoom(code: string): Promise<Room | null> {
  const { data } = await supabase.from('rooms').select('*').eq('code', code).maybeSingle();
  return (data as Room) ?? null;
}
export async function sendMove(code: string, m: { from: string; to: string; promotion?: string; san: string }, fen: string) {
  const { error } = await supabase.rpc('make_move', {
    p_code: code, p_token: getToken(), p_from: m.from, p_to: m.to, p_promo: m.promotion ?? null, p_san: m.san, p_fen: fen,
  });
  if (error) throw new Error(error.message);
}
export async function finishGame(code: string, winner: 'white' | 'black' | 'draw', reason: string) {
  await supabase.rpc('finish_game', { p_code: code, p_token: getToken(), p_winner: winner, p_reason: reason });
}

// ---------- Ludo ----------
export async function ludoCreate(name: string, max: number) {
  const { data, error } = await supabase.rpc('ludo_create_room', { p_token: getToken(), p_name: name, p_max: max });
  if (error) throw new Error(error.message);
  return data as { code: string; seat: number; max: number };
}
export async function ludoJoin(code: string, name: string) {
  const { data, error } = await supabase.rpc('ludo_join_room', { p_code: code, p_token: getToken(), p_name: name });
  if (error) throw new Error(error.message);
  return data as { code: string; seat: number; max: number };
}
export async function ludoStart(code: string) {
  const { error } = await supabase.rpc('ludo_start', { p_code: code, p_token: getToken() });
  if (error) throw new Error(error.message);
}
export async function ludoRoll(code: string) {
  const { data, error } = await supabase.rpc('ludo_roll', { p_code: code, p_token: getToken() });
  if (error) throw new Error(error.message);
  return data as any;
}
export async function ludoCommit(code: string, state: unknown) {
  const { data, error } = await supabase.rpc('ludo_commit', { p_code: code, p_token: getToken(), p_state: state });
  if (error) throw new Error(error.message);
  return data as any;
}
export const saveLudoRoom = (code: string | null) => {
  try { code ? localStorage.setItem('ag_lroom', code) : localStorage.removeItem('ag_lroom'); } catch { /* ignore */ }
};
export const savedLudoRoom = () => { try { return localStorage.getItem('ag_lroom'); } catch { return null; } };

// ---------- Rematch + Leaderboard ----------
export async function rematch(code: string) {
  const { error } = await supabase.rpc('rematch_room', { p_code: code, p_token: getToken() });
  if (error) throw new Error(error.message);
}
export interface LbRow { pos: number; name: string; wins: number; games: number; is_me: boolean }
export async function getLeaderboard(game: 'chess' | 'ludo', period: 'week' | 'all'): Promise<LbRow[]> {
  const { data, error } = await supabase.rpc('get_leaderboard', { p_game: game, p_period: period, p_token: getToken() });
  if (error) throw new Error(error.message);
  return (data || []) as LbRow[];
}
