import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

// PACK-60: e-mail by SMTP to the company's own relay or a provider's (Amazon SES, SendGrid, Zoho, Microsoft 365, Postfix), without a library.
// One message per connection: connect (TLS from the start on port 465, or STARTTLS on 587), EHLO, AUTH PLAIN or LOGIN, MAIL FROM, RCPT TO for each
// address, DATA, QUIT. The text is UTF-8 in base64 and the subject is an RFC 2047 word, so Telugu and Hindi arrive as written. A 4xx reply is
// worth trying again (the server is busy or greylisting); a 5xx reply is final (an unknown address, a refused sender).
// SPF, DKIM and DMARC are set at the domain and the relay, not here: docs/erp/runbooks/email-deliverability.md.

export class SmtpError extends Error {
  constructor(message, { code = null, retryable = false } = {}) { super(message); this.name = 'SmtpError'; this.code = code; this.retryable = retryable; }
}

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
/** A header value: plain when it is printable ASCII, else an encoded word (RFC 2047), split so no line runs long. */
export function encodeHeader(value) {
  const v = String(value ?? '');
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  const words = []; let chunk = '';
  for (const ch of v) { if (Buffer.byteLength(chunk + ch, 'utf8') > 45) { words.push(chunk); chunk = ''; } chunk += ch; }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${b64(w)}?=`).join('\r\n ');
}
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const addr = (a) => String(a).replace(/[\r\n<>]/g, '');

/** The message as it goes on the wire (headers, a blank line, the body in base64). */
export function buildMessage({ from, fromName, to, subject, text, replyTo = null, messageId, date = new Date() }) {
  const headers = [
    `From: ${fromName ? `${encodeHeader(fromName)} <${addr(from)}>` : `<${addr(from)}>`}`,
    `To: ${to.map((t) => `<${addr(t)}>`).join(', ')}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${messageId}>`,
    ...(replyTo ? [`Reply-To: <${addr(replyTo)}>`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${wrap76(b64(text))}`;
}

/**
 * Send one message. `server`: { host, port, security: 'tls' | 'starttls' | 'none', username?, password?, heloName?, timeoutMs?, rejectUnauthorized? }.
 * Resolves { messageId, response } (the server's last 250 line, which names the queue id); rejects with SmtpError.
 */
export function sendMail(server, mail) {
  const { host, port, security = 'starttls', username = null, password = null, heloName = 'erp.local', timeoutMs = 30_000, rejectUnauthorized = true } = server;
  const domain = String(mail.from).split('@')[1] ?? 'erp.local';
  const messageId = mail.messageId ?? `${Date.now().toString(36)}.${randomBytes(8).toString('hex')}@${domain}`;
  return new Promise((resolve, reject) => {
    let socket; let buffer = ''; let waiting = null; let settled = false;
    const finish = (fn, v) => { if (settled) return; settled = true; try { socket?.destroy(); } catch { /* closed */ } fn(v); };
    const fail = (err) => finish(reject, err instanceof SmtpError ? err : new SmtpError(`The mail server could not be reached: ${err?.code ?? err?.message ?? err}.`, { retryable: true }));
    const onData = (d) => {
      buffer += d.toString('utf8');
      // a reply is complete at a line "NNN text" (a "NNN-text" line means more follows)
      const lines = buffer.split('\r\n');
      const done = lines.findIndex((l) => /^\d{3}(?: |$)/.test(l));
      if (done < 0 || !waiting) return;
      const reply = lines.slice(0, done + 1); buffer = lines.slice(done + 1).join('\r\n');
      const w = waiting; waiting = null; w({ code: Number(reply.at(-1).slice(0, 3)), lines: reply });
    };
    const attach = (s) => { s.on('data', onData); s.on('error', fail); s.setTimeout(timeoutMs, () => fail(new SmtpError('The mail server did not answer in time.', { retryable: true }))); };
    const read = () => new Promise((res) => { waiting = res; onData(Buffer.alloc(0)); });
    const cmd = async (line, expect, what) => {
      if (line !== null) socket.write(`${line}\r\n`);
      const r = await read();
      if (!expect.includes(r.code)) throw new SmtpError(`The mail server refused ${what}: ${r.lines.at(-1)}`, { code: r.code, retryable: r.code >= 400 && r.code < 500 });
      return r;
    };
    const run = async () => {
      await cmd(null, [220], 'the connection');
      let ehlo = await cmd(`EHLO ${heloName}`, [250], 'EHLO');
      if (security === 'starttls') {
        if (!ehlo.lines.some((l) => /STARTTLS/i.test(l))) throw new SmtpError('The mail server does not offer STARTTLS; the message is not sent in the clear.', { retryable: false });
        await cmd('STARTTLS', [220], 'STARTTLS');
        socket.removeListener('data', onData);
        socket = await new Promise((res, rej) => { const t = tls.connect({ socket, servername: host, rejectUnauthorized }, () => res(t)); t.once('error', rej); });
        attach(socket);
        ehlo = await cmd(`EHLO ${heloName}`, [250], 'EHLO');
      }
      if (username) {
        const caps = ehlo.lines.join(' ');
        if (/AUTH[ =][^\r\n]*PLAIN/i.test(caps)) await cmd(`AUTH PLAIN ${Buffer.from(`\0${username}\0${password ?? ''}`, 'utf8').toString('base64')}`, [235], 'the sign-in');
        else { await cmd('AUTH LOGIN', [334], 'the sign-in'); await cmd(b64(username), [334], 'the sign-in'); await cmd(b64(password ?? ''), [235], 'the sign-in'); }
      }
      await cmd(`MAIL FROM:<${addr(mail.from)}>`, [250], 'the sender');
      for (const t of mail.to) await cmd(`RCPT TO:<${addr(t)}>`, [250, 251], `the address ${t}`);
      await cmd('DATA', [354], 'the message');
      const body = buildMessage({ ...mail, messageId }).replace(/^\./gm, '..'); // a line starting with a dot is doubled (RFC 5321 4.5.2)
      const accepted = await cmd(`${body}\r\n.`, [250], 'the message');
      // the message is accepted; say goodbye and wait for the 221 (a server that hangs up first is no failure)
      await Promise.race([cmd('QUIT', [221], 'QUIT').catch(() => null), new Promise((r) => setTimeout(r, 2000))]);
      finish(resolve, { messageId, response: accepted.lines.at(-1) });
    };
    const onConnect = () => run().catch(fail);
    try {
      socket = security === 'tls' ? tls.connect({ host, port, servername: host, rejectUnauthorized }, onConnect) : net.connect({ host, port }, onConnect);
      attach(socket);
    } catch (err) { fail(err); }
  });
}
