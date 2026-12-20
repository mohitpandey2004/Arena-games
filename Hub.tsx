import { useEffect, useState } from 'react';
import HubScene from './HubScene';
import { GAMES, GameDef } from './games';
import { FIRE_ARENA_URL } from './config';
import { Acct, InviteRow, getMyStats, acctMe, fetchRoom, friendsList, inviteDismiss, invitesGet, saveName } from './online';
import { LOGO } from './logo';
import Leaderboard from './Leaderboard';
import Profile from './Profile';
import Friends from './Friends';

interface Props {
  quality: 'high' | 'medium' | 'low';
  sound: boolean;
  onQuality: () => void;
  onSound: () => void;
  onOpen: (g: GameDef['id']) => void;
  onJoinCode: (game: GameDef['id'], code: string) => void;
  onWatch: (game: GameDef['id'], code: string) => void;
}

export default function Hub({ quality, sound, onQuality, onSound, onOpen, onJoinCode, onWatch }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'games' | 'board' | 'friends' | 'me'>('games');
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [reqs, setReqs] = useState(0);
  const [acct, setAcct] = useState<Acct | null>(null);
  useEffect(() => { acctMe().then((a) => { if (a) { setAcct(a); if (a.name) saveName(a.name); } }); }, []);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (acct?.name) getMyStats(); }, [acct?.name]);
  useEffect(() => {
    if (!acct?.name) { setInvites([]); setReqs(0); return; }
    let alive = true;
    const tick = () => {
      invitesGet().then((r) => alive && setInvites(r)).catch(() => {});
      friendsList().then((r) => alive && setReqs(r.filter((x) => x.kind === 'incoming').length)).catch(() => {});
    };
    tick(); const iv = setInterval(tick, 10000);
    return () => { alive = false; clearInterval(iv); };
  }, [acct?.name]);
  const takeInvite = async (i: InviteRow) => { inviteDismiss(i.id).catch(() => {}); setInvites((l) => l.filter((x) => x.id !== i.id)); onJoinCode(i.game, i.room_code); };
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const join = async (watch = false) => {
    const c = code.trim().toUpperCase();
    if (c.length < 4) { flash('Enter the room code'); return; }
    setBusy(true);
    try {
      const r = await fetchRoom(c);
      if (!r) flash('Room not found');
      else if (watch) { if (r.status === 'finished') flash('That game has ended'); else onWatch(((r as any).game === 'ludo' ? 'ludo' : 'chess'), c); }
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

        {tab === 'board' && <Leaderboard loggedIn={!!acct?.name} onLogin={() => setTab('me')} />}
        {tab === 'friends' && <Friends acct={acct} onLogin={() => setTab('me')} onChanged={() => {}} />}
        {tab === 'me' && <Profile acct={acct} onAcct={(a) => { setAcct(a); if (a?.name) setTab('games'); }} />}

        {tab === 'games' && <>
        {invites.length > 0 && (
          <div className="invites">
            {invites.map((i) => (
              <div key={i.id} className="invite">
                <span>🎮 <b>{i.from_name}</b> invited you to {i.game === 'ludo' ? 'Ludo' : 'Chess'}</span>
                <button className="mini hot" onClick={() => takeInvite(i)}>Join</button>
                <button className="mini" onClick={() => { inviteDismiss(i.id).catch(() => {}); setInvites((l) => l.filter((x) => x.id !== i.id)); }}>✕</button>
              </div>))}
          </div>)}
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
            <button className="primary sm" disabled={busy} onClick={() => join(false)}>{busy ? '…' : 'Join'}</button>
            <button className="ghost watch" disabled={busy} onClick={() => join(true)}>👁 Watch</button>
          </div>
        </div>

        <div className="hub-foot">
          <button className="mini" onClick={onQuality}>Graphics: {quality === 'high' ? 'High' : quality === 'medium' ? 'Medium' : 'Low'}</button>
          <button className="mini" onClick={onSound}>Sound: {sound ? 'On' : 'Off'}</button>
        </div>
        </>}
      </div>
      <nav className="dock">
        <button className={tab === 'games' ? 'on' : ''} onClick={() => setTab('games')}><span>🎮</span>Games</button>
        <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}><span>🏆</span>Leaderboard</button>
        <button className={tab === 'friends' ? 'on' : ''} onClick={() => setTab('friends')}><span>👥{(reqs + invites.length) > 0 && <b className="dot">{reqs + invites.length}</b>}</span>Friends</button>
        <button className={tab === 'me' ? 'on' : ''} onClick={() => setTab('me')}><span>👤</span>{acct?.name ? acct.name : 'Profile'}</button>
      </nav>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
