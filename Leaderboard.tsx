import { useEffect, useState } from 'react';
import { LbRow, getLeaderboard } from './online';

export default function Leaderboard({ onClose }: { onClose: () => void }) {
  const [game, setGame] = useState<'chess' | 'ludo'>('ludo');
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
    <div className="modal" onClick={onClose}>
      <div className="box sheet lb" onClick={(e) => e.stopPropagation()}>
        <p><b>🏆 Leaderboard</b></p>
        <div className="seg">
          <button className={game === 'ludo' ? 'on' : ''} onClick={() => setGame('ludo')}>🎲 Ludo</button>
          <button className={game === 'chess' ? 'on' : ''} onClick={() => setGame('chess')}>♞ Chess</button>
        </div>
        <div className="seg">
          <button className={period === 'week' ? 'on' : ''} onClick={() => setPeriod('week')}>This week</button>
          <button className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>All time</button>
        </div>
        <div className="lbl-list">
          {rows === null && !err && <div className="lb-empty">Loading…</div>}
          {err && <div className="lb-empty">Could not load. Try again.</div>}
          {rows && rows.length === 0 && <div className="lb-empty">No ranked games yet.<br />Play online with a friend to get on the board!</div>}
          {rows && rows.map((r, i) => (
            <div key={i} className={'lb-row' + (r.is_me ? ' me' : '')}>
              <span className="lb-pos">{medal(r.pos)}</span>
              <span className="lb-name">{r.name}{r.is_me ? ' (you)' : ''}</span>
              <span className="lb-w">{r.wins} <small>wins</small></span>
              <span className="lb-g">{r.games} <small>played</small></span>
            </div>))}
        </div>
        <p className="sub">Only online matches with friends are ranked.</p>
        <button className="primary sm" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
