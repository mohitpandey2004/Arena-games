import { useEffect, useMemo, useRef, useState } from 'react';
import LudoScene from './LudoScene';
import { FIRE_ARENA_URL } from './config';
import { COLORS, HEX, LState, applyMove, botPick, initState, legalMoves, mustPass, passTurn } from './ludoEngine';
import { Room, fetchRoom, getName, ludoCommit, ludoCreate, ludoJoin, ludoRoll, ludoStart, saveLudoRoom, saveName, savedLudoRoom, supabase } from './online';
import { sfx } from './sound';

interface Props { quality: 'high' | 'medium' | 'low'; onQuality: () => void; onBack: () => void; initialCode?: string }

export default function Ludo({ quality, onQuality, onBack, initialCode }: Props) {
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [mode, setMode] = useState<'cpu' | 'online'>('cpu');
  const [players, setPlayers] = useState(2);
  const [colourPick, setColourPick] = useState(0);
  const [friendOpen, setFriendOpen] = useState(!!initialCode);
  const [name, setName] = useState(getName());
  const [joinCode, setJoinCode] = useState((initialCode || '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [me, setMe] = useState(0);
  const [st, setSt] = useState<LState>(() => initState([0, 2]));
  const stRef = useRef(st);
  const [nonce, setNonce] = useState(0);
  const [shown, setShown] = useState(1);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const sent = useRef(-1);

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const adopt = (n: LState) => {
    const p = stRef.current;
    if (n.seq <= p.seq) return;
    if (n.dice !== null && p.dice === null) { setNonce((x) => x + 1); setShown(n.dice); sfx.select(); }
    else {
      let cap = false, moved = false;
      n.pos.forEach((a, c) => a.forEach((r, i) => { if (r !== p.pos[c][i]) { moved = true; if (r === -1) cap = true; } }));
      if (cap) sfx.capture(); else if (moved) sfx.move();
    }
    if (n.winner !== null) (n.winner === me ? sfx.win : sfx.lose)();
    stRef.current = n; setSt(n);
  };
  const reset = (n: LState) => { stRef.current = n; setSt(n); };

  const online = mode === 'online';
  const waiting = online && room?.status === 'waiting';
  const playing = !waiting && st.winner === null;
  const myTurn = playing && st.turn === me;
  const pass = st.dice !== null && mustPass(st);
  const moves = useMemo(() => (myTurn && st.dice !== null && !pass ? legalMoves(st, st.dice) : []), [myTurn, st, pass]);
  const canRoll = myTurn && st.dice === null;

  // ---- actions ----
  const rollLocal = () => {
    const d = 1 + Math.floor(Math.random() * 6);
    adopt({ ...stRef.current, dice: d, seq: stRef.current.seq + 1 });
  };
  const doMove = async (piece: number) => {
    const cur = stRef.current;
    if (cur.dice === null) return;
    const info = applyMove(cur, piece);
    if (!online) { adopt(info.state); return; }
    sent.current = cur.seq;
    adopt(info.state);
    try { await ludoCommit(roomCode!, info.state); }
    catch (e: any) { flash('Move failed, resyncing…'); resync(); }
  };
  const doPass = async () => {
    const cur = stRef.current;
    const n = passTurn(cur);
    if (!online) { adopt(n); return; }
    sent.current = cur.seq;
    adopt(n);
    try { await ludoCommit(roomCode!, n); } catch { resync(); }
  };
  const resync = async () => {
    if (!roomCode) return;
    const r = await fetchRoom(roomCode);
    if (r?.state) { stRef.current = { ...stRef.current, seq: -1 }; adopt(r.state as unknown as LState); }
    if (r) setRoom(r);
  };
  const tapRoll = async () => {
    if (!canRoll) return;
    if (!online) { rollLocal(); return; }
    try {
      const s = await ludoRoll(roomCode!);
      adopt(s as LState);
    } catch (e: any) { flash(e.message || 'Roll failed'); resync(); }
  };

  // ---- drivers ----
  useEffect(() => {
    if (screen !== 'game' || waiting || st.winner !== null) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const isMine = st.turn === me;
    if (!online) {
      if (st.dice === null) { if (!isMine) t = setTimeout(rollLocal, 700); }
      else if (pass) t = setTimeout(doPass, 1000);
      else {
        const m = legalMoves(st, st.dice);
        if (!isMine) t = setTimeout(() => doMove(botPick(stRef.current, legalMoves(stRef.current, stRef.current.dice as number))), 900);
        else if (m.length === 1) t = setTimeout(() => doMove(m[0]), 650);
      }
    } else if (isMine && st.dice !== null && sent.current !== st.seq) {
      if (pass) t = setTimeout(doPass, 1000);
      else { const m = legalMoves(st, st.dice); if (m.length === 1) t = setTimeout(() => doMove(m[0]), 650); }
    }
    return () => { if (t) clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.seq, screen, waiting, mode]);

  // online subscription
  useEffect(() => {
    if (!online || !roomCode) return;
    let alive = true;
    const take = (r: Room) => {
      setRoom(r);
      const ns = r.state as unknown as LState | null;
      if (!ns) return;
      if (JSON.stringify(ns.seats) !== JSON.stringify(stRef.current.seats)) reset(ns); else adopt(ns);
    };
    const pull = async () => { const r = await fetchRoom(roomCode); if (alive && r) take(r); };
    const ch = supabase.channel('ludo-' + roomCode)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${roomCode}` },
        (p) => { if (alive && p.new && (p.new as Room).code) take(p.new as Room); })
      .subscribe();
    const iv = setInterval(pull, 2500);
    return () => { alive = false; clearInterval(iv); supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, roomCode]);

  // ---- entering games ----
  const startCpu = () => {
    const seats = players === 2 ? [colourPick, (colourPick + 2) % 4]
      : players === 3 ? [colourPick, (colourPick + 1) % 4, (colourPick + 2) % 4] : [0, 1, 2, 3];
    const s = initState(seats);
    s.turn = colourPick;
    setMode('cpu'); setRoom(null); setRoomCode(null); saveLudoRoom(null);
    setMe(colourPick); reset(s); sent.current = -1; setShown(1);
    setScreen('game'); sfx.select();
  };
  const enter = async (code: string, seat: number) => {
    const r = await fetchRoom(code);
    if (!r) throw new Error('Room not found');
    setMode('online'); setMe(seat); setRoomCode(code); saveLudoRoom(code); sent.current = -1;
    const s = (r.state as unknown as LState) || initState([0, 2]);
    reset(s); if (s.dice) setShown(s.dice);
    setRoom(r); setScreen('game'); sfx.select();
  };
  const doCreate = async () => {
    const n = name.trim() || 'Player'; saveName(n); setBusy(true);
    try { const r = await ludoCreate(n, players); await enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not create room'); }
    setBusy(false);
  };
  const doJoin = async () => {
    const n = name.trim() || 'Player'; saveName(n);
    if (joinCode.trim().length < 4) { flash('Enter the room code'); return; }
    setBusy(true);
    try { const r = await ludoJoin(joinCode.trim(), n); await enter(r.code, r.seat); } catch (e: any) { flash(e.message || 'Could not join'); }
    setBusy(false);
  };
  useEffect(() => {
    const code = savedLudoRoom();
    if (!code || initialCode) return;
    (async () => {
      try {
        const r = await ludoJoin(code, getName() || 'Player');
        const rm = await fetchRoom(code);
        if (rm && rm.status !== 'finished') await enter(r.code, r.seat); else saveLudoRoom(null);
      } catch { saveLudoRoom(null); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const leave = () => { saveLudoRoom(null); setRoomCode(null); setRoom(null); setMode('cpu'); setScreen('menu'); };

  const share = async () => {
    if (!roomCode) return;
    const url = `${location.origin}/?ludo=${roomCode}`;
    const text = `Play Ludo with me on Arena Games! Room code: ${roomCode}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Arena Games', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); flash('Link copied!'); }
    } catch { /* cancelled */ }
  };

  const nameOf = (c: number) => {
    if (c === me) return 'You';
    if (online) return room?.names?.[String(c)] || 'Friend';
    return `Computer (${COLORS[c]})`;
  };
  const status = (() => {
    if (waiting) return `Waiting for friends… (${Object.keys(room?.names || {}).length}/${room?.max_players || 2})`;
    if (st.winner !== null) return st.winner === me ? 'You win! 🎉' : `${nameOf(st.winner)} wins`;
    if (st.turn === me) {
      if (st.dice === null) return 'Your turn — tap the dice 🎲';
      if (pass) return st.dice === 6 && st.sixes >= 2 ? 'Three sixes — turn lost' : 'No move possible';
      return moves.length > 1 ? 'Pick a piece' : 'Moving…';
    }
    return `${nameOf(st.turn)}'s turn`;
  })();

  const scene = (
    <LudoScene st={st} shownDice={shown} nonce={nonce} movable={moves} canRoll={canRoll}
      onPick={(p) => { if (moves.includes(p)) doMove(p); }} onRoll={tapRoll} myColour={me}
      quality={quality} idle={screen === 'menu'} />
  );

  if (screen === 'menu') {
    return (
      <div className="app">
        {scene}
        <button className="back" onClick={onBack}>← All Games</button>
        <div className="menu">
          <h1>LUDO <span>3D</span></h1>
          <p className="sub">Roll the dice, race your pieces home</p>
          <div className="panel">
            <label>Your colour</label>
            <div className="seg">{COLORS.map((c, i) => (
              <button key={c} className={colourPick === i ? 'on' : ''} style={colourPick === i ? { background: HEX[i], borderColor: HEX[i], color: '#111' } : {}}
                onClick={() => setColourPick(i)}>{c}</button>))}</div>
            {!friendOpen && (<>
              <label>Players (you + computer)</label>
              <div className="seg">{[2, 3, 4].map((n) => (<button key={n} className={players === n ? 'on' : ''} onClick={() => setPlayers(n)}>{n} players</button>))}</div>
            </>)}
            {friendOpen && (<>
              <label>Players in room</label>
              <div className="seg">{[2, 3, 4].map((n) => (<button key={n} className={players === n ? 'on' : ''} onClick={() => setPlayers(n)}>{n} players</button>))}</div>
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
          {!friendOpen && <button className="primary" onClick={startCpu}>▶ Play vs Computer</button>}
          <button className="ghost" onClick={() => setFriendOpen(!friendOpen)}>{friendOpen ? '← Back to Computer' : '👥 Play with Friend (room code)'}</button>
          <div className="row">
            <button className="mini" onClick={onQuality}>Graphics: {quality === 'high' ? 'High' : quality === 'medium' ? 'Medium' : 'Low'}</button>
            <a className="mini" href={FIRE_ARENA_URL}>← Fire Arena</a>
          </div>
          {toast && <div className="toast">{toast}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {scene}
      <div className="top">
        <button className="mini" onClick={online ? leave : () => setScreen('menu')}>☰ Menu</button>
        <a className="mini" href={FIRE_ARENA_URL}>← Fire Arena</a>
      </div>
      <div className={'status' + (st.winner !== null ? ' end' : '')}>{status}</div>
      <div className="chips">
        {st.seats.map((c) => (
          <div key={c} className={'chip' + (c === st.turn && st.winner === null ? ' on' : '')} style={{ borderColor: HEX[c] }}>
            <i style={{ background: HEX[c] }} />{c === me ? 'You' : online ? nameOf(c) : COLORS[c]} <b>{st.pos[c].filter((r) => r === 56).length}/4</b>
          </div>))}
      </div>
      <div className="bottom">
        <div className="btns">
          <button className="hot big" disabled={!canRoll} onClick={tapRoll}>🎲 Roll</button>
          {online ? <button onClick={leave}>Leave</button> : <button onClick={startCpu}>New game</button>}
        </div>
      </div>
      {waiting && roomCode && (
        <div className="modal"><div className="box">
          <p>Share this code with your friends</p>
          <div className="bigcode">{roomCode}</div>
          <button className="primary sm" onClick={share}>📤 Share link</button>
          <button className="ghost" onClick={async () => { try { await navigator.clipboard.writeText(roomCode); flash('Code copied!'); } catch { /* */ } }}>Copy code</button>
          <p className="sub">Joined {Object.keys(room?.names || {}).length}/{room?.max_players || 2}: {Object.values(room?.names || {}).join(', ')}</p>
          {me === 0 && Object.keys(room?.names || {}).length >= 2 && (
            <button className="primary sm" onClick={async () => { try { await ludoStart(roomCode); await resync(); } catch (e: any) { flash(e.message); } }}>▶ Start now</button>
          )}
          <p className="sub">Game starts when everyone joins{me === 0 ? ', or tap Start now' : ''}.</p>
        </div></div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
