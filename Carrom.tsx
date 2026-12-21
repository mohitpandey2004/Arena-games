import { useEffect, useMemo, useRef, useState } from 'react';
import CarromScene, { Ctl } from './CarromScene';
import { FIRE_ARENA_URL } from './config';
import { BASE_Y, GState, Level, Side, chooseShot, makeStriker, newGame, ownLeft, resolve, score, shoot } from './carromEngine';
import { sfx } from './sound';

interface Props { quality: 'high' | 'medium' | 'low'; onQuality: () => void; onBack: () => void; sound: boolean; onSound: () => void }

const MAXPULL = 4.5;
const SLIDE = 3.3;
const ls = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const lset = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* ignore */ } };
const mkCtl = (): Ctl => ({ bodies: [], running: false, aim: { on: false, ang: -Math.PI / 2, power: 0.5, x: 0, y: 0 }, assist: true, shake: 0, fx: [], events: [], onSettled() {}, onDown() {}, onMove() {}, onUp() {} });

export default function Carrom({ quality, onQuality, onBack, sound, onSound }: Props) {
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [level, setLevel] = useState<Level>(() => (ls('ag_clevel', 'medium') as Level));
  const [assist, setAssist] = useState(() => ls('ag_cassist', '1') === '1');
  const [help, setHelp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const [nonce, setNonce] = useState(0);
  const [, force] = useState(0);
  const [slide, setSlide] = useState(0);
  const [msg, setMsg] = useState('Your turn — pull back and release');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState<number | null>(null);
  const [pop, setPop] = useState<{ id: number; text: string; cls: string } | null>(null);
  const popId = useRef(0);
  const showPop = (text: string, cls = '') => { const id = ++popId.current; setPop({ id, text, cls }); window.setTimeout(() => setPop((p) => (p && p.id === id ? null : p)), 1500); };

  const g = useRef<GState>(newGame());
  const striker = useRef(makeStriker('W', 0));
  const aliveBefore = useRef<Set<number>>(new Set());
  const mounted = useRef(true);
  const levelRef = useRef(level); levelRef.current = level;
  const startPt = useRef<{ x: number; z: number } | null>(null);
  const timers = useRef<number[]>([]);
  const raf = useRef(0);
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { if (mounted.current) fn(); }, ms); timers.current.push(t); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; timers.current.forEach(clearTimeout); cancelAnimationFrame(raf.current); }; }, []);

  const menuCtl = useMemo<Ctl>(() => { const c = mkCtl(); c.bodies = [makeStriker('W', 0), ...newGame().coins]; return c; }, []);
  const ctl = useMemo<Ctl>(() => mkCtl(), [nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  ctl.assist = assist;

  const busyRef = useRef(false); busyRef.current = busy;
  const humanTurn = () => g.current.turn === 'W' && !g.current.winner && !ctl.running && !busyRef.current;

  const placeStriker = (side: Side, x: number) => {
    const s = striker.current;
    s.alive = true; s.vx = s.vy = 0; s.x = x; s.y = side === 'W' ? BASE_Y : -BASE_Y;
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
    shoot(striker.current, ang, power);
    sfx.cshoot(power); buzz(15);
    ctl.aim.on = false; ctl.shake = Math.max(ctl.shake, 0.05 + power * 0.1);
    ctl.running = true; setPw(null); setBusy(true);
  };

  const startTurn = () => {
    const gs = g.current;
    if (gs.winner) { setBusy(false); force((n) => n + 1); return; }
    const side = gs.turn;
    if (side === 'W') { placeStriker('W', slide * SLIDE); setBusy(false); return; }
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

  ctl.onSettled = () => {
    const gs = g.current, side = gs.turn;
    const out = !striker.current.alive;
    const r = resolve(gs, side, aliveBefore.current, out);
    const who = side === 'W' ? 'You' : 'CPU';
    const potted = gs.coins.filter((c) => !c.alive && aliveBefore.current.has(c.id)).length;
    if (potted) buzz([30, 40, 30]);
    if (gs.winner) {
      setMsg(gs.winner === 'W' ? 'You win! 🎉' : 'Computer wins');
      if (gs.winner === 'W') { sfx.win?.(); buzz([60, 40, 60, 40, 120]); }
      setBusy(false); force((n) => n + 1); return;
    }
    if (r.msg.includes('Queen secured') || r.msg.includes('Queen covered')) showPop(`${who === 'You' ? '' : 'CPU '}QUEEN +3 👑`, 'gold');
    else if (r.foul) showPop('FOUL ✋', 'red');
    else if (r.msg.includes('Wrong coin')) showPop('WRONG COIN ↩', 'red');
    else if (r.msg.includes('back to the centre') || r.msg.includes('coin returned')) showPop('RETURNED ↩', 'red');
    else if (r.msg.includes('Queen pocketed')) showPop('QUEEN! COVER IT', 'gold');
    else if (potted && r.extra) showPop(`${who === 'You' ? '' : 'CPU '}+${potted} COIN${potted > 1 ? 'S' : ''} 🔥`, 'green');
    else if (!potted) showPop('MISS', 'dim');
    let m = r.msg;
    if (!m) m = potted ? (r.extra ? `${who} pocketed — shoots again` : `${who} pocketed a wrong coin`) : `${who} missed`;
    if (gs.turn === 'W' && !m.includes('Your turn')) m += ' · Your turn';
    setMsg(m); force((n) => n + 1);
    later(() => startTurnRef.current(), 650);
  };
  ctl.onDown = (x, z) => { if (!humanTurn()) return; startPt.current = { x, z }; ctl.aim.on = false; };
  ctl.onMove = (x, z) => {
    const p = startPt.current; if (!p || !humanTurn()) return;
    const dx = p.x - x, dz = p.z - z, len = Math.hypot(dx, dz);
    if (len < 0.25) { ctl.aim.on = false; setPw(null); return; }
    ctl.aim.ang = Math.atan2(dz, dx); ctl.aim.power = Math.min(1, len / MAXPULL); ctl.aim.on = true;
    setPw(ctl.aim.power);
  };
  ctl.onUp = () => {
    const p = startPt.current; startPt.current = null;
    if (!p || !humanTurn() || !ctl.aim.on) { ctl.aim.on = false; setPw(null); return; }
    if (Math.sin(ctl.aim.ang) > -0.05) { ctl.aim.on = false; setPw(null); setMsg('Pull back towards you, then release'); return; }
    fire(ctl.aim.ang, ctl.aim.power);
  };

  const begin = () => {
    timers.current.forEach(clearTimeout); timers.current = []; cancelAnimationFrame(raf.current);
    g.current = newGame();
    striker.current = makeStriker('W', 0);
    ctl.running = false; ctl.aim.on = false;
    setSlide(0); setBusy(false); setPw(null); setPop(null); setMsg('Your turn — pull back and release');
    setNonce((n) => n + 1);
    setScreen('game');
  };
  useEffect(() => {
    if (screen !== 'game') return;
    ctl.bodies = [striker.current, ...g.current.coins];
    placeStriker('W', 0);
    force((n) => n + 1);
  }, [ctl, screen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (humanTurn()) placeStriker('W', slide * SLIDE); }, [slide]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (screen !== 'game') return;
    window.history.pushState({ ag: 'game' }, '');
    const h = (e: PopStateEvent) => { if (e.state && e.state.ag === 'view') { ctl.running = false; setScreen('menu'); } };
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [screen, ctl]);

  const moveBar = (cx: number) => { const r = barRef.current!.getBoundingClientRect(); const v = Math.max(0, Math.min(1, (cx - r.left - 23) / (r.width - 46))); setSlide(v * 2 - 1); };
  const gs = g.current;
  const you = score(gs, 'W'), cpu = score(gs, 'B');
  const qTxt = gs.queen === 'board' ? 'Queen' : gs.queen === 'pending' ? 'Cover it!' : gs.queen === 'W' ? 'You +3' : 'CPU +3';

  if (screen === 'menu') {
    return (
      <div className="app carrom">
        <CarromScene key="menu" ctl={menuCtl} shadows={quality !== 'low'} sparkles={quality === 'high'} />
        <button className="back" onClick={onBack}>← All Games</button>
        <div className="menu">
          <h1>CARROM <span>3D</span></h1>
          <p className="sub">Pull back, release, pocket your coins</p>
          <div className="panel">
            <label>Computer difficulty</label>
            <div className="seg">{(['easy', 'medium', 'hard'] as Level[]).map((l) => (
              <button key={l} className={level === l ? 'on' : ''} onClick={() => { setLevel(l); lset('ag_clevel', l); }}>{l[0].toUpperCase() + l.slice(1)}</button>))}</div>
            <label>Aim guide</label>
            <div className="seg">
              <button className={assist ? 'on' : ''} onClick={() => { setAssist(true); lset('ag_cassist', '1'); }}>Full (shows hit)</button>
              <button className={!assist ? 'on' : ''} onClick={() => { setAssist(false); lset('ag_cassist', '0'); }}>Short (pro)</button>
            </div>
          </div>
          <button className="primary" onClick={begin}>▶ Play vs Computer</button>
          <div className="row" style={{ width: '100%', maxWidth: 420 }}>
            <button className="ghost" style={{ flex: 1 }} onClick={() => setHelp(true)}>❓ How to play</button>
            <button className="ghost" style={{ flex: 1 }} disabled>👥 Friends — soon</button>
          </div>
        </div>
        {help && <Help onClose={() => setHelp(false)} />}
      </div>
    );
  }

  return (
    <div className="app carrom">
      <CarromScene key={nonce} ctl={ctl} shadows={quality !== 'low'} sparkles={quality === 'high'} />
      <div className="ctop">
        <div className={'pcard' + (gs.turn === 'W' && !gs.winner ? ' on' : '')}>
          <div className="av you">😎</div><b>You</b>
          <div className="cn"><span>{ownLeft(gs, 'W')}</span><i className="cw" /></div><small>{you} pt</small>
        </div>
        <div className="cmid"><div className="pile">🪙</div><div className={'qs' + (gs.queen === 'pending' ? ' hot' : '')}>👑 {qTxt}</div></div>
        <div className={'pcard' + (gs.turn === 'B' && !gs.winner ? ' on' : '')}>
          <div className="av cpu">🤖</div><b>CPU</b>
          <div className="cn"><span>{ownLeft(gs, 'B')}</span><i className="cb" /></div><small>{cpu} pt</small>
        </div>
      </div>
      <div className="tip">{msg}</div>
      {pop && <div key={pop.id} className={'pop ' + pop.cls}>{pop.text}</div>}
      <div className="hintline">{busy || gs.winner ? '' : 'Drag back on the board to aim · release to shoot'}</div>
      <div className="cbot">
        <button className="rbtn" onClick={() => setHelp(true)}>❓</button>
        <div className={'wbar' + (busy || gs.turn !== 'W' || gs.winner ? ' off' : '')} ref={barRef}
          onPointerDown={(e) => { if (busy || gs.turn !== 'W' || gs.winner) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); moveBar(e.clientX); }}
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
            <button onClick={() => { setMenuOpen(false); begin(); }}>🔁 New game</button>
          </div>
          <button className="ghost" onClick={() => { setMenuOpen(false); setScreen('menu'); }}>Game menu</button>
          <button className="ghost" onClick={onBack}>← All games</button>
          <a className="ghost" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} href={FIRE_ARENA_URL}>← Fire Arena</a>
        </div></div>
      )}
      {gs.winner && (
        <div className="modal"><div className="box">
          <h2 style={{ margin: 0 }}>{gs.winner === 'W' ? '🏆 You win!' : 'Computer wins'}</h2>
          <p className="sub">You {you} pt · CPU {cpu} pt</p>
          <p className="sub">Coins left — You {ownLeft(gs, 'W')} · CPU {ownLeft(gs, 'B')}</p>
          <button className="primary sm" onClick={begin}>🔁 Play again</button>
          <button className="ghost" onClick={() => setScreen('menu')}>Menu</button>
        </div></div>
      )}
      {help && <Help onClose={() => setHelp(false)} />}
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" onClick={onClose}><div className="box sheet" style={{ textAlign: 'left', maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
      <h3 style={{ margin: '0 0 8px' }}>🎯 How to play</h3>
      <ul className="howto">
        <li>Slide the striker along your line (bottom).</li>
        <li>Drag back anywhere on the board, like a slingshot. Longer drag = more power. Release to shoot.</li>
        <li>You are <b>White</b>. Pocket all 9 white coins to win.</li>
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
