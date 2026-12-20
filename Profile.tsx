import { useState } from 'react';
import { Acct, acctLogout, acctSetName, faLogin, saveName } from './online';

interface Props { acct: Acct | null; onAcct: (a: Acct | null) => void }

export default function Profile({ acct, onAcct }: Props) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [nm, setNm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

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
      <div className="seg"><button onClick={() => onAcct({ name: null })}>✏️ Change name</button><button onClick={logout}>Logout</button></div>
    </div>
  );
}
