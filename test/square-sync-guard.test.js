const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyncGate, createOrderFingerprintCache } = require('../square-sync-guard');

test('hundreds of overlapping refreshes share a single actual synchronization even after a caller timeout', async () => {
  let clock = 0, count = 0, finish;
  const gate = createSyncGate({intervalMs: 60_000, failureBackoffMs: 120_000, now: () => clock});
  const job = () => { count++; return new Promise(resolve => { finish = resolve; }); };
  const pending = gate.runAuto(job);
  await Promise.resolve();
  clock = 300_000;
  for (let n = 0; n < 400; n++) assert.equal(gate.runAuto(job), pending);
  assert.equal(gate.tryAcquireManual(), null);
  assert.equal(count, 1);
  finish(); await pending;
  await gate.runAuto(job); assert.equal(count, 1);
  clock += 59_999; await gate.runAuto(job); assert.equal(count, 1);
  clock++; const next = gate.runAuto(job); await Promise.resolve(); assert.equal(count, 2); finish(); await next;
});

test('failure backoff and manual gate prevent overlap without permanently blocking new orders', async () => {
  let clock = 0, count = 0;
  const gate = createSyncGate({intervalMs: 60_000, failureBackoffMs: 120_000, now: () => clock});
  await assert.rejects(gate.runAuto(async () => { count++; throw new Error('temporary backend failure'); }));
  clock = 119_999; await gate.runAuto(async () => { count++; }); assert.equal(count, 1);
  const release = gate.tryAcquireManual(); assert.equal(typeof release, 'function');
  assert.equal(gate.tryAcquireManual(), null);
  clock += 100_000; await gate.runAuto(async () => { count++; }); assert.equal(count, 1);
  release(); release(); clock += 60_000; await gate.runAuto(async () => { count++; }); assert.equal(count, 2);
});

test('unchanged fingerprint skips only successful stored work; edited orders, staff attribution, expiration and manual invalidation recheck', () => {
  let clock = 0;
  const cache = createOrderFingerprintCache({maxEntries: 2, ttlMs: 100, now: () => clock});
  const order = {id:'a', version:1n, lineItems:[{name:'Latte', quantity:'1'}]};
  const digest = cache.fingerprint(order, 'employee');
  assert.equal(cache.matches('a', digest), false); // Failed write retry remains eligible.
  cache.record('a', digest);
  assert.equal(cache.matches('a', cache.fingerprint({lineItems:order.lineItems, id:'a', version:1n}, 'employee')), true);
  assert.equal(cache.matches('a', cache.fingerprint({...order, version:2n}, 'employee')), false);
  assert.equal(cache.matches('a', cache.fingerprint({...order, lineItems:[{name:'Latte', quantity:'2'}]}, 'employee')), false);
  assert.equal(cache.matches('a', cache.fingerprint(order, 'different')), false);
  cache.invalidate('a'); assert.equal(cache.matches('a', digest), false);
  cache.record('a', digest); clock = 100; assert.equal(cache.matches('a', digest), false);
  cache.record('a', digest); cache.record('b', 'b'); cache.record('c','c'); assert.equal(cache.matches('a', digest), false);
});

test('parallel display reads share one paginated load, then refresh after the short cache',async()=>{
  let clock=0, calls=0, finish;
  const readGate=require('../square-sync-guard').createReadGate({ttlMs:2000,now:()=>clock});
  const read=()=>{calls++;return new Promise(resolve=>{finish=resolve})};
  const first=readGate(read);await Promise.resolve();
  for(let i=0;i<200;i++)assert.equal(readGate(read),first);
  finish(['one']);assert.deepEqual(await first,['one']);
  clock=1999;assert.deepEqual(await readGate(read),['one']);assert.equal(calls,1);
  clock=2000;const second=readGate(read);await Promise.resolve();assert.equal(calls,2);finish(['one','new']);assert.deepEqual(await second,['one','new']);
});
