/*
 Run from the TutorConnect folder with Node 22+ and Docker Compose.
 Deliberately refuses live web backups so DB metadata and objects are consistent.
 Encrypts as a stream (AES-256-GCM); no plaintext SQL/archive is saved.
*/
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createWriteStream, createReadStream } from 'node:fs';
import { appendFile, mkdir, open, rename, rm, link } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
const key = Buffer.from(process.env.TC_BACKUP_KEY || '', 'base64');
if (key.length !== 32) throw new Error('TC_BACKUP_KEY phải là khóa riêng 32 byte ở dạng base64.');
const mode = process.argv[2],
  project = process.argv[3] || '';
const label = Buffer.from('TUTORCONNECT-BACKUP-1\n');
const parse = (d) => {
  if (!/^[a-z0-9][a-z0-9_-]{2,62}$/.test(d)) throw new Error('Tên dự án Compose không hợp lệ.');
  return d;
};
const dargs = (command) => {
  const name = parse(project);
  if (process.env.TC_BACKUP_DEMO100 !== '1')
    return ['compose', '-f', 'compose.yaml', '-p', name, ...command];
  if (!/^tutorconnect-demo100(?:-[a-z0-9]+)*$/.test(name))
    throw new Error('Chọn đúng tên dự án Demo100 để sao lưu.');
  const envFile = name === 'tutorconnect-demo100' ? '.env.demo100' : '.env.demo100.' + name;
  return ['compose', '--env-file', envFile, '-f', 'compose.demo100.yaml', '-p', name, ...command];
};
const proc = (cmd) =>
  spawn('docker', dargs(cmd), { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
const ended = (c) =>
  new Promise((ok, no) => {
    c.on('error', no);
    c.on('exit', (code) => (code === 0 ? ok() : no(new Error('Docker kết thúc với mã ' + code))));
  });
async function collect(cmd) {
  const c = proc(cmd),
    done = ended(c),
    data = [];
  await Promise.all([
    done,
    (async () => {
      for await (const x of c.stdout) data.push(x);
    })(),
  ]);
  return Buffer.concat(data).toString('utf8').trim();
}
async function encrypted(cmd, path) {
  const partial = path + '.part',
    iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(label);
  const f = await open(partial, 'wx', 0o600);
  try {
    await f.writeFile(Buffer.concat([label, iv]));
  } finally {
    await f.close();
  }
  const c = proc(cmd),
    done = ended(c);
  try {
    await Promise.all([
      done,
      pipeline(c.stdout, cipher, createWriteStream(partial, { flags: 'a' })),
    ]);
    await appendFile(partial, cipher.getAuthTag());
    await verify(partial);
    await rename(partial, path);
  } catch (e) {
    c.kill();
    await rm(partial, { force: true });
    throw e;
  }
}
async function verify(path, output) {
  const h = await open(path, 'r');
  let size, header, tag;
  try {
    size = (await h.stat()).size;
    header = Buffer.alloc(label.length + 12);
    tag = Buffer.alloc(16);
    if (size <= header.length + 16) throw new Error('Tệp quá ngắn.');
    await h.read(header, 0, header.length, 0);
    await h.read(tag, 0, 16, size - 16);
  } finally {
    await h.close();
  }
  if (!header.subarray(0, label.length).equals(label)) throw new Error('Sai định dạng backup.');
  const dec = createDecipheriv('aes-256-gcm', key, header.subarray(label.length));
  dec.setAAD(label);
  dec.setAuthTag(tag);
  await pipeline(
    createReadStream(path, { start: header.length, end: size - 17 }),
    dec,
    output ||
      new Writable({
        write(_chunk, _encoding, cb) {
          cb();
        },
      }),
  );
}
if (mode === 'create') {
  if (await collect(['ps', '--status', 'running', '-q', 'web']))
    throw new Error('Dừng dịch vụ web trước khi sao lưu; đừng xóa volume.');
  if (!(await collect(['ps', '--status', 'running', '-q', 'db'])))
    throw new Error('Dịch vụ db chưa chạy, dừng để bảo vệ tính nhất quán.');
  const out = resolve(
    process.argv[4] || 'backups',
    project +
      '-' +
      new Date().toISOString().replace(/[^0-9TZ]/g, '') +
      '-' +
      randomBytes(4).toString('hex'),
  );
  await mkdir(out, { recursive: true, mode: 0o700 });
  await encrypted(
    [
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump --single-transaction --no-tablespaces --set-gtid-purged=OFF -u root "$MYSQL_DATABASE"',
    ],
    resolve(out, 'database.sql.enc'),
  );
  await encrypted(
    [
      'run',
      '-T',
      '--rm',
      '--no-deps',
      '--entrypoint',
      'tar',
      'web',
      '-czf',
      '-',
      '-C',
      '/app/private-objects',
      '.',
    ],
    resolve(out, 'private-objects.tar.gz.enc'),
  );
  console.log('Đã tạo và kiểm tra xác thực hai tệp:', out);
} else if (mode === 'verify' && process.argv[3]) {
  await verify(resolve(process.argv[3]));
  console.log('OK: xác thực tệp sao lưu thành công.');
} else if (mode === 'unpack-staging' && process.argv[3] && process.argv[4]) {
  if (process.env.TC_RESTORE_STAGING !== '1')
    throw new Error(
      'Chỉ giải mã vào vùng phục hồi cách ly trên ổ đĩa mã hóa, với TC_RESTORE_STAGING=1.',
    );
  const out = resolve(process.argv[4]),
    temp = out + '.part';
  await verify(resolve(process.argv[3]));
  let created = false;
  try {
    const f = await open(temp, 'wx', 0o600);
    created = true;
    await f.close();
    await verify(resolve(process.argv[3]), createWriteStream(temp, { flags: 'w' }));
    await link(temp, out);
    await rm(temp, { force: true });
    console.log('Đã giải mã vào vùng kiểm thử. Tệp xuất không còn được mã hóa bởi công cụ này.');
  } catch (e) {
    if (created) await rm(temp, { force: true });
    throw e;
  }
} else {
  throw new Error(
    'Dùng: backup.mjs create <project> [folder] | verify <file> | unpack-staging <file> <staging-output>',
  );
}
