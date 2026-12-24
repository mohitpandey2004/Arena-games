import { useEffect, useRef, useState } from 'react';
import InviteSheet from './InviteSheet';
import { FIRE_ARENA_URL } from './config';
import {
  DrawView, drawChoices, drawCreate, drawPickCustom, drawGuess, drawJoin, drawLeave, drawPick, drawStart, drawSync, drawTick,
  getName, saveDrawRoom, saveName, savedDrawRoom, supabase,
} from './online';
import { sfx } from './sound';
import { useComms } from './comms';

interface Props { onBack: () => void; sound: boolean; onSound: () => void; initialCode?: string; watchCode?: string }
interface Stroke { id: string; c: string; w: number; p: number[] }
interface Msg { id: number; kind: 'chat' | 'ok' | 'sys' | 'close'; name?: string; text: string }

const COLORS = ['#111111', '#e53935', '#ff7a1a', '#ffd23a', '#43a047', '#1e88e5', '#8e24aa', '#ec407a', '#795548', '#9aa0a6'];
const SIZES = [5, 11, 22];
const REACT = ['😂', '😮', '👍', '🔥', '❤️', '👏'];
const PICKER = ['😀', '😂', '🤣', '😍', '😎', '🤔', '😮', '😅', '😭', '😡', '👍', '👎', '👏', '🔥', '❤️', '🎉', '💯', '🙈', '🤯', '🥳'];
const AV = ['#e53935', '#1e88e5', '#43a047', '#ff7a1a', '#8e24aa', '#00acc1', '#ec407a', '#7cb342'];
const CV = 600;
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* ignore */ } };

function paint(ctx: CanvasRenderingContext2D, s: Stroke, from = 0) {
  const k = CV / 1000;
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const n = s.p.length / 2;
  if (n === 1 && from === 0) { ctx.beginPath(); ctx.arc(s.p[0] * k, s.p[1] * k, s.w / 2, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.beginPath();
  const st = Math.max(0, from - 1);
  ctx.moveTo(s.p[st * 2] * k, s.p[st * 2 + 1] * k);
  for (let i = st + 1; i < n; i++) ctx.lineTo(s.p[i * 2] * k, s.p[i * 2 + 1] * k);
  ctx.stroke();
}

export default function Draw({ onBack, sound, onSound, initialCode, watchCode }: Props) {
  const [spec, setSpec] = useState(!!watchCode);
  const [name, setName] = useState(getName());
  const [joinCode, setJoinCode] = useState((initialCode || '').toUpperCase());
  const [code, setCode] = useState<string | null>(null);
  const [seat, setSeat] = useState(0);
  const [v, setV] = useState<DrawView | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(savedDrawRoom());
  const [help, setHelp] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [rounds, setRounds] = useState(3);
  const [secs, setSecs] = useState(80);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [picker, setPicker] = useState(false);
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(1);
  const [eraser, setEraser] = useState(false);
  const [choices, setChoices] = useState<string[] | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const [ownWord, setOwnWord] = useState('');
  const [myWord, setMyWord] = useState<string | null>(null);
  const [floats, setFloats] = useState<{ id: number; e: string; x: number }[]>([]);
  const [, setTick] = useState(0);
  const [voiceSheet, setVoiceSheet] = useState(false);
  const comms = useComms(code && !spec ? code : null, seat, name.trim() || getName() || 'Player', true);

  const cv = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);
  const pend = useRef<number[]>([]);
  const flushT = useRef(0);
  const ch = useRef<any>(null);
  const offset = useRef(0);
  const vRef = useRef<DrawView | null>(null);
  const seatRef = useRef(0); seatRef.current = seat;
  const codeRef = useRef<string | null>(null); codeRef.current = code;
  const prev = useRef<DrawView['st'] | null>(null);
  const announced = useRef<Set<number>>(new Set());
  const roundScores = useRef<Record<string, number>>({});
  const lastTick = useRef(0);
  const mid = useRef(0);
  const chatEnd = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearTimeout(flushT.current); }; }, []);

  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(null), 2400); };
  const names = v?.names || {};
  const nm = (s: number) => names[String(s)] || 'Player';
  const st = v?.st;
  const isDrawer = !!st && st.drawer === seat && st.phase !== 'lobby' && st.phase !== 'over';
  const iSolved = !!st && st.solved.includes(seat);
  const canDraw = isDrawer && st!.phase === 'drawing';
  const canDrawRef = useRef(false); canDrawRef.current = canDraw;
  const seats = Object.keys(names).map(Number).sort((a, b) => a - b);
  const host = seats[0];
  const left = st?.endsAt ? Math.max(0, Math.ceil((st.endsAt - (Date.now() + offset.current)) / 1000)) : 0;

  const addMsg = (m: Omit<Msg, 'id'>) => setMsgs((l) => [...l.slice(-60), { ...m, id: ++mid.current }]);

  // ---------- canvas ----------
  const redraw = () => {
    const c = cv.current; if (!c) return; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, CV, CV);
    strokes.current.forEach((s) => paint(ctx, s));
  };
  useEffect(() => { redraw(); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (event: string, payload: unknown) => { try { ch.current?.send({ type: 'broadcast', event, payload }); } catch { /* ignore */ } };
  const addPoints = (id: string, c: string, w: number, p: number[]) => {
    const ctx = cv.current?.getContext('2d'); let s = strokes.current.find((x) => x.id === id);
    const isNew = !s;
    if (!s) { s = { id, c, w, p: [] }; strokes.current.push(s); }
    const from = s.p.length / 2; s.p.push(...p);
    if (ctx) { if (isNew && p.length === 2) paint(ctx, s); else paint(ctx, s, from); }
  };
  const flush = () => {
    clearTimeout(flushT.current); flushT.current = 0;
    const s = cur.current; if (!s || !pend.current.length) return;
    send('seg', { id: s.id, c: s.c, w: s.w, p: pend.current }); pend.current = [];
  };
  const pt = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(1000, Math.round(((e.clientX - r.left) / r.width) * 1000))), Math.max(0, Math.min(1000, Math.round(((e.clientY - r.top) / r.height) * 1000)))];
  };
  const down = (e: React.PointerEvent) => {
    if (!canDrawRef.current) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const c = eraser ? '#ffffff' : color, w = eraser ? 30 : SIZES[size];
    const p = pt(e); const id = `${seatRef.current}-${Date.now()}`;
    cur.current = { id, c, w, p: [] }; pend.current = [...p];
    addPoints(id, c, w, p);
    if (!flushT.current) flushT.current = window.setTimeout(flush, 60);
  };
  const move = (e: React.PointerEvent) => {
    const s = cur.current; if (!s || !canDrawRef.current) return;
    const p = pt(e); const last = s.p.length >= 2 ? [s.p[s.p.length - 2], s.p[s.p.length - 1]] : null;
    if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 3) return;
    pend.current.push(...p); addPoints(s.id, s.c, s.w, p);
    if (!flushT.current) flushT.current = window.setTimeout(flush, 60);
  };
  const up = () => { if (cur.current) { flush(); cur.current = null; } };
  const undo = () => { if (!canDraw) return; strokes.current.pop(); redraw(); send('undo', {}); };
  const clearAll = () => { if (!canDraw) return; strokes.current = []; redraw(); send('clear', {}); };

  // ---------- state sync ----------
  const apply = (nv: DrawView | null) => {
    if (!nv || !nv.st || !mounted.current) return;
    offset.current = nv.now - Date.now();
    const c = vRef.current; if (c && nv.st.seq < c.st.seq) return;
    vRef.current = nv; setV(nv);
  };
  const needFull = () => window.setTimeout(() => send('need', {}), 400);

  useEffect(() => { // react to phase changes
    if (!v || !code) return;
    const s = v.st, p = prev.current;
    const fresh = !p;
    if (s.phase === 'choosing' && (fresh || p!.phase !== 'choosing' || p!.drawer !== s.drawer || p!.round !== s.round)) {
      strokes.current = []; redraw(); announced.current = new Set(); roundScores.current = { ...s.scores }; setMyWord(null); setChoices(null); setOwnOpen(false); setOwnWord(''); setText('');
      if (s.drawer === seat) { sfx.turn(); buzz(60); }
    }
    if (fresh) { announced.current = new Set(s.solved); roundScores.current = { ...s.scores }; if (s.phase === 'drawing' && s.drawer !== seat) needFull(); }
    else if (s.phase === 'drawing' && p!.phase !== 'drawing' && s.drawer !== seat) needFull();
    s.solved.forEach((sd) => {
      if (announced.current.has(sd)) return; announced.current.add(sd);
      addMsg({ kind: 'ok', text: `${sd === seat ? 'You' : nm(sd)} guessed the word!` });
      if (sd === seat) { sfx.home(); buzz([40, 40, 80]); } else sfx.pop();
    });
    if (s.phase === 'reveal' && (fresh || p!.phase !== 'reveal')) addMsg({ kind: 'sys', text: `The word was “${s.lastWord}”` });
    if (s.phase === 'over' && (fresh || p!.phase !== 'over')) { addMsg({ kind: 'sys', text: 'Game over!' }); const top = Math.max(...Object.values(s.scores)); if ((s.scores[String(seat)] || 0) === top && top > 0) sfx.win(); }
    prev.current = s;
    if (s.drawer === seat && (s.phase === 'choosing' || s.phase === 'drawing' || s.phase === 'reveal')) {
      drawChoices(code).then((r) => { if (!mounted.current || !r) return; if (r.choices) setChoices(r.choices); if (r.word) setMyWord(r.word); }).catch(() => {});
    }
  }, [v?.st.seq, v?.st.phase, code]); // eslint-disable-line react-hooks/exhaustive-deps

  // channel + polling
  useEffect(() => {
    if (!code) return;
    let alive = true;
    const pull = async () => { try { apply(await drawSync(code)); } catch { /* ignore */ } };
    pull();
    const c = supabase.channel('drawcv-' + code, { config: { broadcast: { self: false } } });
    c.on('broadcast', { event: 'seg' }, ({ payload }: any) => { if (!canDrawRef.current) addPoints(payload.id, payload.c, payload.w, payload.p); });
    c.on('broadcast', { event: 'undo' }, () => { strokes.current.pop(); redraw(); });
    c.on('broadcast', { event: 'clear' }, () => { strokes.current = []; redraw(); });
    c.on('broadcast', { event: 'need' }, () => { if (canDrawRef.current) send('full', { strokes: strokes.current }); });
    c.on('broadcast', { event: 'full' }, ({ payload }: any) => { if (!canDrawRef.current) { strokes.current = payload.strokes || []; redraw(); } });
    c.on('broadcast', { event: 'chat' }, ({ payload }: any) => {
      if (!payload || payload.s === seatRef.current) return;   // never show my own message twice
      const who = (vRef.current?.names || {})[String(payload.s)] || 'Player';
      addMsg({ kind: 'chat', name: who, text: String(payload.t).slice(0, 120) }); sfx.emoji();
    });
    c.on('broadcast', { event: 'emo' }, ({ payload }: any) => float(payload.e));
    c.subscribe((status: string) => { if (status === 'SUBSCRIBED') send('need', {}); });
    ch.current = c;
    const rc = supabase.channel('drawroom-' + code)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${code}` }, () => { if (alive) pull(); })
      .subscribe();
    const iv = setInterval(pull, 3000);
    const clock = setInterval(() => setTick((n) => n + 1), 250);
    return () => { alive = false; clearInterval(iv); clearInterval(clock); supabase.removeChannel(c); supabase.removeChannel(rc); ch.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // any player moves the game on when a timer runs out (server decides; safe to call many times)
  useEffect(() => {
    if (!code) return;
    const iv = setInterval(async () => {
      if (spec) return;
      const cv0 = vRef.current; if (!cv0) return; const s = cv0.st;
      if (s.phase === 'lobby' || s.phase === 'over' || !s.endsAt) return;
      const rem = s.endsAt - (Date.now() + offset.current);
      const now = Date.now();
      const due = rem <= -(300 + seatRef.current * 250);
      const hintTime = s.phase === 'drawing' && now - lastTick.current > 3000 + seatRef.current * 400;
      if ((due && now - lastTick.current > 1200) || hintTime) {
        lastTick.current = now;
        try { apply(await drawTick(code)); } catch { /* ignore */ }
      }
      if (s.phase === 'drawing' && rem > 0 && rem < 6000 && !(s.drawer === seatRef.current)) sfx.tick();
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  useEffect(() => { { const b = chatEnd.current?.parentElement; if (b) b.scrollTop = b.scrollHeight; } }, [msgs.length]);

  // tell everyone when a player leaves the room
  const seenNames = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!v) { seenNames.current = {}; return; }
    const prev = seenNames.current, cur = v.names || {};
    for (const k of Object.keys(prev)) if (!(k in cur) && Number(k) !== seat) addMsg({ kind: 'sys', text: `${prev[k]} left the room 👋` });
    seenNames.current = { ...cur };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v?.names]);


  const float = (e: string) => { const id = ++mid.current; setFloats((f) => [...f.slice(-12), { id, e, x: 10 + Math.random() * 80 }]); window.setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 2200); };
  const react = (e: string) => { float(e); send('emo', { e }); };

  // ---------- room actions ----------
  const enter = (c: string, sd: number) => {
    setSeat(sd); seatRef.current = sd; setCode(c); codeRef.current = c; saveDrawRoom(c); setSaved(c);
    strokes.current = []; prev.current = null; vRef.current = null; setV(null); setMsgs([]); setChoices(null); setMyWord(null); announced.current = new Set();
  };
  const myName = () => { const n = name.trim() || 'Player'; saveName(n); setName(n); return n; };
  const doCreate = async () => { setBusy(true); try { const r = await drawCreate(myName(), rounds, secs); enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not create room'); } setBusy(false); };
  const doJoin = async (c0?: string) => {
    const c = (c0 || joinCode).trim(); if (c.length < 4) { flash('Enter the room code'); return; }
    setBusy(true); try { const r = await drawJoin(c, myName()); enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not join'); } setBusy(false);
  };
  const doWatch = async (c: string) => {
    setBusy(true);
    try { const sv = await drawSync(c.toUpperCase()); if (!sv) throw new Error('Room not found'); if (sv.status === 'finished') throw new Error('That game has ended'); setSpec(true); enter(c.toUpperCase(), -1); saveDrawRoom(null); setSaved(null); }
    catch (e: any) { flash(e.message || 'Could not watch'); setTimeout(onBack, 1200); }
    setBusy(false);
  };
  useEffect(() => { if (watchCode) doWatch(watchCode); else if (initialCode) doJoin(initialCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resume = async () => {
    if (!saved) return; setBusy(true);
    try { const r = await drawJoin(saved, getName() || 'Player'); const sv = await drawSync(r.code); if (!sv || sv.st.phase === 'over' && sv.status === 'finished') throw new Error('That game has ended'); enter(r.code, r.seat); }
    catch (e: any) { saveDrawRoom(null); setSaved(null); flash(e.message || 'Could not resume'); }
    setBusy(false);
  };
  const leave = (forget: boolean) => {
    const c = codeRef.current;
    if (comms.voiceOn) comms.stopVoice();
    setVoiceSheet(false);
    if (forget && c && !spec) { drawLeave(c); saveDrawRoom(null); setSaved(null); }
    setCode(null); setV(null); vRef.current = null; prev.current = null; setMsgs([]);
    if (spec) onBack();
  };
  const backRef = useRef<() => void>(() => {}); backRef.current = () => leave(false);
  useEffect(() => {
    if (!code) return;
    window.history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') backRef.current(); };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [code]);
  const share = async () => {
    if (!code) return; const t = `Play Draw & Guess with me on Arena Games! Room code: ${code}`;
    try { if (navigator.share) { await navigator.share({ title: 'Arena Games', text: t, url: location.origin }); return; } } catch { /* ignore */ }
    try { await navigator.clipboard.writeText(t + ' — ' + location.origin); flash('Copied!'); } catch { /* ignore */ }
  };
  const start = async () => { try { apply(await drawStart(code!)); } catch (e: any) { flash(e.message || 'Could not start'); } };
  const pickOwn = async () => {
    const w = ownWord.trim();
    if (w.length < 2) { flash('Write at least 2 letters'); return; }
    if (!/^[\p{L}][\p{L} ]*$/u.test(w) || w.length > 20) { flash('Only letters, max 20'); return; }
    setChoices(null); setOwnOpen(false);
    try { apply(await drawPickCustom(code!, w)); } catch (e: any) { flash(e.message || 'Try again'); }
  };
  const pick = async (i: number) => { setChoices(null); try { apply(await drawPick(code!, i)); } catch (e: any) { flash(e.message || 'Try again'); } };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault(); const t = text.trim(); if (!t || !code || !st) return; setText(''); setPicker(false);
    const guessing = st.phase === 'drawing';
    if (guessing && (isDrawer || iSolved)) { flash(isDrawer ? "You're drawing — can't chat" : 'You already guessed it ✓'); return; }
    if (guessing) {
      try {
        const r = await drawGuess(code, t);
        if (r.ok) {   // show the green tick at once, don't wait for the next sync
          announced.current.add(seat);
          addMsg({ kind: 'ok', text: `✓ Correct! +${r.pts ?? 0} points` });
          sfx.home(); buzz([40, 40, 80]);
          drawSync(code).then(apply).catch(() => {});
          return;
        }
        if (r.close) addMsg({ kind: 'close', text: `“${t}” is very close!` });
        else addMsg({ kind: 'chat', name: 'You', text: t });
        if (!r.skip) send('chat', { s: seat, t });
      } catch (err: any) { flash(err.message || 'Could not send'); }
      return;
    }
    addMsg({ kind: 'chat', name: 'You', text: t }); send('chat', { s: seat, t });
  };

  // ---------- screens ----------
  if (!code || !v || !st) {
    return (
      <div className="app draw">
        <button className="back" onClick={onBack}>← All Games</button>
        <div className="menu dr-menu">
          <div className="dr-logo">🎨</div>
          <h1>DRAW <span>&amp; GUESS</span></h1>
          <p className="sub">One draws, everyone guesses. 2–8 players.</p>
          {saved && !code && <button className="resume" disabled={busy} onClick={resume}>▶ Resume your game <b>{saved}</b></button>}
          <div className="panel">
            <label>Your name</label>
            <input className="inp" value={name} maxLength={20} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
            <label>Join with a code</label>
            <div className="joinrow">
              <input className="inp code" value={joinCode} maxLength={5} placeholder="CODE" onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
              <button className="primary" disabled={busy} onClick={() => doJoin()}>Join</button>
            </div>
            <label>Create: rounds and drawing time</label>
            <div className="seg">{[2, 3, 4, 5].map((r) => <button key={r} className={rounds === r ? 'on' : ''} onClick={() => setRounds(r)}>{r} rounds</button>)}</div>
            <div className="seg">{[60, 80, 100].map((t) => <button key={t} className={secs === t ? 'on' : ''} onClick={() => setSecs(t)}>{t}s</button>)}</div>
          </div>
          <button className="primary" disabled={busy} onClick={doCreate}>➕ Create room</button>
          <div className="row" style={{ width: '100%', maxWidth: 420 }}>
            <button className="ghost" style={{ flex: 1 }} onClick={() => setHelp(true)}>❓ How to play</button>
          </div>
          {code && !v && <p className="sub">Joining…</p>}
        </div>
        {help && <Help onClose={() => setHelp(false)} />}
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  const lobby = st.phase === 'lobby';
  const over = st.phase === 'over';
  const ranking = seats.map((s) => ({ s, pts: st.scores[String(s)] || 0 })).sort((a, b) => b.pts - a.pts);
  const hintTxt = st.phase === 'drawing' ? (isDrawer ? (myWord || '…') : (st.hint || '').split('').join(' ')) : st.phase === 'reveal' ? (st.lastWord || '') : '';
  const lowTime = st.phase === 'drawing' && left <= 10;

  return (
    <div className="app draw in">
      <div className="dr-top">
        <button className="dr-x" onClick={() => leave(false)}>←</button>
        <div className="dr-mid">
          {lobby ? <b>Lobby · {code}</b> : over ? <b>Final scores</b> : (
            <>
              <small>Round {Math.min(st.round, st.rounds)}/{st.rounds}{st.phase === 'drawing' && !isDrawer ? ` · ${st.wordLen} letters` : ''}</small>
              <div className={'dr-word' + (isDrawer ? ' mine' : '')}>{st.phase === 'choosing' ? (isDrawer ? 'Pick a word' : `${nm(st.drawer!)} is choosing…`) : hintTxt}</div>
            </>
          )}
        </div>
        {!lobby && !over ? <div className={'dr-timer' + (lowTime ? ' low' : '')}>{left}</div> : <button className="dr-x" onClick={() => setHelp(true)}>?</button>}
      </div>

      <div className="dr-players" style={lobby ? { display: 'none' } : undefined}>
        {seats.map((s) => (
          <div key={s} className={'dr-p' + (comms.speaking.includes(s) ? ' speak' : '') + (s === st.drawer && !lobby && !over ? ' dw' : '') + (st.solved.includes(s) ? ' ok' : '') + (s === seat ? ' me' : '')}>
            <div className="dr-av" style={{ background: AV[s % 8] }}>{nm(s)[0].toUpperCase()}{s === st.drawer && !lobby && !over && <i>✏️</i>}{st.solved.includes(s) && <i>✓</i>}{(comms.voiceSeats.includes(s) || (s === seat && comms.voiceOn)) && <em className="dr-vm">🎙</em>}</div>
            <b>{s === seat ? 'You' : nm(s).slice(0, 8)}</b><small>{st.scores[String(s)] || 0}</small>
          </div>))}
      </div>

      {lobby || over ? (
        <div className="dr-lobby">
          {lobby && (<>
            <div className="dr-card">
              <small>ROOM CODE</small>
              <div className="dr-code">{code}</div>
              <div className="dr-acts">
                <button className="dr-act pri" onClick={share}>📤 Share</button>
                <button className="dr-act" onClick={() => setInviteOpen(true)}>👥 Invite</button>
              </div>
            </div>
            <div className="dr-slotsh"><b>Players</b><span>{seats.length}/8</span></div>
            <div className="dr-slots">
              {Array.from({ length: 8 }, (_, i) => {
                const sv = seats[i];
                return sv === undefined ? (
                  <div key={i} className="dr-slot empty"><div className="dr-av ghost">+</div><b>Waiting…</b></div>
                ) : (
                  <div key={i} className={'dr-slot' + (sv === seat ? ' me' : '')}>
                    <div className="dr-av" style={{ background: AV[sv % 8] }}>{nm(sv)[0].toUpperCase()}{sv === host && <i>👑</i>}</div>
                    <b>{sv === seat ? 'You' : nm(sv).slice(0, 8)}</b>
                  </div>);
              })}
            </div>
            <div className="dr-set"><span>🎯 {st.rounds} rounds</span><span>⏱ {st.dsecs}s each</span></div>
            <div className="dr-cta">
              {seat === host
                ? <button className="dr-go" disabled={seats.length < 2} onClick={start}>{seats.length < 2 ? 'Waiting for players…' : '▶ Start game'}</button>
                : <div className="dr-wait">Waiting for {nm(host)} to start…</div>}
              <button className="dr-leave" onClick={() => leave(true)}>{seat === host ? '✕ Cancel room' : '✕ Leave room'}</button>
            </div>
          </>)}
          {over && (<>
            <h2 style={{ margin: '4px 0' }}>🏆 {nm(ranking[0].s)} wins!</h2>
            <div className="dr-rank">{ranking.map((r, i) => (
              <div key={r.s} className={'rk' + (r.s === seat ? ' me' : '')}><span>{['🥇', '🥈', '🥉'][i] || i + 1}</span><b>{r.s === seat ? 'You' : nm(r.s)}</b><em>{r.pts}</em></div>))}</div>
            <p className="sub small">🏆 Points are saved to the Draw leaderboard for logged-in players</p>
            {seat === host ? <button className="primary" onClick={start}>🔁 Play again</button> : <p className="sub">Waiting for {nm(host)} to play again…</p>}
            <button className="ghost" onClick={() => leave(true)}>Leave</button>
          </>)}
        </div>
      ) : (
        <div className="dr-boardwrap">
          <canvas ref={cv} width={CV} height={CV} className={'dr-cv' + (canDraw ? ' can' : '')}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          {floats.map((f) => <div key={f.id} className="dr-fl" style={{ left: f.x + '%' }}>{f.e}</div>)}
          {st.phase === 'choosing' && !isDrawer && <div className="dr-ov wt"><div className="dr-spin">🎨</div><p>{nm(st.drawer!)} is choosing a word…</p></div>}
          {st.phase === 'reveal' && (
            <div className="dr-ov rv"><small>The word was</small><h2>{st.lastWord}</h2>
              {seats.map((s) => ({ s, d: (st.scores[String(s)] || 0) - (roundScores.current[String(s)] || 0) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d).map((x) => (
                <div key={x.s} className="dr-gain"><span>{x.s === seat ? 'You' : nm(x.s)}</span><b>+{x.d}</b></div>))}
              {st.solved.length === 0 && <p>Nobody guessed it 😅</p>}</div>)}
        </div>
      )}

      {st.phase === 'choosing' && isDrawer && !spec && (
        <div className="dr-pickscreen">
          <div className="dr-pcard">
            <div className="dr-ptop"><small>ROUND {Math.min(st.round, st.rounds)}/{st.rounds}</small><div className={'dr-ptimer' + (left <= 5 ? ' low' : '')}>{left}</div></div>
            <h3>Choose a word to draw</h3>
            {(choices || ['…', '…', '…']).map((w, i) => <button key={i} className="dr-choice" disabled={!choices} onClick={() => pick(i)}><em>{i + 1}</em><span>{w}</span></button>)}
            {!ownOpen
              ? <button className="dr-own" disabled={!choices} onClick={() => setOwnOpen(true)}>✏️ Write your own word</button>
              : (<div className="dr-ownbox">
                  <input className="inp" autoFocus maxLength={20} value={ownWord} placeholder="e.g. Goa trip" onChange={(e) => setOwnWord(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') pickOwn(); }} />
                  <button className="primary sm" onClick={pickOwn}>Use</button>
                </div>)}
            <small className="dr-pnote">{ownOpen ? "Own words don't count for the leaderboard" : `Auto-picks in ${left}s`}</small>
          </div>
        </div>)}

      {canDraw && (
        <div className="dr-tools">
          <div className="dr-colors">{COLORS.map((c) => <button key={c} className={'dr-c' + (!eraser && color === c ? ' on' : '')} style={{ background: c }} onClick={() => { setColor(c); setEraser(false); }} />)}</div>
          <div className="dr-tool2">
            {SIZES.map((s, i) => <button key={s} className={'dr-sz' + (size === i && !eraser ? ' on' : '')} onClick={() => { setSize(i); setEraser(false); }}><i style={{ width: 6 + i * 6, height: 6 + i * 6 }} /></button>)}
            <button className={'dr-tb' + (eraser ? ' on' : '')} onClick={() => setEraser(!eraser)}>🧽</button>
            <button className="dr-tb" onClick={undo}>↩</button>
            <button className="dr-tb" onClick={clearAll}>🗑</button>
          </div>
        </div>
      )}

      <div className="dr-chat">
        {msgs.map((m) => (
          <div key={m.id} className={'dm ' + m.kind}>{m.kind === 'chat' && <b>{m.name}: </b>}{m.text}</div>))}
        <div ref={chatEnd} />
      </div>
      {picker && <div className="dr-pick">{PICKER.map((e) => <button key={e} onClick={() => setText((t) => (t + e).slice(0, 60))}>{e}</button>)}</div>}
      {spec ? <div className="dr-spec">👁 You are watching — guessing is off</div> : <>
      <form className="dr-in" onSubmit={submit}>
        <button type="button" className="dr-emo" onClick={() => setPicker(!picker)}>😀</button>
        <input className="inp" value={text} maxLength={60} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="send"
          placeholder={isDrawer && st.phase === 'drawing' ? "You're drawing…" : iSolved && st.phase === 'drawing' ? 'You got it! ✓' : st.phase === 'drawing' ? 'Type your guess…' : 'Say something…'}
          onChange={(e) => setText(e.target.value)} />
        <button className="primary sm" type="submit">Send</button>
      </form>
      <div className="dr-react">
        {!lobby && <><button className={'dr-vb' + (comms.voiceOn ? (comms.muted ? ' off' : ' live') : '')} onClick={() => { if (comms.voiceOn) comms.toggleMute(); else comms.startVoice(true); }}>🎙</button>
        <button className={'dr-vb' + (comms.voiceOn ? ' live2' : '')} onClick={() => setVoiceSheet(true)}>🔊{comms.voiceSeats.filter((x) => x !== seat).length > 0 && <b className="badge g">{comms.voiceSeats.filter((x) => x !== seat).length}</b>}</button></>}
        {REACT.map((e) => <button key={e} onClick={() => react(e)}>{e}</button>)}
        {!lobby && <button className="dr-lv" onClick={() => { if (window.confirm('Leave this game? The others will keep playing.')) leave(true); }}>🚪 Leave</button>}
      </div></>}
      {spec && <button className="dr-leave" onClick={() => leave(true)}>✕ Stop watching</button>}

      {voiceSheet && !spec && (
        <div className="modal vsheet-bg" onClick={() => setVoiceSheet(false)}>
          <div className="vsheet" onClick={(e) => e.stopPropagation()}>
            <div className="vgrab" />
            <div className="vhead"><b>🔊 Voice</b><button onClick={() => setVoiceSheet(false)}>✕</button></div>
            {!comms.voiceOn ? (<>
              <p className="vsub">Join voice to talk and listen to your friends.</p>
              <button className="primary sm" onClick={() => comms.startVoice(true)}>🎙 Join with mic</button>
              <button className="ghost" onClick={() => comms.startVoice(false)}>🎧 Join to listen only</button>
            </>) : (<>
              <div className="vmic"><span>🎙 My mic</span><button className={'vsw' + (comms.muted ? '' : ' on')} onClick={comms.toggleMute}><i /></button></div>
              <div className="vlbl">Players in voice</div>
              <div className="vrow all"><span className="vname"><b>Everyone</b></span><button className={'vsw' + (comms.allMuted ? '' : ' on')} onClick={() => comms.muteAll(!comms.allMuted)}><i /></button></div>
              {comms.voiceSeats.filter((x) => x !== seat).length === 0 && <div className="vsub">No one else has joined voice yet.</div>}
              {comms.voiceSeats.filter((x) => x !== seat).map((c) => {
                const off = comms.allMuted || comms.mutedSeats.includes(c);
                return (
                  <div key={c} className={'vrow' + (comms.speaking.includes(c) ? ' speak' : '')}>
                    <div className="pav" style={{ ['--c' as any]: AV[c % 8] }}>{(nm(c)[0] || '?').toUpperCase()}</div>
                    <span className="vname"><b>{nm(c)}</b>{comms.speaking.includes(c) && <em>speaking…</em>}</span>
                    <button className={'vsw spk' + (off ? '' : ' on')} onClick={() => comms.toggleSeatMute(c)}>{off ? '🔇' : '🔊'}</button>
                  </div>);
              })}
              <button className="ghost" onClick={() => { comms.stopVoice(); setVoiceSheet(false); }}>Leave voice</button>
            </>)}
          </div>
        </div>
      )}
      {inviteOpen && <InviteSheet game="draw" code={code} onClose={() => setInviteOpen(false)} />}
      {help && <Help onClose={() => setHelp(false)} />}
      <button className="dr-snd" onClick={onSound}>{sound ? '🔊' : '🔇'}</button>
      {(toast || comms.voiceError) && <div className="toast">{toast || comms.voiceError}</div>}
      <a className="dr-fa" href={FIRE_ARENA_URL} style={{ display: 'none' }}>Fire Arena</a>
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" style={{ zIndex: 70 }} onClick={onClose}><div className="box sheet" style={{ textAlign: 'left', maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
      <h3 style={{ margin: '0 0 8px' }}>🎨 How to play</h3>
      <ul className="howto">
        <li>Everyone takes turns to draw. The drawer picks 1 of 3 words.</li>
        <li>Everyone else types guesses at the bottom. Spelling must be right — a correct guess turns <b style={{ color: '#5dff9a' }}>green</b>.</li>
        <li>Faster guess = more points. The drawer also earns points when people guess.</li>
        <li>Letters of the word appear as hints while time runs.</li>
        <li>Use the emoji buttons to react. Most points after all rounds wins!</li>
      </ul>
      <button className="primary sm" onClick={onClose}>Got it</button>
    </div></div>
  );
}
