import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { databaseChecksums, encryptFile, sha256File } from '../../platform/backup/index.js';

// The same checks apply to an on-demand copy and to a scheduled recovery point.
export function copyAndVerify(db, { file, encPath, secret }) {
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const copy = new DatabaseSync(file, { readOnly: true });
  let sums, migration;
  try {
    if (!copy.prepare('PRAGMA integrity_check').all().every(r => r.integrity_check === 'ok')) {
      throw new Error("The copy failed SQLite's integrity check.");
    }
    sums = databaseChecksums(copy);
    // Record the version in the snapshot even if the live database changes while the copy is checked.
    migration = copy.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'core_schema_migrations'").get()
      ? copy.prepare('SELECT MAX(id) AS v FROM core_schema_migrations').get().v : null;
  } finally { copy.close(); }
  const plainSha = sha256File(file);
  const encSha = encryptFile(file, encPath, secret);
  if (sha256File(encPath) !== encSha) throw new Error('The off-site copy does not match after it was written.');
  return { sums, migration, plainSha, encSha };
}

// A scheduled snapshot is a single installation job. Only the parent updates the job, backup record and event log.
export function scheduleCopy(source, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./backup-worker.mjs', import.meta.url), {
      workerData: { source, options }, env: {},
    });
    let result;
    worker.once('message', value => { result = value; });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (code === 0 && result) resolve(result);
      else reject(new Error(`Snapshot worker stopped without completing verification (exit ${code}).`));
    });
  });
}
