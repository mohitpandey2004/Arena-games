import { useCallback, useEffect, useState } from 'react';
import { Acct, FriendRow, friendAdd, friendCode, friendRespond, friendsList } from './online';

export default function Friends({ acct, onLogin, onChanged }: { acct: Acct | null; onLogin: () => void; onChanged: () => void }) {
  const [code, setCode] = useState('');
  const [add, setAdd] = useState('');
  const [rows, setRows] = useState<FriendRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !!acct?.name;

  const load = useCallback(() => { friendsList().then((r) => { setRows(r); onChanged(); }).catch(() => setRows([])); }, [onChanged]);
  useEffect(() => {
    if (!ok) return;
    friendCode().then(setCode).catch(() => {});
    load();
    const iv = setInterval(load, 8000);
    return () => clearInterval(iv);
  }, [ok, load]);

  if (!ok) return (
    <div className="panel-box">
      <h3>👥 Friends</h3>
      <p className="sub">Login with your Fire Arena account to add friends and invite them to a game with one tap.</p>
      <button className="primary sm" onClick={onLogin}>Login</button>
    </div>
  );

  const doAdd = async () => {
    setBusy(true); setMsg('');
    try { setMsg(await friendAdd(add)); setAdd(''); load(); } catch (e: any) { setMsg(e.message || 'Could not add'); }
    setBusy(false);
  };
  const respond = async (id: string, yes: boolean) => { try { await friendRespond(id, yes); } catch { /* ignore */ } load(); };
  const copy = async () => { try { await navigator.clipboard.writeText(code); setMsg('Code copied!'); } catch { /* ignore */ } };

  const incoming = (rows || []).filter((r) => r.kind === 'incoming');
  const friends = (rows || []).filter((r) => r.kind === 'friend');
  const outgoing = (rows || []).filter((r) => r.kind === 'outgoing');
  return (
    <div className="panel-box">
      <h3>👥 Friends</h3>
      <div className="mycode" onClick={copy}><small>Your friend code</small><b>{code || '······'}</b><em>tap to copy</em></div>
      <div className="joinrow">
        <input className="inp code" value={add} maxLength={6} placeholder="FRIEND CODE" onChange={(e) => setAdd(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <button className="primary sm" disabled={busy || add.length < 4} onClick={doAdd}>Add</button>
      </div>
      {msg && <div className="sub">{msg}</div>}
      {incoming.length > 0 && (<>
        <div className="lbl">Requests</div>
        {incoming.map((r) => (
          <div key={r.id} className="frow"><span>{r.name}</span>
            <button className="mini" onClick={() => respond(r.id, true)}>✓ Accept</button>
            <button className="mini" onClick={() => respond(r.id, false)}>✕</button></div>))}
      </>)}
      <div className="lbl">My friends {friends.length > 0 ? friends.length : ''}</div>
      {rows === null && <div className="lb-empty">Loading…</div>}
      {rows && friends.length === 0 && <div className="lb-empty">No friends yet.<br />Share your code, or add a friend's code above.</div>}
      {friends.map((r) => (
        <div key={r.id} className="frow"><span>{r.name}</span><button className="mini" onClick={() => { if (confirm('Remove ' + r.name + '?')) respond(r.id, false); }}>Remove</button></div>))}
      {outgoing.length > 0 && <div className="sub small">Waiting for: {outgoing.map((r) => r.name).join(', ')}</div>}
    </div>
  );
}
