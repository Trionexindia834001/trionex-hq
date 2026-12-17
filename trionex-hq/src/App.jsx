import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ROLES } from './lib.js';
import Dashboard from './pages/Dashboard.jsx';
import Tasks from './pages/Tasks.jsx';
import Approvals from './pages/Approvals.jsx';
import Updates from './pages/Updates.jsx';
import Clients from './pages/Clients.jsx';
import Team from './pages/Team.jsx';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setMsg(''); setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (ex) {
      setErr('Email ya password galat hai.');
    }
    setBusy(false);
  };

  const reset = async () => {
    setErr(''); setMsg('');
    if (!email.trim()) { setErr('Pehle upar email likhein.'); return; }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setMsg('Password reset ka link email par bhej diya gaya hai.');
    } catch (ex) {
      setErr('Reset email nahi ja saki. Email check karein.');
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <h1>Trionex HQ</h1>
        <p className="muted">Agency Control Center</p>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {err && <div className="error">{err}</div>}
        {msg && <div className="ok">{msg}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Wait...' : 'Login'}</button>
        <button type="button" className="link" onClick={reset}>Password bhool gaye?</button>
      </form>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = loading, null = logged out
  const [profile, setProfile] = useState(null);
  const [profileErr, setProfileErr] = useState('');
  const [page, setPage] = useState('dashboard');

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    setProfile(null); setProfileErr('');
    setUser(u);
    if (!u) return;
    try {
      const ref = doc(db, 'users', u.uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        setProfile({ id: u.uid, ...snap.data() });
      } else {
        // Pehli baar login: sirf Founder ka email (rules mein set) profile bana sakta hai.
        const data = {
          name: 'Founder', email: u.email, role: 'founder', active: true, createdAt: serverTimestamp(),
        };
        await setDoc(ref, data);
        setProfile({ id: u.uid, ...data });
      }
    } catch (ex) {
      setProfileErr('Aapka profile nahi mila. Founder se bolein ki wo aapko Team mein add karein.');
    }
  }), []);

  if (user === undefined) return <div className="center">Loading...</div>;
  if (!user) return <Login />;
  if (profileErr) {
    return (
      <div className="center">
        <div className="card"><p>{profileErr}</p>
          <button className="btn" onClick={() => signOut(auth)}>Logout</button></div>
      </div>
    );
  }
  if (!profile) return <div className="center">Loading...</div>;
  if (!profile.active) {
    return (
      <div className="center">
        <div className="card"><p>Aapka account band kar diya gaya hai.</p>
          <button className="btn" onClick={() => signOut(auth)}>Logout</button></div>
      </div>
    );
  }

  const isFounder = profile.role === 'founder';
  const nav = isFounder
    ? [['dashboard', 'Dashboard'], ['tasks', 'All Tasks'], ['approvals', 'Approvals'],
       ['updates', 'Work Updates'], ['clients', 'Clients'], ['team', 'Team']]
    : [['tasks', 'My Tasks'], ['updates', 'My Updates']];
  const current = nav.some(([k]) => k === page) ? page : nav[0][0];

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand">Trionex HQ</div>
        <nav>
          {nav.map(([k, label]) => (
            <button key={k} className={current === k ? 'active' : ''} onClick={() => setPage(k)}>{label}</button>
          ))}
        </nav>
        <div className="who">
          <div><b>{profile.name}</b></div>
          <div className="muted small">{ROLES[profile.role]}</div>
          <button className="btn small-btn" onClick={() => signOut(auth)}>Logout</button>
        </div>
      </aside>
      <main className="main">
        {current === 'dashboard' && <Dashboard go={setPage} />}
        {current === 'tasks' && <Tasks profile={profile} />}
        {current === 'approvals' && <Approvals profile={profile} />}
        {current === 'updates' && <Updates profile={profile} />}
        {current === 'clients' && <Clients />}
        {current === 'team' && <Team profile={profile} />}
      </main>
    </div>
  );
}
