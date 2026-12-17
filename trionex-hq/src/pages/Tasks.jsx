import React, { useState } from 'react';
import { useTasks, useUsers, useClients } from '../hooks.js';
import { DEPARTMENTS, STATUS, fmtDate, isOverdue } from '../lib.js';
import TaskModal from '../components/TaskModal.jsx';
import TaskForm from '../components/TaskForm.jsx';

export default function Tasks({ profile }) {
  const isFounder = profile.role === 'founder';
  const tasks = useTasks(profile);
  const users = useUsers(isFounder);
  const clients = useClients();
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [fStatus, setFStatus] = useState('');
  const [fClient, setFClient] = useState('');
  const [fEmp, setFEmp] = useState('');
  const [fDept, setFDept] = useState('');

  const rows = tasks.filter((t) => {
    if (fStatus === 'overdue') { if (!isOverdue(t)) return false; }
    else if (fStatus && t.status !== fStatus) return false;
    if (fClient && t.clientId !== fClient) return false;
    if (fEmp && t.assignedTo !== fEmp) return false;
    if (fDept && t.department !== fDept) return false;
    return true;
  });
  const current = open ? tasks.find((t) => t.id === open) : null;

  return (
    <div>
      <div className="row between">
        <h1>{isFounder ? 'All Tasks' : 'My Tasks'}</h1>
        {isFounder && <button className="btn primary" onClick={() => setCreating(true)}>+ Naya task</button>}
      </div>
      <div className="filters">
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="">Sab status</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="overdue">Overdue</option>
        </select>
        {isFounder && (
          <>
            <select value={fClient} onChange={(e) => setFClient(e.target.value)}>
              <option value="">Sab clients</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={fEmp} onChange={(e) => setFEmp(e.target.value)}>
              <option value="">Sab employees</option>
              {users.filter((u) => u.role !== 'founder').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select value={fDept} onChange={(e) => setFDept(e.target.value)}>
              <option value="">Sab departments</option>
              {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </>
        )}
      </div>
      <div className="card tablewrap">
        <table>
          <thead>
            <tr><th>Task</th><th>Client</th>{isFounder && <th>Employee</th>}<th>Dept</th><th>Due</th><th>Status</th></tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="click" onClick={() => setOpen(t.id)}>
                <td><b>{t.title}</b></td>
                <td>{t.clientName}</td>
                {isFounder && <td>{t.assignedName}</td>}
                <td>{DEPARTMENTS[t.department]}</td>
                <td className={isOverdue(t) ? 'red' : ''}>{fmtDate(t.dueDate)}</td>
                <td><span className={`tag s-${t.status}`}>{STATUS[t.status]}</span></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Koi task nahi mila.</td></tr>}
          </tbody>
        </table>
      </div>
      {current && <TaskModal task={current} profile={profile} onClose={() => setOpen(null)} />}
      {creating && <TaskForm clients={clients} users={users} onClose={() => setCreating(false)} />}
    </div>
  );
}
