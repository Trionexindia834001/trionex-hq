import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ROLES } from './lib.js';
import { Icon } from './icons.jsx';
import logoUrl from './logo.png';

// Logo: src/logo.png
function Logo({ size = 'lg' }) {
  return <img src={logoUrl} alt="Trionex India" className={`logo-img ${size}`} />;
}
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
    <div className="login-page">
      <div className="login-brand">
        <Logo size="lg" />
        <h2>Trionex India</h2>
        <p>Agency Control Center</p>
        <ul>
          <li>Saare clients aur tasks ek jagah</li>
          <li>Har kaam par Founder approval</li>
          <li>Team ki daily performance ek nazar mein</li>
        </ul>
      </div>
      <div className="login-form-wrap">
        <form className="login" onSubmit={submit}>
          <h1>Welcome back</h1>
          <p className="muted">Apne account mein login karein</p>
          <label>Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label>Password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {err && <div className="error">{err}</div>}
          {msg && <div className="ok">{msg}</div>}
          <button className="btn primary block" disabled={busy}>{busy ? 'Wait...' : 'Login'}</button>
          <button type="button" className="link" onClick={reset}>Password bhool gaye?</button>
        </form>
      </div>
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
  const iconOf = { dashboard: 'dashboard', tasks: 'tasks', approvals: 'approvals', updates: 'updates', clients: 'clients', team: 'team' };
  const initials = (profile.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const current = nav.some(([k]) => k === page) ? page : nav[0][0];

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><Logo size="sm" /><span>Trionex India</span></div>
        <nav>
          {nav.map(([k, label]) => (
            <button key={k} className={current === k ? 'active' : ''} onClick={() => setPage(k)}>
              <Icon name={iconOf[k]} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="who">
          <div className="avatar">{initials}</div>
          <div className="who-text">
            <b>{profile.name}</b>
            <span>{ROLES[profile.role]}</span>
          </div>
          <button className="icon-btn" title="Logout" onClick={() => signOut(auth)}><Icon name="logout" /></button>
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
