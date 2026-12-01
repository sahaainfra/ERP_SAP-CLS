// PACK-56: the heavy tasks a worker of ./pool.js runs. Each is the same code the request thread ran before; it is loaded on the first task.
import { parentPort } from 'node:worker_threads';

process.env.ERP_IN_WORKER = '1'; // offload() runs inline here: a worker never sends work to another pool
const TASKS = {
  pdf: async (html, opts) => { const { renderPdfInline } = await import('../../modules/eng/tpl-pdf.js'); return renderPdfInline(html, opts); },
  people: async (buffer) => { const { peopleDetectInline } = await import('../../modules/ai/vision.js'); return peopleDetectInline(Buffer.from(buffer)); },
};

parentPort.on('message', async ({ id, kind, args }) => {
  try {
    let result = await TASKS[kind](...args);
    // a Buffer can be a view of Node's shared allocation pool, which must not be transferred: the bytes go in an array of their own
    if (result?.buffer instanceof Uint8Array) result = { ...result, buffer: new Uint8Array(result.buffer) };
    parentPort.postMessage({ id, ok: true, result }, result?.buffer instanceof Uint8Array ? [result.buffer.buffer] : []);
  } catch (e) { parentPort.postMessage({ id, ok: false, error: { message: String(e?.message ?? e), code: e?.code, status: e?.status } }); }
});
