import sharp from 'sharp';
import { HttpError } from './domain.js';
export const maxVideo = 25 * 1024 * 1024,
  maxImage = 5 * 1024 * 1024;
export const uploadLimit = maxVideo + 16 * 1024 + 4;
export type LearningFile = { data: Buffer; mime: string };
// The raw envelope is [metadata length, UTF-8 JSON, file bytes]. No user filename becomes a path.
export function unpackLearningUpload(body: unknown) {
  if (!Buffer.isBuffer(body) || body.length < 6) throw new HttpError(400, 'Thiếu tệp học liệu.');
  const n = body.readUInt32BE(0);
  if (n < 2 || n > 16 * 1024 || body.length <= 4 + n)
    throw new HttpError(400, 'Dữ liệu học liệu không hợp lệ.');
  let meta: unknown;
  try {
    meta = JSON.parse(body.subarray(4, 4 + n).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Thông tin học liệu không hợp lệ.');
  }
  return { meta, file: body.subarray(4 + n) };
}
export async function verifyLearningFile(kind: string, data: Buffer): Promise<LearningFile> {
  if (kind === 'image') {
    if (!data.length || data.length > maxImage) throw new HttpError(413, 'Ảnh tối đa 5 MB.');
    try {
      const image = sharp(data, { limitInputPixels: 24_000_000, failOn: 'error' });
      const m = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(m.format || '') || (m.pages || 1) > 1)
        throw new Error('format');
      const safe = await image
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 88 })
        .toBuffer();
      if (safe.length > maxImage) throw new Error('size');
      return { data: safe, mime: 'image/webp' };
    } catch {
      throw new HttpError(400, 'Chỉ nhận ảnh JPEG, PNG, WebP tĩnh hợp lệ.');
    }
  }
  if (kind !== 'video') throw new HttpError(400, 'Chỉ tải tệp cho loại ảnh hoặc video.');
  if (!data.length || data.length > maxVideo) throw new HttpError(413, 'Video tối đa 25 MB.');
  // Check container signature, not the claimed MIME or filename. Browser decoding still depends on codec.
  const box = data.length >= 24 ? data.readUInt32BE(0) : 0;
  if (
    box >= 16 &&
    box <= data.length &&
    data.toString('ascii', 4, 8) === 'ftyp' &&
    ['isom', 'iso2', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash'].includes(
      data.toString('ascii', 8, 12),
    ) &&
    data.includes(Buffer.from('moov')) &&
    data.includes(Buffer.from('mdat'))
  )
    return { data, mime: 'video/mp4' };
  if (
    data.length >= 32 &&
    data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
    data.subarray(0, 128).includes(Buffer.from('webm')) &&
    data.includes(Buffer.from([0x18, 0x53, 0x80, 0x67]))
  )
    return { data, mime: 'video/webm' };
  throw new HttpError(400, 'Chỉ nhận tệp MP4 hoặc WebM hợp lệ.');
}
