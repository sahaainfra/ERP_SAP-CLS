import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLayer, checkOverlay } from '../src/client/modules/proj/checks.js';
import { checkDistribute, checkDrawingEdit, checkNewDrawing, checkNewTransmittal, checkResponses, checkRevision } from '../src/client/modules/engg/checks.js';

// P331 and P335-P338: the checks the layer, overlay, drawing and transmittal pages say before anything is sent mirror the server's (proj/validators.js part 10.07, engg/validators.js and
// engg/transmittals.js part 11.01). Each returns the field and a key the page words; an empty result means the page sends and the server decides.
const GEO = JSON.stringify({ type: 'FeatureCollection', features: [] });

test('P331 a layer', () => {
  assert.deepEqual(checkLayer({ name: 'Site boundary', format: 'geojson', content: GEO }), {});
  assert.deepEqual(checkLayer({ name: 'Camp', format: 'kml', content: '<kml></kml>' }), {});
  assert.deepEqual(checkLayer({ name: 'S', format: 'geojson', content: '' }), { name: 'name2', content: 'content' });
  assert.deepEqual(checkLayer({ name: 'Site boundary', format: 'geojson', content: '{"type": "Feature"' }), { content: 'geojson' });
  assert.deepEqual(checkLayer({ name: 'Site boundary', format: 'kml', content: 'x'.repeat(45001) }), { content: 'contentLong' });
});

test('P331 an overlay', () => {
  const ok = { name: 'Site plan rev A', imageUrl: 'https://example.com/plan.png', s: '18.50', w: '73.83', n: '18.55', e: '73.88', opacity: '70' };
  assert.deepEqual(checkOverlay(ok), {});
  assert.deepEqual(checkOverlay({ ...ok, imageUrl: 'data:image/png;base64,AAAA' }), {});
  assert.deepEqual(checkOverlay({ ...ok, imageUrl: 'ftp://x', s: '95', w: 'east', opacity: '4' }), { imageUrl: 'imageUrl', s: 'lat', w: 'lng', opacity: 'opacity' });
  assert.deepEqual(checkOverlay({ ...ok, n: '18.40', e: '73.80' }), { n: 'corners', e: 'corners' });
  assert.deepEqual(checkOverlay({ ...ok, name: '', opacity: '70.5' }), { name: 'name2', opacity: 'opacity' });
});

test('P335 a new drawing and P336 its details', () => {
  const ok = { projectId: '4', drawingNo: 'STR-101', title: 'Pier 4 reinforcement', plannedReceipt: '2026-12-01', label: 'A' };
  assert.deepEqual(checkNewDrawing(ok), {});
  assert.deepEqual(checkNewDrawing({ projectId: '', drawingNo: 'S', title: 'Pi', plannedReceipt: '01/12/2026', label: '' }), { projectId: 'project', drawingNo: 'drawingNo', title: 'title', plannedReceipt: 'date', label: 'revision' });
  assert.deepEqual(checkNewDrawing({ ...ok, label: 'REV-ABCDEFG' }), { label: 'revision' });
  assert.deepEqual(checkDrawingEdit({ title: 'Pier 4 reinforcement', plannedReceipt: '' }), {});
  assert.deepEqual(checkDrawingEdit({ title: ' x ', plannedReceipt: '2026-13' }), { title: 'title', plannedReceipt: 'date' });
});

test('P336 a new revision and controlled copies', () => {
  assert.deepEqual(checkRevision({ label: 'B', changeNote: 'Added starter bars' }), {});
  assert.deepEqual(checkRevision({ label: '', changeNote: 'bars' }), { label: 'revision', changeNote: 'changeNote' });
  assert.deepEqual(checkDistribute({ revisionId: '12', users: 'se1, se2' }), {});
  assert.deepEqual(checkDistribute({ revisionId: '', users: ' ' }), { revisionId: 'revisionPick', holders: 'holders' });
  assert.deepEqual(checkDistribute({ revisionId: '12', users: 'u'.repeat(61) }), { holders: 'holdersMany' });
});

test('P337 a new transmittal and P338 its responses', () => {
  assert.deepEqual(checkNewTransmittal({ projectId: '4', party: 'Mehta Associates', dueOn: '2026-12-21' }, 2), {});
  assert.deepEqual(checkNewTransmittal({ projectId: '', party: 'M', dueOn: '21-12-2026' }, 0), { projectId: 'project', party: 'party', dueOn: 'date', items: 'pick' });
  assert.deepEqual(checkNewTransmittal({ projectId: '4', party: 'Mehta Associates', dueOn: '' }, 101), { items: 'pickMany' });
  const items = [{ id: 1, responseCode: null }, { id: 2, responseCode: null }, { id: 3, responseCode: 'A' }];
  assert.deepEqual(checkResponses(items, { 1: { code: 'A' }, 2: { code: 'C', comments: 'Bearing seat level' } }), {});
  assert.deepEqual(checkResponses(items, {}), { responses: 'response' });
  assert.deepEqual(checkResponses(items, { 1: { code: 'B', comments: ' ' }, 2: { code: 'D' } }), { 'item.1': 'commentWhy', 'item.2': 'commentWhy' });
});
