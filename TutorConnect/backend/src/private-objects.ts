import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rm, stat, link } from 'node:fs/promises';
import { join, resolve } from 'node:path';
type Kind = 'evidence' | 'attachment' | 'learning';
const sizeLimit = (kind: Kind) => (kind === 'learning' ? 25 * 1024 * 1024 : 4 * 1024 * 1024);
const root = resolve(process.env.PRIVATE_OBJECT_DIR || '.private-objects');
let store: Promise<Buffer> | undefined;
async function key() {
  if (!store)
    store = (async () => {
      await mkdir(root, { recursive: true, mode: 0o700 });
      const cfg = process.env.PRIVATE_OBJECT_KEY;
      if (cfg) {
        const x = Buffer.from(cfg, 'base64');
        if (x.length !== 32) throw new Error('PRIVATE_OBJECT_KEY must decode to 32 bytes');
        return x;
      }
      if (process.env.PRIVATE_OBJECT_REQUIRE_KEY === 'true')
        throw new Error('Configure PRIVATE_OBJECT_KEY');
      const keyPath = join(root, '.local-key');
      const temp = join(root, '.new-' + randomUUID());
      await writeFile(temp, randomBytes(32), { flag: 'wx', mode: 0o600 });
      try {
        await link(temp, keyPath);
      } catch (e: any) {
        if (e.code !== 'EEXIST') throw e;
      } finally {
        await rm(temp, { force: true });
      }
      const b = await readFile(keyPath);
      if (b.length !== 32) throw new Error('Invalid local encryption key');
      return b;
    })();
  return store;
}
function path(kind: Kind, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !['evidence', 'attachment', 'learning'].includes(kind))
    throw new Error('Invalid object key');
  return join(root, kind, id + '.bin');
}
const aad = (kind: Kind, id: string) => Buffer.from('tutorconnect.v1:' + kind + ':' + id);
export async function validatePrivateStore() {
  await key();
}
export async function putPrivate(kind: Kind, data: Buffer) {
  if (data.length === 0 || data.length > sizeLimit(kind))
    throw new Error('Private object size invalid');
  const id = randomUUID(),
    iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', await key(), iv);
  cipher.setAAD(aad(kind, id));
  const payload = Buffer.concat([cipher.update(data), cipher.final()]);
  await mkdir(join(root, kind), { recursive: true, mode: 0o700 });
  await writeFile(path(kind, id), Buffer.concat([iv, cipher.getAuthTag(), payload]), {
    flag: 'wx',
    mode: 0o600,
  });
  return id;
}
export async function readPrivate(kind: Kind, id: string) {
  const p = path(kind, id),
    meta = await stat(p);
  if (meta.size < 29 || meta.size > sizeLimit(kind) + 28)
    throw new Error('Invalid private object size');
  const raw = await readFile(p),
    dec = createDecipheriv('aes-256-gcm', await key(), raw.subarray(0, 12));
  dec.setAAD(aad(kind, id));
  dec.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([dec.update(raw.subarray(28)), dec.final()]);
}
export async function deletePrivate(kind: Kind, id: string) {
  await rm(path(kind, id), { force: true });
}
