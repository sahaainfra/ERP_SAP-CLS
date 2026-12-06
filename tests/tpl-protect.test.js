// D-973: opensWith read /O, /U, /P and /ID from the first match anywhere in the file; the random bytes of the encrypted streams, written
// before the /Encrypt dictionary, sometimes matched first and the right password was refused (about 1 file in 250 with a 200 KB font).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFRawStream } from 'pdf-lib';
import { opensWith, protectPdf, securityValues, PERMISSIONS } from '../src/server/modules/eng/tpl-protect.js';

async function protectedWithStream() {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.context.register(PDFRawStream.of(doc.context.obj({}), Buffer.alloc(4096, 0x41)));
  return protectPdf(await doc.save({ useObjectStreams: false }), 'E115081990');
}

test('D-973 the security values come from the /Encrypt object the trailer names, not from look-alikes in the encrypted streams', async () => {
  const pdf = await protectedWithStream();
  const text = pdf.toString('latin1');
  // overwrite encrypted stream bytes (same length, so every offset stays) with what the old regexes took first
  const decoy = Buffer.from(`/O <${'00'.repeat(32)}> /U <${'00'.repeat(32)}> /P 0 /ID [<${'00'.repeat(16)}>]`, 'latin1');
  const at = text.indexOf('stream', text.indexOf(' obj')) + 'stream'.length + 40;
  assert.ok(at < text.lastIndexOf('/Filter /Standard') && at + decoy.length < text.indexOf('endstream', at), 'the decoy sits inside a stream before the dictionary');
  decoy.copy(pdf, at);
  const v = securityValues(pdf);
  assert.equal(v.P, PERMISSIONS);
  assert.notEqual(v.O.toString('hex'), '00'.repeat(32));
  assert.ok(opensWith(pdf, 'E115081990'), 'the right password still opens it');
  assert.ok(!opensWith(pdf, 'E1'), 'a wrong one still does not');
});

test('D-973 a file that is not a protected PDF opens with nothing', async () => {
  const plain = Buffer.from(await (await PDFDocument.create()).save({ useObjectStreams: false }));
  assert.equal(securityValues(plain), null);
  assert.equal(opensWith(plain, 'x'), false);
  assert.equal(opensWith(Buffer.from('not a pdf'), 'x'), false);
});
