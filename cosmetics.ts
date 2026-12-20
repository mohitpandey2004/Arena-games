import { useSyncExternalStore } from 'react';
import { myLevel } from './themes';

export type DiceSkin = 'default' | 'gold' | 'fire';
export type PawnStyle = 'default' | 'crystal';
export const DICE_SKINS: { id: DiceSkin; name: string; icon: string; minLevel: number }[] = [
  { id: 'default', name: 'Classic', icon: '🎲', minLevel: 1 },
  { id: 'gold', name: 'Golden', icon: '🟡', minLevel: 5 },
  { id: 'fire', name: 'Fire', icon: '🔥', minLevel: 20 },
];
export const PAWN_STYLES: { id: PawnStyle; name: string; icon: string; minLevel: number }[] = [
  { id: 'default', name: 'Classic', icon: '♟', minLevel: 1 },
  { id: 'crystal', name: 'Crystal', icon: '💎', minLevel: 15 },
];
export const TRAIL_LEVEL = 10;

interface C { dice: DiceSkin; pawn: PawnStyle; trail: boolean }
const read = (): C => {
  const lv = myLevel();
  let d = 'default', p = 'default', t = '1';
  try { d = localStorage.getItem('ag_dice_skin') || 'default'; p = localStorage.getItem('ag_pawn') || 'default'; t = localStorage.getItem('ag_trail') || '1'; } catch { /* ignore */ }
  const ds = DICE_SKINS.find((x) => x.id === d && x.minLevel <= lv) ? (d as DiceSkin) : 'default';
  const ps = PAWN_STYLES.find((x) => x.id === p && x.minLevel <= lv) ? (p as PawnStyle) : 'default';
  return { dice: ds, pawn: ps, trail: t !== '0' && lv >= TRAIL_LEVEL };
};
let cache = read();
const subs = new Set<() => void>();
const bump = () => { cache = read(); subs.forEach((f) => f()); };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } bump(); };
export const setDiceSkin = (s: DiceSkin) => { if ((DICE_SKINS.find((x) => x.id === s)?.minLevel ?? 99) <= myLevel()) put('ag_dice_skin', s); };
export const setPawnStyle = (s: PawnStyle) => { if ((PAWN_STYLES.find((x) => x.id === s)?.minLevel ?? 99) <= myLevel()) put('ag_pawn', s); };
export const setTrail = (on: boolean) => { if (myLevel() >= TRAIL_LEVEL) put('ag_trail', on ? '1' : '0'); };
export const refreshCosmetics = bump;
export function useCosmetics(): C {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cache);
}
