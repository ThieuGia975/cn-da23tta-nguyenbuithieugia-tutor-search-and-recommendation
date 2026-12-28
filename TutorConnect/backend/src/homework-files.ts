import { HttpError } from './domain.js';
import { verifyLearningFile } from './learning-upload.js';

export const maxHomeworkFile = 10 * 1024 * 1024;
export const homeworkUploadLimit = maxHomeworkFile + 16 * 1024 + 4;
const fileTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

// Validate the ZIP directory without decompressing untrusted Office data.
function isOffice(data: Buffer, ext: 'docx' | 'xlsx') {
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) return false;
  const min = Math.max(0, data.length - 65557);
  let e = data.length - 22;
  for (; e >= min; e--)
    if (data.readUInt32LE(e) === 0x06054b50 && e + 22 + data.readUInt16LE(e + 20) === data.length)
      break;
  if (e < min || data.readUInt16LE(e + 4) || data.readUInt16LE(e + 6)) return false;
  const count = data.readUInt16LE(e + 10),
    length = data.readUInt32LE(e + 12);
  let pos = data.readUInt32LE(e + 16);
  if (!count || count > 3000 || data.readUInt16LE(e + 8) !== count || pos + length !== e)
    return false;
  const central = pos,
    names = new Set<string>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > e || data.readUInt32LE(pos) !== 0x02014b50) return false;
    const flags = data.readUInt16LE(pos + 8),
      method = data.readUInt16LE(pos + 10);
    const size = data.readUInt32LE(pos + 24),
      compressed = data.readUInt32LE(pos + 20);
    const n = data.readUInt16LE(pos + 28),
      extra = data.readUInt16LE(pos + 30),
      comment = data.readUInt16LE(pos + 32);
    const off = data.readUInt32LE(pos + 42),
      next = pos + 46 + n + extra + comment;
    if (
      !n ||
      next > e ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      off + 30 > central ||
      data.readUInt32LE(off) !== 0x04034b50 ||
      data.readUInt16LE(off + 6) !== flags ||
      data.readUInt16LE(off + 8) !== method
    )
      return false;
    const ln = data.readUInt16LE(off + 26),
      le = data.readUInt16LE(off + 28);
    if (
      ln !== n ||
      off + 30 + ln + le + compressed > central ||
      !data.subarray(off + 30, off + 30 + ln).equals(data.subarray(pos + 46, pos + 46 + n))
    )
      return false;
    const name = data.toString('utf8', pos + 46, pos + 46 + n);
    if (
      /^[\/]|\\|(?:^|\/)\.\.(?:\/|$)|\x00|vbaProject\.bin|activeX\/|embeddings\//i.test(name) ||
      names.has(name)
    )
      return false;
    names.add(name);
    total += size;
    if (total > 64 * 1024 * 1024 || size > 32 * 1024 * 1024) return false;
    pos = next;
  }
  return (
    pos === e &&
    names.has('[Content_Types].xml') &&
    names.has('_rels/.rels') &&
    names.has(ext === 'docx' ? 'word/document.xml' : 'xl/workbook.xml') &&
    !names.has(ext === 'docx' ? 'xl/workbook.xml' : 'word/document.xml')
  );
}

export async function verifyHomeworkFile(rawName: unknown, data: Buffer) {
  if (typeof rawName !== 'string') throw new HttpError(400, 'Thiếu tên tệp.');
  const name = rawName.normalize('NFC').trim();
  if (
    !name ||
    name.length > 150 ||
    /[\u0000-\u001f\u007f/\\]/.test(name) ||
    /[\u202a-\u202e\u2066-\u2069]/.test(name)
  )
    throw new HttpError(400, 'Tên tệp không hợp lệ.');
  if (!data.length || data.length > maxHomeworkFile) throw new HttpError(413, 'Tệp tối đa 10 MB.');
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    const img = await verifyLearningFile('image', data);
    return { ...img, name: name.replace(/\.[^.]+$/, '') + '.webp' };
  }
  if (
    ext === 'pdf' &&
    data.subarray(0, 5).toString() === '%PDF-' &&
    data.subarray(Math.max(0, data.length - 2048)).includes(Buffer.from('%%EOF'))
  )
    return { data, mime: fileTypes.pdf, name };
  if ((ext === 'docx' || ext === 'xlsx') && isOffice(data, ext))
    return { data, mime: fileTypes[ext], name };
  throw new HttpError(
    400,
    'Chỉ nhận PDF, DOCX, XLSX hoặc ảnh JPEG/PNG/WebP hợp lệ. Không nhận tệp chạy, macro hoặc tệp nén.',
  );
}
