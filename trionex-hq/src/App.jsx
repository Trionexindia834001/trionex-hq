import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ROLES } from './lib.js';
import { Icon } from './icons.jsx';

// Trionex India logo (file ke andar hi jodha hua hai)
const logoUrl = 'data:image/png;base64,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';
function Logo({ size = 'lg' }) {
  const small = size === 'sm';
  const style = small
    ? { height: 34, width: 'auto', objectFit: 'contain', flexShrink: 0, display: 'block' }
    : { height: 96, width: 'auto', objectFit: 'contain', alignSelf: 'flex-start', display: 'block' };
  return <img src={logoUrl} alt="Trionex India" style={style} />;
}
import Dashboard from './pages/Dashboard.jsx';
import Tasks from './pages/Tasks.jsx';
import Approvals from './pages/Approvals.jsx';
import Updates from './pages/Updates.jsx';
import Clients from './pages/Clients.jsx';
import Team from './pages/Team.jsx';
import Leads from './pages/Leads.jsx';

const PhoneIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
  </svg>
);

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
    ? [['dashboard', 'Dashboard'], ['leads', 'Sales / Leads'], ['tasks', 'All Tasks'], ['approvals', 'Approvals'],
       ['updates', 'Work Updates'], ['clients', 'Clients'], ['team', 'Team']]
    : profile.role === 'sales'
      ? [['leads', 'My Leads'], ['tasks', 'My Tasks'], ['updates', 'My Updates']]
      : [['tasks', 'My Tasks'], ['updates', 'My Updates']];
  const iconOf = { dashboard: 'dashboard', tasks: 'tasks', approvals: 'approvals', updates: 'updates', clients: 'clients', team: 'team' };
  const initials = (profile.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const current = nav.some(([k]) => k === page) ? page : nav[0][0];

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand" style={{ display: 'flex', alignItems: 'center', gap: 10, whiteSpace: 'nowrap' }}><Logo size="sm" /><span>Trionex India</span></div>
        <nav>
          {nav.map(([k, label]) => (
            <button key={k} className={current === k ? 'active' : ''} onClick={() => setPage(k)}>
              {k === 'leads' ? <PhoneIcon /> : <Icon name={iconOf[k]} />}<span>{label}</span>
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
        {current === 'leads' && <Leads profile={profile} />}
        {current === 'tasks' && <Tasks profile={profile} />}
        {current === 'approvals' && <Approvals profile={profile} />}
        {current === 'updates' && <Updates profile={profile} />}
        {current === 'clients' && <Clients />}
        {current === 'team' && <Team profile={profile} />}
      </main>
    </div>
  );
}
