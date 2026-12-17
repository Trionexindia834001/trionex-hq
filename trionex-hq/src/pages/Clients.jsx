import React, { useState } from 'react';
import { addDoc, collection, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { useClients } from '../hooks.js';

export default function Clients() {
  const clients = useClients();
  const [name, setName] = useState('');
  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await addDoc(collection(db, 'clients'), { name: name.trim(), active: true, createdAt: serverTimestamp() });
    setName('');
  };
  const toggle = (c) => updateDoc(doc(db, 'clients', c.id), { active: c.active === false });
  return (
    <div>
      <h1>Clients</h1>
      <p className="muted">Yahan sirf client ka naam rakhein (tasks ko link karne ke liye). Poora client record aapki Google Sheet mein hi rahega.</p>
      <form className="row" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Client ka naam" />
        <button className="btn primary">Add</button>
      </form>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Client</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td><b>{c.name}</b></td>
                <td>{c.active === false ? 'Inactive' : 'Active'}</td>
                <td><button className="btn small-btn" onClick={() => toggle(c)}>
                  {c.active === false ? 'Activate' : 'Deactivate'}</button></td>
              </tr>
            ))}
            {clients.length === 0 && <tr><td colSpan={3} className="muted">Abhi koi client nahi.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
