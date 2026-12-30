import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyHomeworkFile, maxHomeworkFile } from '../dist/homework-files.js';

const fixture = (name) =>
  readFileSync(new URL('../../tests/fixtures/homework/' + name, import.meta.url));

test('homework PDF/DOCX/XLSX and re-encoded image', async () => {
  assert.equal((await verifyHomeworkFile('bai.pdf', fixture('math.pdf'))).mime, 'application/pdf');
  assert.match(
    (await verifyHomeworkFile('bai.docx', fixture('test.docx'))).mime,
    /wordprocessingml/,
  );
  assert.match((await verifyHomeworkFile('bai.xlsx', fixture('test.xlsx'))).mime, /spreadsheetml/);
  const image = await verifyHomeworkFile('bai.png', fixture('answer.png'));
  assert.equal(image.mime, 'image/webp');
  assert.equal(image.name, 'bai.webp');
  assert.equal(image.data.subarray(8, 12).toString(), 'WEBP');
});

test('homework file validation rejects unsafe extensions, malformed containers, file names and size', async () => {
  await assert.rejects(verifyHomeworkFile('bad.pdf', Buffer.from('<html>')));
  await assert.rejects(verifyHomeworkFile('bad.docx', fixture('math.pdf')));
  await assert.rejects(verifyHomeworkFile('bad.xlsm', fixture('test.xlsx')));
  await assert.rejects(verifyHomeworkFile('bad.svg', Buffer.from('<svg/>')));
  await assert.rejects(verifyHomeworkFile('../bad.pdf', fixture('math.pdf')));
  await assert.rejects(verifyHomeworkFile('bad.pdf', Buffer.alloc(maxHomeworkFile + 1)));
});
