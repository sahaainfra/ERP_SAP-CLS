// PACK-61 (25.04, ADR-815): the client's and the consultant's portal workspace. A review or a certification sent from here is a return to the
// project team (ptl_reviews): it does not certify a bill, close a snag or sign a handover; the team acts in the owning flow and closes the return.
import { useEffect, useRef, useState } from 'react';
import { SupplierLanguage, useSupplierLocale } from './SupplierLocale.js';
import { portalFailure } from './failure.js';
import { Card } from '../../platform/design/Card.jsx';

const BASE = '/portal/client';
const TITLES = { 'cli-dashboard': 'Project overview', 'cli-bills': 'Bills for certification', 'cli-snags': 'Snags', 'cli-handovers': 'Handovers', 'cli-returns': 'My returns' };
const PATHS = { 'cli-dashboard': '/dashboard', 'cli-bills': '/bills', 'cli-snags': '/snags', 'cli-handovers': '/handovers', 'cli-returns': '/returns' };
export const CLIENT_SECTIONS = Object.keys(TITLES).map((key) => [key, TITLES[key]]);

function MyReturn({ value }) {
  const { t } = useSupplierLocale();
  if (!value) return null;
  return <p className="portal-reference">{t('Your return')} {value.reference}: {t(value.decision)} · {t(value.status)}</p>;
}

/** Accept or reject with a reason; a rejection needs at least five characters, as the server checks. */
function Review({ url, send, busy, accept = true }) {
  const { t } = useSupplierLocale();
  return <form className="portal-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const decision = event.nativeEvent.submitter?.value ?? 'REJECT';
    const note = String(fields.get('note') ?? '').trim();
    send(url, { decision, ...(note ? { note } : {}) }, 'Your return was sent to the project team.');
  }}>
    <label>{t('Remarks')}<textarea name="note" maxLength={2000} /></label>
    {accept && <button className="btn" name="decision" value="ACCEPT" disabled={busy}>{t('Accept')}</button>}
    <button className="btn" name="decision" value="REJECT" disabled={busy}>{t('Return with remarks')}</button>
  </form>;
}

function Certify({ bill, send, busy }) {
  const { t } = useSupplierLocale();
  return <form className="portal-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const note = String(fields.get('note') ?? '').trim();
    send(`/bills/${bill.id}/certification`, { certifiedGross: Number(fields.get('certifiedGross')), certifiedNet: Number(fields.get('certifiedNet')), ...(note ? { note } : {}) },
      'Your certification was sent to the project team.');
  }}>
    <label>{t('Certified gross')}<input name="certifiedGross" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={bill.gross} /></label>
    <label>{t('Certified net')}<input name="certifiedNet" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={bill.net} /></label>
    <label>{t('Remarks')}<textarea name="note" maxLength={2000} /></label>
    <button className="btn btn-primary" disabled={busy}>{t('Send certification')}</button>
  </form>;
}

function ClientWorkspace({ kind, api, session, consultant, onSessionEnd }) {
  const { t, date, money } = useSupplierLocale();
  const [data, setData] = useState(null);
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

  function send(url, body, message) {
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const signature = JSON.stringify([url, body]);
        if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
        const result = await api.post(`${BASE}${url}`, body, { headers: { Authorization: auth, 'Idempotency-Key': retry.current.key } });
        retry.current = null;
        setNotice(`${t(message)} ${result.data.reference ?? ''}`.trim());
        setData(await get(path));
      } catch (err) { fail(err); } finally { setBusy(false); }
    })();
  }

  return <Card title={t(TITLES[kind])}>
    {error && <div role="alert"><p>{error.message}{error.correlationId ? ` · ${error.correlationId}` : ''}</p>
      {Array.isArray(error.details) && <ul>{error.details.map((d, n) => <li key={n}>{d.message}</li>)}</ul>}</div>}
    {notice && <p role="status">{notice}</p>}
    {busy && <p role="status">{t('Loading…')}</p>}
    {data && <>
      {Array.isArray(data) && data.length === 0 && <p>{t('No records to show.')}</p>}
      {kind === 'cli-dashboard' && <>
        <h2>{data.project.code} · {data.project.name}</h2>
        <dl className="portal-amounts">
          <div><dt>{t('Bills sent')}</dt><dd>{data.bills.sent}</dd></div>
          <div><dt>{t('Net billed')}</dt><dd>{money(data.bills.sentNet)}</dd></div>
          <div><dt>{t('Net certified')}</dt><dd>{money(data.bills.certifiedNet)}</dd></div>
          <div><dt>{t('Awaiting certification')}</dt><dd>{data.bills.awaitingCertification}</dd></div>
          <div><dt>{t('My open returns')}</dt><dd>{data.openReturns}</dd></div>
        </dl>
        <h3>{t('Snags')}</h3>
        <ul>{data.snags.map((s) => <li key={`${s.status}-${s.punchClass}`}>{t(s.status)} · {s.punchClass}: {s.count}</li>)}</ul>
        <h3>{t('Handovers')}</h3>
        <ul>{data.handovers.map((h) => <li key={h.status}>{t(h.status)}: {h.count}</li>)}</ul>
      </>}
      {kind === 'cli-bills' && <ul className="portal-items">{data.map((b) => <li key={b.id} className="portal-item">
        <strong>{b.billNo}</strong> <span>{t(b.type)} {b.seqNo} · {date(b.periodFrom)} – {date(b.periodTo)} · {t('Gross')} {money(b.gross)} · {t('Net')} {money(b.net)}</span>
        {b.certification && <p>{t('Certified')} {b.certification.certNo} · {date(b.certification.certDate)} · {money(b.certification.net)}</p>}
        <MyReturn value={b.myReturn} />
        {b.awaitingCertification && b.myReturn?.status !== 'OPEN' && (consultant
          ? <Certify bill={b} send={send} busy={busy} />
          : <Review url={`/bills/${b.id}/review`} send={send} busy={busy} />)}
      </li>)}</ul>}
      {kind === 'cli-snags' && <ul className="portal-items">{data.map((s) => <li key={s.id} className="portal-item">
        <strong>{s.docNo}</strong> <span>{s.unitRef} · {s.category} · {t(s.priority)} · {t(s.status)} · {t('Due')} {date(s.dueDate)}</span>
        <p>{s.description}</p>
        <MyReturn value={s.myReview} />
        {s.status !== 'CLOSED' && s.myReview?.status !== 'OPEN' && <Review url={`/snags/${s.id}/review`} send={send} busy={busy} accept={s.status === 'RECTIFIED'} />}
      </li>)}</ul>}
      {kind === 'cli-handovers' && <ul className="portal-items">{data.map((h) => <li key={h.id} className="portal-item">
        <strong>{h.docNo}</strong> <span>{h.title} · {h.area} · {date(h.plannedOn)} · {t(h.status)}</span>
        <MyReturn value={h.myReview} />
        {h.myReview?.status !== 'OPEN' && <Review url={`/handovers/${h.id}/review`} send={send} busy={busy} />}
      </li>)}</ul>}
      {kind === 'cli-returns' && <ul className="portal-items">{data.map((r) => <li key={r.reference} className="portal-item">
        <strong>{r.reference}</strong> <span>{t(r.entity)} · {t(r.decision)} · {t(r.status)} · {date(r.at)}</span>
        {r.certifiedNet != null && <p>{t('Certified net')} {money(r.certifiedNet)}</p>}
        {r.note && <p>{r.note}</p>}
        {r.closeNote && <p>{t('Project team')}: {r.closeNote}</p>}
      </li>)}</ul>}
    </>}
  </Card>;
}

export default function LocalizedClientWorkspace({ language, ...props }) {
  return <SupplierLanguage.Provider value={language}><ClientWorkspace {...props} /></SupplierLanguage.Provider>;
}
