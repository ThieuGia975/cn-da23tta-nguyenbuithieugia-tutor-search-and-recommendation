import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
// Bộ thành phần dùng chung cho các màn hình trong khu vực tài khoản (gia sư, học sinh, quản trị).
export const panel = 'tc-work-card min-w-0 p-4 sm:p-6';
export const button = 'tc-btn tc-btn-brand';
export const outline = 'tc-btn tc-btn-outline';
export const danger = 'tc-btn tc-work-danger';
export const field = 'tc-work-field';
export const sublink = 'text-sm font-semibold text-blue-700 hover:underline';
export const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.';
export const vnDate = (raw?: string | null) =>
  raw ? String(raw).slice(0, 10).split('-').reverse().join('/') : '';
export function useRemote<T>(path: string) {
  const [revision, setRevision] = useState(0),
    reload = useCallback(() => setRevision((n) => n + 1), []);
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  useEffect(() => {
    let current = true;
    if (!path) return;
    api<T>(path)
      .then((data) => {
        if (current) setState({ path, data });
      })
      .catch((e) => {
        if (current) setState({ path, error: messageOf(e) });
      });
    return () => {
      current = false;
    };
  }, [path, revision]);
  return { ...(state.path === path ? state : { path }), reload };
}
export function useAction(reload?: () => void) {
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState<{ message: string; error?: boolean }>();
  const run = async (fn: () => Promise<unknown>, done = 'Đã lưu thay đổi.') => {
    if (busy) return false;
    setBusy(true);
    setResult(undefined);
    try {
      await fn();
      setResult({ message: done });
      reload?.();
      return true;
    } catch (e) {
      setResult({ message: messageOf(e), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, result, run };
}
export function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        'tc-work-note p-3 text-sm ' +
        (error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800')
      }
    >
      {message}
    </p>
  );
}
export function Place({ children }: { children: ReactNode }) {
  return (
    <p className="tc-work-place p-5 text-center text-sm leading-relaxed text-slate-600">
      {children}
    </p>
  );
}
export function Load({ error, reload }: { error?: string; reload: () => void }) {
  return error ? (
    <div className="space-y-2">
      <Notice message={error} error />
      <button className={outline} onClick={reload}>
        Thử lại
      </button>
    </div>
  ) : (
    <p role="status" className="tc-work-loading p-5 text-sm text-slate-600">
      Đang tải dữ liệu…
    </p>
  );
}
export function Label({
  title,
  children,
  help,
}: {
  title: string;
  children: ReactNode;
  help?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-800">
      <span>{title}</span>
      {children}
      {help && <small className="text-slate-500">{help}</small>}
    </label>
  );
}
export function Pane({
  title,
  children,
  aside,
  id,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={panel}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
export function PageHead({
  eyebrow,
  title,
  desc,
  side,
}: {
  eyebrow: string;
  title: string;
  desc?: string;
  side?: ReactNode;
}) {
  return (
    <header className="tc-work-heading flex flex-wrap items-center justify-between gap-4 p-5 sm:p-8">
      <div className="min-w-0">
        <p className="mb-2 text-[11px] font-extrabold tracking-[0.16em] text-blue-700">{eyebrow}</p>
        <h1 className="m-0 break-words text-2xl font-extrabold tracking-tight sm:text-4xl">
          {title}
        </h1>
        {desc && <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>}
      </div>
      {side}
    </header>
  );
}
export function Pill({
  tone,
  children,
}: {
  tone: 'green' | 'amber' | 'red' | 'blue' | 'gray' | 'violet';
  children: ReactNode;
}) {
  const t = {
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-900',
    red: 'bg-rose-100 text-rose-800',
    blue: 'bg-blue-100 text-blue-800',
    gray: 'bg-slate-100 text-slate-700',
    violet: 'bg-violet-100 text-violet-800',
  }[tone];
  return (
    <span
      className={
        'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ' + t
      }
    >
      {children}
    </span>
  );
}
// Đọc ảnh, thu nhỏ và nén JPEG để dưới 1 MiB trước khi gửi (máy chủ vẫn kiểm tra lại).
export async function imageToDataUrl(file: File, maxBytes = 900 * 1024): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type))
    throw new Error('Chỉ nhận ảnh JPEG, PNG hoặc WebP.');
  const bmp = await createImageBitmap(file),
    scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không xử lý được ảnh.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.9, 0.8, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= maxBytes)
      return await new Promise<string>((ok, no) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.onerror = () => no(new Error('Không đọc được ảnh.'));
        fr.readAsDataURL(blob);
      });
  }
  throw new Error('Ảnh quá lớn, hãy chụp lại với độ phân giải thấp hơn.');
}
export const fileToBase64 = (file: File) =>
  new Promise<string>((ok, no) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(',')[1] || '');
    fr.onerror = () => no(new Error('Không đọc được tệp.'));
    fr.readAsDataURL(file);
  });
