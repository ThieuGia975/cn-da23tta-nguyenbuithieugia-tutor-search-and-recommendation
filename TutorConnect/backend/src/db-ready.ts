const temporary = new Set([
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);
export async function waitForDatabase(
  check: () => Promise<unknown>,
  {
    attempts = 12,
    delay = 1500,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    log = (entry: object) => console.warn(JSON.stringify(entry)),
  } = {},
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await check();
      return;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : 'unknown';
      if (!temporary.has(code) || attempt >= attempts) throw err;
      log({ event: 'db.startup.retry', code, attempt, attempts });
      await sleep(delay);
    }
  }
}
