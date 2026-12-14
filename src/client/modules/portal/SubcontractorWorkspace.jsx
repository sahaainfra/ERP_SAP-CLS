// PACK-61 (25.03, ADR-815): the subcontractor's portal workspace. Everything is read from /portal/subcontractor, which answers only within the
// grant of the session; a change (signing a measurement, a compliance return, a snag marked rectified) goes through the owning module's flow.
import { useEffect, useRef, useState } from 'react';
import { SupplierLanguage, useSupplierLocale } from './SupplierLocale.js';
import { portalFailure } from './failure.js';
import SupplierUpload from './SupplierUpload.jsx';
import { Card } from '../../platform/design/Card.jsx';

const BASE = '/portal/subcontractor';
const TITLES = {
  'sub-work-orders': 'Work orders', 'sub-measurements': 'Measurements', 'sub-bills': 'Bills', 'sub-statement': 'Statement of account',
  'sub-compliance': 'Statutory compliance', 'sub-workers': 'Workers', 'sub-snags': 'Snags to rectify',
};
const PATHS = {
  'sub-work-orders': '/work-orders', 'sub-measurements': '/measurements', 'sub-bills': '/bills', 'sub-statement': '/statement',
  'sub-compliance': '/compliance', 'sub-workers': '/workers', 'sub-snags': '/snags',
};
export const SUBCONTRACTOR_SECTIONS = Object.keys(TITLES).map((key) => [key, TITLES[key]]);

function Amounts({ rows }) {
  const { t, money } = useSupplierLocale();
  return <dl className="portal-amounts">{rows.filter(([, v]) => v != null).map(([label, value]) =>
    <div key={label}><dt>{t(label)}</dt><dd>{money(value)}</dd></div>)}</dl>;
}

function WorkOrder({ record }) {
  const { t, date, money, qty } = useSupplierLocale();
  return <>
    <p>{record.title} · {record.projectCode} · {t(record.state)}</p>
    <p>{date(record.startDate)} – {date(record.endDate)}</p>
    <Amounts rows={[['Order value', record.value], ['Approved bills', record.billedApproved]]} />
    {record.scope && <p>{record.scope}</p>}
    <table className="portal-table">
      <thead><tr><th>#</th><th>{t('Item')}</th><th>{t('Quantity')}</th><th>{t('Rate')}</th><th>{t('Executed')}</th><th>{t('Billed')}</th></tr></thead>
      <tbody>{record.items.map((i) => <tr key={i.lineNo}>
        <td>{i.lineNo}</td><td>{i.description}</td><td>{qty(i.quantity, i.uom)}</td><td>{money(i.rate)}</td><td>{qty(i.executed, i.uom)}</td><td>{qty(i.billed, i.uom)}</td>
      </tr>)}</tbody>
    </table>
  </>;
}

function Bill({ record }) {
  const { t, date, money, qty } = useSupplierLocale();
  return <>
    <p>{record.woNo} · {t(record.type)} {record.seqNo} · {date(record.periodFrom)} – {date(record.periodTo)} · {t(record.status)}</p>
    <Amounts rows={[['Gross', record.gross], ['GST', record.gst], ['TDS', record.tds], ['Deductions', record.deductions], ['Net', record.net]]} />
    {record.deductionLines?.length > 0 && <ul>{record.deductionLines.map((d, n) => <li key={n}>{d.label ?? t(d.kind)}: {money(d.amount)}</li>)}</ul>}
    <table className="portal-table">
      <thead><tr><th>#</th><th>{t('Item')}</th><th>{t('This bill')}</th><th>{t('Up to date')}</th><th>{t('Amount')}</th></tr></thead>
      <tbody>{(record.items ?? []).map((i) => <tr key={i.lineNo}>
        <td>{i.lineNo}</td><td>{i.description}</td><td>{qty(i.thisQuantity, i.uom)}</td><td>{qty(i.cumulativeQuantity, i.uom)}</td><td>{money(i.thisAmount)}</td>
      </tr>)}</tbody>
    </table>
  </>;
}

function Statement({ data }) {
  const { t, money, date } = useSupplierLocale();
  return <>
    <Amounts rows={[['Gross', data.totals.gross], ['Deductions', data.totals.deductions], ['Net', data.totals.net]]} />
    {data.totals.byKind.length > 0 && <ul>{data.totals.byKind.map((d) => <li key={d.kind}>{d.label ?? t(d.kind)}: {money(d.amount)}</li>)}</ul>}
    {!data.paymentsIncluded && <p role="note">{t('Payments made are not shown in this statement yet.')}</p>}
    <table className="portal-table">
      <thead><tr><th>{t('Bill')}</th><th>{t('Period')}</th><th>{t('Gross')}</th><th>{t('Net')}</th><th>{t('Payable')}</th></tr></thead>
      <tbody>{data.bills.map((b) => <tr key={b.id}>
        <td>{b.billNo}</td><td>{date(b.periodTo)}</td><td>{money(b.gross)}</td><td>{money(b.net)}</td><td>{t(b.paymentState ?? '—')}</td>
      </tr>)}</tbody>
    </table>
  </>;
}

function ComplianceReturn({ record, send, busy }) {
  const { t, date } = useSupplierLocale();
  return <form className="portal-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const items = record.items.map((i) => ({
      code: i.code, status: fields.get(`${i.code}-status`), ref: fields.get(`${i.code}-ref`) || null,
      validUntil: fields.get(`${i.code}-validUntil`) || null, note: fields.get(`${i.code}-note`) || null,
    }));
    send('PUT', `/compliance/${record.id}/items`, { version: record.version, items }, 'Compliance return saved.', false);
  }}>
    <p>{record.period} · {t('Due')} {date(record.dueDate)} · {t(record.state)}</p>
    {record.verifyNote && <p role="alert">{t('Returned for correction')}: {record.verifyNote}</p>}
    {record.items.map((i) => <fieldset key={i.code} className="portal-form" disabled={!record.canEdit}>
      <legend>{t(i.code)}</legend>
      <label>{t('Status')}<select name={`${i.code}-status`} defaultValue={i.status ?? 'MISSING'}>
        {['OK', 'MISSING', 'NA'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
      </select></label>
      <label>{t('Reference')}<input name={`${i.code}-ref`} defaultValue={i.ref ?? ''} maxLength={60} /></label>
      <label>{t('Valid until')}<input name={`${i.code}-validUntil`} type="date" defaultValue={i.validUntil ?? ''} /></label>
      <label>{t('Note')}<input name={`${i.code}-note`} defaultValue={i.note ?? ''} maxLength={300} /></label>
    </fieldset>)}
    {record.canEdit && <>
      <button className="btn" disabled={busy}>{t('Save')}</button>
      <button type="button" className="btn btn-primary" disabled={busy}
        onClick={() => send('POST', `/compliance/${record.id}/submit`, { version: record.version }, 'Compliance return submitted.')}>{t('Submit for verification')}</button>
    </>}
  </form>;
}

function Snag({ snag, send, busy, auth }) {
  const { t, date } = useSupplierLocale();
  const [fileId, setFileId] = useState(null);
  return <li className="portal-item">
    <strong>{snag.docNo}</strong> <span>{snag.projectCode} · {snag.unitRef} · {t(snag.priority)} · {t(snag.status)} · {t('Due')} {date(snag.dueDate)}</span>
    <p>{snag.description}</p>
    {snag.canRectify && <form className="portal-form" onSubmit={(event) => {
      event.preventDefault();
      const note = new FormData(event.currentTarget).get('note');
      send('POST', `/snags/${snag.id}/rectified`, { version: snag.version, fileIds: [fileId], ...(note ? { note } : {}) }, 'Marked as rectified.');
    }}>
      <SupplierUpload auth={auth} base={BASE} accept=".pdf,application/pdf" label={t('Photo after rectification')} onChange={setFileId} />
      <label>{t('Note')}<input name="note" maxLength={500} /></label>
      <button className="btn btn-primary" disabled={busy || !fileId}>{t('Mark as rectified')}</button>
    </form>}
  </li>;
}

function SubcontractorWorkspace({ kind, api, session, onSessionEnd }) {
  const { t, date, money, qty } = useSupplierLocale();
  const [data, setData] = useState(null);
  const [record, setRecord] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(null);
  /** P768: a session the server no longer knows returns the portal to signing in; any other failure is said here, in the portal's words where the server gave none. */
  const fail = (err) => { if (err?.status === 401 && onSessionEnd) { onSessionEnd(); return; } setError(portalFailure(err, t)); };
  const [notice, setNotice] = useState('');
  const retry = useRef(null);
  const auth = `Bearer ${session}`;
  const path = PATHS[kind];
  const get = async (url) => (await api.get(`${BASE}${url}`, { headers: { Authorization: auth } })).data;

  useEffect(() => {
    const controller = new AbortController();
    api.get(`${BASE}${path}`, { signal: controller.signal, headers: { Authorization: auth } }).then((result) => {
      setData(result.data);
      setBusy(false);
    }).catch((err) => { if (!controller.signal.aborted) { fail(err); setBusy(false); } });
    return () => controller.abort();
  }, [api, auth, path]);

  async function run(action) {
    setBusy(true);
    setError(null);
    try { await action(); } catch (err) { fail(err); } finally { setBusy(false); }
  }
  /** A change, with one idempotency key per distinct request so a retry after a lost answer is not applied twice. */
  function send(method, url, body, message, once = true) {
    void run(async () => {
      const signature = JSON.stringify([method, url, body]);
      if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
      const headers = { Authorization: auth, ...(once ? { 'Idempotency-Key': retry.current.key } : {}) };
      if (method === 'PUT') await api.put(`${BASE}${url}`, body, { headers });
      else await api.post(`${BASE}${url}`, body, { headers });
      retry.current = null;
      setNotice(t(message));
      setData(await get(path));
      if (record) setRecord(await get(`${path}/${record.id}`));
    });
  }
  const open = (id) => { setNotice(''); void run(async () => setRecord(await get(`${path}/${id}`))); };

  return <Card title={t(TITLES[kind])}>
    {error && <div role="alert"><p>{error.message}{error.correlationId ? ` · ${error.correlationId}` : ''}</p>
      {Array.isArray(error.details) && <ul>{error.details.map((d, n) => <li key={n}>{d.message}</li>)}</ul>}</div>}
    {notice && <p role="status">{notice}</p>}
    {busy && <p role="status">{t('Loading…')}</p>}
    {record ? <>
      <button className="btn" disabled={busy} onClick={() => { setRecord(null); setNotice(''); }}>{t('Back to list')}</button>
      <h2>{record.woNo ?? record.billNo ?? record.docNo}</h2>
      {kind === 'sub-work-orders' && <WorkOrder record={record} />}
      {kind === 'sub-bills' && <Bill record={record} />}
      {kind === 'sub-compliance' && <ComplianceReturn key={record.version} record={record} send={send} busy={busy} />}
    </> : data && <>
      {Array.isArray(data) && data.length === 0 && <p>{t('No records to show.')}</p>}
      {kind === 'sub-work-orders' && <ul className="portal-items">{data.map((w) => <li key={w.id} className="portal-item">
        <button className="btn" type="button" disabled={busy} onClick={() => open(w.id)}>{w.woNo}</button>
        <span>{w.title} · {w.projectCode} · {t(w.state)} · {money(w.value)}</span>
      </li>)}</ul>}
      {kind === 'sub-measurements' && <ul className="portal-items">{data.map((m) => <li key={m.id} className="portal-item">
        <strong>{m.docNo}</strong> <span>{m.woNo} · {m.item} · {qty(m.quantity, m.uom)} · {date(m.measuredOn)} · {t(m.status)}</span>
        {m.canSign && <button className="btn btn-primary" type="button" disabled={busy}
          onClick={() => send('POST', `/measurements/${m.id}/sign`, { version: m.version }, 'Measurement signed.')}>{t('Sign measurement')}</button>}
      </li>)}</ul>}
      {kind === 'sub-bills' && <ul className="portal-items">{data.map((b) => <li key={b.id} className="portal-item">
        <button className="btn" type="button" disabled={busy} onClick={() => open(b.id)}>{b.billNo}</button>
        <span>{b.woNo} · {date(b.periodTo)} · {money(b.net)} · {t(b.status)}</span>
      </li>)}</ul>}
      {kind === 'sub-statement' && <Statement data={data} />}
      {kind === 'sub-compliance' && <ul className="portal-items">{data.map((c) => <li key={c.id} className="portal-item">
        <button className="btn" type="button" disabled={busy} onClick={() => open(c.id)}>{c.docNo}</button>
        <span>{c.projectCode} · {c.period} · {t(c.state)}{c.missingMandatory ? ` · ${t('Missing mandatory items')}: ${c.missingMandatory}` : ''}</span>
      </li>)}</ul>}
      {kind === 'sub-workers' && <>
        {data.workers.length === 0 && <p>{t('No records to show.')}</p>}
        <table className="portal-table">
          <thead><tr><th>{t('Worker')}</th><th>{t('Trade')}</th><th>{t('Induction')}</th><th>{t('Medical valid until')}</th></tr></thead>
          <tbody>{data.workers.map((w) => <tr key={w.code}><td>{w.name} ({w.code})</td><td>{w.trade}</td><td>{t(w.induction ?? '—')}</td><td>{date(w.medicalValidUntil)}</td></tr>)}</tbody>
        </table>
        <h3>{t('Committed labour')}</h3>
        <ul>{data.manpower.map((m, n) => <li key={n}>{m.projectCode} · {m.trade} · {m.committed} · {date(m.fromDate)} – {date(m.toDate)}</li>)}</ul>
        <p role="note">{t('To add a worker, contact the site labour office.')}</p>
      </>}
      {kind === 'sub-snags' && <ul className="portal-items">{data.map((s) => <Snag key={`${s.id}-${s.version}`} snag={s} send={send} busy={busy} auth={auth} />)}</ul>}
    </>}
  </Card>;
}

export default function LocalizedSubcontractorWorkspace({ language, ...props }) {
  return <SupplierLanguage.Provider value={language}><SubcontractorWorkspace {...props} /></SupplierLanguage.Provider>;
}
