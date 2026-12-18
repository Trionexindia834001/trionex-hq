import React, { useMemo, useRef, useState } from 'react';
import { addDoc, collection, doc, updateDoc, deleteDoc, writeBatch, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { useClients, useFinance, billing, inr } from '../hooks.js';
import { todayStr } from '../lib.js';

// ---------- Helpers (date, CSV import) ----------
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

function toISO(s) {
  s = (s || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ,]*(\d{4})$/);
  if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = s.match(/^\d{4}-\d{2}-\d{2}$/);
  return m ? s : '';
}

function dmy(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${Number(d)}-${MN[Number(m) - 1]}-${y}`;
}

function addMonths(iso, n) {
  if (!iso || !n) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

function monthsOf(label) {
  const m = (label || '').match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

function parseCSV(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

// Google Sheet ke CSV se client list banata hai
function rowsToClients(rows) {
  const norm = (x) => (x || '').toLowerCase().replace(/[^a-z]/g, '');
  const hi = rows.findIndex((r) => r.some((c) => ['clientid', 'businessname'].includes(norm(c))));
  if (hi < 0) return [];
  const head = rows[hi].map(norm);
  const find = (...names) => head.findIndex((h) => names.includes(h));
  const iId = find('clientid'), iName = find('businessname'), iPlat = find('plateform', 'platform');
  const iPhone = find('contactnumber', 'contact', 'phone'), iStart = find('startdate'), iEnd = find('enddate');
  const iStatus = find('status');
  const st = head.map((h, i) => (h === 'servicetype' ? i : -1)).filter((i) => i >= 0);
  const iType = st[0] ?? -1, iDur = st[1] ?? -1;
  const get = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  return rows.slice(hi + 1).map((r) => {
    const startDate = toISO(get(r, iStart));
    const duration = get(r, iDur);
    const status = /inactive/i.test(get(r, iStatus)) ? 'Inactive' : 'Active';
    return {
      clientId: get(r, iId), businessName: get(r, iName), platform: get(r, iPlat), contact: get(r, iPhone),
      startDate, serviceType: /re/i.test(get(r, iType)) ? 'Re-New' : 'New', duration,
      status, endDate: toISO(get(r, iEnd)) || addMonths(startDate, monthsOf(duration)), notes: '',
    };
  }).filter((c) => c.businessName);
}

// ---------- Look ----------
const pill = (bg, color) => ({ background: bg, color, padding: '3px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, display: 'inline-block' });
const TYPE_STYLE = { New: pill('#d4f3de', '#0e6b3a'), 'Re-New': pill('#16a34a', '#ffffff') };
const STATUS_STYLE = { Active: pill('#d4f3de', '#0e6b3a'), Inactive: pill('#fbd3d0', '#b42318') };
const durStyle = (d) => (monthsOf(d) > 1 ? pill('#16a34a', '#ffffff') : pill('#d4f3de', '#0e6b3a'));
const DURATIONS = ['1 Month', '2 Month', '3 Month', '6 Month', '12 Month'];
const PLATFORMS = ['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'DM', 'A+F', 'A+F+Me', 'A+Me', 'F+My'];

const view = (c) => ({
  ...c,
  businessName: c.businessName || c.name || '',
  status: c.status || (c.active === false ? 'Inactive' : 'Active'),
  serviceType: c.serviceType || 'New',
});

const blank = () => ({
  clientId: '', businessName: '', platform: '', contact: '', startDate: todayStr(),
  serviceType: 'New', duration: '1 Month', status: 'Active', endDate: addMonths(todayStr(), 1), notes: '',
});

function ClientForm({ initial, onClose, onSave, onDelete, busy, err }) {
  const [f, setF] = useState(initial);
  const [endTouched, setEndTouched] = useState(Boolean(initial.id));
  const set = (k) => (e) => {
    const v = e.target.value;
    const next = { ...f, [k]: v };
    if (!endTouched && (k === 'startDate' || k === 'duration')) {
      next.endDate = addMonths(k === 'startDate' ? v : f.startDate, monthsOf(k === 'duration' ? v : f.duration));
    }
    if (k === 'endDate') setEndTouched(true);
    setF(next);
  };
  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
        <h2>{initial.id ? 'Client edit karein' : 'Naya client'}</h2>
        <div className="grid2">
          <div><label>Client ID</label><input value={f.clientId} onChange={set('clientId')} placeholder="TIPL/AM-2620" /></div>
          <div><label>Business Name</label><input value={f.businessName} onChange={set('businessName')} required /></div>
          <div><label>Platform</label>
            <input list="plat-list" value={f.platform} onChange={set('platform')} placeholder="Amazon, Flipkart, A+F..." />
            <datalist id="plat-list">{PLATFORMS.map((p) => <option key={p} value={p} />)}</datalist></div>
          <div><label>Contact Number</label><input value={f.contact} onChange={set('contact')} /></div>
          <div><label>Start Date</label><input type="date" value={f.startDate} onChange={set('startDate')} /></div>
          <div><label>Service Type</label>
            <select value={f.serviceType} onChange={set('serviceType')}><option>New</option><option>Re-New</option></select></div>
          <div><label>Duration</label>
            <select value={f.duration} onChange={set('duration')}>{DURATIONS.map((d) => <option key={d}>{d}</option>)}</select></div>
          <div><label>End Date</label><input type="date" value={f.endDate} onChange={set('endDate')} /></div>
          <div><label>Status</label>
            <select value={f.status} onChange={set('status')}><option>Active</option><option>Inactive</option></select></div>
        </div>
        <label>Notes (optional)</label>
        <textarea rows={2} value={f.notes} onChange={set('notes')} />
        {err && <div className="error">{err}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy}>Save</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          {initial.id && <button type="button" className="btn danger" onClick={() => onDelete(initial)}>Delete</button>}
        </div>
      </form>
    </div>
  );
}

// ---------- Payments + Renewal ----------
function PayModal({ client, fees, payments, onClose }) {
  const b = billing(client, fees, payments);
  const mine = payments.filter((p) => p.clientDocId === client.id);
  const [fee, setFee] = useState(String(b.fee || ''));
  const [amt, setAmt] = useState('');
  const [date, setDate] = useState(todayStr());
  const [mode, setMode] = useState('UPI');
  const [note, setNote] = useState('');
  const [rDur, setRDur] = useState(client.duration || '1 Month');
  const [rFee, setRFee] = useState(String(b.fee || ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const today = todayStr();

  const saveFee = async () => {
    setBusy(true); setErr('');
    try { await setDoc(doc(db, 'clientFinance', client.id), { fee: Number(fee) || 0, updatedAt: serverTimestamp() }, { merge: true }); }
    catch (ex) { setErr('Fee save nahi hui.'); }
    setBusy(false);
  };
  const addPay = async (e) => {
    e.preventDefault();
    if (!(Number(amt) > 0)) { setErr('Amount likhein.'); return; }
    setBusy(true); setErr('');
    try {
      await addDoc(collection(db, 'payments'), {
        clientDocId: client.id, clientName: client.businessName, clientId: client.clientId || '',
        amount: Number(amt), date, mode, note: note.trim(), cycleStart: client.startDate || '', createdAt: serverTimestamp(),
      });
      setAmt(''); setNote('');
    } catch (ex) { setErr('Payment save nahi hui.'); }
    setBusy(false);
  };
  const delPay = async (p) => {
    if (!window.confirm(`${inr(p.amount)} ki entry delete karein?`)) return;
    await deleteDoc(doc(db, 'payments', p.id));
  };
  const renew = async () => {
    if (!window.confirm(`${client.businessName} ko ${rDur} ke liye renew karein?`)) return;
    setBusy(true); setErr('');
    const start = client.endDate && client.endDate >= today ? client.endDate : today;
    try {
      const bt = writeBatch(db);
      bt.update(doc(db, 'clients', client.id), {
        startDate: start, duration: rDur, endDate: addMonths(start, monthsOf(rDur)), serviceType: 'Re-New',
        status: 'Active', active: true, updatedAt: serverTimestamp(),
      });
      bt.set(doc(db, 'clientFinance', client.id), { fee: Number(rFee) || 0, updatedAt: serverTimestamp() }, { merge: true });
      await bt.commit();
      onClose();
    } catch (ex) { setErr('Renew nahi hua.'); setBusy(false); }
  };

  const left = client.endDate ? Math.round((new Date(client.endDate) - new Date(today)) / 86400000) : null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h2>{client.businessName}</h2><button className="btn small-btn" onClick={onClose}>Close</button></div>
        <div className="meta">
          <span>ID: <b>{client.clientId || '-'}</b></span>
          <span>Period: <b>{dmy(client.startDate)} to {dmy(client.endDate)}</b></span>
          {left !== null && <span style={{ color: left < 0 ? '#c4302b' : left <= 7 ? '#b45f06' : undefined }}>
            <b>{left < 0 ? `${-left} din pehle expire` : left === 0 ? 'Aaj expire' : `${left} din baaki`}</b></span>}
        </div>
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <div className="stat" style={{ cursor: 'default', padding: 12 }}><div className="num" style={{ fontSize: 20 }}>{inr(b.fee)}</div><div className="stat-label">Fee</div></div>
          <div className="stat" style={{ cursor: 'default', padding: 12 }}><div className="num" style={{ fontSize: 20, color: '#12805c' }}>{inr(b.got)}</div><div className="stat-label">Mila</div></div>
          <div className="stat" style={{ cursor: 'default', padding: 12 }}><div className="num" style={{ fontSize: 20, color: b.pending ? '#c4302b' : undefined }}>{inr(b.pending)}</div><div className="stat-label">Pending</div></div>
        </div>
        {err && <div className="error">{err}</div>}

        <div className="box">
          <h3 style={{ marginTop: 0 }}>Is period ki fee</h3>
          <div className="row"><input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Total fee (Rs)" style={{ maxWidth: 200 }} />
            <button className="btn" style={{ marginTop: 0 }} disabled={busy} onClick={saveFee}>Fee save</button></div>
        </div>

        <form className="box" onSubmit={addPay}>
          <h3 style={{ marginTop: 0 }}>Payment mili</h3>
          <div className="grid2">
            <div><label>Amount (Rs)</label><input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
            <div><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div><label>Mode</label><select value={mode} onChange={(e) => setMode(e.target.value)}>{['UPI', 'Bank', 'Cash', 'Cheque', 'Other'].map((m) => <option key={m}>{m}</option>)}</select></div>
            <div><label>Note (optional)</label><input value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
          <button className="btn primary" disabled={busy}>Payment add karein</button>
        </form>

        <div className="box">
          <h3 style={{ marginTop: 0 }}>Renew karein</h3>
          <div className="grid2">
            <div><label>Naya duration</label><select value={rDur} onChange={(e) => setRDur(e.target.value)}>{DURATIONS.map((d) => <option key={d}>{d}</option>)}</select></div>
            <div><label>Nayi fee (Rs)</label><input inputMode="numeric" value={rFee} onChange={(e) => setRFee(e.target.value)} /></div>
          </div>
          <button className="btn" disabled={busy} onClick={renew}>Renew karein</button>
          <p className="muted small">Naya period purani End Date se shuru hoga (ya aaj se, agar expire ho chuka hai). Naye period ka pending alag ginega.</p>
        </div>

        <h3>Payment history</h3>
        {mine.length === 0 && <p className="muted">Abhi koi payment nahi.</p>}
        {mine.map((p) => (
          <div key={p.id} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid #eceef5' }}>
            <span><b>{inr(p.amount)}</b> <span className="muted small">{dmy(p.date)} - {p.mode}{p.note ? ` - ${p.note}` : ''}</span></span>
            <button className="btn small-btn" onClick={() => delPay(p)}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Clients() {
  const raw = useClients();
  const { fees, payments } = useFinance(true);
  const [payFor, setPayFor] = useState(null);
  const [fRen, setFRen] = useState('');
  const clients = useMemo(() => raw.map(view).sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || a.businessName.localeCompare(b.businessName)), [raw]);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fType, setFType] = useState('');
  const [fPlat, setFPlat] = useState('');
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const today = todayStr();

  const soon = (d) => { const t = new Date(today); t.setDate(t.getDate() + 7); return d && d >= today && d <= t.toISOString().slice(0, 10); };
  const platforms = [...new Set(clients.map((c) => c.platform).filter(Boolean))];
  const rows = clients.filter((c) => {
    const hay = `${c.clientId} ${c.businessName} ${c.contact} ${c.platform}`.toLowerCase();
    return (!q || hay.includes(q.toLowerCase())) && (!fStatus || c.status === fStatus)
      && (!fType || c.serviceType === fType) && (!fPlat || c.platform === fPlat)
      && (!fRen || (fRen === 'due' && c.status === 'Active' && soon(c.endDate))
        || (fRen === 'expired' && c.status === 'Active' && c.endDate && c.endDate < today)
        || (fRen === 'pending' && billing(c, fees, payments).pending > 0));
  });
  const stats = {
    total: clients.length,
    active: clients.filter((c) => c.status === 'Active').length,
    inactive: clients.filter((c) => c.status === 'Inactive').length,
    expiring: clients.filter((c) => c.status === 'Active' && soon(c.endDate)).length,
    expired: clients.filter((c) => c.status === 'Active' && c.endDate && c.endDate < today).length,
    pendingAmt: clients.filter((c) => c.status === 'Active').reduce((a, c) => a + billing(c, fees, payments).pending, 0),
  };

  const save = async (f) => {
    setBusy(true); setErr('');
    const data = {
      clientId: f.clientId.trim(), name: f.businessName.trim(), businessName: f.businessName.trim(),
      platform: f.platform.trim(), contact: f.contact.trim(), startDate: f.startDate, serviceType: f.serviceType,
      duration: f.duration, status: f.status, active: f.status === 'Active', endDate: f.endDate,
      notes: f.notes.trim(), updatedAt: serverTimestamp(),
    };
    try {
      if (f.id) await updateDoc(doc(db, 'clients', f.id), data);
      else await addDoc(collection(db, 'clients'), { ...data, createdAt: serverTimestamp() });
      setEdit(null);
    } catch (ex) { setErr('Save nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const remove = async (c) => {
    if (!window.confirm(`"${c.businessName}" ko delete karein? Iske purane tasks mein naam dikhta rahega.`)) return;
    await deleteDoc(doc(db, 'clients', c.id));
    setEdit(null);
  };

  const pickFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    setMsg('');
    if (!file) return;
    const list = rowsToClients(parseCSV(await file.text()));
    if (list.length === 0) { setMsg('File mein koi client nahi mila. Check karein ki CSV mein "Client ID" aur "Business Name" wale column hain.'); return; }
    const have = new Set(clients.map((c) => (c.clientId || '').toLowerCase()).filter(Boolean));
    const fresh = list.filter((c) => !c.clientId || !have.has(c.clientId.toLowerCase()));
    setPreview({ total: list.length, fresh, skipped: list.length - fresh.length });
  };

  const doImport = async () => {
    setBusy(true);
    try {
      for (let i = 0; i < preview.fresh.length; i += 400) {
        const b = writeBatch(db);
        preview.fresh.slice(i, i + 400).forEach((c) => {
          b.set(doc(collection(db, 'clients')), {
            ...c, name: c.businessName, active: c.status === 'Active',
            createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          });
        });
        await b.commit();
      }
      setMsg(`${preview.fresh.length} clients import ho gaye.`);
      setPreview(null);
    } catch (ex) { setMsg('Import nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const exportCSV = () => {
    const head = ['Sr. No', 'Client ID', 'Business Name', 'Plateform', 'Contact Number', 'Start Date', 'Service Type', 'Service Type', 'Status', 'End Date'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [head.map(esc).join(',')].concat(rows.map((c, i) =>
      [i + 1, c.clientId, c.businessName, c.platform, c.contact, dmy(c.startDate), c.serviceType, c.duration, c.status, dmy(c.endDate)].map(esc).join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'clients.csv';
    a.click();
  };

  return (
    <div>
      <div className="row between page-head">
        <div><h1>Clients</h1><p className="muted">Saare clients ek jagah. Row par click karke edit karein.</p></div>
        <div className="row">
          <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={pickFile} />
          <button className="btn" onClick={() => fileRef.current.click()}>CSV import</button>
          <button className="btn" onClick={exportCSV}>CSV export</button>
          <button className="btn primary" onClick={() => { setErr(''); setEdit(blank()); }}>+ Naya client</button>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <span className="chip">Total: {stats.total}</span>
        <span className="chip">Active: {stats.active}</span>
        <span className="chip">Inactive: {stats.inactive}</span>
        <span className="chip" style={{ cursor: 'pointer' }} onClick={() => setFRen('due')}>7 din mein renewal: {stats.expiring}</span>
        <span className="chip" style={{ cursor: 'pointer', background: stats.pendingAmt ? '#fdeceb' : undefined, color: stats.pendingAmt ? '#c4302b' : undefined }} onClick={() => setFRen('pending')}>Pending payment: {inr(stats.pendingAmt)}</span>
        {stats.expired > 0 && <span className="chip" style={{ background: '#fdeceb', color: '#c4302b' }}>Date nikal gayi (Active): {stats.expired}</span>}
      </div>

      {msg && <div className={msg.includes('ho gaye') ? 'ok' : 'error'}>{msg}</div>}
      {preview && (
        <div className="card">
          <b>{preview.total} clients file mein mile.</b> {preview.fresh.length} naye import honge
          {preview.skipped > 0 && <span>, {preview.skipped} pehle se maujood hain (Client ID same), unhe skip kiya jayega</span>}.
          <div className="row">
            <button className="btn primary" disabled={busy || preview.fresh.length === 0} onClick={doImport}>{busy ? 'Wait...' : 'Import karein'}</button>
            <button className="btn" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="filters">
        <input placeholder="Search: naam, ID, number..." value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 240 }} />
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">Sab status</option><option>Active</option><option>Inactive</option></select>
        <select value={fType} onChange={(e) => setFType(e.target.value)}><option value="">New / Re-New</option><option>New</option><option>Re-New</option></select>
        <select value={fRen} onChange={(e) => setFRen(e.target.value)}><option value="">Renewal / Payment</option><option value="due">Renewal due (7 din)</option><option value="expired">Expire ho gaye</option><option value="pending">Payment pending</option></select>
        <select value={fPlat} onChange={(e) => setFPlat(e.target.value)}><option value="">Sab platforms</option>{platforms.map((p) => <option key={p}>{p}</option>)}</select>
      </div>

      <div className="card tablewrap">
        <table>
          <thead>
            <tr><th>Sr</th><th>Client ID</th><th>Business Name</th><th>Platform</th><th>Contact</th><th>Start Date</th>
              <th>Service Type</th><th>Duration</th><th>Status</th><th>End Date</th><th>Fee</th><th>Mila</th><th>Pending</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <tr key={c.id} className="click" onClick={() => { setErr(''); setEdit(c); }}>
                <td>{i + 1}</td>
                <td>{c.clientId || '-'}</td>
                <td><b>{c.businessName}</b></td>
                <td>{c.platform || '-'}</td>
                <td>{c.contact || '-'}</td>
                <td>{dmy(c.startDate)}</td>
                <td><span style={TYPE_STYLE[c.serviceType]}>{c.serviceType}</span></td>
                <td>{c.duration ? <span style={durStyle(c.duration)}>{c.duration}</span> : '-'}</td>
                <td><span style={STATUS_STYLE[c.status]}>{c.status}</span></td>
                <td className={c.status === 'Active' && c.endDate && c.endDate < today ? 'red' : soon(c.endDate) && c.status === 'Active' ? 'amber' : ''}
                  style={c.status === 'Active' && soon(c.endDate) ? { color: '#b45f06', fontWeight: 600 } : undefined}>{dmy(c.endDate)}</td>
                {(() => { const b = billing(c, fees, payments); return (<>
                  <td>{b.fee ? inr(b.fee) : '-'}</td><td>{b.fee ? inr(b.got) : '-'}</td>
                  <td style={b.pending ? { color: '#c4302b', fontWeight: 600 } : undefined}>{b.fee ? inr(b.pending) : '-'}</td></>); })()}
                <td onClick={(e) => e.stopPropagation()}><button className="btn small-btn" onClick={() => setPayFor(c.id)}>Payment / Renew</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={14} className="muted">Koi client nahi mila.</td></tr>}
          </tbody>
        </table>
      </div>
      {payFor && clients.find((x) => x.id === payFor) && <PayModal client={clients.find((x) => x.id === payFor)} fees={fees} payments={payments} onClose={() => setPayFor(null)} />}
      {edit && <ClientForm initial={edit} onClose={() => setEdit(null)} onSave={save} onDelete={remove} busy={busy} err={err} />}
    </div>
  );
}
