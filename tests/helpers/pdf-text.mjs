// PACK-36: the text of a PDF as pdf.js reads it (from the ToUnicode maps), without spaces and zero-width characters, page by page.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdfjs = await import(require.resolve('pdfjs-dist/legacy/build/pdf.mjs'));
export const squash = (s) => String(s).replace(/\s|[\u200b-\u200d]/g, '');
export async function pdfText(buf, { password } = {}) {
  // PACK-59: `password` opens a protected PDF (the payslip) the way the employee does
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: false, ...(password ? { password } : {}) }).promise; const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) pages.push(squash((await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str ?? '').join('')));
  return { count: doc.numPages, pages, all: pages.join('') };
}
