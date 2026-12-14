import { workerData, parentPort } from "node:worker_threads";
// Deterministic parser-stall/OOM fixtures; never reached by application workers.
if (workerData[0] === 1) {
  while (true) {
    /* CPU stall */
  }
}
if (workerData[0] === 2) {
  const chunks = [];
  while (true) chunks.push(new Array(1048576).fill(42));
}
parentPort.postMessage("valid");
