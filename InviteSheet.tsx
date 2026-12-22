import { useEffect, useState } from 'react';
import { FriendRow, friendsList, getSession, inviteSend } from './online';

export default function InviteSheet({ game, code, onClose }: { game: 'chess' | 'ludo' | 'carrom' | 'draw'; code: string; onClose: () => void }) {
  const [rows, setRows] = useState<FriendRow[] | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const loggedIn = !!getSession();
  useEffect(() => { if (loggedIn) friendsList().then((r) => setRows(r.filter((x) => x.kind === 'friend'))).catch(() => setRows([])); }, [loggedIn]);
  const send = async (id: string) => {
    setErr('');
    try { await inviteSend(id, game, code); setSent((s) => [...s, id]); } catch (e: any) { setErr(e.message || 'Could not invite'); }
  };
  return (
    <div className="modal" style={{ zIndex: 60 }} onClick={onClose}>
      <div className="box sheet" onClick={(e) => e.stopPropagation()}>
        <p><b>Invite a friend</b></p>
        {!loggedIn && <p className="sub">Login from the home page (Profile) to invite friends.</p>}
        {loggedIn && rows === null && <p className="sub">Loading…</p>}
        {loggedIn && rows && rows.length === 0 && <p className="sub">No friends yet. Add friends from the Friends tab on the home page.</p>}
        {rows && rows.map((r) => (
          <div key={r.id} className="frow"><span>{r.name}</span>
            <button className="mini" disabled={sent.includes(r.id)} onClick={() => send(r.id)}>{sent.includes(r.id) ? 'Sent ✓' : 'Invite'}</button></div>))}
        {err && <div className="err">{err}</div>}
        <button className="primary sm" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
