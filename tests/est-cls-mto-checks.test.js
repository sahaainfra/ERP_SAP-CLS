import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkBbsLines, checkPair, checkSheetHead, checkTakeoffLines } from '../src/client/modules/est/checks.js';
import { bendPreview, measurePreview } from '../src/client/modules/est/api.js';

// P291-P300: the checks said on the take-off, BBS and comparison pages before anything is sent mirror the server's (est/mto-validators.js, mto.js); the figures the BBS editor and the take-off sheet show while
// typing equal the frozen golden outputs (tests/fixtures/bbs.golden.json, IS 2502 shapes with the bend deductions 45° 1d, 90° 2d, 135° 3d; QS review of that file pending, D-872, D-873).
const TPL = [{ code: 'CONCRETE_VOLUME', dims: ['length', 'breadth', 'height'], uom: 'CUM' }, { code: 'PLASTER_AREA', dims: ['length', 'height'], uom: 'SQM' }, { code: 'DIRECT', dims: [], uom: null }];
const SHAPES = [{ code: '00', legs: { a: 1 }, hooks: 0, hookD: 0, bends: {} }, { code: '11', legs: { a: 1, b: 1 }, hooks: 0, hookD: 0, bends: { d90: 1 } }, { code: '21', legs: { a: 1, b: 1, c: 1 }, hooks: 0, hookD: 0, bends: { d90: 2 } },
  { code: '33', legs: { a: 1 }, hooks: 2, hookD: 9, bends: {} }, { code: '41', legs: { a: 1, b: 1, c: 1 }, hooks: 0, hookD: 0, bends: { d45: 4 } }, { code: '51', legs: { a: 2, b: 2 }, hooks: 2, hookD: 10, bends: { d90: 3 } },
  { code: '99', legs: { a: 1, b: 1, c: 1, d: 1 }, hooks: 0, hookD: 0, bends: {} }];
const DED = { d45: 1, d90: 2, d135: 3 };

test('P295, P297 the header of a new take-off sheet or schedule', () => {
  assert.deepEqual(checkSheetHead({ title: 'To', projectId: null, drawingRef: ' ', drawingRev: 'x'.repeat(21) }), { title: 'title3', projectId: 'project', drawingRef: 'drawing', drawingRev: 'rev20' });
  assert.deepEqual(checkSheetHead({ title: 'Tower A', projectId: 4, drawingRef: 'STR-A-201', drawingRev: '' }), {});
  assert.deepEqual(checkSheetHead({ title: 'Columns', projectId: 4, drawingRef: 'STR-1', member: '' }, { bbs: true }), { member: 'member' });
});

test('P295 the measurement lines', () => {
  const line = (x) => ({ boqItemRef: 'B.1', description: 'Columns C1', template: 'CONCRETE_VOLUME', nos: '4', length: '0.45', breadth: '0.3', height: '3.2', deduction: '0', quantity: '', uom: '', workItemId: 7, ...x });
  assert.deepEqual(checkTakeoffLines([line()], TPL), {});
  assert.deepEqual(checkTakeoffLines([line({ description: ' ', length: '', breadth: '-1' })], TPL), { 'lines.0.description': 'lineDescription', 'lines.0.length': 'dimension', 'lines.0.breadth': 'dimension' });
  // the deductions above the measured 1.728
  assert.deepEqual(checkTakeoffLines([line({ deduction: '1.729' })], TPL), { 'lines.0.deduction': 'deduction' });
  assert.deepEqual(checkTakeoffLines([line({ deduction: '1.728' })], TPL), {});
  // a line as given: its quantity; on a take-off (not an engineering MTO) its item
  assert.deepEqual(checkTakeoffLines([line({ template: 'DIRECT', quantity: '', workItemId: null })], TPL), { 'lines.0.quantity': 'qty', 'lines.0.template': 'measured', 'lines.0.uom': 'uom' });
  assert.deepEqual(checkTakeoffLines([line({ template: 'DIRECT', quantity: '12', uom: 'NOS', workItemId: null })], TPL, { kind: 'ENGINEERING' }), {});
  assert.deepEqual(checkTakeoffLines([line({ template: 'NONE' })], TPL), { 'lines.0.template': 'template' });
  // a plaster area needs no breadth
  assert.deepEqual(checkTakeoffLines([line({ template: 'PLASTER_AREA', breadth: '' })], TPL), {});
  // the quantities shown while typing: 4 x 0.45 x 0.3 x 3.2 = 1.728; 6 x 5 x 0.3 x 0.45 = 4.05
  assert.equal(measurePreview(TPL[0], line()), 1.728);
  assert.equal(measurePreview(TPL[0], line({ nos: '6', length: '5', breadth: '0.3', height: '0.45' })), 4.05);
  assert.equal(measurePreview(TPL[0], line({ height: '' })), null);
});

test('P297 the bar marks', () => {
  const mark = (x) => ({ member: 'C1', barMark: 'B1', dia: 12, shapeCode: '00', a: '6', b: '', c: '', d: '', membersCount: 10, barsEach: 10, ...x });
  assert.deepEqual(checkBbsLines([mark()], SHAPES), {});
  assert.deepEqual(checkBbsLines([mark(), mark()], SHAPES), { 'lines.1.barMark': 'markTwice' });
  assert.deepEqual(checkBbsLines([mark(), mark({ member: 'C2' })], SHAPES), {});
  assert.deepEqual(checkBbsLines([mark({ barMark: '', dia: 60, shapeCode: '51', a: '0.3', b: '', membersCount: 0, barsEach: 1.5 })], SHAPES), { 'lines.0.barMark': 'barMark', 'lines.0.dia': 'dia', 'lines.0.b': 'leg', 'lines.0.membersCount': 'bars', 'lines.0.barsEach': 'bars' });
  assert.deepEqual(checkBbsLines([mark({ shapeCode: 'ZZ' })], SHAPES), { 'lines.0.shapeCode': 'shape' });
  assert.deepEqual(checkBbsLines([mark({ a: '101' })], SHAPES), { 'lines.0.a': 'leg' });
});

test('P297 the figures shown while typing equal the golden outputs of every shape and diameter', () => {
  const golden = JSON.parse(readFileSync(new URL('./fixtures/bbs.golden.json', import.meta.url), 'utf8')).lines;
  const LINES = [
    { barMark: 'S00', dia: 12, shapeCode: '00', a: '6', membersCount: 10, barsEach: 10 }, { barMark: 'S11', dia: 16, shapeCode: '11', a: '3', b: '0.5', membersCount: 10, barsEach: 4 },
    { barMark: 'S21', dia: 20, shapeCode: '21', a: '0.6', b: '2.4', c: '0.6', membersCount: 6, barsEach: 5 }, { barMark: 'S33', dia: 10, shapeCode: '33', a: '3.2', membersCount: 4, barsEach: 6 },
    { barMark: 'S41', dia: 25, shapeCode: '41', a: '1.5', b: '0.707', c: '1.5', membersCount: 2, barsEach: 8 }, { barMark: 'S51', dia: 8, shapeCode: '51', a: '0.3', b: '0.45', membersCount: 30, barsEach: 1 },
    { barMark: 'S99', dia: 12, shapeCode: '99', a: '1.25', b: '0.4', c: '1.25', d: '0.3', membersCount: 1, barsEach: 12 },
    ...[6, 8, 10, 12, 16, 20, 25, 28, 32, 36, 40].map((dia) => ({ barMark: `W${dia}`, dia, shapeCode: '00', a: '12', membersCount: 1, barsEach: 1 })),
  ];
  for (const l of LINES) {
    const g = golden.find((x) => x.barMark === l.barMark); assert.ok(g, l.barMark);
    const p = bendPreview(SHAPES.find((s) => s.code === l.shapeCode), DED, l);
    assert.equal(p.nos, g.nos, `${l.barMark} bars`);
    assert.equal(p.cut.toFixed(3), g.cutLength, `${l.barMark} cut length`);
    assert.equal(p.total.toFixed(3), g.totalLength, `${l.barMark} total length`);
    assert.equal(p.unit.toFixed(3), g.unitWeight, `${l.barMark} unit weight`);
    assert.equal(p.weight.toFixed(3), g.weightKg, `${l.barMark} weight`);
  }
  // a leg not given yet: nothing worked out (the editor says which leg)
  assert.equal(bendPreview(SHAPES[5], DED, { dia: 8, a: '0.3', b: '', membersCount: 30, barsEach: 1 }), null);
});

test('P292 two versions to compare', () => {
  assert.equal(checkPair(3, 3), 'samePair');
  assert.equal(checkPair(3, 4), null);
  assert.equal(checkPair(null, 4), null);
});
