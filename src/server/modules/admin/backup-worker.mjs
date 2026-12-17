import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { copyAndVerify } from './backup-copy.mjs';

const db = new DatabaseSync(workerData.source, { readOnly: true });
try {
  db.exec('PRAGMA busy_timeout = 10000');
  parentPort.postMessage(copyAndVerify(db, workerData.options));
} finally { db.close(); }
