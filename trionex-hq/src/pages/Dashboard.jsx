import React from 'react';
import { useTasks, useUsers, useClients } from '../hooks.js';
import { auth } from '../firebase.js';
import { dayOf, isOverdue, todayStr } from '../lib.js';
import { Icon } from '../icons.jsx';

export default function Dashboard({ go }) {
  const profile = { id: auth.currentUser.uid, role: 'founder' };
  const tasks = useTasks(profile);
  const users = useUsers(true);
  const clients = useClients();

  const pendingTasks = tasks.filter((t) => t.status === 'assigned' || t.status === 'in_progress');
  const approvals = tasks.filter((t) => t.status === 'submitted');
  const overdue = tasks.filter(isOverdue);
  const doneToday = tasks.filter((t) => t.status === 'completed' && dayOf(t.completedAt) === todayStr());
  const activeClients = clients.filter((c) => c.active !== false).length;

  const staff = users.filter((u) => u.role !== 'founder' && u.active);
  const perf = staff.map((u) => {
    const mine = tasks.filter((t) => t.assignedTo === u.id);
    return {
      id: u.id, name: u.name,
      total: mine.length,
      done: mine.filter((t) => t.status === 'completed').length,
      pending: mine.filter((t) => t.status !== 'completed').length,
      overdue: mine.filter(isOverdue).length,
    };
  });

  const Card = ({ label, value, page, warn, icon, tone }) => (
    <button className={`stat ${warn && value > 0 ? 'warn' : ''}`} onClick={() => page && go(page)}>
      <div className={`stat-icon ${tone}`}><Icon name={icon} size={20} /></div>
      <div className="num">{value}</div>
      <div className="stat-label">{label}</div>
    </button>
  );

  return (
    <div>
      <div className="page-head"><h1>Founder Dashboard</h1><p className="muted">Poori agency ka status ek nazar mein</p></div>
      <div className="stats">
        <Card label="Active clients" value={activeClients} page="clients" icon="clients" tone="indigo" />
        <Card label="Pending tasks" value={pendingTasks.length} page="tasks" icon="tasks" tone="blue" />
        <Card label="Approvals pending" value={approvals.length} page="approvals" warn icon="approvals" tone="amber" />
        <Card label="Overdue tasks" value={overdue.length} page="tasks" warn icon="alert" tone="red" />
        <Card label="Aaj complete hue" value={doneToday.length} page="tasks" icon="clock" tone="green" />
      </div>
      <h2 className="section">Employee-wise performance</h2>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Employee</th><th>Total</th><th>Completed</th><th>Pending</th><th>Overdue</th></tr></thead>
          <tbody>
            {perf.map((p) => (
              <tr key={p.id}><td><b>{p.name}</b></td><td>{p.total}</td><td>{p.done}</td>
                <td>{p.pending}</td><td className={p.overdue ? 'red' : ''}>{p.overdue}</td></tr>
            ))}
            {perf.length === 0 && <tr><td colSpan={5} className="muted">Team mein employees add karein.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">Revenue, expenses aur pending payments Phase 3 (Finance) mein judenge.</p>
    </div>
  );
}
