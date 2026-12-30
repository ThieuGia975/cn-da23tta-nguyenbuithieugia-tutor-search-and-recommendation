import { appendFileSync } from 'node:fs';
if (
  process.env.TC_RUN_ISOLATED !== '1' ||
  !/^tc23_\d+_\d+$/.test(process.env.DB_NAME || '') ||
  !process.env.TC47_MAILBOX
)
  throw new Error('Isolated fixtures only');
const actual = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (String(url) === 'https://api.resend.com/emails') {
    appendFileSync(process.env.TC47_MAILBOX, options.body + '\n', { mode: 0o600 });
    return Promise.resolve(
      new Response(JSON.stringify({ id: 'isolated-mail' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
  return actual(url, options);
};
