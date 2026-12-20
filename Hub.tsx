import { useState } from 'react';
import HubScene from './HubScene';
import { GAMES, GameDef } from './games';
import { FIRE_ARENA_URL } from './config';
import { fetchRoom } from './online';
import { LOGO } from './logo';
import Leaderboard from './Leaderboard';

interface Props {
  quality: 'high' | 'medium' | 'low';
  sound: boolean;
  onQuality: () => void;
  onSound: () => void;
  onOpen: (g: GameDef['id']) => void;
  onJoinCode: (game: GameDef['id'], code: string) => void;
}

export default function Hub({ quality, sound, onQuality, onSound, onOpen, onJoinCode }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const join = async () => {
    const c = code.trim().toUpperCase();
    if (c.length < 4) { flash('Enter the room code'); return; }
    setBusy(true);
    try {
      const r = await fetchRoom(c);
      if (!r) flash('Room not found');
      else onJoinCode(((r as any).game === 'ludo' ? 'ludo' : 'chess'), c);
    } catch { flash('Could not check the code'); }
    setBusy(false);
  };

  return (
    <div className="hub">
      <HubScene low={quality === 'low'} />
      <div className="hub-scroll">
        <header className="hub-top">
          <div className="brand">
            <img src={LOGO} alt="" />
            <div><b>ARENA <span>GAMES</span></b><small>by Fire Arena</small></div>
          </div>
          <a className="pill" href={FIRE_ARENA_URL}>← Fire Arena</a>
        </header>

        <button className="lbbtn" onClick={() => setBoard(true)}>🏆 Leaderboard</button>
        {board && <Leaderboard onClose={() => setBoard(false)} />}

        <div className="hub-hero">
          <h2>Pick a game</h2>
          <p>Play with the computer or invite friends with a room code.</p>
        </div>

        <div className="hub-list">
          {GAMES.map((g) => (
            <button key={g.id} className="gcard" style={{ ['--from' as any]: g.from, ['--to' as any]: g.to }} onClick={() => onOpen(g.id)}>
              <div className="gicon">{g.icon}</div>
              <div className="gbody">
                <div className="gtitle">{g.title}<span className="live">LIVE</span></div>
                <div className="gtag">{g.tagline}</div>
                <div className="gchips">{g.chips.map((c) => <em key={c}>{c}</em>)}</div>
              </div>
              <div className="gplay">▶</div>
            </button>
          ))}
          <div className="gcard soon">
            <div className="gicon">✨</div>
            <div className="gbody">
              <div className="gtitle">More games<span className="soon-b">SOON</span></div>
              <div className="gtag">New multiplayer games are on the way.</div>
            </div>
          </div>
        </div>

        <div className="joinbox">
          <label>Have a room code?</label>
          <div className="joinrow">
            <input className="inp code" value={code} maxLength={5} placeholder="CODE"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <button className="primary sm" disabled={busy} onClick={join}>{busy ? '…' : 'Join'}</button>
          </div>
        </div>

        <div className="hub-foot">
          <button className="mini" onClick={onQuality}>Graphics: {quality === 'high' ? 'High' : quality === 'medium' ? 'Medium' : 'Low'}</button>
          <button className="mini" onClick={onSound}>Sound: {sound ? 'On' : 'Off'}</button>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
