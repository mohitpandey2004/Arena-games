import { useEffect, useState } from 'react';
import { levelTitle } from './themes';
import { Acct, MyStats, acctLogout, acctSetName, faLogin, getMyStats, saveName } from './online';

const REWARDS: [number, string][] = [
  [3, '💠 Neon theme'], [5, '🪵 Wooden theme + 🟡 Golden dice'], [7, '✨ Golden name on the leaderboard'],
  [10, '👑 Royal theme + ✨ sparkle trail'], [15, '💎 Crystal pawns + Elite frame'], [20, '🔥 Fire dice'], [30, '👑 Legend crown + rainbow name'],
];
const BADGES: Record<string, [string, string, string]> = {
  first_win: ['🥇', 'First Win', 'Win your first online match'],
  wins_10: ['🏅', '10 Wins', 'Win 10 online matches'],
  wins_50: ['🏆', '50 Wins', 'Win 50 online matches'],
  games_25: ['🎯', 'Regular', 'Play 25 online matches'],
  ludo_king: ['👑', 'Ludo King', 'Win 10 Ludo matches'],
  chess_master: ['♞', 'Chess Master', 'Win 10 Chess matches'],
  hat_trick: ['🎩', 'Hat-trick', 'Win 3 matches in a row'],
  streak_3: ['🔥', '3-Day Streak', 'Play 3 days in a row'],
  streak_7: ['⚡', '7-Day Streak', 'Play 7 days in a row'],
  level_10: ['🛡️', 'Level 10', 'Reach Level 10 (unlocks Royal theme)'],
  level_20: ['🌟', 'Level 20', 'Reach Level 20'],
};

interface Props { acct: Acct | null; onAcct: (a: Acct | null) => void }

export default function Profile({ acct, onAcct }: Props) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [nm, setNm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [stats, setStats] = useState<MyStats | null>(null);
  useEffect(() => { if (acct?.name) getMyStats().then(setStats); }, [acct?.name]);

  const login = async () => {
    setErr(''); setBusy(true);
    try { const a = await faLogin(email, pw); setPw(''); if (a.name) saveName(a.name); onAcct(a); }
    catch (e: any) { setErr(e.message || 'Login failed'); }
    setBusy(false);
  };
  const setName = async () => {
    setErr(''); setBusy(true);
    try { const n = await acctSetName(nm); saveName(n); onAcct({ name: n }); }
    catch (e: any) { setErr(e.message || 'Could not save'); }
    setBusy(false);
  };
  const logout = async () => { await acctLogout(); onAcct(null); };

  if (!acct) return (
    <div className="panel-box">
      <h3>👤 Login with Fire Arena</h3>
      <p className="sub">Use your Fire Arena email and password. Your wins and rank are saved to your account, on any phone.</p>
      <input className="inp" type="email" autoComplete="email" placeholder="Fire Arena email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="inp" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <button className="primary sm" disabled={busy || !email || !pw} onClick={login}>{busy ? 'Checking…' : 'Login'}</button>
      <p className="sub small">Your password is only checked by Fire Arena and is never saved here. You can play without login — login is only for the leaderboard.</p>
    </div>
  );
  if (!acct.name) return (
    <div className="panel-box">
      <h3>Choose your player name</h3>
      <p className="sub">This name shows on the leaderboard (3–16 characters).</p>
      <input className="inp" maxLength={16} placeholder="Player name" value={nm} onChange={(e) => setNm(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <button className="primary sm" disabled={busy || nm.trim().length < 3} onClick={setName}>{busy ? '…' : 'Save name'}</button>
    </div>
  );
  return (
    <div className="panel-box">
      <h3>👤 {acct.name}</h3>
      <p className="sub">Logged in with Fire Arena. Your online wins count towards the leaderboard.</p>
      {stats && (<>
        <div className="lvlcard">
          <div className="lvltop"><b>Level {stats.level}</b><span>{levelTitle(stats.level)}</span></div>
          <div className="xpbar"><i style={{ width: Math.min(100, Math.round(((stats.xp - stats.level_start) / Math.max(1, stats.level_next - stats.level_start)) * 100)) + '%' }} /></div>
          <small>{stats.xp - stats.level_start} / {stats.level_next - stats.level_start} XP to Level {stats.level + 1}</small>
          <small className="xphelp">+10 XP per online match · +20 for a win · +20 first match of the day</small>
        </div>
        <div className="lbl">Level rewards</div>
        <div className="rewards">
          {REWARDS.map(([lv, txt]) => (
            <div key={lv} className={'reward' + (stats.level >= lv ? ' got' : '')}><b>Lv {lv}</b><span>{txt}</span><em>{stats.level >= lv ? '✓' : '🔒'}</em></div>))}
        </div>
        <div className="statgrid">
          <div><b>{stats.streak}🔥</b><small>day streak</small></div>
          <div><b>{stats.wins}</b><small>wins</small></div>
          <div><b>{stats.games}</b><small>played</small></div>
          <div><b>{stats.win_streak}</b><small>best win run</small></div>
        </div>
        <div className="lbl">Badges {stats.badges.length}/{Object.keys(BADGES).length}</div>
        <div className="pbadges">
          {Object.entries(BADGES).map(([k, [ic, nm, ds]]) => (
            <div key={k} className={'pbadge' + (stats.badges.includes(k) ? ' got' : '')} title={ds}>
              <span>{ic}</span><small>{nm}</small><i>{ds}</i>
            </div>))}
        </div>
      </>)}
      <div className="seg"><button onClick={() => onAcct({ name: null })}>✏️ Change name</button><button onClick={logout}>Logout</button></div>
    </div>
  );
}
