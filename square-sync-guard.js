const crypto = require('node:crypto');

// A timed-out HTTP caller must never release this lock: only the actual job can.
function createSyncGate({ intervalMs, failureBackoffMs, now = Date.now }) {
  let active = null;
  let manual = false;
  let nextRun = 0;
  function runAuto(job) {
    if (active) return active;
    if (manual || now() < nextRun) return Promise.resolve({ skipped: true });
    let succeeded = false;
    active = Promise.resolve().then(job).then((value) => {
      succeeded = true;
      return value;
    }).finally(() => {
      nextRun = now() + (succeeded ? intervalMs : failureBackoffMs);
      active = null;
    });
    return active;
  }
  function tryAcquireManual() {
    if (active || manual) return null;
    manual = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      manual = false;
      nextRun = now() + intervalMs;
    };
  }
  return { runAuto, tryAcquireManual };
}

function canonical(value) {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined)
      .map(key => [key, canonical(value[key])]));
  }
  return value;
}

function createOrderFingerprintCache({ maxEntries, ttlMs, now = Date.now }) {
  const entries = new Map();
  function fingerprint(order, employee) {
    return crypto.createHash('sha256').update(JSON.stringify(canonical({order, employee}))).digest('hex');
  }
  function matches(id, digest) {
    const entry = entries.get(id);
    return Boolean(entry && entry.digest === digest && now() - entry.at < ttlMs);
  }
  function record(id, digest) {
    entries.delete(id);
    entries.set(id, {digest, at: now()});
    while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
  }
  return { fingerprint, matches, record, invalidate: (id) => entries.delete(id) };
}
// Share overlapping reads and hold a successful snapshot for less than a screen poll.
function createReadGate({ ttlMs, now = Date.now }) {
  let active = null, cached, validUntil = -1;
  return function run(read) {
    if (active) return active;
    if (now() < validUntil) return Promise.resolve(cached);
    active = Promise.resolve().then(read).then(value => {
      cached = value; validUntil = now() + ttlMs; return value;
    }).finally(() => { active = null; });
    return active;
  };
}
module.exports = {createSyncGate, createOrderFingerprintCache, createReadGate};
