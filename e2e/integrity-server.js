// A native Node worker keeps the server module graph out of Playwright's test
// transformer. The worker owns the listening socket and the in-memory database.
import { parentPort } from 'node:worker_threads';
import { startApi } from '../tests/helpers.js';

const api = await startApi();
parentPort.ref(); // startApi unrefs its HTTP listener. Stay alive until the suite tears down the worker.
parentPort.postMessage(api.base);
