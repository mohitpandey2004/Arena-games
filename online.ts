import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { refreshCosmetics } from './cosmetics';
import { refreshTheme } from './themes';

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
export interface LbRow { pos: number; name: string; wins: number; games: number; is_me: boolean; level: number }
export async function getLeaderboard(game: 'chess' | 'ludo' | 'draw', period: 'week' | 'all'): Promise<LbRow[]> {
  const { data, error } = await supabase.rpc('get_leaderboard', { p_game: game, p_period: period, p_session: getSession() });
  if (error) throw new Error(error.message);
  return (data || []) as LbRow[];
}

// ---------- Account (Fire Arena login, checked once by our server; session kept on this phone) ----------
export const getSession = (): string => { try { return localStorage.getItem('ag_session') || ''; } catch { return ''; } };
const setSession = (s: string | null) => { try { if (s) localStorage.setItem('ag_session', s); else localStorage.removeItem('ag_session'); } catch { /* ignore */ } };
export interface Acct { name: string | null }
export async function acctMe(): Promise<Acct | null> {
  const s = getSession(); if (!s) return null;
  const { data, error } = await supabase.rpc('acct_me', { p_session: s });
  if (error) return undefined as unknown as null; // network problem: keep session, state unknown
  if (!data) { setSession(null); return null; }
  supabase.rpc('acct_link_device', { p_session: s, p_device: getToken() }).then(() => {});
  return data as Acct;
}
export async function faLogin(email: string, password: string): Promise<Acct> {
  const { data, error } = await supabase.functions.invoke('fa-login', { body: { email, password, device: getToken() } });
  if (error) {
    let msg = 'Login failed. Try again.';
    try { const j = await (error as any).context.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    throw new Error(msg);
  }
  setSession((data as any).session);
  return { name: (data as any).name ?? null };
}
export async function acctSetName(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('acct_set_name', { p_session: getSession(), p_name: name });
  if (error) throw new Error(error.message);
  return (data as any).name as string;
}
export async function acctLogout() {
  const s = getSession(); setSession(null);
  if (s) await supabase.rpc('acct_logout', { p_session: s });
}

export interface MyStats { games: number; wins: number; ludo_games: number; ludo_wins: number; chess_games: number; chess_wins: number; streak: number; best_streak: number; win_streak: number; badges: string[]; xp: number; level: number; level_start: number; level_next: number }
export async function getMyStats(): Promise<MyStats | null> {
  const { data, error } = await supabase.rpc('get_my_stats', { p_session: getSession() });
  if (error || !data) return null;
  const st = data as MyStats;
  try { localStorage.setItem('ag_level', String(st.level || 1)); } catch { /* ignore */ }
  refreshCosmetics(); refreshTheme();
  return st;
}

// ---------- Friends + invites (logged-in players only) ----------
export interface FriendRow { id: string; name: string; kind: 'friend' | 'incoming' | 'outgoing' }
export interface InviteRow { id: number; from_name: string; game: 'chess' | 'ludo' | 'carrom' | 'draw'; room_code: string }
const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, { p_session: getSession(), ...args });
  if (error) throw new Error(error.message);
  return data;
};
export const friendCode = async () => (await rpc('friend_code', {})) as string;
export const friendAdd = async (code: string) => (await rpc('friend_add', { p_code: code })) as string;
export const friendsList = async () => ((await rpc('friends_list', {})) || []) as FriendRow[];
export const friendRespond = async (id: string, accept: boolean) => { await rpc('friend_respond', { p_other: id, p_accept: accept }); };
export const inviteSend = async (friend: string, game: 'chess' | 'ludo' | 'carrom' | 'draw', room: string) => { await rpc('invite_send', { p_friend: friend, p_game: game, p_room: room }); };
export const invitesGet = async () => ((await rpc('invites_get', {})) || []) as InviteRow[];
export const inviteDismiss = async (id: number) => { await rpc('invite_dismiss', { p_id: id }); };

// ---------- Carrom (online, 2 players) ----------
export async function carromCreate(name: string) {
  const { data, error } = await supabase.rpc('carrom_create_room', { p_token: getToken(), p_name: name });
  if (error) throw new Error(error.message);
  return data as { code: string; seat: number };
}
export async function carromJoin(code: string, name: string) {
  const { data, error } = await supabase.rpc('carrom_join_room', { p_code: code, p_token: getToken(), p_name: name });
  if (error) throw new Error(error.message);
  return data as { code: string; seat: number };
}
export async function carromCommit(code: string, state: unknown) {
  const { data, error } = await supabase.rpc('carrom_commit', { p_code: code, p_token: getToken(), p_state: state });
  if (error) throw new Error(error.message);
  return data as any;
}
export async function carromSkip(code: string) {
  const { data } = await supabase.rpc('carrom_skip', { p_code: code, p_token: getToken() });
  return data as any;
}
export async function carromLeave(code: string) { await supabase.rpc('carrom_leave', { p_code: code, p_token: getToken() }); }
export async function carromRematch(code: string) {
  const { data, error } = await supabase.rpc('carrom_rematch', { p_code: code, p_token: getToken() });
  if (error) throw new Error(error.message);
  return data as any;
}
export const saveCarromRoom = (code: string | null) => {
  try { code ? localStorage.setItem('ag_croom', code) : localStorage.removeItem('ag_croom'); } catch { /* ignore */ }
};
export const savedCarromRoom = () => { try { return localStorage.getItem('ag_croom'); } catch { return null; } };

// ---------- Draw & Guess (2-8 players) ----------
export interface DrawState {
  phase: 'lobby' | 'choosing' | 'drawing' | 'reveal' | 'over';
  round: number; rounds: number; dsecs: number; order: number[]; idx: number; drawer?: number;
  endsAt?: number; total?: number; hint?: string; wordLen?: number; hintLv?: number;
  scores: Record<string, number>; solved: number[]; lastWord?: string | null; seq: number; custom?: boolean;
}
export interface DrawView { st: DrawState; names: Record<string, string>; status: string; now: number }
const drpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
export const drawCreate = async (name: string, rounds: number, secs: number) => (await drpc('draw_create', { p_token: getToken(), p_name: name, p_rounds: rounds, p_secs: secs })) as { code: string; seat: number };
export const drawJoin = async (code: string, name: string) => (await drpc('draw_join', { p_code: code, p_token: getToken(), p_name: name })) as { code: string; seat: number };
export const drawStart = async (code: string) => (await drpc('draw_start', { p_code: code, p_token: getToken() })) as DrawView;
export const drawSync = async (code: string) => (await drpc('draw_sync', { p_code: code })) as DrawView | null;
export const drawTick = async (code: string) => (await drpc('draw_tick', { p_code: code, p_token: getToken() })) as DrawView | null;
export const drawChoices = async (code: string) => (await drpc('draw_choices', { p_code: code, p_token: getToken() })) as { choices?: string[]; word?: string } | null;
export const drawPickCustom = async (code: string, word: string) => (await drpc('draw_pick_custom', { p_code: code, p_token: getToken(), p_word: word })) as DrawView;
export const drawPick = async (code: string, idx: number) => (await drpc('draw_pick', { p_code: code, p_token: getToken(), p_idx: idx })) as DrawView;
export const drawGuess = async (code: string, text: string) => (await drpc('draw_guess', { p_code: code, p_token: getToken(), p_text: text })) as { ok: boolean; pts?: number; close?: boolean; skip?: boolean };
export const drawLeave = async (code: string) => { await supabase.rpc('draw_leave', { p_code: code, p_token: getToken() }); };
export const saveDrawRoom = (code: string | null) => { try { code ? localStorage.setItem('ag_droom', code) : localStorage.removeItem('ag_droom'); } catch { /* ignore */ } };
export const savedDrawRoom = () => { try { return localStorage.getItem('ag_droom'); } catch { return null; } };
