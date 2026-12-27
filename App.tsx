import ThemePicker from './ThemePicker';
import InviteSheet from './InviteSheet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Move } from 'chess.js';
import Scene from './Scene';
import { FIRE_ARENA_URL } from './config';
import { PieceData, PColor, applyMove, findKing, piecesFromChess } from './game';
import { setSound, sfx } from './sound';
import Ludo from './Ludo';
import Carrom from './Carrom';
import Draw from './Draw';
import StackBall from './StackBall';
import JigsawMaster from './JigsawMaster';
import PrismCascade from './PrismCascade';
import Hub from './Hub';
import {
  Room, RMove, createRoom, fetchRoom, finishGame, getName, joinRoom, rematch, saveName, saveRoom, savedRoom, sendMove, supabase,
} from './online';

type Level = 'easy' | 'medium' | 'hard';
type Screen = 'menu' | 'game';
type Mode = 'cpu' | 'online';
const SYM: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [mode, setMode] = useState<Mode>('cpu');
  const [level, setLevel] = useState<Level>('medium');
  const [colorPick, setColorPick] = useState<'w' | 'b' | 'r'>('w');
  const [quality, setQuality] = useState<'high' | 'medium' | 'low'>('medium');
  const [sound, setSoundState] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const ludoParam = (new URLSearchParams(location.search).get('ludo') || '').toUpperCase().slice(0, 5);
  const chessParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 5);
  const [view, setView] = useState<'hub' | 'chess' | 'ludo' | 'carrom' | 'draw' | 'stack' | 'jigsaw' | 'prism'>(() => {
    try {
      if (ludoParam || localStorage.getItem('ag_lroom')) return 'ludo';
      if (chessParam || localStorage.getItem('ag_room')) return 'chess';
    } catch { /* ignore */ }
    return 'hub';
  });
  const [ludoCode, setLudoCode] = useState(ludoParam);
  const [ludoKey, setLudoKey] = useState(0);
  const [carromCode, setCarromCode] = useState('');
  const [carromKey, setCarromKey] = useState(0);
  const [drawCode, setDrawCode] = useState('');
  const [drawKey, setDrawKey] = useState(0);
  const [drawWatch, setDrawWatch] = useState('');
  const [carromWatch, setCarromWatch] = useState('');

  // friend panel
  const [friendOpen, setFriendOpen] = useState(() => !!chessParam);
  const [name, setName] = useState(getName());
  const [joinCode, setJoinCode] = useState(chessParam);
  const [spectator, setSpectator] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [watchChess, setWatchChess] = useState('');
  const [ludoWatch, setLudoWatch] = useState('');
  const [busy, setBusy] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);

  const [me, setMe] = useState<PColor>('w');
  const chess = useRef(new Chess());
  const [pieces, setPieces] = useState<PieceData[]>(() => piecesFromChess(chess.current));
  const [fen, setFen] = useState(chess.current.fen());
  const [selected, setSelected] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [captured, setCaptured] = useState<{ w: string[]; b: string[] }>({ w: [], b: [] });
  const [resigned, setResigned] = useState(false);

  const worker = useRef<Worker | null>(null);
  const reqId = useRef(0);

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  useEffect(() => { setSound(sound); }, [sound]);
  useEffect(() => {
    const w = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    return () => w.terminate();
  }, []);

  const turn = chess.current.turn() as PColor;
  const online = mode === 'online';
  const over = chess.current.isGameOver() || resigned || (online && room?.status === 'finished');
  const waiting = online && room?.status === 'waiting';

  const ask = useCallback((lvl: Level | 'hint') => new Promise<{ from: string; to: string; promotion?: string } | null>((res) => {
    const id = ++reqId.current;
    const w = worker.current!;
    const h = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', h);
      res(e.data.move);
    };
    w.addEventListener('message', h);
    w.postMessage({ id, fen: chess.current.fen(), level: lvl });
  }), []);

  const play = useCallback((m: Move) => {
    setPieces((p) => applyMove(p, m));
    setHistory((h) => [...h, m.san]);
    if (m.captured) setCaptured((c) => ({ ...c, [m.color]: [...c[m.color], m.captured!] }));
    setLastMove({ from: m.from, to: m.to });
    setHint(null); setSelected(null);
    setFen(chess.current.fen());
    if (chess.current.isCheckmate()) (m.color === me ? sfx.win : sfx.lose)();
    else if (chess.current.inCheck()) sfx.check();
    else if (m.captured) sfx.capture();
    else sfx.move();
  }, [me]);

  const rebuild = useCallback((list: RMove[]) => {
    const c = new Chess();
    let ps = piecesFromChess(c);
    const caps = { w: [] as string[], b: [] as string[] };
    const hist: string[] = [];
    let last: { from: string; to: string } | null = null;
    for (const mv of list) {
      const m = c.move({ from: mv.from, to: mv.to, promotion: mv.promotion || undefined });
      if (!m) break;
      ps = applyMove(ps, m); hist.push(m.san);
      if (m.captured) caps[m.color].push(m.captured);
      last = { from: m.from, to: m.to };
    }
    chess.current = c;
    setPieces(ps); setHistory(hist); setCaptured(caps); setLastMove(last);
    setHint(null); setSelected(null); setPromo(null); setFen(c.fen());
  }, []);

  // ---- online sync ----
  const syncRoom = useCallback((r: Room) => {
    setRoom(r);
    const c = chess.current;
    const have = c.history().length;
    const list = r.moves || [];
    if (list.length < have || (list.length === 0 && have > 0)) { rebuild(list); return; }
    if (list.length <= have) return;
    for (let i = have; i < list.length; i++) {
      const mv = list[i];
      const m = c.move({ from: mv.from, to: mv.to, promotion: mv.promotion || undefined });
      if (!m) { rebuild(list); return; }
      play(m);
    }
  }, [play, rebuild]);
  const syncRef = useRef(syncRoom);
  syncRef.current = syncRoom;

  useEffect(() => {
    if (!online || !roomCode) return;
    let alive = true;
    const pull = async () => { const r = await fetchRoom(roomCode); if (alive && r) syncRef.current(r); };
    const ch = supabase
      .channel('room-' + roomCode)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${roomCode}` },
        (p) => { if (alive && p.new && (p.new as Room).code) syncRef.current(p.new as Room); })
      .subscribe();
    const iv = setInterval(pull, 4000); // safety net if realtime drops
    return () => { alive = false; clearInterval(iv); supabase.removeChannel(ch); };
  }, [online, roomCode]);

  const enterRoom = async (code: string, color: PColor) => {
    const r = await fetchRoom(code);
    if (!r) throw new Error('Room not found');
    setMode('online'); setMe(color); setRoomCode(code); saveRoom(code);
    setResigned(false); setThinking(false);
    rebuild(r.moves || []);
    setRoom(r);
    setScreen('game');
    sfx.select();
  };

  const doCreate = async () => {
    const n = name.trim() || 'Player'; saveName(n); setBusy(true);
    try { const r = await createRoom(n, colorPick); await enterRoom(r.code, r.color); }
    catch (e: any) { flash(e.message || 'Could not create room'); }
    setBusy(false);
  };
  const doJoin = async () => {
    const n = name.trim() || 'Player'; saveName(n);
    if (joinCode.trim().length < 4) { flash('Enter the room code'); return; }
    setBusy(true);
    try { const r = await joinRoom(joinCode.trim(), n); await enterRoom(r.code, r.color); }
    catch (e: any) { flash(e.message || 'Could not join'); }
    setBusy(false);
  };

  // resume after refresh
  useEffect(() => {
    const code = savedRoom();
    if (!code || new URLSearchParams(location.search).get('room')) return;
    (async () => {
      try {
        const r = await joinRoom(code, getName() || 'Player');
        const rm = await fetchRoom(code);
        if (rm && rm.status !== 'finished') await enterRoom(r.code, r.color); else saveRoom(null);
      } catch { saveRoom(null); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [saved, setSaved] = useState<string | null>(savedRoom());
  const leaveRoom = (forget = true) => {
    if (spectator) { forget = true; setSpectator(false); }
    if (forget) { saveRoom(null); setSaved(null); } else setSaved(roomCode);
    setRoomCode(null); setRoom(null); setMode('cpu'); setScreen('menu');
  };
  const resumeChess = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      const rm = await fetchRoom(saved);
      if (!rm || rm.status === 'finished') { saveRoom(null); setSaved(null); flash('That game has ended'); }
      else { const r = await joinRoom(saved, getName() || 'Player'); await enterRoom(r.code, r.color); }
    } catch (e: any) { saveRoom(null); setSaved(null); flash(e.message || 'Could not resume'); }
    setBusy(false);
  };

  // watch a friends' game without playing (rooms are public to read)
  useEffect(() => {
    if (view !== 'chess' || !watchChess) return;
    const code = watchChess; setWatchChess('');
    (async () => {
      try {
        const r = await fetchRoom(code);
        if (!r) throw new Error('Room not found');
        setSpectator(true); setMode('online'); setMe('w'); setRoomCode(code);
        setResigned(false); setThinking(false); rebuild(r.moves || []); setRoom(r); setScreen('game');
      } catch (e: any) { flash(e.message || 'Could not open'); setView('hub'); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, watchChess]);

  // friend invite accepted from the global banner (works from any screen)
  useEffect(() => {
    const h = (e: Event) => {
      const { game, code } = (e as CustomEvent).detail as { game: 'chess' | 'ludo' | 'carrom' | 'draw'; code: string };
      if (game === 'draw') { setDrawCode(code); setDrawKey((k) => k + 1); setView('draw'); }
      else if (game === 'carrom') { setCarromCode(code); setCarromKey((k) => k + 1); setView('carrom'); }
      else if (game === 'ludo') { setLudoWatch(''); setLudoCode(code); setLudoKey((k) => k + 1); setView('ludo'); }
      else { setJoinCode(code); setFriendOpen(true); setScreen('menu'); setView('chess'); }
    };
    window.addEventListener('ag-join', h);
    return () => window.removeEventListener('ag-join', h);
  }, []);
  // phone Back button: step back inside the app instead of leaving it
  const backRef = useRef<() => void>(() => {});
  backRef.current = () => { if (screen === 'game') { if (online) leaveRoom(false); else setScreen('menu'); } };
  useEffect(() => {
    if (view === 'hub') return;
    window.history.pushState({ ag: 'view' }, '');
    const h = (e: PopStateEvent) => { if (!e.state || !e.state.ag) setView('hub'); };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [view]);
  useEffect(() => {
    if (view !== 'chess' || screen !== 'game') return;
    window.history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') backRef.current(); };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [view, screen]);

  // computer turn
  useEffect(() => {
    if (mode !== 'cpu' || screen !== 'game' || over || turn === me) return;
    let cancelled = false;
    setThinking(true);
    const t0 = Date.now();
    ask(level).then(async (mv) => {
      const wait = Math.max(0, 500 - (Date.now() - t0));
      await new Promise((r) => setTimeout(r, wait));
      if (cancelled || !mv) { setThinking(false); return; }
      const m = chess.current.move(mv);
      setThinking(false);
      if (m) play(m);
    });
    return () => { cancelled = true; };
  }, [fen, mode, screen, over, turn, me, level, ask, play]);

  const startGame = () => {
    const c = colorPick === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : colorPick;
    chess.current = new Chess();
    setMode('cpu'); setRoom(null); setRoomCode(null); saveRoom(null);
    setMe(c);
    setPieces(piecesFromChess(chess.current));
    setFen(chess.current.fen());
    setHistory([]); setCaptured({ w: [], b: [] }); setLastMove(null); setHint(null);
    setSelected(null); setPromo(null); setResigned(false); setThinking(false);
    setScreen('game');
    sfx.select();
  };

  const legal = useMemo(() => {
    if (!selected || over) return [];
    return chess.current.moves({ square: selected as any, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, fen, over]);

  const afterMyMove = async (m: Move) => {
    play(m);
    if (!online || !roomCode) return;
    try {
      await sendMove(roomCode, { from: m.from, to: m.to, promotion: m.promotion, san: m.san }, chess.current.fen());
      const c = chess.current;
      if (c.isCheckmate()) await finishGame(roomCode, m.color === 'w' ? 'white' : 'black', 'checkmate');
      else if (c.isDraw() || c.isStalemate()) await finishGame(roomCode, 'draw', 'draw');
    } catch (e: any) {
      flash('Move failed, resyncing…');
      const r = await fetchRoom(roomCode);
      if (r) { rebuild(r.moves || []); setRoom(r); }
    }
  };

  const canMove = !spectator && !over && !thinking && !waiting && turn === me && !promo && (!online || room?.status === 'playing');

  const onSquare = (sq: string) => {
    if (!canMove) return;
    const c = chess.current;
    if (selected && legal.some((l) => l.to === sq)) {
      const mv = c.moves({ square: selected as any, verbose: true }).find((m) => m.to === sq)!;
      if (mv.promotion) { setPromo({ from: selected, to: sq }); return; }
      const m = c.move({ from: selected, to: sq });
      if (m) afterMyMove(m);
      return;
    }
    const p = c.get(sq as any);
    if (p && p.color === me) { setSelected(sq === selected ? null : sq); setHint(null); sfx.select(); }
    else setSelected(null);
  };

  const choosePromo = (t: 'q' | 'r' | 'b' | 'n') => {
    if (!promo) return;
    const m = chess.current.move({ from: promo.from, to: promo.to, promotion: t });
    setPromo(null);
    if (m) afterMyMove(m);
  };

  const getHint = async () => {
    if (online || over || thinking || turn !== me) return;
    const mv = await ask('hint');
    if (mv) setHint({ from: mv.from, to: mv.to });
  };

  const resign = async () => {
    if (over) return;
    if (online && roomCode) { await finishGame(roomCode, me === 'w' ? 'black' : 'white', 'resign'); const r = await fetchRoom(roomCode); if (r) setRoom(r); }
    else setResigned(true);
  };

  const oppName = online ? ((me === 'w' ? room?.black_name : room?.white_name) || 'Friend') : 'Computer';

  const status = (() => {
    if (spectator) {
      if (room?.status === 'waiting') return 'Waiting for players…';
      if (over) return room?.winner === 'draw' ? 'Draw' : room?.winner ? `${room.winner === 'white' ? (room.white_name || 'White') : (room.black_name || 'Black')} wins` : 'Game over';
      const t = chess.current.turn();
      return `${(t === 'w' ? room?.white_name : room?.black_name) || (t === 'w' ? 'White' : 'Black')}'s turn`;
    }
    const c = chess.current;
    if (waiting) return 'Waiting for friend…';
    if (resigned) return 'You resigned. Computer wins.';
    if (online && room?.status === 'finished' && !c.isGameOver()) {
      if (room.end_reason === 'resign') return room.winner === (me === 'w' ? 'white' : 'black') ? `${oppName} resigned — You win! 🎉` : 'You resigned';
      return room.winner === 'draw' ? 'Draw' : room.winner === (me === 'w' ? 'white' : 'black') ? 'You win! 🎉' : `${oppName} wins`;
    }
    if (c.isCheckmate()) return (c.turn() === me ? `Checkmate — ${oppName} wins` : 'Checkmate — You win! 🎉');
    if (c.isStalemate()) return 'Stalemate — Draw';
    if (c.isDraw()) return 'Draw';
    if (thinking) return 'Computer is thinking…';
    if (c.inCheck()) return c.turn() === me ? 'Check! Save your king' : 'Check!';
    return c.turn() === me ? 'Your turn' : `${oppName}'s turn`;
  })();

  const checkSquare = !over || chess.current.isCheckmate() ? (chess.current.inCheck() ? findKing(chess.current, chess.current.turn() as PColor) : null) : null;

  const movesRef = useRef<HTMLDivElement>(null);
  useEffect(() => { movesRef.current?.scrollTo({ left: 99999 }); }, [history]);

  const share = async () => {
    if (!roomCode) return;
    const url = `${location.origin}/?room=${roomCode}`;
    const text = `Play chess with me on Arena Games! Room code: ${roomCode}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Arena Games', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); flash('Link copied!'); }
    } catch { /* cancelled */ }
  };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(roomCode || ''); flash('Code copied!'); } catch { /* ignore */ }
  };

  const Scn = (
    <Scene
      pieces={pieces} selected={selected} legal={legal} lastMove={lastMove} checkSquare={checkSquare}
      hint={hint} onSquare={onSquare} viewFrom={screen === 'menu' ? 'w' : me} quality={quality} idle={screen === 'menu'}
    />
  );

  if (view === 'hub') {
    return (
      <Hub
        quality={quality} sound={sound}
        onQuality={() => setQuality(quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low')}
        onSound={() => setSoundState(!sound)}
        onOpen={(g) => { if (g === 'ludo') setLudoCode(''); if (g === 'carrom') setCarromCode(''); if (g === 'draw') setDrawCode(''); setView(g); }}
        onWatch={(g, code) => { if (g === 'carrom') { setCarromWatch(code); setCarromCode(''); setCarromKey((k) => k + 1); } else if (g === 'draw') { setDrawWatch(code); setDrawCode(''); setDrawKey((k) => k + 1); } else if (g === 'ludo') setLudoWatch(code); else setWatchChess(code); setView(g); }}
        onJoinCode={(g, code) => { if (g === 'draw') { setDrawCode(code); setDrawKey((k) => k + 1); } else if (g === 'carrom') { setCarromCode(code); setCarromKey((k) => k + 1); } else if (g === 'ludo') setLudoCode(code); else { setJoinCode(code); setFriendOpen(true); } setView(g); }}
      />
    );
  }

  if (view === 'stack') return <StackBall onBack={() => setView('hub')} />;
  if (view === 'jigsaw') return <JigsawMaster onBack={() => setView('hub')} />;
  if (view === 'prism') return <PrismCascade onBack={() => setView('hub')} />;

  if (view === 'draw') {
    return <Draw key={drawKey} initialCode={drawCode || undefined} watchCode={drawWatch || undefined} onBack={() => { setDrawCode(''); setDrawWatch(''); setView('hub'); }} sound={sound} onSound={() => setSoundState(!sound)} />;
  }

  if (view === 'carrom') {
    return <Carrom key={carromKey} initialCode={carromCode || undefined} watchCode={carromWatch || undefined} quality={quality} onQuality={() => setQuality(quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low')} onBack={() => { setCarromCode(''); setCarromWatch(''); setView('hub'); }} sound={sound} onSound={() => setSoundState(!sound)} />;
  }

  if (view === 'ludo') {
    return <Ludo key={ludoKey} quality={quality} onQuality={() => setQuality(quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low')} onBack={() => { setLudoCode(''); setLudoWatch(''); setView('hub'); }} initialCode={ludoCode || undefined} watchCode={ludoWatch || undefined} sound={sound} onSound={() => setSoundState(!sound)} />;
  }

  if (screen === 'menu') {
    return (
      <div className="app">
        {Scn}
        <button className="back" onClick={() => setView('hub')}>← All Games</button>
        <div className="menu">
          <h1>CHESS <span>3D</span></h1>
          <p className="sub">Play the computer or a friend</p>
          {saved && <button className="resume" disabled={busy} onClick={resumeChess}>▶ Resume your online game <b>{saved}</b></button>}
          <div className="panel">
            <label>Play as</label>
            <div className="seg">{([['w', 'White'], ['b', 'Black'], ['r', 'Random']] as const).map(([k, t]) => (
              <button key={k} className={colorPick === k ? 'on' : ''} onClick={() => setColorPick(k)}>{t}</button>))}</div>
            <label>Board theme</label>
            <ThemePicker />
            {!friendOpen && (<>
              <label>Computer difficulty</label>
              <div className="seg">{(['easy', 'medium', 'hard'] as Level[]).map((l) => (
                <button key={l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>{l[0].toUpperCase() + l.slice(1)}</button>))}</div>
            </>)}
            {friendOpen && (<>
              <label>Your name</label>
              <input className="inp" value={name} maxLength={20} placeholder="Enter your name" onChange={(e) => setName(e.target.value)} />
              <button className="primary sm" disabled={busy} onClick={doCreate}>{busy ? '…' : '➕ Create room'}</button>
              <div className="or">or join a friend</div>
              <div className="joinrow">
                <input className="inp code" value={joinCode} maxLength={5} placeholder="CODE"
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
                <button className="primary sm" disabled={busy} onClick={doJoin}>Join</button>
              </div>
            </>)}
          </div>
          {!friendOpen && <button className="primary" onClick={startGame}>▶ Play vs Computer</button>}
          <button className="ghost" onClick={() => setFriendOpen(!friendOpen)}>{friendOpen ? '← Back to Computer' : '👥 Play with Friend (room code)'}</button>
          <div className="row">
            <button className="mini" onClick={() => setQuality(quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low')}>
              Graphics: {quality === 'high' ? 'High' : quality === 'medium' ? 'Medium' : 'Low'}</button>
            <button className="mini" onClick={() => setSoundState(!sound)}>Sound: {sound ? 'On' : 'Off'}</button>
          </div>
          {toast && <div className="toast">{toast}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {Scn}
      <div className="top">
        <button className="mini" onClick={() => (online ? leaveRoom(false) : setScreen('menu'))}>☰ Menu</button>
        <a className="mini" href={FIRE_ARENA_URL}>← Fire Arena</a>
      </div>
      <div className={'status' + (over ? ' end' : '')}>{status}</div>
      {online && roomCode && !waiting && <div className="roomtag">Room {roomCode}</div>}
      {spectator && <div className="spec-tag">👁 Watching</div>}
      <div className="caps">
        <div>{captured[me === 'w' ? 'b' : 'w'].map((t, i) => <span key={i}>{SYM[t]}</span>)}</div>
        <div className="dark">{captured[me].map((t, i) => <span key={i}>{SYM[t]}</span>)}</div>
      </div>
      <div className="bottom">
        <div className="moves" ref={movesRef}>{history.map((s, i) => <span key={i}>{i % 2 === 0 ? `${i / 2 + 1}. ` : ''}{s}</span>)}</div>
        <div className="btns">
          {!online && <button onClick={getHint} disabled={over || thinking || turn !== me}>💡 Hint</button>}
          {!spectator && <button onClick={resign} disabled={over || waiting}>🏳 Resign</button>}
          {online && over && !spectator && <button className="hot" onClick={async () => { try { await rematch(roomCode!); const r = await fetchRoom(roomCode!); if (r) { rebuild(r.moves || []); setRoom(r); } } catch (e: any) { flash(e.message || 'Rematch failed'); } }}>🔁 Rematch</button>}
          {online ? <button className="hot" onClick={() => { if (spectator || confirm('Leave this game for good?')) leaveRoom(true); }}>{spectator ? 'Stop watching' : 'Leave'}</button> : <button className="hot" onClick={startGame}>New</button>}
        </div>
      </div>
      {waiting && roomCode && !spectator && (
        <div className="modal"><div className="box">
          <p>Share this code with your friend</p>
          <div className="bigcode">{roomCode}</div>
          <button className="primary sm" onClick={share}>📤 Share link</button>
          <button className="ghost" onClick={copyCode}>Copy code</button>
          <button className="ghost" onClick={() => setInviteOpen(true)}>👥 Invite a friend</button>
          <p className="sub">Waiting for friend to join…</p>
        </div></div>
      )}
      {inviteOpen && roomCode && <InviteSheet game="chess" code={roomCode} onClose={() => setInviteOpen(false)} />}
      {promo && (
        <div className="modal"><div className="box"><p>Promote to</p>
          <div className="seg">{(['q', 'r', 'b', 'n'] as const).map((t) => <button key={t} onClick={() => choosePromo(t)}>{SYM[t]}</button>)}</div>
        </div></div>
      )}
      {toast && <div className="toast" style={{ top: 120 }}>{toast}</div>}
    </div>
  );
}
