import { useSyncExternalStore } from 'react';

export interface Theme {
  id: string; name: string; icon: string;
  ludo: { tile: string; base: string; frame: string; under: string };
  chess: { light: string; dark: string; edge: string };
}
export const THEMES: Theme[] = [
  { id: 'classic', name: 'Classic', icon: '🎲', ludo: { tile: '#fffdf6', base: '#f7f1e3', frame: '#d9a93a', under: '#10121a' }, chess: { light: '#e9dcc3', dark: '#3b2f2a', edge: '#ff6a00' } },
  { id: 'neon', name: 'Neon', icon: '💠', ludo: { tile: '#2a3260', base: '#151b3a', frame: '#18e6ff', under: '#080b1c' }, chess: { light: '#4a5aa0', dark: '#11173d', edge: '#18e6ff' } },
  { id: 'wooden', name: 'Wooden', icon: '🪵', ludo: { tile: '#f2deb0', base: '#d9b982', frame: '#7a4a22', under: '#2a1a0e' }, chess: { light: '#ebcd98', dark: '#7a4a28', edge: '#b87333' } },
  { id: 'royal', name: 'Royal', icon: '👑', ludo: { tile: '#3a3220', base: '#1d180e', frame: '#ffd76a', under: '#0b0905' }, chess: { light: '#d9c27a', dark: '#1c1810', edge: '#ffd76a' } },
];

let cur = (() => { try { return localStorage.getItem('ag_theme') || 'classic'; } catch { return 'classic'; } })();
const subs = new Set<() => void>();
export function setTheme(id: string) {
  cur = THEMES.some((t) => t.id === id) ? id : 'classic';
  try { localStorage.setItem('ag_theme', cur); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export const themeById = (id: string) => THEMES.find((t) => t.id === id) || THEMES[0];
export function useTheme(): Theme {
  const id = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);
  return themeById(id);
}
