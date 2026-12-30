import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForDatabase } from '../dist/db-ready.js';
const err = (code) => Object.assign(new Error(code), { code });
test('startup retries only transient connection failures', async () => {
  let attempts = 0;
  const logged = [],
    delays = [];
  await waitForDatabase(
    async () => {
      if (++attempts < 3) throw err('EAI_AGAIN');
    },
    { sleep: async (ms) => delays.push(ms), log: (e) => logged.push(e) },
  );
  assert.deepEqual(delays, [1500, 1500]);
  assert.equal(attempts, 3);
  assert(logged.every((x) => x.code === 'EAI_AGAIN'));
});
test('config and auth failures are immediate and retry count is bounded', async () => {
  let attempts = 0;
  await assert.rejects(
    waitForDatabase(
      async () => {
        attempts++;
        throw err('ER_ACCESS_DENIED_ERROR');
      },
      { sleep: async () => {}, log: () => {} },
    ),
    { code: 'ER_ACCESS_DENIED_ERROR' },
  );
  assert.equal(attempts, 1);
  attempts = 0;
  await assert.rejects(
    waitForDatabase(
      async () => {
        attempts++;
        throw err('ECONNREFUSED');
      },
      { attempts: 3, sleep: async () => {}, log: () => {} },
    ),
    { code: 'ECONNREFUSED' },
  );
  assert.equal(attempts, 3);
});
