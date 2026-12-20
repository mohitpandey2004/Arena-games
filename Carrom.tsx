import { useEffect, useMemo, useRef, useState } from 'react';
import CarromScene, { Ctl } from './CarromScene';
import { FIRE_ARENA_URL } from './config';
import { BASE_X, BASE_Y, GState, Level, Side, chooseShot, makeStriker, newGame, ownLeft, resolve, score, shoot } from './carromEngine';
import { sfx } from './sound';

interface Props { quality: 'high' | 'medium' | 'low'; onQuality: () => void; onBack: () => void; sound: boolean; onSound: () => void }

const MAXPULL = 4.5;
const SLIDE = 3.3;

export default function Carrom({ quality, onQuality, onBack, sound, onSound }: Props) {
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [level, setLevel] = useState<Level>('medium');
  const [nonce, setNonce] = useState(0);
  const [, force] = useState(0);
  const [slide, setSlide] = useState(0);
  const [msg, setMsg] = useState('Your turn — pull back and release');
  const [busy, setBusy] = useState(false); // shot in progress / computer thinking

  const g = useRef<GState>(newGame());
  const striker = useRef(makeStriker('W', 0));
  const aliveBefore = useRef<Set<number>>(new Set());
  const mounted = useRef(true);
  const levelRef = useRef(level); levelRef.current = level;
  const startPt = useRef<{ x: number; z: number } | null>(null);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { if (mounted.current) fn(); }, ms); timers.current.push(t); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; timers.current.forEach(clearTimeout); }; }, []);

  const menuCtl = useMemo<Ctl>(() => { const gm = newGame(); return { bodies: [makeStriker('W', 0), ...gm.coins], running: false, aim: { on: false, ang: 0, power: 0, x: 0, y: 0 }, events: [], onSettled() {}, onDown() {}, onMove() {}, onUp() {} }; }, []);
  const ctl = useMemo<Ctl>(() => ({
    bodies: [], running: false, aim: { on: false, ang: -Math.PI / 2, power: 0.5, x: 0, y: 0 }, events: [],
    onSettled: () => {}, onDown: () => {}, onMove: () => {}, onUp: () => {},
  }), [nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const humanTurn = () => g.current.turn === 'W' && !g.current.winner && !ctl.running && !busyRef.current;
  const busyRef = useRef(false); busyRef.current = busy;

  const placeStriker = (side: Side, x: number) => {
    const s = striker.current;
    s.alive = true; s.vx = s.vy = 0; s.x = x; s.y = side === 'W' ? BASE_Y : -BASE_Y;
  };

  const fire = (side: Side, ang: number, power: number) => {
    aliveBefore.current = new Set(g.current.coins.filter((c) => c.alive).map((c) => c.id));
    shoot(striker.current, ang, power);
    sfx.cshoot(power);
    ctl.aim.on = false;
    ctl.running = true;
    setBusy(true);
    void side;
  };

  const startTurn = () => {
    const gs = g.current;
    if (gs.winner) { setBusy(false); force((n) => n + 1); return; }
    const side = gs.turn;
    placeStriker(side, side === 'W' ? slide * SLIDE : 0);
    if (side === 'W') { setBusy(false); return; }
    setBusy(true);
    setMsg('Computer is thinking…');
    later(() => {
      const shot = chooseShot(g.current, 'B', levelRef.current);
      placeStriker('B', shot.x);
      ctl.aim.ang = shot.ang; ctl.aim.power = shot.power; ctl.aim.on = true;
      later(() => fire('B', shot.ang, shot.power), 650);
    }, 650);
  };
  const startTurnRef = useRef(startTurn); startTurnRef.current = startTurn;

  // wire controller callbacks (fresh closures each render keep refs current)
  ctl.onSettled = () => {
    const gs = g.current, side = gs.turn;
    const out = !striker.current.alive;
    const r = resolve(gs, side, aliveBefore.current, out);
    const who = side === 'W' ? 'You' : 'Computer';
    if (gs.winner) {
      setMsg(gs.winner === 'W' ? 'You win! 🎉' : 'Computer wins');
      if (gs.winner === 'W') sfx.win?.();
      setBusy(false); force((n) => n + 1); return;
    }
    const potted = gs.coins.filter((c) => !c.alive && aliveBefore.current.has(c.id)).length;
    let m = r.msg;
    if (!m) m = potted ? (r.extra ? `${who} pocketed — shoot again` : `${who} pocketed the wrong coin`) : `${who} missed`;
    if (gs.turn === 'W') m += m.includes('shoot again') ? '' : ' · Your turn';
    setMsg(m); force((n) => n + 1);
    later(() => startTurnRef.current(), 500);
  };
  ctl.onDown = (x, z) => { if (!humanTurn()) return; startPt.current = { x, z }; ctl.aim.on = false; };
  ctl.onMove = (x, z) => {
    const p = startPt.current; if (!p || !humanTurn()) return;
    const dx = p.x - x, dz = p.z - z, len = Math.hypot(dx, dz);
    if (len < 0.25) { ctl.aim.on = false; return; }
    ctl.aim.ang = Math.atan2(dz, dx); ctl.aim.power = Math.min(1, len / MAXPULL); ctl.aim.on = true;
  };
  ctl.onUp = () => {
    const p = startPt.current; startPt.current = null;
    if (!p || !humanTurn() || !ctl.aim.on) { ctl.aim.on = false; return; }
    // only allow shots that go forward (away from own baseline)
    if (Math.sin(ctl.aim.ang) > -0.05) { ctl.aim.on = false; setMsg('Pull back towards you, then release'); return; }
    fire('W', ctl.aim.ang, ctl.aim.power);
  };

  const begin = () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    g.current = newGame();
    striker.current = makeStriker('W', 0);
    ctl.bodies = [striker.current, ...g.current.coins];
    ctl.running = false; ctl.aim.on = false;
    setSlide(0); setBusy(false); setMsg('Your turn — pull back and release');
    setNonce((n) => n + 1);
    setScreen('game');
  };
  // ctl is re-created when nonce changes; fill it once it exists
  useEffect(() => {
    if (screen !== 'game') return;
    ctl.bodies = [striker.current, ...g.current.coins];
    placeStriker('W', 0);
    force((n) => n + 1);
  }, [ctl, screen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!humanTurn()) return;
    placeStriker('W', slide * SLIDE);
  }, [slide]); // eslint-disable-line react-hooks/exhaustive-deps

  // phone Back button
  useEffect(() => {
    if (screen !== 'game') return;
    window.history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') { ctl.running = false; setScreen('menu'); } };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [screen, ctl]);

  const gs = g.current;
  const you = score(gs, 'W'), cpu = score(gs, 'B');
  const qTxt = gs.queen === 'board' ? '👑 on board' : gs.queen === 'pending' ? '👑 cover it!' : gs.queen === 'W' ? '👑 You' : '👑 CPU';

  if (screen === 'menu') {
    return (
      <div className="app">
        <CarromScene key={'m' + nonce} ctl={menuCtl} shadows={quality !== 'low'} sparkles={quality === 'high'} />
        <button className="back" onClick={onBack}>← All Games</button>
        <div className="menu">
          <h1>CARROM <span>3D</span></h1>
          <p className="sub">Pull back, release, pocket your coins</p>
          <div className="panel">
            <label>Computer difficulty</label>
            <div className="seg">{(['easy', 'medium', 'hard'] as Level[]).map((l) => (
              <button key={l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>{l[0].toUpperCase() + l.slice(1)}</button>))}</div>
            <label>You play White · Computer plays Black · Queen = 3 points</label>
          </div>
          <button className="primary" onClick={begin}>▶ Play vs Computer</button>
          <button className="ghost" disabled>👥 Play with friends — coming soon</button>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <CarromScene key={nonce} ctl={ctl} shadows={quality !== 'low'} sparkles={quality === 'high'} />
      <div className="top">
        <button className="mini" onClick={() => setScreen('menu')}>☰ Menu</button>
        <a className="mini" href={FIRE_ARENA_URL}>← Fire Arena</a>
      </div>
      <div className={'status' + (gs.winner ? ' end' : '')}>{msg}</div>
      <div className="chips">
        <div className={'chip' + (gs.turn === 'W' && !gs.winner ? ' on' : '')} style={{ borderColor: '#f4ecd6' }}><i style={{ background: '#f4ecd6' }} />You <b>{ownLeft(gs, 'W')} left · {you}pt</b></div>
        <div className="chip" style={{ borderColor: '#c4172d' }}>{qTxt}</div>
        <div className={'chip' + (gs.turn === 'B' && !gs.winner ? ' on' : '')} style={{ borderColor: '#777' }}><i style={{ background: '#1d1a18', border: '1px solid #888' }} />CPU <b>{ownLeft(gs, 'B')} left · {cpu}pt</b></div>
      </div>
      <div className="bottom">
        <div className="slidebox">
          <span>◀</span>
          <input type="range" min={-1} max={1} step={0.01} value={slide} disabled={busy || gs.turn !== 'W' || !!gs.winner}
            onChange={(e) => setSlide(parseFloat(e.target.value))} />
          <span>▶</span>
        </div>
        <div className="btns">
          <button onClick={onSound}>{sound ? '🔊' : '🔇'}</button>
          <button onClick={onQuality}>⚙ {quality}</button>
          <button className="hot" onClick={begin}>New game</button>
        </div>
      </div>
      {gs.winner && (
        <div className="modal"><div className="box">
          <h2 style={{ margin: 0 }}>{gs.winner === 'W' ? '🏆 You win!' : 'Computer wins'}</h2>
          <p className="sub">You {you} pt · CPU {cpu} pt</p>
          <button className="primary sm" onClick={begin}>🔁 Play again</button>
          <button className="ghost" onClick={() => setScreen('menu')}>Menu</button>
        </div></div>
      )}
    </div>
  );
}
void BASE_X;
