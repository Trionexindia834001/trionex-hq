import React, { useState } from 'react';
import { useUpdates, useUsers } from '../hooks.js';
import { DEPARTMENTS, dayOf, fmtTs, todayStr } from '../lib.js';

export default function Updates({ profile }) {
  const isFounder = profile.role === 'founder';
  const rows = useUpdates(profile);
  const users = useUsers(isFounder);
  const [day, setDay] = useState(todayStr());
  const [emp, setEmp] = useState('');
  const [all, setAll] = useState(false);

  const shown = rows.filter((u) => (all || dayOf(u.createdAt) === day) && (!emp || u.byUid === emp));

  // Daily summary: employee-wise count
  const summary = {};
  shown.forEach((u) => { summary[u.byName] = (summary[u.byName] || 0) + 1; });

  return (
    <div>
      <h1>{isFounder ? 'Work Updates' : 'My Updates'}</h1>
      <div className="filters">
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} disabled={all} />
        <label className="inline"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Sab dikhao</label>
        {isFounder && (
          <select value={emp} onChange={(e) => setEmp(e.target.value)}>
            <option value="">Sab employees</option>
            {users.filter((u) => u.role !== 'founder').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>
      {isFounder && (
        <div className="card">
          <b>Daily summary:</b>{' '}
          {Object.keys(summary).length === 0 ? <span className="muted">Is din koi update nahi.</span>
            : Object.entries(summary).map(([n, c]) => <span key={n} className="chip">{n}: {c} update</span>)}
        </div>
      )}
      {shown.map((u) => (
        <div key={u.id} className="card upd">
          <div className="row between">
            <b>{u.byName} &middot; {u.clientName || '-'} &middot; {DEPARTMENTS[u.department]}</b>
            <span className="muted small">{fmtTs(u.createdAt)}</span>
          </div>
          <div className="muted small">Task: {u.taskTitle}</div>
          <p>{u.text}</p>
          {u.link && <p><a href={u.link} target="_blank" rel="noreferrer">Proof link</a></p>}
          <span className={`tag d-${u.decision}`}>{u.decision}</span>
          {u.note && <span className="muted small"> &nbsp;Note: {u.note}</span>}
        </div>
      ))}
      {shown.length === 0 && <p className="muted">Koi update nahi mila.</p>}
    </div>
  );
}
