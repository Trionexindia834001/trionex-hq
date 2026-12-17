import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { DEPARTMENTS, PRIORITY, todayStr } from '../lib.js';

export default function TaskForm({ clients, users, onClose }) {
  const staff = users.filter((u) => u.role !== 'founder' && u.active);
  const [f, setF] = useState({
    title: '', description: '', clientId: '', department: 'ecommerce',
    assignedTo: '', dueDate: todayStr(), priority: 'normal',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    if (!f.assignedTo) { setErr('Employee chunein.'); return; }
    if (!f.clientId) { setErr('Client chunein (pehle Clients mein naam add karein).'); return; }
    setBusy(true); setErr('');
    const c = clients.find((x) => x.id === f.clientId);
    const u = users.find((x) => x.id === f.assignedTo);
    try {
      await addDoc(collection(db, 'tasks'), {
        title: f.title.trim(), description: f.description.trim(),
        clientId: f.clientId, clientName: c?.name || '',
        department: f.department, assignedTo: f.assignedTo, assignedName: u?.name || '',
        dueDate: f.dueDate, priority: f.priority, status: 'assigned', rejectNote: '',
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      onClose();
    } catch (ex) { setErr('Task save nahi hua.'); setBusy(false); }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>Naya task</h2>
        <label>Task ka naam</label>
        <input value={f.title} onChange={set('title')} required />
        <label>Detail</label>
        <textarea rows={3} value={f.description} onChange={set('description')} />
        <div className="grid2">
          <div><label>Client</label>
            <select value={f.clientId} onChange={set('clientId')} required>
              <option value="">Chunein...</option>
              {clients.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
          <div><label>Department</label>
            <select value={f.department} onChange={set('department')}>
              {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div><label>Kisko assign karein</label>
            <select value={f.assignedTo} onChange={set('assignedTo')} required>
              <option value="">Chunein...</option>
              {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select></div>
          <div><label>Due date</label>
            <input type="date" value={f.dueDate} onChange={set('dueDate')} required /></div>
          <div><label>Priority</label>
            <select value={f.priority} onChange={set('priority')}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy}>Task assign karein</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
