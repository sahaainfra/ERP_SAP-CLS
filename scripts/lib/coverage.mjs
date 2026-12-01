import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Parse lcov text into { file: { found, hit } } using line coverage (DA records). */
export function parseLcov(text) {
  const files = {};
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('SF:')) {
      current = line.slice(3).replace(/\\/g, '/');
      files[current] = { found: 0, hit: 0 };
    } else if (line.startsWith('DA:') && current) {
      const hits = Number(line.slice(3).split(',')[1]);
      files[current].found += 1;
      if (hits > 0) files[current].hit += 1;
    } else if (line === 'end_of_record') {
      current = null;
    }
  }
  return files;
}

/**
 * Gate coverage of the changed files (FR-02). Only files that appear in the coverage data and match
 * `include` are judged; a changed file with no coverage data counts as 0 %. Returns { failures, checked }.
 */
// Gated: server and shared code, script libraries, and the client platform files that are plain JavaScript
// (React components are covered by the E2E suite). The server entry point runs as its own process.
export const GATED = /^(src\/(server|shared)|scripts\/lib)\/.+\.m?js$|^src\/client\/platform\/(api\/client|shell\/registry|markdown|format|query\/keys)\.js$/;
export function gateCoverage({ lcov, changed, minPercent, include = (f) => GATED.test(f) && f !== 'src/server/index.js' }) {
  const cov = parseLcov(lcov);
  const byRelative = new Map();
  for (const [abs, v] of Object.entries(cov)) {
    const i = abs.search(/(src\/(server|shared|client\/platform)|scripts\/lib)\//);
    if (i >= 0) byRelative.set(abs.slice(i), v);
  }
  const checked = [];
  const failures = [];
  for (const f of changed.map((x) => x.replace(/\\/g, '/')).filter(include)) {
    const v = byRelative.get(f);
    const percent = v && v.found ? (100 * v.hit) / v.found : 0;
    checked.push({ file: f, percent: Math.round(percent * 10) / 10 });
    if (percent < minPercent) failures.push({ file: f, percent: Math.round(percent * 10) / 10, minPercent });
  }
  return { failures, checked };
}

/** Files changed against a base ref; null when the ref does not exist (caller falls back to all files). */
export function changedFiles(root, base) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map((l) => l.slice(3).trim().split(' -> ').pop().replace(/^"|"$/g, ''));
    // A renamed or deleted file is reported under its old name too; only files that still exist can be judged.
    return [...new Set([...out.split('\n').filter(Boolean), ...dirty])].filter((f) => existsSync(join(root, f)));
  } catch {
    return null;
  }
}

/**
 * PACK-47: merge the lcov reports of the unit-test shards into one, as if one run had made it. A line counts as hit when any shard hit it
 * (hits are added); branches likewise; the summary lines (LF/LH, BRF/BRH, FNF/FNH) are worked out again from the merged detail.
 * @param {string[]} texts
 */
export function mergeLcov(texts) {
  /** @type {Map<string, { da: Map<string, number>, brda: Map<string, number>, fn: Map<string, string>, fnda: Map<string, number> }>} */
  const files = new Map();
  for (const text of texts) {
    let f = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('SF:')) {
        const name = line.slice(3).replace(/\\/g, '/');
        if (!files.has(name)) files.set(name, { da: new Map(), brda: new Map(), fn: new Map(), fnda: new Map() });
        f = files.get(name);
      } else if (!f) continue;
      else if (line.startsWith('DA:')) { const [n, h] = line.slice(3).split(','); f.da.set(n, (f.da.get(n) ?? 0) + Number(h)); }
      else if (line.startsWith('BRDA:')) { const parts = line.slice(5).split(','); const k = parts.slice(0, 3).join(','); const h = parts[3] === '-' ? 0 : Number(parts[3]); f.brda.set(k, (f.brda.get(k) ?? 0) + h); }
      else if (line.startsWith('FN:')) { const [n, ...name] = line.slice(3).split(','); f.fn.set(name.join(','), n); }
      else if (line.startsWith('FNDA:')) { const [h, ...name] = line.slice(5).split(','); const k = name.join(','); f.fnda.set(k, (f.fnda.get(k) ?? 0) + Number(h)); }
      else if (line === 'end_of_record') f = null;
    }
  }
  const out = [];
  for (const [name, f] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    out.push('TN:', `SF:${name}`);
    for (const [fname, n] of f.fn) out.push(`FN:${n},${fname}`);
    for (const [fname, h] of f.fnda) out.push(`FNDA:${h},${fname}`);
    out.push(`FNF:${f.fn.size}`, `FNH:${[...f.fnda.values()].filter((h) => h > 0).length}`);
    for (const [k, h] of [...f.brda.entries()].sort(([a], [b]) => Number(a.split(',')[0]) - Number(b.split(',')[0]))) out.push(`BRDA:${k},${h}`);
    out.push(`BRF:${f.brda.size}`, `BRH:${[...f.brda.values()].filter((h) => h > 0).length}`);
    for (const [n, h] of [...f.da.entries()].sort(([a], [b]) => Number(a) - Number(b))) out.push(`DA:${n},${h}`);
    out.push(`LF:${f.da.size}`, `LH:${[...f.da.values()].filter((h) => h > 0).length}`, 'end_of_record');
  }
  return `${out.join('\n')}\n`;
}

/**
 * PACK-47: the test files of shard `index` (1-based) of `count`, balanced by weight (the measured seconds of a file when
 * tests/test-durations.json names it, else its size in bytes scaled to seconds): the heaviest file goes to the lightest shard first.
 * Every file lands in exactly one shard, and the split does not depend on the order the files are listed in.
 * @param {{ file: string, weight: number }[]} files @param {number} index @param {number} count
 */
export function shardFiles(files, index, count) {
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(index) || index < 1 || index > count) throw new RangeError(`Shard ${index}/${count} does not exist`);
  const sorted = [...files].sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file));
  const loads = Array.from({ length: count }, () => ({ total: 0, files: [] }));
  for (const f of sorted) { const lightest = loads.reduce((m, l, i) => (l.total < loads[m].total ? i : m), 0); loads[lightest].total += f.weight; loads[lightest].files.push(f.file); }
  return loads[index - 1].files.sort();
}
