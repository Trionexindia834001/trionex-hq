import React, { useState } from 'react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, firebaseConfig } from '../firebase.js';
import { useUsers } from '../hooks.js';
import { ROLES } from '../lib.js';

export default function Team({ profile }) {
  const users = useUsers(true);
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'sales' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const add = async (e) => {
    e.preventDefault();
    setErr(''); setOk('');
    if (f.password.length < 6) { setErr('Password kam se kam 6 akshar ka hona chahiye.'); return; }
    setBusy(true);
    // Doosri app instance se account banate hain, taaki Founder logout na ho.
    const second = initializeApp(firebaseConfig, 'secondary-' + Date.now());
    try {
      const a2 = getAuth(second);
      const cred = await createUserWithEmailAndPassword(a2, f.email.trim().toLowerCase(), f.password);
      await signOut(a2);
      await setDoc(doc(db, 'users', cred.user.uid), {
        name: f.name.trim(), email: f.email.trim().toLowerCase(), role: f.role,
        active: true, createdAt: serverTimestamp(),
      });
      setOk(`${f.name} ka account ban gaya. Unhe email aur password de dein.`);
      setF({ name: '', email: '', password: '', role: 'sales' });
    } catch (ex) {
      setErr(ex.code === 'auth/email-already-in-use' ? 'Ye email pehle se use mein hai.' : 'Account nahi bana. Email check karein.');
    }
    await deleteApp(second);
    setBusy(false);
  };

  const toggle = (u) => updateDoc(doc(db, 'users', u.id), { active: !u.active });

  return (
    <div>
      <h1>Team</h1>
      <form className="card" onSubmit={add}>
        <h3>Naya employee add karein</h3>
        <div className="grid2">
          <div><label>Naam</label><input value={f.name} onChange={set('name')} required /></div>
          <div><label>Role</label>
            <select value={f.role} onChange={set('role')}>
              {Object.entries(ROLES).filter(([k]) => k !== 'founder').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div><label>Email</label><input type="email" value={f.email} onChange={set('email')} required /></div>
          <div><label>Password</label><input value={f.password} onChange={set('password')} required /></div>
        </div>
        {err && <div className="error">{err}</div>}
        {ok && <div className="ok">{ok}</div>}
        <button className="btn primary" disabled={busy}>Account banayein</button>
      </form>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Naam</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b></td><td>{u.email}</td><td>{ROLES[u.role]}</td>
                <td>{u.active ? 'Active' : 'Band'}</td>
                <td>{u.id !== profile.id && (
                  <button className="btn small-btn" onClick={() => toggle(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
