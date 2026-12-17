import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { copyAndVerify } from './backup-copy.mjs';

export function copySnapshotFromFile(source, options) {
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    return copyAndVerify(db, options);
  } finally { db.close(); }
}

if (parentPort) parentPort.postMessage(copySnapshotFromFile(workerData.source, workerData.options));
