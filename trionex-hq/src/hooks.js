import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, orderBy } from 'firebase/firestore';
import { db } from './firebase.js';

// Live list of a collection. Founder ke liye sab, employee ke liye sirf apne.
export function useTasks(profile) {
  const [tasks, setTasks] = useState([]);
  useEffect(() => {
    const base = collection(db, 'tasks');
    const q = profile.role === 'founder' ? base : query(base, where('assignedTo', '==', profile.id));
    return onSnapshot(q, (s) => {
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
      setTasks(rows);
    }, () => setTasks([]));
  }, [profile.id, profile.role]);
  return tasks;
}

export function useUsers(enabled = true) {
  const [users, setUsers] = useState([]);
  useEffect(() => {
    if (!enabled) return undefined;
    return onSnapshot(collection(db, 'users'), (s) => {
      setUsers(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, () => setUsers([]));
  }, [enabled]);
  return users;
}

export function useClients() {
  const [clients, setClients] = useState([]);
  useEffect(() => onSnapshot(collection(db, 'clients'), (s) => {
    const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    rows.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    setClients(rows);
  }, () => setClients([])), []);
  return clients;
}

export function useUpdates(profile) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const base = collection(db, 'updates');
    const q = profile.role === 'founder'
      ? query(base, orderBy('createdAt', 'desc'))
      : query(base, where('byUid', '==', profile.id));
    return onSnapshot(q, (s) => {
      const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setRows(list);
    }, () => setRows([]));
  }, [profile.id, profile.role]);
  return rows;
}

// Founder only: fees (clientFinance) aur payments. fees = { clientDocId: amount }
export function useFinance(enabled = true) {
  const [fees, setFees] = useState({});
  const [payments, setPayments] = useState([]);
  useEffect(() => {
    if (!enabled) return undefined;
    const u1 = onSnapshot(collection(db, 'clientFinance'), (s) => {
      const m = {}; s.docs.forEach((d) => { m[d.id] = Number(d.data().fee) || 0; }); setFees(m);
    }, () => setFees({}));
    const u2 = onSnapshot(collection(db, 'payments'), (s) => {
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setPayments(rows);
    }, () => setPayments([]));
    return () => { u1(); u2(); };
  }, [enabled]);
  return { fees, payments };
}

// Is cycle ka fee, mila hua aur pending
export function billing(client, fees, payments) {
  const fee = fees[client.id] || 0;
  const got = payments.filter((p) => p.clientDocId === client.id && (p.cycleStart || '') === (client.startDate || ''))
    .reduce((a, p) => a + (Number(p.amount) || 0), 0);
  return { fee, got, pending: Math.max(fee - got, 0) };
}

export const inr = (n) => '\u20b9' + Number(n || 0).toLocaleString('en-IN');
