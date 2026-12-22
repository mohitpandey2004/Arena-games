import { useEffect, useState } from 'react';
import { LbRow, getLeaderboard } from './online';

export default function Leaderboard({ loggedIn, onLogin }: { loggedIn: boolean; onLogin: () => void }) {
  const [game, setGame] = useState<'chess' | 'ludo' | 'draw'>('ludo');
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [rows, setRows] = useState<LbRow[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let alive = true; setRows(null); setErr(false);
    getLeaderboard(game, period).then((r) => alive && setRows(r)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [game, period]);

  const medal = (p: number) => (p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : String(p));
  return (
    <div className="panel-box lb">
      <h3>🏆 Leaderboard</h3>
      <div className="seg">
        <button className={game === 'ludo' ? 'on' : ''} onClick={() => setGame('ludo')}>🎲 Ludo</button>
        <button className={game === 'chess' ? 'on' : ''} onClick={() => setGame('chess')}>♞ Chess</button>
        <button className={game === 'draw' ? 'on' : ''} onClick={() => setGame('draw')}>🎨 Draw</button>
      </div>
      <div className="seg">
        <button className={period === 'week' ? 'on' : ''} onClick={() => setPeriod('week')}>This week</button>
        <button className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>All time</button>
      </div>
      <div className="lbl-list">
        {rows === null && !err && <div className="lb-empty">Loading…</div>}
        {err && <div className="lb-empty">Could not load. Try again.</div>}
        {rows && rows.length === 0 && <div className="lb-empty">No ranked games yet.<br />Be the first — play online with a friend!</div>}
        {rows && rows.map((r, i) => (
          <div key={i} className={'lb-row' + (r.is_me ? ' me' : '') + (r.level >= 30 ? ' lv30' : r.level >= 15 ? ' lv15' : r.level >= 7 ? ' lv7' : '')}>
            <span className="lb-pos">{medal(r.pos)}</span>
            <span className="lb-name">{r.level >= 30 ? '👑 ' : ''}{r.name}{r.is_me ? ' (you)' : ''} <em className="lv">Lv {r.level}</em></span>
            <span className="lb-w">{r.wins} <small>{game === 'draw' ? 'pts' : 'wins'}</small></span>
            <span className="lb-g">{r.games} <small>played</small></span>
          </div>))}
      </div>
      {!loggedIn && <button className="primary sm" onClick={onLogin}>Login to get on the board</button>}
      <p className="sub">Only online matches with friends are ranked.</p>
    </div>
  );
}
