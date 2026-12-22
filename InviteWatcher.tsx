import { useEffect, useRef, useState } from 'react';
import { InviteRow, getSession, inviteDismiss, invitesGet } from './online';
import { sfx } from './sound';

/** Shows friend invites on top of ANY screen (home, Ludo, Chess, Carrom). Polls every 4 s while the app is open. */
export default function InviteWatcher() {
  const [list, setList] = useState<InviteRow[]>([]);
  const seen = useRef(new Set<number>());
  const hidden = useRef(new Set<number>());
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (document.hidden || !getSession()) return;
      try {
        const r = (await invitesGet()).filter((i) => !hidden.current.has(i.id));
        if (!alive) return;
        if (r.some((i) => !seen.current.has(i.id))) { sfx.pop(); try { navigator.vibrate?.([80, 60, 80]); } catch { /* ignore */ } }
        r.forEach((i) => seen.current.add(i.id));
        setList(r);
      } catch { /* ignore */ }
    };
    tick();
    const iv = setInterval(tick, 4000);
    const vis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const drop = (id: number) => { hidden.current.add(id); inviteDismiss(id).catch(() => {}); setList((l) => l.filter((x) => x.id !== id)); };
  const join = (i: InviteRow) => { drop(i.id); window.dispatchEvent(new CustomEvent('ag-join', { detail: { game: i.game, code: i.room_code } })); };
  if (!list.length) return null;
  return (
    <div className="inv-top">
      {list.slice(0, 2).map((i) => (
        <div key={i.id} className="inv-card">
          <div className="inv-av">{(i.from_name || '?')[0].toUpperCase()}</div>
          <div className="inv-tx"><b>{i.from_name}</b><span>invited you to play {i.game === 'ludo' ? 'Ludo 🎲' : i.game === 'carrom' ? 'Carrom 🎯' : i.game === 'draw' ? 'Draw & Guess 🎨' : 'Chess ♞'}</span></div>
          <button className="inv-join" onClick={() => join(i)}>Join</button>
          <button className="inv-x" onClick={() => drop(i.id)}>✕</button>
        </div>))}
    </div>
  );
}
