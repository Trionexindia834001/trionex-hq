import React, { useEffect, useState } from 'react';
import {
  collection, doc, onSnapshot, query, where, serverTimestamp, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { DEPARTMENTS, STATUS, PRIORITY, fmtDate, fmtTs, isOverdue } from '../lib.js';

export default function TaskModal({ task, profile, onClose }) {
  const isFounder = profile.role === 'founder';
  const [updates, setUpdates] = useState([]);
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const base = collection(db, 'updates');
    const q = isFounder
      ? query(base, where('taskId', '==', task.id))
      : query(base, where('taskId', '==', task.id), where('byUid', '==', profile.id));
    return onSnapshot(q, (s) => {
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setUpdates(rows);
    }, () => setUpdates([]));
  }, [task.id, isFounder, profile.id]);

  const start = async () => {
    setBusy(true); setErr('');
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'tasks', task.id), { status: 'in_progress', updatedAt: serverTimestamp() });
      await b.commit();
    } catch (e) { setErr('Save nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const submit = async () => {
    if (!text.trim()) { setErr('Kya kaam kiya, wo likhna zaroori hai.'); return; }
    setBusy(true); setErr('');
    try {
      const b = writeBatch(db);
      const ref = doc(collection(db, 'updates'));
      b.set(ref, {
        taskId: task.id, taskTitle: task.title, clientName: task.clientName || '',
        department: task.department || 'other', byUid: profile.id, byName: profile.name,
        text: text.trim(), link: link.trim(), decision: 'pending', note: '',
        createdAt: serverTimestamp(),
      });
      b.update(doc(db, 'tasks', task.id), { status: 'submitted', updatedAt: serverTimestamp() });
      await b.commit();
      setText(''); setLink('');
    } catch (e) { setErr('Submit nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const decide = async (upd, approve) => {
    if (!approve && !note.trim()) { setErr('Reject karne par reason likhna zaroori hai.'); return; }
    setBusy(true); setErr('');
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'updates', upd.id), {
        decision: approve ? 'approved' : 'rejected', note: note.trim(), decidedAt: serverTimestamp(),
      });
      const patch = approve
        ? { status: 'completed', completedAt: serverTimestamp(), rejectNote: '', updatedAt: serverTimestamp() }
        : { status: 'in_progress', rejectNote: note.trim(), updatedAt: serverTimestamp() };
      b.update(doc(db, 'tasks', task.id), patch);
      await b.commit();
      setNote('');
    } catch (e) { setErr('Save nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const pending = updates.find((u) => u.decision === 'pending');
  const canWork = !isFounder && task.status !== 'completed' && task.status !== 'submitted';

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h2>{task.title}</h2>
          <button className="btn small-btn" onClick={onClose}>Close</button>
        </div>
        <div className="meta">
          <span className={`tag s-${task.status}`}>{STATUS[task.status]}</span>
          {isOverdue(task) && <span className="tag overdue">Overdue</span>}
          <span>Client: <b>{task.clientName || '-'}</b></span>
          <span>{DEPARTMENTS[task.department]}</span>
          <span>Assigned: <b>{task.assignedName}</b></span>
          <span>Due: <b>{fmtDate(task.dueDate)}</b></span>
          <span>Priority: {PRIORITY[task.priority]}</span>
        </div>
        {task.description && <p className="desc">{task.description}</p>}
        {task.rejectNote && task.status === 'in_progress' && (
          <div className="error">Founder ka rework note: {task.rejectNote}</div>
        )}
        {err && <div className="error">{err}</div>}

        {!isFounder && task.status === 'assigned' && (
          <button className="btn" disabled={busy} onClick={start}>Kaam shuru karein</button>
        )}

        {canWork && (
          <div className="box">
            <h3>Kaam submit karein</h3>
            <label>Aaj kya kaam kiya? (written update)</label>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Jaise: Meta campaign review kiya, audience optimize kiya..." />
            <label>Proof ka link (Google Drive / screenshot link, optional)</label>
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." />
            <button className="btn primary" disabled={busy} onClick={submit}>Review ke liye submit karein</button>
          </div>
        )}
        {!isFounder && task.status === 'submitted' && (
          <div className="ok">Aapka kaam Founder ke review ke liye submit ho gaya hai.</div>
        )}

        {isFounder && pending && task.status === 'submitted' && (
          <div className="box">
            <h3>Review</h3>
            <label>Note (reject karne par zaroori)</label>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row">
              <button className="btn primary" disabled={busy} onClick={() => decide(pending, true)}>Approve</button>
              <button className="btn danger" disabled={busy} onClick={() => decide(pending, false)}>Reject / Rework</button>
            </div>
          </div>
        )}

        <h3>History</h3>
        {updates.length === 0 && <p className="muted">Abhi koi update submit nahi hua.</p>}
        {updates.map((u) => (
          <div key={u.id} className="upd">
            <div className="row between">
              <b>{u.byName}</b>
              <span className="muted small">{fmtTs(u.createdAt)}</span>
            </div>
            <p>{u.text}</p>
            {u.link && <p><a href={u.link} target="_blank" rel="noreferrer">Proof link</a></p>}
            <span className={`tag d-${u.decision}`}>{u.decision}</span>
            {u.note && <span className="muted small"> &nbsp;Note: {u.note}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
