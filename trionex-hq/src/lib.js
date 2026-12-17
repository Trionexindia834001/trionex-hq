export const ROLES = {
  founder: 'Founder',
  developer: 'Developer',
  marketer: 'Digital Marketer',
  sales: 'Sales Executive',
};

export const DEPARTMENTS = {
  ecommerce: 'E-commerce',
  marketing: 'Digital Marketing',
  development: 'Development',
  sales: 'Sales',
  other: 'Other',
};

export const STATUS = {
  assigned: 'Assigned',
  in_progress: 'In Progress',
  submitted: 'Submitted for Review',
  completed: 'Completed',
};

export const PRIORITY = { low: 'Low', normal: 'Normal', high: 'High' };

export const todayStr = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

export const isOverdue = (t) => t.status !== 'completed' && t.dueDate && t.dueDate < todayStr();

export const fmtDate = (s) => {
  if (!s) return '-';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

export const fmtTs = (ts) => {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const dayOf = (ts) => {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};
