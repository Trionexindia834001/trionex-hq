import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection, doc, onSnapshot, updateDoc, query, where, orderBy, limit, writeBatch, setDoc, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { useUsers, useClients } from '../hooks.js';
import { todayStr, fmtTs } from '../lib.js';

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
  m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? s.slice(0, 10) : '';
}

function dmy(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${Number(d)}-${MN[Number(m) - 1]}-${y}`;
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

const mobile10 = (s) => String(s || '').replace(/\D/g, '').slice(-10);

const SERVICES = ['Digital Marketing', 'E-commerce', 'Web/App'];

function normService(x) {
  const t = String(x || '').toLowerCase();
  if (/digital|marketing|ads|seo|social/.test(t)) return 'Digital Marketing';
  if (/ecom|e-com|amazon|flipkart|meesho|myntra|marketplace/.test(t)) return 'E-commerce';
  if (/web|app|software|develop/.test(t)) return 'Web/App';
  return String(x || '').trim();
}

function parseServices(text) {
  const out = [];
  String(text || '').split(/[,;+&|]|\band\b/i).forEach((p) => {
    const n = p.trim() ? normService(p) : '';
    if (n && !out.includes(n)) out.push(n);
  });
  return out;
}

const isYes = (v) => {
  const t = String(v || '').trim().toLowerCase();
  return t !== '' && !['no', 'n', '0', 'false', '-', 'na', 'n/a'].includes(t);
};

// CSV rows -> leads list. Pehli row mein header hona chahiye.
function rowsToLeads(rows) {
  const norm = (x) => (x || '').toLowerCase().replace(/[^a-z]/g, '');
  const NAME = ['name', 'fullname', 'customername', 'leadname', 'personname'];
  const MOB = ['mobile', 'mobileno', 'mobilenumber', 'mobilenumbers', 'phone', 'phoneno', 'phonenumber', 'contact', 'contactno', 'contactnumber', 'whatsapp'];
  const BIZ = ['clientname', 'businessname', 'business', 'company', 'companyname', 'firmname'];
  const hi = rows.findIndex((r) => r.some((c) => MOB.includes(norm(c))));
  if (hi < 0) return { leads: [], error: 'Mobile wala column nahi mila. Header row mein "Mobile No" likha hona chahiye.' };
  const head = rows[hi].map(norm);
  const find = (names) => head.findIndex((h) => names.includes(h));
  const iName = find(NAME), iMob = find(MOB), iBiz = find(BIZ), iCity = find(['city', 'location']);
  const iSvc = find(['service', 'services', 'requirement', 'interest']), iSrc = find(['leadsource', 'source']);
  const iCamp = find(['campaign', 'campaignname']), iDate = find(['date', 'leaddate', 'createddate']);
  const iTemp = find(['temp', 'temperature', 'leadstatus', 'leadtype', 'rating']);
  const iDM = find(['digitalmarketing', 'dm', 'marketing']);
  const iEC = find(['ecommerce', 'ecom']);
  const iWA = find(['webapp', 'webandapp', 'webappdevelopment', 'website', 'webdevelopment', 'software']);
  const get = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  const leads = rows.slice(hi + 1).map((r) => {
    const svc = parseServices(get(r, iSvc));
    if (iDM >= 0 && isYes(get(r, iDM)) && !svc.includes('Digital Marketing')) svc.push('Digital Marketing');
    if (iEC >= 0 && isYes(get(r, iEC)) && !svc.includes('E-commerce')) svc.push('E-commerce');
    if (iWA >= 0 && isYes(get(r, iWA)) && !svc.includes('Web/App')) svc.push('Web/App');
    return {
      name: get(r, iName), mobile: get(r, iMob), mobileKey: mobile10(get(r, iMob)), businessName: get(r, iBiz),
      city: get(r, iCity), temp: (TEMPS.find((t) => t.toLowerCase() === get(r, iTemp).toLowerCase()) || ''), service: svc.join(', '), source: get(r, iSrc), campaign: get(r, iCamp), leadDate: toISO(get(r, iDate)),
    };
  }).filter((l) => l.name || l.mobile);
  return { leads, error: '' };
}

// ---------- Constants ----------
const pill = (bg, color) => ({ background: bg, color, padding: '3px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, display: 'inline-block', whiteSpace: 'nowrap' });
const STATUS = ['New', 'Contacted', 'Interested', 'Follow-up', 'Won', 'Lost'];
const STATUS_STYLE = {
  New: pill('#e6efff', '#1d5fd1'), Contacted: pill('#eceef5', '#4a4f68'), Interested: pill('#eef0ff', '#4338ca'),
  'Follow-up': pill('#fff2dc', '#b45f06'), Won: pill('#d4f3de', '#0e6b3a'), Lost: pill('#fbd3d0', '#b42318'),
};
const TEMPS = ['Hot', 'Warm', 'Cold'];
const TEMP_STYLE = {
  Hot: { bg: '#fbd3d0', fg: '#b42318', dot: '#e5372e' },
  Warm: { bg: '#fff2dc', fg: '#b45f06', dot: '#f59e0b' },
  Cold: { bg: '#e0efff', fg: '#1d5fd1', dot: '#3b82f6' },
};
const SOURCES = ['Meta Ads', 'Google Ads', 'Instagram', 'Facebook', 'Website', 'Referral', 'WhatsApp', 'Cold Call', 'Other'];
const CALL_STATUS = ['Connected', 'Not Connected', 'Busy', 'Wrong Number'];
const OUTCOMES = ['Contacted', 'Interested', 'Follow-up', 'Won', 'Lost'];
const closed = (s) => s === 'Won' || s === 'Lost';
const LIMIT = 1000;

function Stat({ label, value, tone, onClick, active }) {
  return (
    <button className="stat" onClick={onClick}
      style={{ padding: 14, outline: active ? '2px solid #4f46e5' : 'none', color: tone || undefined }}>
      <div className="num" style={{ fontSize: 24, color: tone || '#1b1e33' }}>{value}</div>
      <div className="stat-label">{label}</div>
    </button>
  );
}

// Hot / Warm / Cold tick chips (dobara click = hata do)
function TempPicker({ lead, disabled }) {
  const pick = async (t, e) => {
    e.stopPropagation();
    if (disabled) return;
    const next = lead.temp === t ? '' : t;
    try { await updateDoc(doc(db, 'leads', lead.id), { temp: next, updatedAt: serverTimestamp() }); } catch (ex) { /* ignore */ }
  };
  return (
    <span style={{ display: 'inline-flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
      {TEMPS.map((t) => {
        const on = lead.temp === t; const c = TEMP_STYLE[t];
        return (
          <button key={t} type="button" onClick={(e) => pick(t, e)} title={t}
            style={{ cursor: disabled ? 'default' : 'pointer', border: `1.5px solid ${on ? c.dot : '#d5d8e4'}`, background: on ? c.bg : '#fff',
              color: on ? c.fg : '#8a8fa8', borderRadius: 999, padding: '2px 9px', fontSize: 12, fontWeight: 600, lineHeight: 1.4 }}>
            {on ? '\u2713 ' : ''}{t}
          </button>
        );
      })}
    </span>
  );
}

// ---------- Won lead -> Client ----------
const CODES = { amazon: 'AM', flipkart: 'FK', meesho: 'ME', myntra: 'MY', dm: 'DM', 'web/app': 'WA', 'a+f': 'AF' };
const plusMonths = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(Math.min(d, last))}`;
};
function suggestId(platform, clients) {
  const code = CODES[(platform || '').toLowerCase()] || (platform || 'GN').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'GN';
  const yy = String(new Date().getFullYear()).slice(2);
  const pre = `TIPL/${code}-${yy}`;
  const n = clients.filter((c) => (c.clientId || '').startsWith(pre)).length + 1;
  return `${pre}${pad(n)}`;
}

function ConvertBox({ lead, onDone }) {
  const clients = useClients();
  const guess = lead.service === 'Digital Marketing' ? 'DM' : lead.service === 'Web/App' ? 'Web/App' : '';
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ businessName: lead.businessName || lead.name || '', platform: guess, contact: lead.mobile || '', duration: '1 Month', fee: '', clientId: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { if (open) setF((x) => ({ ...x, clientId: suggestId(x.platform, clients) })); }, [open]); // eslint-disable-line
  const setPlat = (e) => { const v = e.target.value; setF({ ...f, platform: v, clientId: suggestId(v, clients) }); };

  if (lead.clientDocId) {
    return <div className="ok">Client ban chuka hai{lead.clientCode ? `: ${lead.clientCode}` : ''}. Clients page mein dekhein.</div>;
  }
  if (!open) return <button className="btn primary" style={{ marginTop: 0 }} onClick={() => setOpen(true)}>Client banayein</button>;

  const create = async (e) => {
    e.preventDefault();
    if (!f.businessName.trim()) { setErr('Business name likhein.'); return; }
    setBusy(true); setErr('');
    try {
      const start = todayStr();
      const months = Number((f.duration.match(/(\d+)/) || [])[1]) || 1;
      const cref = doc(collection(db, 'clients'));
      const b = writeBatch(db);
      b.set(cref, {
        clientId: f.clientId.trim(), name: f.businessName.trim(), businessName: f.businessName.trim(), platform: f.platform.trim(),
        contact: f.contact.trim(), startDate: start, serviceType: 'New', duration: f.duration, status: 'Active', active: true,
        endDate: plusMonths(start, months), notes: `Lead se bana: ${lead.name || ''}${lead.source ? ` (${lead.source})` : ''}`,
        leadId: lead.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      if (Number(f.fee) > 0) b.set(doc(db, 'clientFinance', cref.id), { fee: Number(f.fee), updatedAt: serverTimestamp() });
      b.update(doc(db, 'leads', lead.id), { clientDocId: cref.id, clientCode: f.clientId.trim(), updatedAt: serverTimestamp() });
      await b.commit();
      onDone && onDone();
    } catch (ex) { setErr('Client nahi bana. Dobara try karein.'); setBusy(false); }
  };

  return (
    <form className="box" onSubmit={create}>
      <h3 style={{ marginTop: 0 }}>Is lead ko Client banayein</h3>
      <div className="grid2">
        <div><label>Business name</label><input value={f.businessName} onChange={set('businessName')} /></div>
        <div><label>Platform / Service</label><input list="cv-plat" value={f.platform} onChange={setPlat} placeholder="Amazon, Flipkart, DM, Web/App" />
          <datalist id="cv-plat">{['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'DM', 'Web/App', 'A+F'].map((p) => <option key={p} value={p} />)}</datalist></div>
        <div><label>Client ID</label><input value={f.clientId} onChange={set('clientId')} /></div>
        <div><label>Contact</label><input value={f.contact} onChange={set('contact')} /></div>
        <div><label>Duration</label><select value={f.duration} onChange={set('duration')}>{['1 Month', '2 Month', '3 Month', '6 Month', '12 Month'].map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label>Fee (Rs, optional)</label><input inputMode="numeric" value={f.fee} onChange={set('fee')} /></div>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Wait...' : 'Client banayein'}</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

// ---------- Lead detail ----------
function LeadModal({ lead, profile, execs, onClose }) {
  const isFounder = profile.role === 'founder';
  const [acts, setActs] = useState([]);
  const [f, setF] = useState({ callStatus: 'Connected', outcome: 'Contacted', notes: '', nextFollowUp: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const base = collection(db, 'leadActivities');
    const q = isFounder
      ? query(base, where('leadId', '==', lead.id))
      : query(base, where('leadId', '==', lead.id), where('byUid', '==', profile.id));
    return onSnapshot(q, (s) => {
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setActs(rows);
    }, () => setActs([]));
  }, [lead.id, isFounder, profile.id]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const key = mobile10(lead.mobile);

  const saveCall = async (e) => {
    e.preventDefault();
    if (!closed(f.outcome) && !f.nextFollowUp) { setErr('Next follow-up date zaroori hai (Won / Lost ke alawa).'); return; }
    setBusy(true); setErr('');
    try {
      const b = writeBatch(db);
      b.set(doc(collection(db, 'leadActivities')), {
        leadId: lead.id, leadName: lead.name || '', byUid: profile.id, byName: profile.name,
        callStatus: f.callStatus, outcome: f.outcome, notes: f.notes.trim(),
        nextFollowUp: closed(f.outcome) ? '' : f.nextFollowUp, createdAt: serverTimestamp(),
      });
      b.update(doc(db, 'leads', lead.id), {
        status: f.outcome, nextFollowUp: closed(f.outcome) ? '' : f.nextFollowUp,
        lastContactAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await b.commit();
      setF({ callStatus: 'Connected', outcome: 'Contacted', notes: '', nextFollowUp: '' });
    } catch (ex) { setErr('Save nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const reassign = async (uid) => {
    const u = execs.find((x) => x.id === uid);
    setBusy(true); setErr('');
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'leads', lead.id), {
        assignedTo: uid || '', assignedName: u ? u.name : '', assignedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await b.commit();
    } catch (ex) { setErr('Assign nahi hua.'); }
    setBusy(false);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h2>{lead.name || 'Naam nahi'}</h2>
          <button className="btn small-btn" onClick={onClose}>Close</button>
        </div>
        <div className="meta">
          <span style={STATUS_STYLE[lead.status]}>{lead.status}</span>
          <span>Mobile: <b>{lead.mobile}</b></span>
          {lead.businessName && <span>Client: <b>{lead.businessName}</b></span>}
          {lead.city && <span>City: <b>{lead.city}</b></span>}
          {lead.service && <span>Service: <b>{lead.service}</b></span>}
          {lead.source && <span>Source: <b>{lead.source}</b></span>}
          {lead.campaign && <span>Campaign: <b>{lead.campaign}</b></span>}
          <span>Lead date: <b>{dmy(lead.leadDate)}</b></span>
          {lead.nextFollowUp && <span>Next follow-up: <b>{dmy(lead.nextFollowUp)}</b></span>}
        </div>
        <div className="row" style={{ alignItems: 'center' }}>
          <b>Lead temperature:</b> <TempPicker lead={lead} disabled={busy} />
        </div>
        <div className="row">
          <a className="btn" href={`tel:${key}`} style={{ textDecoration: 'none', marginTop: 0 }}>Call karein</a>
          <a className="btn" href={`https://wa.me/91${key}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', marginTop: 0 }}>WhatsApp kholein</a>
        </div>

        {isFounder && (
          <div>
            <label>Assigned to</label>
            <select value={lead.assignedTo || ''} disabled={busy} onChange={(e) => reassign(e.target.value)}>
              <option value="">Unassigned</option>
              {execs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        )}
        {err && <div className="error">{err}</div>}

        {isFounder && lead.status === 'Won' && <ConvertBox lead={lead} />}

        {(isFounder || lead.assignedTo === profile.id) && (
          <form className="box" onSubmit={saveCall}>
            <h3 style={{ marginTop: 0 }}>Call ka result likhein</h3>
            <div className="grid2">
              <div><label>Call status</label>
                <select value={f.callStatus} onChange={set('callStatus')}>{CALL_STATUS.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div><label>Lead ka naya status</label>
                <select value={f.outcome} onChange={set('outcome')}>{OUTCOMES.map((s) => <option key={s}>{s}</option>)}</select></div>
            </div>
            {!closed(f.outcome) && (
              <div><label>Next follow-up date</label>
                <input type="date" value={f.nextFollowUp} min={todayStr()} onChange={set('nextFollowUp')} /></div>
            )}
            <label>Notes (customer ki requirement, baat-cheet)</label>
            <textarea rows={3} value={f.notes} onChange={set('notes')} />
            <button className="btn primary" disabled={busy}>Save karein</button>
          </form>
        )}

        <h3>Call history</h3>
        {acts.length === 0 && <p className="muted">Abhi koi call record nahi hai.</p>}
        {acts.map((a) => (
          <div key={a.id} className="upd">
            <div className="row between"><b>{a.byName}</b><span className="muted small">{fmtTs(a.createdAt)}</span></div>
            <div className="row" style={{ margin: '6px 0' }}>
              <span className="chip">{a.callStatus}</span><span style={STATUS_STYLE[a.outcome]}>{a.outcome}</span>
              {a.nextFollowUp && <span className="muted small">Follow-up: {dmy(a.nextFollowUp)}</span>}
            </div>
            {a.notes && <p>{a.notes}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Page ----------

// ---------- Naya lead form ----------
function AddLeadModal({ execs, today, onSave, onClose }) {
  const [d, setD] = useState({ leadDate: today, source: 'Meta Ads', name: '', mobile: '', businessName: '', services: [], temp: '', assignedTo: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const tog = (sv) => setD({ ...d, services: d.services.includes(sv) ? d.services.filter((x) => x !== sv) : [...d.services, sv] });
  const submit = async (e) => {
    e.preventDefault();
    if (!d.name.trim()) { setErr('Naam likhein.'); return; }
    setBusy(true); const r = await onSave(d); setBusy(false); if (r) setErr(r);
  };
  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Naya lead</h2>
        <label>Date</label><input type="date" value={d.leadDate} onChange={set('leadDate')} />
        <label>Lead source</label>
        <input list="lead-sources" value={d.source} onChange={set('source')} />
        <datalist id="lead-sources">{SOURCES.map((x) => <option key={x} value={x} />)}</datalist>
        <label>Name</label><input value={d.name} onChange={set('name')} />
        <label>Mobile no</label><input inputMode="numeric" value={d.mobile} onChange={set('mobile')} placeholder="10 digit" />
        <label>Client name (business)</label><input value={d.businessName} onChange={set('businessName')} />
        <label>Service</label>
        <div className="row">{SERVICES.map((sv) => (
          <label key={sv} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
            <input type="checkbox" checked={d.services.includes(sv)} onChange={() => tog(sv)} style={{ width: 'auto' }} /> {sv}
          </label>))}
        </div>
        <label>Hot / Warm / Cold</label>
        <select value={d.temp} onChange={set('temp')}><option value="">Abhi mark nahi</option>{TEMPS.map((t) => <option key={t}>{t}</option>)}</select>
        <label>Assign to (optional)</label>
        <select value={d.assignedTo} onChange={set('assignedTo')}><option value="">Baad mein</option>{execs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        {err && <div className="error">{err}</div>}
        <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Wait...' : 'Save'}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}


export default function Leads({ profile }) {
  const isFounder = profile.role === 'founder';
  const users = useUsers(isFounder);
  const execs = useMemo(() => users.filter((u) => u.role === 'sales' && u.active), [users]);
  const [leads, setLeads] = useState([]);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fExec, setFExec] = useState('');
  const [fSvc, setFSvc] = useState('');
  const [fTemp, setFTemp] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [view, setView] = useState('all');
  const [sel, setSel] = useState({});
  const [bulkTo, setBulkTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState(null);
  const [importTo, setImportTo] = useState('');
  const fileRef = useRef(null);
  const today = todayStr();

  useEffect(() => {
    const base = collection(db, 'leads');
    const qy = isFounder
      ? query(base, orderBy('createdAt', 'desc'), limit(LIMIT))
      : query(base, where('assignedTo', '==', profile.id));
    return onSnapshot(qy, (s) => {
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (!isFounder) rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setLeads(rows);
    }, () => setLeads([]));
  }, [isFounder, profile.id]);

  const dueToday = (l) => !closed(l.status) && l.nextFollowUp && l.nextFollowUp <= today;
  const overdue = (l) => !closed(l.status) && l.nextFollowUp && l.nextFollowUp < today;
  const stats = {
    total: leads.length,
    unassigned: leads.filter((l) => !l.assignedTo).length,
    today: leads.filter(dueToday).length,
    overdue: leads.filter(overdue).length,
    won: leads.filter((l) => l.status === 'Won').length,
    lost: leads.filter((l) => l.status === 'Lost').length,
  };
  const conv = stats.total ? Math.round((stats.won / stats.total) * 100) : 0;

  const rows = leads.filter((l) => {
    const hay = `${l.name} ${l.mobile} ${l.businessName || ''} ${l.source || ''} ${l.city || ''} ${l.service || ''} ${l.campaign || ''}`.toLowerCase();
    if (q && !hay.includes(q.toLowerCase())) return false;
    if (fStatus && l.status !== fStatus) return false;
    if (fSvc && !(l.service || '').includes(fSvc)) return false;
    if (fTemp && (fTemp === 'none' ? l.temp : l.temp !== fTemp)) return false;
    if (fExec === 'none' && l.assignedTo) return false;
    if (fExec && fExec !== 'none' && l.assignedTo !== fExec) return false;
    if (view === 'unassigned' && l.assignedTo) return false;
    if (view === 'today' && !dueToday(l)) return false;
    if (view === 'overdue' && !overdue(l)) return false;
    return true;
  });
  const current = open ? leads.find((l) => l.id === open) : null;
  const selIds = rows.filter((l) => sel[l.id]).map((l) => l.id);

  const perf = execs.map((u) => {
    const mine = leads.filter((l) => l.assignedTo === u.id);
    const won = mine.filter((l) => l.status === 'Won').length;
    return {
      id: u.id, name: u.name, total: mine.length,
      contacted: mine.filter((l) => l.status !== 'New').length,
      pending: mine.filter((l) => !closed(l.status)).length,
      overdue: mine.filter(overdue).length, won, lost: mine.filter((l) => l.status === 'Lost').length,
      conv: mine.length ? Math.round((won / mine.length) * 100) : 0,
    };
  });

  const bulkAssign = async () => {
    if (!bulkTo || selIds.length === 0) return;
    const u = execs.find((x) => x.id === bulkTo);
    setBusy(true); setMsg('');
    try {
      for (let i = 0; i < selIds.length; i += 400) {
        const b = writeBatch(db);
        selIds.slice(i, i + 400).forEach((id) => b.update(doc(db, 'leads', id), {
          assignedTo: bulkTo, assignedName: u ? u.name : '', assignedAt: serverTimestamp(), updatedAt: serverTimestamp(),
        }));
        await b.commit();
      }
      setMsg(`${selIds.length} leads ${u ? u.name : ''} ko assign ho gayi.`);
      setSel({});
    } catch (ex) { setMsg('Assign nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const downloadSample = () => {
    const csv = 'Date,Lead Source,Name,Mobile No,Client Name,Digital Marketing,E-commerce,Web/App\n'
      + '16-12-2026,Meta Ads,Rahul Kumar,9876543210,Kumar Traders,Yes,,Yes\n'
      + '17-12-2026,Instagram,Amit Shah,9876543211,Shah Foods,,Yes,\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'leads-sample.csv'; a.click();
  };

  const addLead = async (d) => {
    const key = mobile10(d.mobile);
    if (key.length !== 10) return 'Mobile number 10 digit ka hona chahiye.';
    if (leads.some((l) => mobile10(l.mobile) === key)) return 'Ye mobile number pehle se system mein hai.';
    const u = execs.find((x) => x.id === d.assignedTo);
    try {
      await setDoc(doc(collection(db, 'leads')), {
        name: d.name.trim(), mobile: key, mobileKey: key, businessName: d.businessName.trim(), city: '',
        service: d.services.join(', '), source: d.source || 'Other', campaign: '', temp: d.temp || '',
        leadDate: d.leadDate || today, status: 'New', assignedTo: d.assignedTo || '', assignedName: u ? u.name : '',
        nextFollowUp: '', importBatch: 'manual', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      setAddOpen(false); setMsg('Lead add ho gayi.');
      return '';
    } catch (ex) { return 'Lead save nahi hui. Dobara try karein.'; }
  };

  const pickFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    setMsg('');
    if (!file) return;
    const { leads: list, error } = rowsToLeads(parseCSV(await file.text()));
    if (error) { setMsg(error); return; }
    if (list.length === 0) { setMsg('File mein koi lead nahi mili.'); return; }
    const have = new Set(leads.map((l) => mobile10(l.mobile)).filter((k) => k.length === 10));
    const seen = new Set();
    const fresh = []; let invalid = 0; let dupDb = 0; let dupFile = 0;
    list.forEach((l) => {
      if (l.mobileKey.length !== 10) { invalid++; return; }
      if (have.has(l.mobileKey)) { dupDb++; return; }
      if (seen.has(l.mobileKey)) { dupFile++; return; }
      seen.add(l.mobileKey); fresh.push(l);
    });
    setPreview({ total: list.length, fresh, invalid, dupDb, dupFile });
  };

  const doImport = async () => {
    setBusy(true);
    const u = execs.find((x) => x.id === importTo);
    const batchId = `imp-${Date.now()}`;
    try {
      for (let i = 0; i < preview.fresh.length; i += 400) {
        const b = writeBatch(db);
        preview.fresh.slice(i, i + 400).forEach((l) => {
          b.set(doc(collection(db, 'leads')), {
            name: l.name, mobile: l.mobile, mobileKey: l.mobileKey, businessName: l.businessName || '', city: l.city || '', temp: l.temp || '', service: l.service, source: l.source || 'Other',
            campaign: l.campaign, leadDate: l.leadDate || today, status: 'New',
            assignedTo: importTo || '', assignedName: u ? u.name : '', nextFollowUp: '',
            importBatch: batchId, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          });
        });
        await b.commit();
      }
      setMsg(`${preview.fresh.length} leads import ho gayi${u ? ` aur ${u.name} ko assign ho gayi` : ''}.`);
      setPreview(null); setImportTo('');
    } catch (ex) { setMsg('Import nahi hua. Dobara try karein.'); }
    setBusy(false);
  };

  const bySource = {}; const bySvc = {};
  leads.forEach((l) => {
    const add = (m, k) => {
      const r = m[k] || (m[k] = { total: 0, hot: 0, contacted: 0, won: 0, lost: 0 });
      r.total++; if (l.temp === 'Hot') r.hot++; if (l.status !== 'New') r.contacted++;
      if (l.status === 'Won') r.won++; if (l.status === 'Lost') r.lost++;
    };
    add(bySource, l.source || 'Unknown');
    (l.service ? l.service.split(', ') : ['Unknown']).forEach((sv) => add(bySvc, sv));
  });
  const reportRows = (m) => Object.entries(m).sort((a, b) => b[1].total - a[1].total);

  const views = isFounder
    ? [['all', 'Sab', stats.total], ['unassigned', 'Unassigned', stats.unassigned], ['today', 'Aaj follow-up', stats.today], ['overdue', 'Overdue', stats.overdue]]
    : [['all', 'Meri leads', stats.total], ['today', 'Aaj follow-up', stats.today], ['overdue', 'Overdue', stats.overdue]];

  return (
    <div>
      <div className="row between page-head">
        <div><h1>{isFounder ? 'Sales / Leads' : 'My Leads'}</h1>
          <p className="muted">{isFounder ? 'Leads import karein, executive ko assign karein aur performance dekhein.' : 'Aapko assign hui leads. Call karke result yahin likhein.'}</p></div>
        {isFounder && (
          <div className="row">
            <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={pickFile} />
            <button className="btn" onClick={downloadSample}>Sample CSV</button>
            <button className="btn" onClick={() => setAddOpen(true)}>+ Naya lead</button>
            <button className="btn primary" onClick={() => fileRef.current.click()}>CSV se leads import</button>
          </div>
        )}
      </div>

      <div className="stats" style={{ marginBottom: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
        <Stat label="Total leads" value={stats.total} onClick={() => setView('all')} active={view === 'all'} />
        {isFounder && <Stat label="Unassigned" value={stats.unassigned} tone={stats.unassigned ? '#b45f06' : undefined} onClick={() => setView('unassigned')} active={view === 'unassigned'} />}
        <Stat label="Aaj follow-up" value={stats.today} onClick={() => setView('today')} active={view === 'today'} />
        <Stat label="Overdue" value={stats.overdue} tone={stats.overdue ? '#c4302b' : undefined} onClick={() => setView('overdue')} active={view === 'overdue'} />
        <Stat label="Won" value={stats.won} tone="#12805c" />
        <Stat label="Lost" value={stats.lost} />
        <Stat label="Conversion" value={`${conv}%`} />
      </div>

      {addOpen && <AddLeadModal execs={execs} today={today} onSave={addLead} onClose={() => setAddOpen(false)} />}

      {msg && <div className={msg.includes('ho gayi') ? 'ok' : 'error'}>{msg}</div>}
      {isFounder && stats.total >= LIMIT && <div className="error">Sirf latest {LIMIT} leads dikh rahi hain.</div>}

      {preview && (
        <div className="card">
          <b>{preview.total} rows file mein mili.</b>
          <ul style={{ margin: '8px 0', lineHeight: 1.7 }}>
            <li><b>{preview.fresh.length}</b> nayi leads import hongi</li>
            {preview.dupDb > 0 && <li>{preview.dupDb} pehle se system mein hain (same mobile), skip hongi</li>}
            {preview.dupFile > 0 && <li>{preview.dupFile} file mein hi dobara hain, skip hongi</li>}
            {preview.invalid > 0 && <li>{preview.invalid} mein mobile number galat ya adhoora hai, skip hongi</li>}
          </ul>
          <label>Import ke saath kisko assign karein? (optional)</label>
          <select value={importTo} onChange={(e) => setImportTo(e.target.value)} style={{ maxWidth: 280 }}>
            <option value="">Abhi assign nahi, baad mein karunga</option>
            {execs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <div className="row">
            <button className="btn primary" disabled={busy || preview.fresh.length === 0} onClick={doImport}>{busy ? 'Wait...' : 'Import karein'}</button>
            <button className="btn" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="filters">
        {views.map(([k, label, n]) => (
          <button key={k} className="btn small-btn" onClick={() => setView(k)}
            style={view === k ? { background: '#4f46e5', color: '#fff', borderColor: '#4f46e5' } : {}}>{label} ({n})</button>
        ))}
        <input placeholder="Search: naam, mobile, client..." value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 220 }} />
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">Sab status</option>{STATUS.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={fSvc} onChange={(e) => setFSvc(e.target.value)}><option value="">Sab services</option>{SERVICES.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={fTemp} onChange={(e) => setFTemp(e.target.value)}><option value="">Hot/Warm/Cold</option>{TEMPS.map((t) => <option key={t}>{t}</option>)}<option value="none">Mark nahi</option></select>
        {isFounder && (
          <select value={fExec} onChange={(e) => setFExec(e.target.value)}>
            <option value="">Sab executives</option><option value="none">Unassigned</option>
            {execs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>

      {isFounder && selIds.length > 0 && (
        <div className="card row" style={{ padding: 12 }}>
          <b>{selIds.length} leads select hui</b>
          <select value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} style={{ width: 'auto' }}>
            <option value="">Kisko assign karein...</option>
            {execs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <button className="btn primary" style={{ marginTop: 0 }} disabled={!bulkTo || busy} onClick={bulkAssign}>Assign karein</button>
          <button className="btn" style={{ marginTop: 0 }} onClick={() => setSel({})}>Clear</button>
        </div>
      )}

      <div className="card tablewrap">
        <table>
          <thead>
            <tr>
              {isFounder && <th><input type="checkbox" checked={rows.length > 0 && selIds.length === rows.length}
                onChange={(e) => { const n = {}; if (e.target.checked) rows.forEach((l) => { n[l.id] = true; }); setSel(n); }} /></th>}
              <th>Date</th><th>Source</th><th>Name</th><th>Mobile</th><th>Client</th><th>Service</th><th>Temp</th><th>Status</th>
              {isFounder && <th>Assigned</th>}<th>Next follow-up</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="click" onClick={() => setOpen(l.id)} style={l.temp ? { boxShadow: `inset 4px 0 0 ${TEMP_STYLE[l.temp].dot}` } : undefined}>
                {isFounder && <td onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={Boolean(sel[l.id])} onChange={(e) => setSel({ ...sel, [l.id]: e.target.checked })} /></td>}
                <td>{dmy(l.leadDate)}</td>
                <td>{l.source || '-'}</td>
                <td><b>{l.name || '-'}</b></td>
                <td>{l.mobile}</td>
                <td>{l.businessName || '-'}</td>
                <td>{l.service || '-'}</td>
                <td><TempPicker lead={l} /></td>
                <td><span style={STATUS_STYLE[l.status]}>{l.status}</span></td>
                {isFounder && <td>{l.assignedName || <span className="muted">Unassigned</span>}</td>}
                <td className={overdue(l) ? 'red' : ''}>{l.nextFollowUp ? dmy(l.nextFollowUp) : '-'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="muted">Koi lead nahi mili.</td></tr>}
          </tbody>
        </table>
      </div>

      {isFounder && leads.length > 0 && (
        <>
          <h2 className="section">Lead source report</h2>
          {[['Source', bySource], ['Service', bySvc]].map(([label, m]) => (
            <div className="card tablewrap" key={label} style={{ marginBottom: 12 }}>
              <table>
                <thead><tr><th>{label}</th><th>Total leads</th><th>Hot</th><th>Contact hui</th><th>Won</th><th>Lost</th><th>Conversion</th></tr></thead>
                <tbody>
                  {reportRows(m).map(([k, r]) => (
                    <tr key={k}><td><b>{k}</b></td><td>{r.total}</td><td>{r.hot}</td><td>{r.contacted}</td>
                      <td style={r.won ? { color: '#12805c', fontWeight: 600 } : undefined}>{r.won}</td><td>{r.lost}</td>
                      <td><b>{Math.round((r.won / r.total) * 100)}%</b></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </>
      )}

      {isFounder && (
        <>
          <h2 className="section">Executive-wise performance</h2>
          <div className="card tablewrap">
            <table>
              <thead><tr><th>Executive</th><th>Assigned</th><th>Contacted</th><th>Pending</th><th>Overdue</th><th>Won</th><th>Lost</th><th>Conversion</th></tr></thead>
              <tbody>
                {perf.map((p) => (
                  <tr key={p.id}><td><b>{p.name}</b></td><td>{p.total}</td><td>{p.contacted}</td><td>{p.pending}</td>
                    <td className={p.overdue ? 'red' : ''}>{p.overdue}</td><td>{p.won}</td><td>{p.lost}</td><td>{p.conv}%</td></tr>
                ))}
                {perf.length === 0 && <tr><td colSpan={8} className="muted">Team mein Sales Executive add karein.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {current && <LeadModal lead={current} profile={profile} execs={execs} onClose={() => setOpen(null)} />}
    </div>
  );
}
