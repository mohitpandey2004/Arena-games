import { useEffect, useMemo, useRef, useState } from 'react';
import CarromScene, { Ctl } from './CarromScene';
import InviteSheet from './InviteSheet';
import { FIRE_ARENA_URL } from './config';
import { BASE_Y, GState, Level, Side, chooseShot, makeStriker, newGame, ownLeft, packG, resetGame, resolve, score, shoot, unpackG } from './carromEngine';
import { Room, carromCommit, carromCreate, carromJoin, carromLeave, carromRematch, carromSkip, fetchRoom, getName, saveCarromRoom, saveName, savedCarromRoom, supabase } from './online';
import { sfx } from './sound';

interface Props { quality: 'high' | 'medium' | 'low'; onQuality: () => void; onBack: () => void; sound: boolean; onSound: () => void; initialCode?: string; watchCode?: string }

const MAXPULL = 4.5;
const SLIDE = 2.75;
const VIEWS = { top: 1.535, '3d': 1.0, low: 0.72 } as const;
type View = keyof typeof VIEWS;
const VIEW_LABEL: Record<View, string> = { top: 'Top', '3d': '3D', low: 'Low' };
const ls = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const lset = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* ignore */ } };
const mkCtl = (el: number, base: number): Ctl => ({ bodies: [], running: false, aim: { on: false, ang: -Math.PI / 2, power: 0.5, x: 0, y: 0 }, assist: true, shake: 0, fx: [], events: [], cam: { el, yaw: 0, zoom: 1, base, multi: false }, onSettled() {}, onDown() {}, onMove() {}, onUp() {} });
const other = (s: Side): Side => (s === 'W' ? 'B' : 'W');
interface Info { m: string; f: boolean; e: boolean; p: number; s: Side }
interface WState { seq: number; turn: number; winner: number | null; g?: any; shot?: { x: number; ang: number; power: number; seat: number }; info?: Info; fresh?: boolean; skipped?: boolean; left?: number }

export default function Carrom({ quality, onQuality, onBack, sound, onSound, initialCode, watchCode }: Props) {
  const specRef = useRef(false);
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [tab, setTab] = useState<'cpu' | 'friends'>(initialCode ? 'friends' : 'cpu');
  const [level, setLevel] = useState<Level>(() => (ls('ag_clevel', 'medium') as Level));
  const [assist, setAssist] = useState(() => ls('ag_cassist', '1') === '1');
  const [view, setView] = useState<View>(() => (ls('ag_cview', 'top') as View));
  const [help, setHelp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const [nonce, setNonce] = useState(0);
  const [, force] = useState(0);
  const [slide, setSlide] = useState(0);
  const [msg, setMsg] = useState('Your turn — pull back and release');
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState<{ id: number; text: string; cls: string } | null>(null);
  const popId = useRef(0);
  const showPop = (text: string, cls = '') => { const id = ++popId.current; setPop({ id, text, cls }); window.setTimeout(() => setPop((p) => (p && p.id === id ? null : p)), 1500); };

  // ---- online state ----
  const [mode, setMode] = useState<'cpu' | 'online'>('cpu');
  const [seat, setSeat] = useState(0);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [name, setName] = useState(getName());
  const [joinCode, setJoinCode] = useState((initialCode || '').toUpperCase());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(savedCarromRoom());
  const [wait, setWait] = useState(false);
  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(null), 2600); };
  const modeRef = useRef(mode); modeRef.current = mode;
  const seatRef = useRef(seat); seatRef.current = seat;
  const codeRef = useRef<string | null>(null); codeRef.current = roomCode;
  const roomRef = useRef<Room | null>(null); roomRef.current = room;
  const seqRef = useRef(0);
  const latest = useRef<WState | null>(null);
  const animating = useRef(false);
  const remote = useRef<WState | null>(null);
  const startedRef = useRef(false);
  const lastShot = useRef<{ x: number; ang: number; power: number } | null>(null);
  const skipTimer = useRef(0);
  const myName = () => name.trim() || 'Player';
  const mySide = (): Side => (modeRef.current === 'online' && seatRef.current === 1 ? 'B' : 'W');
  const oppLabel = () => (modeRef.current === 'online' ? (roomRef.current?.names?.[seatRef.current === 0 ? '1' : '0'] || 'Friend') : 'CPU');

  const g = useRef<GState>(newGame());
  const striker = useRef(makeStriker('W', 0));
  const aliveBefore = useRef<Set<number>>(new Set());
  const mounted = useRef(true);
  const levelRef = useRef(level); levelRef.current = level;
  const viewRef = useRef(view); viewRef.current = view;
  const startPt = useRef<{ x: number; z: number } | null>(null);
  const timers = useRef<number[]>([]);
  const raf = useRef(0);
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { if (mounted.current) fn(); }, ms); timers.current.push(t); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; timers.current.forEach(clearTimeout); clearTimeout(skipTimer.current); cancelAnimationFrame(raf.current); }; }, []);

  const menuCtl = useMemo<Ctl>(() => { const c = mkCtl(1.05, 0); c.bodies = [makeStriker('W', 0), ...newGame().coins]; return c; }, []);
  // the menu board slowly turns by itself
  useEffect(() => {
    if (screen !== 'menu') return;
    const t0 = performance.now();
    const iv = setInterval(() => { menuCtl.cam.yaw = Math.sin((performance.now() - t0) / 2600) * 0.55; }, 60);
    return () => clearInterval(iv);
  }, [screen, menuCtl]);
  const ctl = useMemo<Ctl>(() => mkCtl(VIEWS[viewRef.current], modeRef.current === 'online' && seatRef.current === 1 ? Math.PI : 0), [nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  ctl.assist = assist;
  const cycleView = () => {
    const order: View[] = ['top', '3d', 'low']; const n = order[(order.indexOf(view) + 1) % 3];
    setView(n); lset('ag_cview', n); ctl.cam.el = VIEWS[n]; ctl.cam.yaw = 0; ctl.cam.zoom = 1; flash(`View: ${VIEW_LABEL[n]} · two fingers = turn / zoom`);
  };

  const busyRef = useRef(false); busyRef.current = busy;
  const humanTurn = () => !specRef.current && g.current.turn === mySide() && !g.current.winner && !ctl.running && !busyRef.current && !animating.current && !ctl.cam.multi;
  const slideX = (v = slide) => v * SLIDE * (mySide() === 'B' ? -1 : 1);

  const placeStriker = (side: Side, x: number) => {
    const s = striker.current;
    s.alive = true; s.vx = s.vy = 0; s.x = x; s.y = side === 'W' ? BASE_Y : -BASE_Y;
    sfx.place();
  };
  const slideStriker = (to: number, ms: number, done: () => void) => {
    const s = striker.current, from = s.x, t0 = performance.now();
    const tick = () => {
      if (!mounted.current) return;
      const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      s.x = from + (to - from) * e;
      if (k < 1) raf.current = requestAnimationFrame(tick); else done();
    };
    raf.current = requestAnimationFrame(tick);
  };

  const fire = (ang: number, power: number) => {
    aliveBefore.current = new Set(g.current.coins.filter((c) => c.alive).map((c) => c.id));
    lastShot.current = { x: striker.current.x, ang, power };
    shoot(striker.current, ang, power);
    sfx.cshoot(power); buzz(15);
    ctl.aim.on = false; ctl.shake = Math.max(ctl.shake, 0.05 + power * 0.1);
    ctl.running = true; setBusy(true);
  };

  // ---- online: wait for the other player; skip their turn if they are away ----
  const armSkip = () => {
    clearTimeout(skipTimer.current);
    if (modeRef.current !== 'online' || g.current.winner || specRef.current) return;
    const sq = seqRef.current;
    skipTimer.current = window.setTimeout(async () => {
      if (!mounted.current || seqRef.current !== sq || g.current.turn === mySide() || !codeRef.current) return;
      try { const st = await carromSkip(codeRef.current); if (st) { latest.current = st; processLatest(); } } catch { /* ignore */ }
    }, 73000);
  };

  const startTurn = () => {
    const gs = g.current;
    if (gs.winner) { setBusy(false); force((n) => n + 1); return; }
    const me = mySide();
    if (modeRef.current === 'online') {
      if (specRef.current) { placeStriker(gs.turn, 0); setBusy(true); setMsg('👁 Watching'); force((n) => n + 1); processLatest(); return; }
      if (gs.turn === me) { placeStriker(me, slideX()); setBusy(false); setMsg('Your turn — pull back and release'); clearTimeout(skipTimer.current); }
      else { placeStriker(gs.turn, 0); setBusy(true); setMsg(`${oppLabel()}'s turn…`); armSkip(); }
      force((n) => n + 1); processLatest(); return;
    }
    if (gs.turn === 'W') { placeStriker('W', slide * SLIDE); setBusy(false); return; }
    placeStriker('B', 0);
    setBusy(true); setMsg('Computer is thinking…');
    later(() => {
      const shot = chooseShot(g.current, 'B', levelRef.current);
      ctl.aim.ang = shot.ang; ctl.aim.power = shot.power;
      slideStriker(shot.x, 500, () => {
        ctl.aim.on = true;
        later(() => fire(shot.ang, shot.power), 700);
      });
    }, 600);
  };
  const startTurnRef = useRef(startTurn); startTurnRef.current = startTurn;

  const announce = (r: { msg: string; foul: boolean; extra: boolean }, potted: number, side: Side) => {
    const gs = g.current, me = mySide();
    const own = side === me, who = own ? 'You' : oppLabel();
    const pre = own ? '' : who + ' ';
    if (potted) buzz([30, 40, 30]);
    if (gs.winner) {
      setMsg(gs.winner === me ? 'You win! 🎉' : `${oppLabel()} wins`);
      if (gs.winner === me) { sfx.win?.(); buzz([60, 40, 60, 40, 120]); }
      setBusy(false); force((n) => n + 1); return;
    }
    if (r.msg.includes('Queen secured') || r.msg.includes('Queen covered')) showPop(`${pre}QUEEN +3 👑`, 'gold');
    else if (r.foul) showPop('FOUL ✋', 'red');
    else if (r.msg.includes('Wrong coin')) showPop('WRONG COIN ↩', 'red');
    else if (r.msg.includes('back to the centre') || r.msg.includes('coin returned')) showPop('RETURNED ↩', 'red');
    else if (r.msg.includes('Queen pocketed')) showPop('QUEEN! COVER IT', 'gold');
    else if (potted && r.extra) showPop(`${pre}+${potted} COIN${potted > 1 ? 'S' : ''} 🔥`, 'green');
    else if (!potted) showPop('MISS', 'dim');
    let m = r.msg;
    if (!m) m = potted ? (r.extra ? `${who} pocketed — shoots again` : `${who} pocketed a wrong coin`) : `${who} missed`;
    if (gs.turn === me && !m.includes('Your turn')) m += ' · Your turn';
    setMsg(m); force((n) => n + 1);
  };

  ctl.onSettled = () => {
    const gs = g.current;
    if (remote.current) { // the other player's shot finished playing: take his exact result
      const st = remote.current; remote.current = null;
      const side = gs.turn;
      unpackG(gs, st.g); gs.turn = st.turn === 0 ? 'W' : 'B'; gs.winner = st.winner == null ? null : st.winner === 0 ? 'W' : 'B';
      announce({ msg: st.info?.m || '', foul: !!st.info?.f, extra: !!st.info?.e }, st.info?.p || 0, side);
      later(() => { animating.current = false; startTurnRef.current(); }, 650);
      return;
    }
    const side = gs.turn;
    const out = !striker.current.alive;
    const r = resolve(gs, side, aliveBefore.current, out);
    const potted = gs.coins.filter((c) => !c.alive && aliveBefore.current.has(c.id)).length;
    announce(r, potted, side);
    if (modeRef.current === 'online' && codeRef.current) {
      const st: WState = {
        seq: seqRef.current + 1, turn: gs.turn === 'W' ? 0 : 1, winner: gs.winner ? (gs.winner === 'W' ? 0 : 1) : null,
        g: packG(gs), shot: { ...lastShot.current!, seat: seatRef.current }, info: { m: r.msg, f: r.foul, e: r.extra, p: potted, s: side },
      };
      seqRef.current = st.seq;
      carromCommit(codeRef.current, st).catch(async () => { flash('Out of sync — reloading'); resync(); });
    }
    if (gs.winner) return;
    later(() => startTurnRef.current(), 650);
  };
  ctl.onDown = (x, z) => { if (!humanTurn()) return; startPt.current = { x, z }; ctl.aim.on = false; };
  ctl.onMove = (x, z) => {
    if (ctl.cam.multi) { startPt.current = null; ctl.aim.on = false; return; }
    const p = startPt.current; if (!p || !humanTurn()) return;
    const dx = p.x - x, dz = p.z - z, len = Math.hypot(dx, dz);
    if (len < 0.25) { ctl.aim.on = false; return; }
    ctl.aim.ang = Math.atan2(dz, dx); { const np = Math.min(1, len / MAXPULL); if (Math.floor(np * 14) !== Math.floor(ctl.aim.power * 14)) sfx.aimTick(np); ctl.aim.power = np; } ctl.aim.on = true;
    };
  ctl.onUp = () => {
    const p = startPt.current; startPt.current = null;
    if (!p || ctl.cam.multi || !humanTurn() || !ctl.aim.on) { ctl.aim.on = false; return; }
    const fwd = mySide() === 'W' ? Math.sin(ctl.aim.ang) < -0.05 : Math.sin(ctl.aim.ang) > 0.05;
    if (!fwd) { ctl.aim.on = false; setMsg('Pull back towards you, then release'); return; }
    fire(ctl.aim.ang, ctl.aim.power);
  };

  // ---- online: receive the other player's moves ----
  const adopt = (st: WState) => {
    const gs = g.current;
    seqRef.current = st.seq;
    if (st.g) unpackG(gs, st.g); else resetGame(gs);
    if (st.fresh) { setPop(null); }
    gs.turn = st.turn === 0 ? 'W' : 'B'; gs.winner = st.winner == null ? null : st.winner === 0 ? 'W' : 'B';
    striker.current.alive = true;
    if (st.skipped) flash('Turn skipped (player was away)');
    if (st.left !== undefined && st.left !== seatRef.current) setMsg(`${oppLabel()} left the game`);
    if (gs.winner) { setMsg(gs.winner === mySide() ? (st.left !== undefined ? 'Friend left — you win! 🎉' : 'You win! 🎉') : `${oppLabel()} wins`); setBusy(false); force((n) => n + 1); return; }
    startTurnRef.current();
  };
  const playRemote = (st: WState) => {
    const gs = g.current; const shot = st.shot!;
    animating.current = true; remote.current = st; seqRef.current = st.seq; clearTimeout(skipTimer.current);
    const side = gs.turn;
    placeStriker(side, 0); setBusy(true); setMsg(`${oppLabel()} is aiming…`);
    slideStriker(shot.x, 450, () => {
      ctl.aim.ang = shot.ang; ctl.aim.power = shot.power; ctl.aim.on = true;
      later(() => fire(shot.ang, shot.power), 650);
    });
  };
  const processLatest = () => {
    const st = latest.current;
    if (!st || st.seq <= seqRef.current || !ctl.bodies.length) return;
    if (ctl.running || animating.current) return;
    if (st.seq === seqRef.current + 1 && st.shot && st.shot.seat !== seatRef.current && !st.fresh && st.left === undefined && !st.skipped) playRemote(st);
    else adopt(st);
  };
  const take = (r: Room) => {
    setRoom(r); roomRef.current = r;
    const st = r.state as unknown as WState | null;
    if (r.status === 'waiting') { setWait(true); return; }
    setWait(false);
    if (st) latest.current = st;
    if (!startedRef.current && r.status === 'playing') { startedRef.current = true; seqRef.current = st?.seq ?? 0; startTurnRef.current(); return; }
    processLatest();
  };
  const resync = async () => { if (!codeRef.current) return; const r = await fetchRoom(codeRef.current); if (r?.state) { remote.current = null; animating.current = false; ctl.running = false; const st = r.state as unknown as WState; seqRef.current = -1; latest.current = st; setRoom(r); roomRef.current = r; adopt(st); } };
  useEffect(() => {
    if (mode !== 'online' || !roomCode) return;
    let alive = true;
    const pull = async () => { const r = await fetchRoom(roomCode); if (alive && r) take(r); };
    const ch = supabase.channel('carrom-' + roomCode)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${roomCode}` },
        (p) => { if (alive && p.new && (p.new as Room).code) take(p.new as Room); })
      .subscribe();
    const iv = setInterval(pull, 4000);
    return () => { alive = false; clearInterval(iv); supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, roomCode]);

  // ---- entering games ----
  const resetBoard = () => {
    timers.current.forEach(clearTimeout); timers.current = []; cancelAnimationFrame(raf.current); clearTimeout(skipTimer.current);
    g.current = newGame(); striker.current = makeStriker('W', 0);
    ctl.running = false; ctl.aim.on = false; remote.current = null; animating.current = false; latest.current = null; seqRef.current = 0;
    setSlide(0); setBusy(false); setPop(null);
  };
  const begin = () => {
    modeRef.current = 'cpu'; setMode('cpu'); setRoom(null); setRoomCode(null); saveCarromRoom(null); setSaved(null); setWait(false);
    resetBoard(); startedRef.current = true; setMsg('Your turn — pull back and release');
    setNonce((n) => n + 1);
    setScreen('game');
  };
  const enter = async (code: string, sd: number) => {
    const r = await fetchRoom(code);
    if (!r) throw new Error('Room not found');
    modeRef.current = 'online'; seatRef.current = sd; setMode('online'); setSeat(sd);
    resetBoard();
    const st = r.state as unknown as WState | null;
    if (st?.g) unpackG(g.current, st.g);
    if (st) { g.current.turn = st.turn === 0 ? 'W' : 'B'; g.current.winner = st.winner == null ? null : st.winner === 0 ? 'W' : 'B'; seqRef.current = st.seq; latest.current = st; }
    startedRef.current = r.status !== 'waiting';
    roomRef.current = r; setRoom(r); setRoomCode(code); codeRef.current = code; saveCarromRoom(code); setSaved(code); setWait(r.status === 'waiting');
    setNonce((n) => n + 1); setScreen('game'); sfx.pop();
  };
  const enterWatch = async (code: string) => {
    try {
      const r = await fetchRoom(code.toUpperCase());
      if (!r) throw new Error('Room not found');
      if (r.status === 'finished') throw new Error('That game has ended');
      specRef.current = true;
      modeRef.current = 'online'; seatRef.current = -1; setMode('online'); setSeat(-1);
      resetBoard();
      const st = r.state as unknown as WState | null;
      if (st?.g) unpackG(g.current, st.g);
      if (st) { g.current.turn = st.turn === 0 ? 'W' : 'B'; g.current.winner = st.winner == null ? null : st.winner === 0 ? 'W' : 'B'; seqRef.current = st.seq; latest.current = st; }
      startedRef.current = r.status !== 'waiting';
      roomRef.current = r; setRoom(r); setRoomCode(r.code); codeRef.current = r.code; setWait(r.status === 'waiting');
      setNonce((n) => n + 1); setScreen('game');
    } catch (e: any) { flash(e.message || 'Could not watch'); setTimeout(onBack, 1200); }
  };
  useEffect(() => { if (watchCode) enterWatch(watchCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doCreate = async () => {
    const n = myName(); saveName(n); setName(n); setBusy(true);
    try { const r = await carromCreate(n); await enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not create room'); }
    setBusy(false);
  };
  const doJoin = async (codeIn?: string) => {
    const n = myName(); saveName(n); setName(n);
    const c = (codeIn || joinCode).trim();
    if (c.length < 4) { flash('Enter the room code'); return; }
    setBusy(true);
    try { const r = await carromJoin(c, n); await enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not join'); }
    setBusy(false);
  };
  useEffect(() => { if (initialCode && !watchCode) doJoin(initialCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resume = async () => {
    if (!saved) return; setBusy(true);
    try {
      const rm = await fetchRoom(saved);
      if (!rm || rm.status === 'finished') { saveCarromRoom(null); setSaved(null); flash('That game has ended'); }
      else { const r = await carromJoin(saved, getName() || 'Player'); await enter(r.code, r.seat); }
    } catch (e: any) { saveCarromRoom(null); setSaved(null); flash(e.message || 'Could not resume'); }
    setBusy(false);
  };
  const leaveOnline = (forfeit: boolean) => {
    const c = codeRef.current;
    if (specRef.current) { clearTimeout(skipTimer.current); ctl.running = false; specRef.current = false; onBack(); return; }
    if (forfeit && c) { carromLeave(c); saveCarromRoom(null); setSaved(null); }
    clearTimeout(skipTimer.current); ctl.running = false;
    modeRef.current = 'cpu'; setMode('cpu'); setRoom(null); setRoomCode(null); setWait(false); setScreen('menu'); setMenuOpen(false);
  };
  const share = async () => {
    if (!roomCode) return;
    const url = `${location.origin}/?room=${roomCode}`;
    const text = `Play Carrom with me on Arena Games! Room code: ${roomCode}`;
    try { if (navigator.share) { await navigator.share({ title: 'Arena Games', text, url: location.origin }); return; } } catch { /* ignore */ }
    try { await navigator.clipboard.writeText(text + ' — ' + location.origin); flash('Copied!'); } catch { flash(url); }
  };
  const rematchNow = async () => {
    if (!roomCode) return;
    try { const st = await carromRematch(roomCode); if (st) { latest.current = st; setPop(null); adopt(st); } } catch (e: any) { flash(e.message || 'Rematch failed'); }
  };

  useEffect(() => {
    if (screen !== 'game') return;
    ctl.bodies = [striker.current, ...g.current.coins];
    if (modeRef.current === 'online') { if (startedRef.current) startTurnRef.current(); else placeStriker('W', 0); }
    else placeStriker('W', 0);
    force((n) => n + 1);
  }, [ctl, screen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (humanTurn()) placeStriker(mySide(), slideX(slide)); }, [slide]); // eslint-disable-line react-hooks/exhaustive-deps

  const backRef = useRef<() => void>(() => {});
  backRef.current = () => { ctl.running = false; if (modeRef.current === 'online') leaveOnline(false); else setScreen('menu'); };
  useEffect(() => {
    if (screen !== 'game') return;
    window.history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') backRef.current(); };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [screen, ctl]);

  const moveBar = (cx: number) => { const r = barRef.current!.getBoundingClientRect(); const v = Math.max(0, Math.min(1, (cx - r.left - 23) / (r.width - 46))); setSlide(v * 2 - 1); };
  const gs = g.current;
  const me = mySide(), op = other(me);
  const online = mode === 'online';
  const mine = score(gs, me), theirs = score(gs, op);
  const qTxt = gs.queen === 'board' ? 'Queen' : gs.queen === 'pending' ? 'Cover it!' : gs.queen === me ? 'You +3' : `${online ? 'Friend' : 'CPU'} +3`;
  const opName = oppLabel();
  const myTurn = gs.turn === me && !gs.winner;
  const SAVED = saved && !roomCode;

  if (screen === 'menu') {
    return (
      <div className="app carrom">
        <CarromScene key="scene" menu={true} ctl={menuCtl} shadows={quality !== 'low'} sparkles={quality === 'high'} quality={quality} />
        <button className="back" onClick={onBack}>← All Games</button>
        <div className="menu">
          <h1>CARROM <span>3D</span></h1>
          <p className="sub">Pull back, release, pocket your coins</p>
          {SAVED && <button className="resume" disabled={busy} onClick={resume}>▶ Resume your online game <b>{saved}</b></button>}
          <div className="panel">
            <div className="seg mtabs">
              <button className={tab === 'cpu' ? 'on' : ''} onClick={() => setTab('cpu')}>🤖 vs Computer</button>
              <button className={tab === 'friends' ? 'on' : ''} onClick={() => setTab('friends')}>👥 With Friend</button>
            </div>
            {tab === 'cpu' ? (
              <>
                <label>Computer difficulty</label>
                <div className="seg">{(['easy', 'medium', 'hard'] as Level[]).map((l) => (
                  <button key={l} className={level === l ? 'on' : ''} onClick={() => { setLevel(l); lset('ag_clevel', l); }}>{l[0].toUpperCase() + l.slice(1)}</button>))}</div>
              </>
            ) : (
              <>
                <label>Your name</label>
                <input className="inp" value={name} maxLength={20} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
                <label>Join with a code</label>
                <div className="joinrow">
                  <input className="inp code" value={joinCode} maxLength={5} placeholder="CODE" onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
                  <button className="primary" disabled={busy} onClick={() => doJoin()}>Join</button>
                </div>
              </>
            )}
            <label>Aim guide</label>
            <div className="seg">
              <button className={assist ? 'on' : ''} onClick={() => { setAssist(true); lset('ag_cassist', '1'); }}>Full (shows hit)</button>
              <button className={!assist ? 'on' : ''} onClick={() => { setAssist(false); lset('ag_cassist', '0'); }}>Short (pro)</button>
            </div>
            <label>Camera view</label>
            <div className="seg">{(['top', '3d', 'low'] as View[]).map((v) => (
              <button key={v} className={view === v ? 'on' : ''} onClick={() => { setView(v); lset('ag_cview', v); }}>{VIEW_LABEL[v]}</button>))}</div>
          </div>
          {tab === 'cpu'
            ? <button className="primary" onClick={begin}>▶ Play vs Computer</button>
            : <button className="primary" disabled={busy} onClick={doCreate}>➕ Create room</button>}
          <div className="row" style={{ width: '100%', maxWidth: 420 }}>
            <button className="ghost" style={{ flex: 1 }} onClick={() => setHelp(true)}>❓ How to play</button>
          </div>
        </div>
        {help && <Help onClose={() => setHelp(false)} />}
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  const winnerName = gs.winner ? (gs.winner === me ? 'You' : opName) : '';
  return (
    <div className="app carrom">
      <CarromScene key="scene" menu={false} ctl={ctl} shadows={quality !== 'low'} sparkles={quality === 'high'} quality={quality} />
      <div className="ctop">
        <div className={'pcard' + (gs.turn === me && !gs.winner ? ' on' : '')}>
          <div className="av you">😎</div><b>{specRef.current ? (room?.names?.['0'] || 'Player 1') : online ? (getName() || 'You') : 'You'}</b>
          <div className="cn"><span>{ownLeft(gs, me)}</span><i className={me === 'W' ? 'cw' : 'cb'} /></div><small>{mine} pt</small>
        </div>
        <div className="cmid"><div className="pile">🪙</div><div className={'qs' + (gs.queen === 'pending' ? ' hot' : '')}>👑 {qTxt}</div></div>
        <div className={'pcard' + (gs.turn === op && !gs.winner ? ' on' : '')}>
          <div className="av cpu">{online ? '🙂' : '🤖'}</div><b>{opName}</b>
          <div className="cn"><span>{ownLeft(gs, op)}</span><i className={op === 'W' ? 'cw' : 'cb'} /></div><small>{theirs} pt</small>
        </div>
      </div>
      <button className="vpill" onClick={cycleView}>🎥 {VIEW_LABEL[view]}</button>
      <div className="tip">{msg}</div>
      {pop && <div key={pop.id} className={'pop ' + pop.cls}>{pop.text}</div>}
      <div className="hintline">{busy || gs.winner || !myTurn ? '' : 'Drag back to aim · release to shoot · two fingers to turn / zoom'}</div>
      <div className="cbot">
        <button className="rbtn" onClick={() => setHelp(true)}>❓</button>
        <div className={'wbar' + (busy || !myTurn ? ' off' : '')} ref={barRef}
          onPointerDown={(e) => { if (busy || !myTurn) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); moveBar(e.clientX); }}
          onPointerMove={(e) => { if (e.buttons) moveBar(e.clientX); }}>
          <div className="wknob" style={{ left: `calc(${(slide + 1) * 50}% - ${(slide + 1) * 23}px)` }} />
        </div>
        <button className="rbtn" onClick={() => setMenuOpen(true)}>☰</button>
      </div>
      {menuOpen && (
        <div className="modal" onClick={() => setMenuOpen(false)}><div className="box sheet" onClick={(e) => e.stopPropagation()}>
          <h3 style={{ margin: '0 0 8px' }}>Menu</h3>
          <button className="primary sm" onClick={() => setMenuOpen(false)}>▶ Resume</button>
          <div className="btns" style={{ marginTop: 8 }}>
            <button onClick={onSound}>{sound ? '🔊 Sound on' : '🔇 Sound off'}</button>
            <button onClick={onQuality}>⚙ Graphics: {quality}</button>
          </div>
          <div className="btns" style={{ marginTop: 8 }}>
            <button onClick={() => { const v = !assist; setAssist(v); lset('ag_cassist', v ? '1' : '0'); }}>🎯 Aim guide: {assist ? 'Full' : 'Short'}</button>
            <button onClick={cycleView}>🎥 View: {VIEW_LABEL[view]}</button>
          </div>
          {!online && <button className="ghost" onClick={() => { setMenuOpen(false); begin(); }}>🔁 New game</button>}
          {online && roomCode && <button className="ghost" onClick={() => { setMenuOpen(false); setInviteOpen(true); }}>👥 Invite a friend · {roomCode}</button>}
          {online
            ? <button className="ghost" onClick={() => leaveOnline(false)}>{specRef.current ? '✕ Stop watching' : 'Game menu (keep playing later)'}</button>
            : <button className="ghost" onClick={() => { setMenuOpen(false); setScreen('menu'); }}>Game menu</button>}
          {online && !specRef.current && <button className="ghost danger" onClick={() => { if (confirm('Leave for good? Your friend wins.')) leaveOnline(true); }}>🚪 Leave game</button>}
          <button className="ghost" onClick={onBack}>← All games</button>
          <a className="ghost" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} href={FIRE_ARENA_URL}>← Fire Arena</a>
        </div></div>
      )}
      {wait && roomCode && (
        <div className="modal"><div className="box">
          <p>Share this code with your friend</p>
          <div className="bigcode">{roomCode}</div>
          <button className="primary sm" onClick={share}>📤 Share</button>
          <button className="ghost" onClick={async () => { try { await navigator.clipboard.writeText(roomCode); flash('Code copied!'); } catch { /* */ } }}>Copy code</button>
          <button className="ghost" onClick={() => setInviteOpen(true)}>👥 Invite a friend</button>
          <p className="sub">Waiting for your friend… the game starts when they join.</p>
          <button className="ghost danger" onClick={() => leaveOnline(true)}>✕ Cancel room</button>
        </div></div>
      )}
      {inviteOpen && roomCode && <InviteSheet game="carrom" code={roomCode} onClose={() => setInviteOpen(false)} />}
      {gs.winner && (
        <div className="modal"><div className="box">
          <h2 style={{ margin: 0 }}>{gs.winner === me ? '🏆 You win!' : `${winnerName} wins`}</h2>
          <p className="sub">You {mine} pt · {opName} {theirs} pt</p>
          <p className="sub">Coins left — You {ownLeft(gs, me)} · {opName} {ownLeft(gs, op)}</p>
          {online
            ? <><button className="primary sm" onClick={rematchNow}>🔁 Rematch</button><button className="ghost" onClick={() => leaveOnline(true)}>Leave</button></>
            : <><button className="primary sm" onClick={begin}>🔁 Play again</button><button className="ghost" onClick={() => setScreen('menu')}>Menu</button></>}
        </div></div>
      )}
      {help && <Help onClose={() => setHelp(false)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" onClick={onClose}><div className="box sheet" style={{ textAlign: 'left', maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
      <h3 style={{ margin: '0 0 8px' }}>🎯 How to play</h3>
      <ul className="howto">
        <li>Slide the striker along your line (bottom).</li>
        <li><b>Camera:</b> tap 🎥 for Top / 3D / Low. Use two fingers to turn, tilt and zoom the board.</li>
        <li><b>With a friend:</b> create a room and share the code, or invite a friend from the Friends tab.</li>
        <li>Drag back anywhere on the board, like a slingshot. Longer drag = more power. Release to shoot.</li>
        <li>Pocket all 9 coins of your colour to win (the room creator plays White).</li>
        <li>Pocket your coin = shoot again. Miss = turn passes.</li>
        <li>Pocket the other colour = it goes back to the centre and your turn ends.</li>
        <li><b>Queen 👑</b> = 3 points. After pocketing it, pocket one of your coins in the same turn to cover it, or it returns.</li>
        <li>Striker in a pocket = foul, one of your coins comes back.</li>
        <li>You can't pocket your last coin before the Queen.</li>
      </ul>
      <button className="primary sm" onClick={onClose}>Got it</button>
    </div></div>
  );
}
