import React, { useState } from 'react';
import { useTasks } from '../hooks.js';
import { DEPARTMENTS, fmtDate } from '../lib.js';
import TaskModal from '../components/TaskModal.jsx';

export default function Approvals({ profile }) {
  const tasks = useTasks(profile);
  const [open, setOpen] = useState(null);
  const pending = tasks.filter((t) => t.status === 'submitted');
  const current = open ? tasks.find((t) => t.id === open) : null;
  return (
    <div>
      <h1>Pending Approvals</h1>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Task</th><th>Client</th><th>Employee</th><th>Dept</th><th>Due</th></tr></thead>
          <tbody>
            {pending.map((t) => (
              <tr key={t.id} className="click" onClick={() => setOpen(t.id)}>
                <td><b>{t.title}</b></td><td>{t.clientName}</td><td>{t.assignedName}</td>
                <td>{DEPARTMENTS[t.department]}</td><td>{fmtDate(t.dueDate)}</td>
              </tr>
            ))}
            {pending.length === 0 && <tr><td colSpan={5} className="muted">Koi approval pending nahi hai.</td></tr>}
          </tbody>
        </table>
      </div>
      {current && <TaskModal task={current} profile={profile} onClose={() => setOpen(null)} />}
    </div>
  );
}
