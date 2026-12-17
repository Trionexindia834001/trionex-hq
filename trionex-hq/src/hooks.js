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
