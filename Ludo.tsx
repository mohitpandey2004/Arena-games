import { useEffect, useMemo, useRef, useState } from 'react';
import LudoScene from './LudoScene';
import { FIRE_ARENA_URL } from './config';
import { COLORS, HEX, LState, applyMove, botPick, initState, legalMoves, mustPass, passTurn } from './ludoEngine';
import { Room, fetchRoom, getName, ludoCommit, ludoCreate, ludoJoin, ludoRoll, ludoStart, rematch, saveLudoRoom, saveName, savedLudoRoom, supabase } from './online';
import ThemePicker from './ThemePicker';
import InviteSheet from './InviteSheet';
import CosmeticsPicker from './CosmeticsPicker';
import { sfx } from './sound';
import { useComms } from './comms';

interface Props {
  quality: 'high' | 'medium' | 'low'; onQuality: () => void; onBack: () => void; initialCode?: string; watchCode?: string;
  sound: boolean; onSound: () => void;
}

const EMOJIS = ['😂', '🔥', '👏', '😎', '😡', '😭', '🤯', '❤️'];
const QUICK = ['Good luck! 🍀', 'Nice move 👏', 'Hurry up ⏳', 'Oops 😅', 'GG 🤝'];
const darker = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const ch = (v: number) => Math.round(v * 0.6).toString(16).padStart(2, '0');
  return '#' + ch((n >> 16) & 255) + ch((n >> 8) & 255) + ch(n & 255);
};

export default function Ludo({ quality, onQuality, onBack, initialCode, watchCode, sound, onSound }: Props) {
  const [spectator, setSpectator] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [mode, setMode] = useState<'cpu' | 'online'>('cpu');
  const [tab, setTab] = useState<'cpu' | 'friends'>(initialCode ? 'friends' : 'cpu');
  const [players, setPlayers] = useState(2);
  const [colourPick, setColourPick] = useState(0);
  const [name, setName] = useState(getName());
  const [joinCode, setJoinCode] = useState((initialCode || '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [voiceSheet, setVoiceSheet] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [rollStyle, setRollStyle] = useState<'roll' | 'stable'>(() => { try { return localStorage.getItem('ag_dice') === 'stable' ? 'stable' : 'roll'; } catch { return 'roll'; } });
  const rollRef = useRef(rollStyle); rollRef.current = rollStyle;
  const [lockView, setLockView] = useState<boolean>(() => { try { return localStorage.getItem('ag_view') !== 'free'; } catch { return true; } });
  const setView = (lock: boolean) => { setLockView(lock); try { localStorage.setItem('ag_view', lock ? 'locked' : 'free'); } catch { /* ignore */ } };

  const [me, setMe] = useState(0);
  const [st, setSt] = useState<LState>(() => initState([0, 2]));
  const stRef = useRef(st);
  const [nonce, setNonce] = useState(0);
  const [shown, setShown] = useState(1);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const sent = useRef(-1);
  const lastRollAt = useRef(0);
  const meRef = useRef(me); meRef.current = me;

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const setDice = (s: 'roll' | 'stable') => { setRollStyle(s); try { localStorage.setItem('ag_dice', s); } catch { /* ignore */ } };

  const adopt = (n: LState) => {
    const p = stRef.current;
    if (n.seq <= p.seq) return;
    if (n.dice !== null && p.dice === null) {
      const nowT = Date.now(); if (nowT - lastRollAt.current > 900) { lastRollAt.current = nowT; setNonce((x) => x + 1); } setShown(n.dice);
      if (n.dice === 6) setTimeout(sfx.six, rollRef.current === 'roll' ? 950 : 200);
    } else {
      const c = p.turn;
      let steps = 1, killed = false, home = false, out = false;
      n.pos.forEach((a, ci) => a.forEach((r, i) => {
        const o = p.pos[ci][i];
        if (r === o) return;
        if (ci === c) { steps = o === -1 ? 1 : r - o; if (r === 56) home = true; if (o === -1) out = true; }
        else if (r === -1) killed = true;
      }));
      const d = Math.max(0, steps) * 170;
      if (killed) setTimeout(sfx.kill, d);
      if (home) setTimeout(sfx.home, d + 120);
      else if (out && !killed) setTimeout(sfx.out, 80);
    }
    if (n.winner !== null) setTimeout(() => (n.winner === meRef.current ? sfx.win : sfx.lose)(), 700);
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
  const myName = (room?.names?.[String(me)] || name || 'Player');
  const comms = useComms(online && !spectator ? roomCode : null, me, myName, chatOpen);

  // ---- actions ----
  const rollLocal = () => {
    const d = 1 + Math.floor(Math.random() * 6);
    adopt({ ...stRef.current, dice: d, seq: stRef.current.seq + 1 });
  };
  const doMove = async (piece: number) => {
    const cur = stRef.current;
    if (!busyAuto.current) autoSeat.current = -1;
    if (cur.dice === null) return;
    const info = applyMove(cur, piece);
    if (!online) { adopt(info.state); return; }
    sent.current = cur.seq;
    adopt(info.state);
    try { await ludoCommit(roomCode!, info.state); }
    catch { flash('Move failed, resyncing…'); resync(); }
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
    autoSeat.current = -1;
    if (!online) { rollLocal(); return; }
    try { const s = await ludoRoll(roomCode!); adopt(s as LState); }
    catch (e: any) { flash(e.message || 'Roll failed'); resync(); }
  };

  // ---- drivers ----
  useEffect(() => {
    if (screen !== 'game' || waiting || st.winner !== null) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const isMine = st.turn === me;
    const wait = rollStyle === 'roll' ? 1 : 0.6; // give the dice time to land
    if (!online) {
      if (st.dice === null) { if (!isMine) t = setTimeout(rollLocal, 700); }
      else if (pass) t = setTimeout(doPass, 1000 + 900 * wait);
      else {
        const m = legalMoves(st, st.dice);
        if (!isMine) t = setTimeout(() => doMove(botPick(stRef.current, legalMoves(stRef.current, stRef.current.dice as number))), 900 + 700 * wait);
        else if (m.length === 1) t = setTimeout(() => doMove(m[0]), 650 + 700 * wait);
      }
    } else if (isMine && st.dice !== null && sent.current !== st.seq) {
      if (pass) t = setTimeout(doPass, 1000 + 900 * wait);
      else { const m = legalMoves(st, st.dice); if (m.length === 1) t = setTimeout(() => doMove(m[0]), 650 + 700 * wait); }
    }
    return () => { if (t) clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.seq, screen, waiting, mode]);


  useEffect(() => { if (screen === 'game' && !waiting && st.winner === null && st.turn === me && st.dice === null && st.seats.length > 1 && (online || st.seq > 0)) sfx.turn(); }, [st.turn, st.seq, screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- online turn timer (50s) ----
  const TURN_SECS = 50;
  const [left, setLeft] = useState(TURN_SECS);
  const tStart = useRef(Date.now());
  const autoSeat = useRef(-1);
  const busyAuto = useRef(false);
  const [botOn, setBotOn] = useState(false);
  const takeOver = () => { autoSeat.current = -1; setBotOn(false); tStart.current = Date.now(); setLeft(TURN_SECS); };
  useEffect(() => { tStart.current = Date.now(); setLeft(TURN_SECS); }, [st.seq, waiting, screen]);
  useEffect(() => {
    if (!online || screen !== 'game' || waiting || st.winner !== null) return;
    const iv = setInterval(async () => {
      const cur = stRef.current;
      const el = (Date.now() - tStart.current) / 1000;
      const rem = Math.max(0, Math.ceil(TURN_SECS - el));
      setLeft(rem);
      setBotOn(autoSeat.current === meRef.current && meRef.current >= 0);
      if (cur.turn === meRef.current && rem <= 5 && rem > 0) sfx.tick();
      const mine = cur.turn === meRef.current;
      const others = cur.seats.filter((c) => c !== cur.turn).sort((a, b) => a - b);
      const rank = mine ? 0 : others.indexOf(meRef.current);
      if (!mine && rank < 0) return;
      const due = mine ? TURN_SECS : TURN_SECS + 8 + 4 * rank;
      const auto = autoSeat.current === cur.turn && el > 1.6 + (rollRef.current === 'roll' ? 1.2 : 0.4);
      if ((el < due && !auto) || busyAuto.current || sent.current === cur.seq) return;
      busyAuto.current = true;
      try {
        if (el >= due) autoSeat.current = cur.turn;
        if (cur.dice === null) {
          const r = await ludoRoll(roomCode!); adopt(r as LState);
        } else if (mustPass(cur)) { await doPass(); }
        else { await doMove(botPick(cur, legalMoves(cur, cur.dice))); }
        if (el >= due && mine) flash('Time up — bot played for you');
      } catch { resync(); }
      busyAuto.current = false;
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, screen, waiting, st.winner, roomCode]);

  // online subscription
  useEffect(() => {
    if (!online || !roomCode) return;
    let alive = true;
    const take = (r: Room) => {
      setRoom(r);
      const ns = r.state as unknown as LState | null;
      if (!ns) return;
      if (JSON.stringify(ns.seats) !== JSON.stringify(stRef.current.seats) || (stRef.current.winner !== null && ns.winner === null)) { reset(ns); sent.current = -1; autoSeat.current = -1; if (ns.dice) setShown(ns.dice); } else adopt(ns);
    };
    const pull = async () => { const r = await fetchRoom(roomCode); if (alive && r) take(r); };
    const ch = supabase.channel('ludo-' + roomCode)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${roomCode}` },
        (p) => { if (alive && p.new && (p.new as Room).code) take(p.new as Room); })
      .subscribe();
    const iv = setInterval(pull, 4000);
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
    setScreen('game'); sfx.pop();
  };
  const enter = async (code: string, seat: number) => {
    const r = await fetchRoom(code);
    if (!r) throw new Error('Room not found');
    setMode('online'); setMe(seat); setRoomCode(code); saveLudoRoom(code); sent.current = -1;
    const s = (r.state as unknown as LState) || initState([0, 2]);
    reset(s); if (s.dice) setShown(s.dice);
    setRoom(r); setScreen('game'); sfx.pop();
  };
  const enterWatch = async (code: string) => {
    try {
      const r = await fetchRoom(code);
      if (!r) throw new Error('Room not found');
      setSpectator(true); setMode('online'); setMe(-1); setRoomCode(code); sent.current = -1;
      const s = (r.state as unknown as LState) || initState([0, 2]);
      reset(s); if (s.dice) setShown(s.dice);
      setRoom(r); setScreen('game');
    } catch (e: any) { flash(e.message || 'Could not open'); onBack(); }
  };
  useEffect(() => { if (watchCode) enterWatch(watchCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
  const [saved, setSaved] = useState<string | null>(savedLudoRoom());
  const leave = (forget = true) => {
    if (comms.voiceOn) comms.stopVoice();
    if (spectator) { forget = true; setSpectator(false); }
    if (forget) { saveLudoRoom(null); setSaved(null); } else setSaved(roomCode);
    setRoomCode(null); setRoom(null); setMode('cpu'); setScreen('menu'); setChatOpen(false); setEmojiOpen(false);
  };
  const backRef = useRef<() => void>(() => {});
  backRef.current = () => { if (online) leave(false); else setScreen('menu'); };
  useEffect(() => {
    if (screen !== 'game') return;
    history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') backRef.current(); };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [screen]);
  const resume = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      const rm = await fetchRoom(saved);
      if (!rm || rm.status === 'finished') { saveLudoRoom(null); setSaved(null); flash('That game has ended'); }
      else { const r = await ludoJoin(saved, getName() || 'Player'); await enter(r.code, r.seat); }
    } catch (e: any) { saveLudoRoom(null); setSaved(null); flash(e.message || 'Could not resume'); }
    setBusy(false);
  };

  const share = async () => {
    if (!roomCode) return;
    const url = `${location.origin}/?ludo=${roomCode}`;
    const text = `Play Ludo with me on Arena Games! Room code: ${roomCode}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Arena Games', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); flash('Link copied!'); }
    } catch { /* cancelled */ }
  };

  const [, bump] = useState(0);
  useEffect(() => { if (!comms.msgs.length) return; const t = setTimeout(() => bump((n) => n + 1), 6100); return () => clearTimeout(t); }, [comms.msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (c: number) => {
    if (c === me) return 'You';
    if (online) return room?.names?.[String(c)] || 'Friend';
    return `Computer (${COLORS[c]})`;
  };
  const status = (() => {
    if (waiting && spectator) return 'Waiting for players…';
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
    <LudoScene st={st} shownDice={shown} nonce={nonce} movable={moves} canRoll={canRoll} rollStyle={rollStyle} lockView={lockView}
      onPick={(p) => { if (moves.includes(p)) doMove(p); }} onRoll={tapRoll} myColour={me}
      quality={quality} idle={screen === 'menu'} />
  );

  const settingsSheet = settings && (
    <div className="modal" onClick={() => setSettings(false)}>
      <div className="box sheet" onClick={(e) => e.stopPropagation()}>
        <p><b>Settings</b></p>
        <label className="lbl">Board view</label>
        <div className="seg">
          <button className={lockView ? 'on' : ''} onClick={() => setView(true)}>🔒 Stable</button>
          <button className={!lockView ? 'on' : ''} onClick={() => setView(false)}>🔄 Free rotate</button>
        </div>
        <label className="lbl">Board theme</label>
        <ThemePicker />
        <CosmeticsPicker />
        <label className="lbl">Dice animation</label>
        <div className="seg">
          <button className={rollStyle === 'roll' ? 'on' : ''} onClick={() => setDice('roll')}>🎲 Rolling</button>
          <button className={rollStyle === 'stable' ? 'on' : ''} onClick={() => setDice('stable')}>⚡ Quick</button>
        </div>
        <label className="lbl">Sound</label>
        <div className="seg"><button className={sound ? 'on' : ''} onClick={() => !sound && onSound()}>On</button><button className={!sound ? 'on' : ''} onClick={() => sound && onSound()}>Off</button></div>
        <label className="lbl">Graphics</label>
        <button className="ghost" onClick={onQuality}>{quality === 'high' ? 'High' : quality === 'medium' ? 'Medium' : 'Low'} (tap to change)</button>
        <button className="primary sm" onClick={() => setSettings(false)}>Done</button>
      </div>
    </div>
  );

  if (screen === 'menu') {
    const acc = HEX[colourPick];
    return (
      <div className="app lmenu" style={{ ['--acc' as any]: acc }}>
        {scene}
        <button className="back" onClick={onBack}>← All Games</button>
        <button className="back gear" onClick={() => setSettings(true)}>⚙</button>
        <div className="menu lm">
          <div className="ltitle">
            <h1>LUDO <span>3D</span></h1>
            <p className="sub">Roll · Race · Rule the board</p>
          </div>
          {saved && (
            <button className="resume" disabled={busy} onClick={resume}>▶ Resume your online game <b>{saved}</b></button>
          )}
          <div className="tabs">
            <button className={tab === 'cpu' ? 'on' : ''} onClick={() => setTab('cpu')}>🤖 vs Computer</button>
            <button className={tab === 'friends' ? 'on' : ''} onClick={() => setTab('friends')}>👥 With Friends</button>
          </div>
          <div className="glass">
            <label className="lbl">Your colour</label>
            <div className="swatches">
              {COLORS.map((c, i) => (
                <button key={c} className={'sw' + (colourPick === i ? ' on' : '')} style={{ background: `radial-gradient(circle at 35% 30%, ${HEX[i]}, ${darker(HEX[i])})` }} onClick={() => setColourPick(i)} aria-label={c}>
                  {colourPick === i ? '✓' : ''}
                </button>))}
            </div>
            {tab === 'cpu' && (<>
              <label className="lbl">Players</label>
              <div className="seg">{[2, 3, 4].map((n) => (<button key={n} className={players === n ? 'on' : ''} onClick={() => setPlayers(n)}>{n} players</button>))}</div>
            </>)}
            {tab === 'friends' && (<>
              <label className="lbl">Players in room</label>
              <div className="seg">{[2, 3, 4].map((n) => (<button key={n} className={players === n ? 'on' : ''} onClick={() => setPlayers(n)}>{n} players</button>))}</div>
              <label className="lbl">Your name</label>
              <input className="inp" value={name} maxLength={20} placeholder="Enter your name" onChange={(e) => setName(e.target.value)} />
            </>)}
          </div>
          {tab === 'cpu' && <button className="primary glow" style={{ background: `linear-gradient(90deg, ${acc}, ${darker(acc)})` }} onClick={startCpu}>▶ Play now</button>}
          {tab === 'friends' && (<>
            <button className="primary glow" style={{ background: `linear-gradient(90deg, ${acc}, ${darker(acc)})` }} disabled={busy} onClick={doCreate}>{busy ? '…' : '➕ Create room'}</button>
            <div className="glass joinline">
              <input className="inp code" value={joinCode} maxLength={5} placeholder="ROOM CODE"
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
              <button className="primary sm" disabled={busy} onClick={doJoin}>Join</button>
            </div>
          </>)}
          {toast && <div className="toast">{toast}</div>}
        </div>
        {botOn && online && !spectator && st.winner === null && !waiting && (
        <div className="botban"><span>🤖 Bot is playing for you</span><button onClick={takeOver}>I'm back ▶</button></div>
      )}
      {settingsSheet}
      </div>
    );
  }

  return (
    <div className="app">
      {scene}
      <div className="top">
        <button className="mini" onClick={() => (online ? leave(false) : setScreen('menu'))}>☰ Menu</button>
        <a className="mini" href={FIRE_ARENA_URL}>← Fire Arena</a>
      </div>
      <div className={'status' + (st.winner !== null ? ' end' : '')}>{status}</div>
      <div className={'players n' + st.seats.length}>
        {st.seats.map((c) => {
          const isMe = c === me && !spectator, active = c === st.turn && st.winner === null && !waiting;
          const nm = c === me && !spectator ? 'You' : online ? nameOf(c) : COLORS[c];
          const home = st.pos[c].filter((r) => r === 56).length;
          const bub = [...comms.msgs].reverse().find((m) => m.seat === c && Date.now() - m.at < 6000);
          const inVoice = online && comms.voiceSeats.includes(c);
          const mutedP = comms.mutedSeats.includes(c);
          return (
            <div key={c} className={'pl2' + (active ? ' on' : '') + (comms.speaking.includes(c) ? ' speak' : '')} style={{ ['--c' as any]: HEX[c] }}>
              <div className="pav">{(nm[0] || '?').toUpperCase()}{inVoice && <em>🎙</em>}</div>
              <div className="pinfo"><b>{nm}</b><div className="pdots">{[0, 1, 2, 3].map((k) => <i key={k} className={k < home ? 'f' : ''} />)}</div></div>
              {online && !isMe && (mutedP || comms.allMuted) && inVoice && <span className="pmute">🔇</span>}
              {active && online && <span className={'ptm' + (left <= 10 ? ' low' : '')}>{left}s</span>}
              {bub && <div className="bub" key={bub.id}>{bub.text}</div>}
            </div>);
        })}
      </div>

      {spectator && <div className="spec-tag">👁 Watching</div>}
      {online && !spectator && (
        <div className="rail">
          <button onClick={() => { setChatOpen(true); setEmojiOpen(false); comms.clearUnread(); }}>💬{comms.unread > 0 && <span className="badge">{comms.unread}</span>}</button>
          <button className={'mic' + (comms.voiceOn ? (comms.muted ? ' off' : ' live') : '')} onClick={() => (comms.voiceOn ? comms.toggleMute() : comms.startVoice(true))}>🎙</button>
          <button className={comms.voiceOn ? 'live2' : ''} onClick={() => setVoiceSheet(true)}>🔊{comms.voiceSeats.filter((x) => x !== me).length > 0 && <span className="badge g">{comms.voiceSeats.filter((x) => x !== me).length}</span>}</button>
          <button onClick={() => setEmojiOpen(!emojiOpen)}>😀</button>
        </div>
      )}
      {online && emojiOpen && (
        <div className="emojibar">{EMOJIS.map((e) => <button key={e} onClick={() => { comms.sendEmoji(e); setEmojiOpen(false); }}>{e}</button>)}</div>
      )}
      <div className="reacts">
        {comms.reactions.map((r) => (<div key={r.id} className="react" style={{ left: r.x + '%' }}><span>{r.emoji}</span><small>{r.seat === me ? 'You' : r.name}</small></div>))}
      </div>

      <div className="bottom">
        <div className="btns">
          <button className="hot big" disabled={!canRoll} onClick={tapRoll}>🎲 Roll</button>
          <button onClick={() => setSettings(true)}>⚙</button>
          {online && !spectator && st.winner !== null && <button className="hot" onClick={async () => { try { await rematch(roomCode!); const rr = await fetchRoom(roomCode!); if (rr?.state) { reset(rr.state as unknown as LState); sent.current = -1; autoSeat.current = -1; setRoom(rr); } } catch (e: any) { flash(e.message || 'Rematch failed'); } }}>🔁 Rematch</button>}
          {online ? <button onClick={() => { if (spectator || confirm('Leave this game for good?')) leave(true); }}>{spectator ? 'Stop watching' : 'Leave'}</button> : <button onClick={startCpu}>New game</button>}
        </div>
      </div>

      {voiceSheet && online && !spectator && (
        <div className="modal vsheet-bg" onClick={() => setVoiceSheet(false)}>
          <div className="vsheet" onClick={(e) => e.stopPropagation()}>
            <div className="vgrab" />
            <div className="vhead"><b>🔊 Voice</b><button onClick={() => setVoiceSheet(false)}>✕</button></div>
            {!comms.voiceOn ? (<>
              <p className="vsub">Join voice to talk and listen to your friends.</p>
              <button className="primary sm" onClick={() => comms.startVoice(true)}>🎙 Join with mic</button>
              <button className="ghost" onClick={() => comms.startVoice(false)}>🎧 Join to listen only</button>
            </>) : (<>
              <div className="vmic">
                <span>🎙 My mic</span>
                <button className={'vsw' + (comms.muted ? '' : ' on')} onClick={comms.toggleMute}><i /></button>
              </div>
              <div className="vlbl">Players in voice</div>
              <div className="vrow all">
                <span className="vname"><b>Everyone</b></span>
                <button className={'vsw' + (comms.allMuted ? '' : ' on')} onClick={() => comms.muteAll(!comms.allMuted)}><i /></button>
              </div>
              {comms.voiceSeats.filter((x) => x !== me).length === 0 && <div className="vsub">No one else has joined voice yet.</div>}
              {comms.voiceSeats.filter((x) => x !== me).map((c) => {
                const off = comms.allMuted || comms.mutedSeats.includes(c);
                return (
                  <div key={c} className={'vrow' + (comms.speaking.includes(c) ? ' speak' : '')} style={{ ['--c' as any]: HEX[c] }}>
                    <div className="pav">{(nameOf(c)[0] || '?').toUpperCase()}</div>
                    <span className="vname"><b>{nameOf(c)}</b>{comms.speaking.includes(c) && <em>speaking…</em>}</span>
                    <button className={'vsw spk' + (off ? '' : ' on')} onClick={() => comms.toggleSeatMute(c)}>{off ? '🔇' : '🔊'}</button>
                  </div>);
              })}
              <button className="ghost" onClick={() => { comms.stopVoice(); setVoiceSheet(false); }}>Leave voice</button>
            </>)}
          </div>
        </div>
      )}

      {chatOpen && online && (
        <div className="chatsheet">
          <div className="chead"><b>Chat</b><button onClick={() => setChatOpen(false)}>✕</button></div>
          <div className="clist">
            {comms.msgs.length === 0 && <div className="cempty">Say hi 👋</div>}
            {comms.msgs.map((m) => (
              <div key={m.id} className={'cmsg' + (m.mine ? ' mine' : '')}>{!m.mine && <small style={{ color: HEX[m.seat] }}>{m.name}</small>}<span>{m.text}</span></div>))}
          </div>
          <div className="cquick">{QUICK.map((q) => <button key={q} onClick={() => comms.sendChat(q)}>{q}</button>)}</div>
          <form className="cform" onSubmit={(e) => { e.preventDefault(); comms.sendChat(chatText); setChatText(''); }}>
            <input className="inp" value={chatText} maxLength={120} placeholder="Type a message…" onChange={(e) => setChatText(e.target.value)} />
            <button className="primary sm" type="submit">Send</button>
          </form>
        </div>
      )}

      {waiting && roomCode && !spectator && (
        <div className="modal"><div className="box">
          <p>Share this code with your friends</p>
          <div className="bigcode">{roomCode}</div>
          <button className="primary sm" onClick={share}>📤 Share link</button>
          <button className="ghost" onClick={async () => { try { await navigator.clipboard.writeText(roomCode); flash('Code copied!'); } catch { /* */ } }}>Copy code</button>
          <button className="ghost" onClick={() => setInviteOpen(true)}>👥 Invite a friend</button>
          <p className="sub">Joined {Object.keys(room?.names || {}).length}/{room?.max_players || 2}: {Object.values(room?.names || {}).join(', ')}</p>
          {me === 0 && Object.keys(room?.names || {}).length >= 2 && (
            <button className="primary sm" onClick={async () => { try { await ludoStart(roomCode); await resync(); } catch (e: any) { flash(e.message); } }}>▶ Start now</button>
          )}
          <p className="sub">Game starts when everyone joins{me === 0 ? ', or tap Start now' : ''}.</p>
          <button className="ghost danger" onClick={() => leave(true)}>✕ Cancel room</button>
        </div></div>
      )}
      {inviteOpen && roomCode && <InviteSheet game="ludo" code={roomCode} onClose={() => setInviteOpen(false)} />}
      {settingsSheet}
      {(toast || comms.voiceError) && <div className="toast">{toast || comms.voiceError}</div>}
    </div>
  );
}
