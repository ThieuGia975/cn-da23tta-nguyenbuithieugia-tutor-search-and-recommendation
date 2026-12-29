import './ui-learning-workspace.css';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorText, json, type User } from './api';

type Color = 'blue' | 'green' | 'orange' | 'purple';
type Note = {
  id: number;
  title: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  description?: string | null;
  color: Color;
  busy?: boolean;
};
type Booking = {
  id: number;
  subjectName: string;
  tutorName: string;
  studentName: string;
  status: string;
  mode: string;
  date: string | null;
  time: string | null;
};
type Mode = 'day' | 'week' | 'month' | 'agenda';
type Entry =
  | { type: 'note'; value: Note; start: string }
  | { type: 'booking'; value: Booking; start: string };
type Editor =
  | { kind: 'new' | 'edit'; date: string; note?: Note }
  | { kind: 'delete'; date: string; note: Note };
const colors = {
  blue: { label: 'Xanh dương', dot: 'bg-sky-600', card: 'bg-sky-50 text-sky-950 border-sky-200' },
  green: {
    label: 'Xanh lá',
    dot: 'bg-emerald-600',
    card: 'bg-emerald-50 text-emerald-950 border-emerald-200',
  },
  orange: {
    label: 'Cam',
    dot: 'bg-orange-500',
    card: 'bg-orange-50 text-orange-950 border-orange-200',
  },
  purple: {
    label: 'Tím',
    dot: 'bg-violet-600',
    card: 'bg-violet-50 text-violet-950 border-violet-200',
  },
} satisfies Record<Color, { label: string; dot: string; card: string }>;
const calendarModes = [
  ['day', 'Ngày'],
  ['week', 'Tuần'],
  ['month', 'Tháng'],
  ['agenda', 'Danh sách'],
] as const;
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const status: Record<string, { label: string; dot: string; badge: string }> = {
  accepted: { label: 'Đã xác nhận', dot: 'bg-blue-700', badge: 'bg-blue-100 text-blue-950' },
  pending: { label: 'Chờ phản hồi', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-950' },
  completed: {
    label: 'Đã hoàn thành',
    dot: 'bg-emerald-600',
    badge: 'bg-emerald-100 text-emerald-950',
  },
  rejected: { label: 'Đã từ chối', dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-950' },
  cancelled: { label: 'Đã hủy', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-900' },
};
const C = {
  panel:
    'min-w-0 rounded-lg border border-slate-200 bg-white p-3 shadow-[0_12px_35px_-27px_#334e7c80] sm:p-5',
  btn: 'ws-btn ws-design-action',
  primary: 'ws-btn ws-design-action is-primary',
  input: 'ws-design-field',
  field: 'grid min-w-0 gap-1.5 text-sm font-semibold text-slate-800',
};
const formatDate = (d: Date) => d.toISOString().slice(0, 10);
const readDate = (s: string) => new Date(s.slice(0, 10) + 'T12:00:00Z');
const vnToday = () => {
  const p = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts();
  return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k)?.value).join('-');
};
const daySum = (s: string, n: number) => {
  const d = readDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return formatDate(d);
};
const moveMonth = (s: string, n: number) => {
  const d = readDate(s),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(d);
  last.setUTCMonth(last.getUTCMonth() + 1);
  last.setUTCDate(0);
  d.setUTCDate(Math.min(day, last.getUTCDate()));
  return formatDate(d);
};
const weekStart = (date: string) => daySum(date, -((readDate(date).getUTCDay() + 6) % 7));
const weekDates = (date: string) => Array.from({ length: 7 }, (_, i) => daySum(weekStart(date), i));
const firstOfMonth = (date: string) => date.slice(0, 7) + '-01';
function calendarDates(selected: string) {
  const first = firstOfMonth(selected),
    day = readDate(first).getUTCDay(),
    offset = (day + 6) % 7;
  const start = daySum(first, -offset);
  return Array.from({ length: 42 }, (_, i) => daySum(start, i));
}
const dayName = (s: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(readDate(s));
const monthName = (s: string) =>
  new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    readDate(s),
  );
const trimTime = (s?: string | null) => (s ? s.slice(0, 5) : '');
const mode = (s: string) => (s === 'online' ? 'Trực tuyến' : s === 'offline' ? 'Trực tiếp' : '');
const eventKey = (e: Entry) => e.type + '-' + e.value.id;
const labelEntry = (e: Entry) =>
  e.type === 'booking' ? e.value.subjectName : e.value.title + (e.value.busy ? ' · Bận' : '');
const noteColor = (color?: string) =>
  color && Object.hasOwn(colors, color) ? colors[color as Color] : colors.blue;
const bookingState = (s: string) =>
  status[s] || {
    label: 'Theo dõi yêu cầu',
    dot: 'bg-slate-500',
    badge: 'bg-slate-100 text-slate-900',
  };
const MIN = '2000-01-01',
  MAX = '2100-12-31';
const validDate = (d: string) =>
  d >= MIN &&
  d <= MAX &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(readDate(d).getTime()) &&
  formatDate(readDate(d)) === d;
const validTime = (s: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);

function useCalendarData<T>(path: string) {
  const [mark, setMark] = useState(0);
  const [state, setState] = useState<{ path: string; mark: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ path, mark, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setState({ path, mark, error: errorText(e) });
      });
    return () => controller.abort();
  }, [path, mark]);
  const current = state?.path === path ? state : undefined;
  return {
    data: current?.data,
    error: current?.mark === mark ? current?.error : undefined,
    pending: !!path && current?.mark !== mark,
    reload: () => setMark((x) => x + 1),
  };
}
function Dot({ tone }: { tone: string }) {
  return (
    <span className={`inline-block size-2 shrink-0 rounded-full ${tone}`} aria-hidden="true" />
  );
}
function Flag({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`w-fit rounded-full px-2 py-0.5 text-[11px] font-bold ${tone}`}>
      {children}
    </span>
  );
}
function LoadLine({ text, error, retry }: { text: string; error?: string; retry: () => void }) {
  return error ? (
    <div className="flex flex-wrap items-center gap-2 text-sm text-rose-900" role="alert">
      <span>{error}</span>
      <button type="button" className={C.btn} onClick={retry}>
        Thử lại
      </button>
    </div>
  ) : (
    <p role="status" className="text-sm text-slate-600">
      {text}
    </p>
  );
}
function EditorDialog({
  editor,
  onClose,
  onChange,
}: {
  editor: Editor;
  onClose: () => void;
  onChange: (operation: 'saved' | 'removed', date: string) => void;
}) {
  const labelId = useId(),
    note = editor.note,
    dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(note?.title || '');
  const [date, setDate] = useState(note?.date || editor.date);
  const [allDay, setAllDay] = useState(note ? !note.startTime : true);
  const [start, setStart] = useState(trimTime(note?.startTime));
  const [end, setEnd] = useState(trimTime(note?.endTime));
  const [description, setDescription] = useState(note?.description || '');
  const [color, setColor] = useState<Color>(note?.color || 'blue');
  const [markBusy, setMarkBusy] = useState(!!note?.busy);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialogRef.current;
    if (node && !node.open) node.showModal();
    return () => {
      if (node?.open) node.close();
    };
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (editor.kind !== 'delete') {
      if (!title.trim() || !validDate(date)) {
        setError('Nhập tiêu đề và ngày hợp lệ.');
        return;
      }
      if (!allDay && (!validTime(start) || (end && (!validTime(end) || start >= end)))) {
        setError('Nhập giờ bắt đầu. Nếu có giờ kết thúc, giờ đó phải muộn hơn.');
        return;
      }
    }
    setBusy(true);
    try {
      if (editor.kind === 'delete') {
        await api('/calendar/notes/' + editor.note.id, { method: 'DELETE' });
        onChange('removed', editor.note.date);
      } else {
        const data = {
          title: title.trim(),
          date,
          startTime: allDay ? null : start,
          endTime: allDay ? null : end || null,
          description: description.trim(),
          color,
          busy: markBusy,
        };
        const saved = await api<Note>(
          editor.kind === 'new' ? '/calendar/notes' : '/calendar/notes/' + note!.id,
          json(editor.kind === 'new' ? 'POST' : 'PATCH', data),
        );
        onChange('saved', saved?.date || date);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelId}
      className="fixed inset-0 m-auto max-h-[min(90vh,48rem)] w-[min(calc(100%_-_1.5rem),34rem)] overflow-y-auto rounded-[22px] border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-[#0c254d]/45"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form className="grid gap-4 p-5 sm:p-6" onSubmit={submit}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-extrabold tracking-[.13em] text-blue-700">
              LỊCH CÁ NHÂN
            </p>
            <h2 id={labelId} className="text-2xl font-extrabold">
              {editor.kind === 'new'
                ? 'Thêm ghi chú'
                : editor.kind === 'edit'
                  ? 'Chỉnh sửa ghi chú'
                  : 'Xóa ghi chú?'}
            </h2>
          </div>
          <button
            className={C.btn}
            type="button"
            aria-label="Đóng hộp thoại"
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {editor.kind === 'delete' ? (
          <p className="break-words text-sm text-slate-700">
            Ghi chú <strong>“{editor.note.title}”</strong> sẽ bị xóa. Việc này không thay đổi lịch
            đặt qua LearnBridge.
          </p>
        ) : (
          <fieldset className="grid gap-3" disabled={busy}>
            <label className={C.field}>
              Tiêu đề
              <input
                className={C.input}
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                required
                placeholder="Ví dụ: Ôn bài kiểm tra Toán"
              />
            </label>
            <label className={C.field}>
              Ngày
              <input
                className={C.input}
                type="date"
                min={MIN}
                max={MAX}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-4 accent-blue-700"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
              />
              Cả ngày
            </label>
            {!allDay && (
              <div className="grid grid-cols-2 gap-2">
                <label className={C.field}>
                  Bắt đầu
                  <input
                    className={C.input}
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    required
                  />
                </label>
                <label className={C.field}>
                  Kết thúc (tùy chọn)
                  <input
                    className={C.input}
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
            )}
            <label className={C.field}>
              Màu nhãn
              <select
                className={C.input}
                value={color}
                onChange={(e) => setColor(e.target.value as Color)}
              >
                {Object.entries(colors).map(([key, c]) => (
                  <option key={key} value={key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={C.field}>
              Nội dung <span className="sr-only">(không bắt buộc)</span>
              <textarea
                className={C.input}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1500}
                placeholder="Thêm nội dung bạn muốn ghi nhớ…"
              />
            </label>
            <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-amber-700"
                checked={markBusy}
                onChange={(e) => setMarkBusy(e.target.checked)}
              />
              <span>
                Đánh dấu "Bận"
                <small className="block font-normal text-amber-900">
                  Chặn đặt lịch và đổi lịch vào khung giờ này. Nếu không đánh dấu, ghi chú chỉ để
                  nhắc việc và không chặn lịch.
                </small>
              </span>
            </label>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Chỉ bạn thấy nội dung ghi chú; người khác chỉ thấy giờ đó "bận" nếu bạn đánh dấu Bận.
            </p>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={C.btn} disabled={busy} onClick={onClose}>
            {editor.kind === 'delete' ? 'Giữ ghi chú' : 'Hủy'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={
              editor.kind === 'delete' ? 'ws-btn ws-design-action ws-design-danger' : C.primary
            }
          >
            {busy ? 'Đang xử lý…' : editor.kind === 'delete' ? 'Xóa ghi chú' : 'Lưu ghi chú'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function PersonalCalendar({ user }: { user: User }) {
  const [params] = useSearchParams(),
    dateParam = params.get('date') || '';
  const today = vnToday(),
    [selected, setSelected] = useState(() => (validDate(dateParam) ? dateParam : today));
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState<Mode>(() =>
    window.matchMedia('(min-width:850px)').matches ? 'week' : 'agenda',
  );
  useEffect(() => {
    if (validDate(dateParam)) setSelected(dateParam);
  }, [dateParam]);
  const month = selected.slice(0, 7),
    [editor, setEditor] = useState<Editor | null>(null),
    [announcement, setAnnouncement] = useState('');
  const notes = useCalendarData<Note[]>('/calendar/notes?month=' + month);
  const week = useMemo(() => weekDates(selected), [selected]),
    overlap = week.find((d) => validDate(d) && d.slice(0, 7) !== month)?.slice(0, 7);
  const adjoining = useCalendarData<Note[]>(
    overlap && (view === 'week' || view === 'agenda') ? '/calendar/notes?month=' + overlap : '',
  );
  const bookings = useCalendarData<Booking[]>('/bookings');
  const dates = useMemo(() => calendarDates(selected), [selected]);
  const byDate = useMemo(() => {
    const index: Record<string, Entry[]> = {};
    for (const note of [...(notes.data || []), ...(adjoining.data || [])]) {
      if (note.date) {
        (index[note.date.slice(0, 10)] ??= []).push({
          type: 'note',
          value: note,
          start: trimTime(note.startTime),
        });
      }
    }
    for (const booking of bookings.data || []) {
      if (booking.date) {
        (index[booking.date.slice(0, 10)] ??= []).push({
          type: 'booking',
          value: booking,
          start: trimTime(booking.time),
        });
      }
    }
    for (const list of Object.values(index))
      list.sort(
        (a, b) =>
          a.start.localeCompare(b.start) ||
          labelEntry(a).localeCompare(labelEntry(b), 'vi') ||
          a.value.id - b.value.id,
      );
    return index;
  }, [notes.data, adjoining.data, bookings.data]);
  const events = byDate[selected] || [],
    title = user.role === 'tutor' ? 'Lịch dạy' : 'Lịch học';
  const setDay = (date: string) => {
    if (!validDate(date)) return;
    setSelected(date);
    setAnnouncement('');
  };
  const showDay = (date: string) => {
    setDay(date);
    if (matchMedia('(max-width:779px)').matches)
      requestAnimationFrame(() => {
        detailTitle.current?.scrollIntoView({ block: 'start' });
        detailTitle.current?.focus({ preventScroll: true });
      });
  };
  const add = () => setEditor({ kind: 'new', date: selected });
  const move = (direction: number) =>
    setDay(
      view === 'month'
        ? moveMonth(selected, direction)
        : daySum(selected, direction * (view === 'week' || view === 'agenda' ? 7 : 1)),
    );
  const range =
    view === 'day'
      ? dayName(selected)
      : view === 'week' || view === 'agenda'
        ? week[0].slice(0, 10).split('-').reverse().join('/') +
          ' – ' +
          week[6].slice(0, 10).split('-').reverse().join('/')
        : monthName(selected);
  const changed = (op: 'saved' | 'removed', date: string) => {
    setEditor(null);
    setSelected(date.slice(0, 10));
    notes.reload();
    adjoining.reload();
    setAnnouncement(op === 'saved' ? 'Đã lưu ghi chú riêng.' : 'Đã xóa ghi chú riêng.');
  };
  return (
    <div className="ws-cal lw-calendar">
      <header className="ws-page-title">
        <div className="min-w-0">
          <p className="ws-eyebrow">LỊCH & GHI CHÚ</p>
          <h1>{title} của tôi</h1>
          <p>Theo dõi buổi đã đặt và giữ ghi chú cá nhân cùng một nơi.</p>
        </div>
        <button className="ws-btn is-primary" onClick={add} type="button">
          <span aria-hidden="true">＋</span> Thêm ghi chú
        </button>
      </header>
      <div className="ws-cal-command" aria-label="Công cụ điều hướng lịch">
        <div className="ws-cal-range">
          <div>
            <p className="ws-eyebrow">LỊCH · GMT+7</p>
            <h2 id="tc-personal-month" className="capitalize" aria-live="polite">
              {range}
            </h2>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className="ws-btn"
              aria-label={
                view === 'month' ? 'Tháng trước' : view === 'day' ? 'Lùi một ngày' : 'Tuần trước'
              }
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <button type="button" className="ws-btn" onClick={() => setDay(today)}>
              Hôm nay
            </button>
            <button
              type="button"
              className="ws-btn"
              aria-label={
                view === 'month' ? 'Tháng sau' : view === 'day' ? 'Tiến một ngày' : 'Tuần sau'
              }
              onClick={() => move(1)}
            >
              ›
            </button>
          </div>
        </div>
        <div className="ws-cal-modes">
          <div className="ws-notify-tabs" role="group" aria-label="Chế độ xem lịch">
            {calendarModes.map(([key, label]) => (
              <button
                key={key}
                className="ws-btn"
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <span>Đến ngày</span>
            <input
              aria-label="Đến ngày"
              type="date"
              min={MIN}
              max={MAX}
              className={C.input + ' min-h-8! w-auto! max-w-full py-1! text-xs!'}
              value={selected}
              onChange={(e) => {
                if (validDate(e.target.value)) setDay(e.target.value);
              }}
            />
          </label>
        </div>
      </div>
      <div className="ws-cal-layout">
        <section className="ws-panel" aria-labelledby="tc-personal-month">
          {view === 'month' ? (
            <>
              <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-xs font-bold text-slate-600 sm:gap-1.5">
                {days.map((label, i) => (
                  <div className="py-2" key={label}>
                    <span className="sr-only">{label}</span>
                    <span aria-hidden="true">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i]}</span>
                  </div>
                ))}
              </div>
              <div
                className="grid grid-cols-7 gap-0.5 sm:gap-1.5"
                aria-label="Các ngày trong tháng"
              >
                {dates.map((date) => {
                  const ownMonth = date.startsWith(month),
                    isToday = date === today,
                    picked = date === selected,
                    items = byDate[date] || [];
                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={!validDate(date)}
                      onClick={() => showDay(date)}
                      aria-pressed={picked}
                      aria-current={isToday ? 'date' : undefined}
                      aria-label={
                        dayName(date) +
                        (isToday ? ', hôm nay' : '') +
                        (items.length ? ', ' + items.length + ' mục' : '')
                      }
                      className={`flex min-h-11 min-w-0 flex-col items-center gap-0.5 overflow-hidden rounded-lg border px-0.5 py-1 text-sm transition sm:min-h-[76px] sm:items-start sm:rounded-xl sm:p-1.5 ${picked ? 'border-blue-500 bg-blue-50 text-blue-950 ring-1 ring-blue-500' : ownMonth ? 'border-slate-100 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50' : 'border-slate-100 bg-slate-50 text-slate-500 hover:border-slate-300'}`}
                    >
                      <span
                        className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold sm:size-7 ${isToday ? 'bg-[#1d55d0] text-white' : ''}`}
                      >
                        {Number(date.slice(8, 10))}
                      </span>
                      {items.length > 0 && (
                        <span
                          className="flex flex-wrap items-center justify-center gap-0.5 sm:hidden"
                          aria-hidden="true"
                        >
                          {items.slice(0, 3).map((e) => (
                            <Dot
                              key={eventKey(e)}
                              tone={
                                e.type === 'note'
                                  ? noteColor(e.value.color).dot
                                  : bookingState(e.value.status).dot
                              }
                            />
                          ))}
                        </span>
                      )}
                      <span
                        className="hidden w-full min-w-0 space-y-0.5 sm:block"
                        aria-hidden="true"
                      >
                        {items.slice(0, 2).map((e) => (
                          <span
                            key={eventKey(e)}
                            className={`block truncate rounded border px-1 py-0.5 text-left text-[10px] leading-tight ${e.type === 'note' ? noteColor(e.value.color).card : 'border-blue-100 bg-blue-50 text-blue-950'}`}
                          >
                            {e.start && e.start + ' '}
                            {labelEntry(e)}
                          </span>
                        ))}
                        {items.length > 2 && (
                          <span className="block px-1 text-left text-[10px] text-slate-600">
                            +{items.length - 2} mục
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : view === 'agenda' ? (
            <WeeklyAgenda dates={week} selected={selected} byDate={byDate} select={showDay} />
          ) : (
            <Timeline
              dates={view === 'day' ? [selected] : week}
              selected={selected}
              today={today}
              byDate={byDate}
              select={setDay}
            />
          )}
          {(adjoining.pending || adjoining.error) && (
            <div className="mt-2">
              <LoadLine
                text="Đang tải ghi chú của tuần…"
                error={adjoining.error && 'Ghi chú của tuần: ' + adjoining.error}
                retry={adjoining.reload}
              />
            </div>
          )}
          <div className="ws-cal-legend" aria-label="Chú thích loại lịch">
            <span className="inline-flex items-center gap-1.5">
              <Dot tone="bg-blue-700" /> Buổi học đã xác nhận
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tone="bg-amber-500" /> Đang chờ xác nhận
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tone="bg-violet-600" /> Ghi chú riêng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tone="bg-slate-700" /> Bận: chặn đặt hoặc đổi lịch
            </span>
          </div>
        </section>
        <section className="ws-panel lw-calendar-detail" aria-labelledby="tc-personal-day">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold tracking-[.13em] text-blue-700">
                CHI TIẾT NGÀY
              </p>
              <h2
                ref={detailTitle}
                tabIndex={-1}
                id="tc-personal-day"
                className="scroll-mt-3 text-lg font-extrabold capitalize text-slate-950"
                aria-live="polite"
              >
                {dayName(selected)}
              </h2>
            </div>
            <div className="flex gap-1">
              <button
                className={C.btn}
                type="button"
                aria-label="Ngày trước"
                onClick={() => setDay(daySum(selected, -1))}
              >
                ‹
              </button>
              <button
                className={C.btn}
                type="button"
                aria-label="Ngày sau"
                onClick={() => setDay(daySum(selected, 1))}
              >
                ›
              </button>
            </div>
          </div>
          <div className="lw-day-counts" aria-label="Tổng quan ngày đã chọn">
            <div>
              <strong>{events.filter((e) => e.type === 'booking').length}</strong>
              <span>Buổi học</span>
            </div>
            <div>
              <strong>{events.filter((e) => e.type === 'note').length}</strong>
              <span>Ghi chú</span>
            </div>
          </div>
          <div className="grid gap-3">
            {announcement && (
              <p role="status" className="rounded-xl bg-emerald-50 p-2 text-sm text-emerald-900">
                {announcement}
              </p>
            )}
            {(notes.pending || notes.error) && (
              <LoadLine
                text="Đang tải ghi chú…"
                error={notes.error && 'Ghi chú: ' + notes.error}
                retry={notes.reload}
              />
            )}
            {(bookings.pending || bookings.error) && (
              <LoadLine
                text="Đang tải lịch đặt qua LearnBridge…"
                error={bookings.error && 'Yêu cầu học: ' + bookings.error}
                retry={bookings.reload}
              />
            )}
            {!events.length &&
              !notes.pending &&
              !bookings.pending &&
              !notes.error &&
              !bookings.error && (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
                  Chưa có buổi học hoặc ghi chú trong ngày này.
                </p>
              )}
            <ol className="grid gap-2.5">
              {events.map((e) => {
                if (e.type === 'booking') {
                  const b = e.value,
                    s = bookingState(b.status),
                    peer = user.role === 'tutor' ? b.studentName : b.tutorName;
                  return (
                    <li
                      key={eventKey(e)}
                      className="lw-calendar-event min-w-0 rounded-md border border-blue-100 bg-blue-50/65 p-3"
                    >
                      <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-blue-950">
                        <Dot tone={s.dot} />
                        {e.start || 'Chưa có giờ'}
                        <span className="text-blue-800">· Yêu cầu học</span>
                      </p>
                      <p className="break-words font-extrabold text-slate-950">{b.subjectName}</p>
                      <p className="break-words text-xs text-slate-700">
                        {[peer, mode(b.mode)].filter(Boolean).join(' · ')}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Flag tone={s.badge}>{s.label}</Flag>
                        <Link
                          to={'/' + user.role + '/bookings?booking=' + b.id}
                          className="text-xs font-bold text-blue-800 underline"
                        >
                          Xem yêu cầu #{b.id} →
                        </Link>
                      </div>
                    </li>
                  );
                }
                const n = e.value,
                  c = noteColor(n.color);
                return (
                  <li
                    key={eventKey(e)}
                    className={`lw-calendar-event min-w-0 rounded-md border p-3 ${c.card}`}
                  >
                    <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                      <Dot tone={c.dot} />
                      {e.start ? e.start + (n.endTime ? '–' + trimTime(n.endTime) : '') : 'Cả ngày'}
                      <span>· Ghi chú riêng</span>
                    </p>
                    <p className="break-words font-extrabold">{n.title}</p>
                    {!!n.description && (
                      <p className="mt-1 break-words whitespace-pre-wrap text-sm">
                        {n.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className={C.btn + ' min-h-9! py-1! text-xs!'}
                        type="button"
                        onClick={() => setEditor({ kind: 'edit', date: n.date, note: n })}
                        aria-label={'Chỉnh sửa ' + n.title}
                      >
                        Chỉnh sửa
                      </button>
                      <button
                        className={C.btn + ' min-h-9! py-1! text-xs!'}
                        type="button"
                        onClick={() => setEditor({ kind: 'delete', date: n.date, note: n })}
                        aria-label={'Xóa ' + n.title}
                      >
                        Xóa
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <button type="button" className={C.btn + ' w-fit'} onClick={add}>
              <span aria-hidden="true">＋</span> Thêm ghi chú ngày này
            </button>
          </div>
        </section>
      </div>
      {editor && (
        <EditorDialog
          key={editor.kind + '-' + (editor.note?.id || 0)}
          editor={editor}
          onClose={() => setEditor(null)}
          onChange={changed}
        />
      )}
    </div>
  );
}

const hours = Array.from({ length: 24 }, (_, i) => i);
const hourFmt = (h: number) => String(h).padStart(2, '0') + ':00';
const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
function Timeline({
  dates,
  selected,
  today,
  byDate,
  select,
}: {
  dates: string[];
  selected: string;
  today: string;
  byDate: Record<string, Entry[]>;
  select: (s: string) => void;
}) {
  const H = 52,
    offset = 0;
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroll.current;
    if (el) {
      const timed = (byDate[selected] || []).find(
        (e) => validTime(e.start) && minute(e.start) >= offset && minute(e.start) < 24 * 60,
      );
      el.scrollTop = timed
        ? Math.max(0, ((minute(timed.start) - offset) / 60) * H - 70)
        : 5 * H + 38;
      if (dates.length > 1 && el.scrollWidth > el.clientWidth) {
        const idx = dates.indexOf(selected),
          dayWidth = (el.scrollWidth - 48) / dates.length;
        if (idx >= 0)
          el.scrollLeft = Math.max(0, idx * dayWidth - (el.clientWidth - 48 - dayWidth) / 2);
      }
    }
  }, [selected, dates.length, byDate]);
  return (
    <div
      ref={scroll}
      className="ws-cal-timeline max-h-[36rem] overflow-auto border border-slate-200 [--tc-col:100px] xl:[--tc-col:86px]"
      tabIndex={0}
      aria-label="Lưới thời gian trong ngày hoặc tuần"
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `48px repeat(${dates.length},minmax(${dates.length === 1 ? '200px' : 'var(--tc-col)'},1fr))`,
        }}
      >
        <div className="sticky top-0 left-0 z-30 border-r border-b border-slate-200 bg-slate-50 p-2 text-[10px] font-bold text-slate-700">
          GMT+7
        </div>
        {dates.map((date) => {
          const day = readDate(date).getUTCDay(),
            did = Number(date.slice(8, 10));
          return (
            <button
              type="button"
              key={date}
              aria-pressed={date === selected}
              aria-label={dayName(date)}
              disabled={!validDate(date)}
              className={`sticky top-0 z-20 min-w-0 border-r border-b border-slate-200 px-2 py-1.5 text-center ${date === selected ? 'bg-blue-100 text-blue-950' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              onClick={() => select(date)}
            >
              <span className="block text-[10px] font-bold">{days[(day + 6) % 7]}</span>
              <span
                className={`inline-grid size-7 place-items-center rounded-full text-sm font-extrabold ${date === today ? 'bg-blue-700 text-white' : ''}`}
              >
                {did}
              </span>
            </button>
          );
        })}
        <div className="sticky left-0 z-10 border-r border-b border-slate-100 bg-white px-1 py-2 text-center text-[10px] font-bold text-slate-600">
          Cả ngày
        </div>
        {dates.map((date) => (
          <div
            className="min-h-8 min-w-0 border-r border-b border-slate-100 bg-slate-50/70 px-1 py-1"
            key={'day' + date}
          >
            {(byDate[date] || [])
              .filter(
                (e) =>
                  !validTime(e.start) || minute(e.start) < offset || minute(e.start) >= 24 * 60,
              )
              .map((e) => (
                <button
                  type="button"
                  key={eventKey(e)}
                  aria-label={labelEntry(e) + ' · ' + dayName(date)}
                  className={`mb-0.5 block w-full truncate rounded border px-1 py-0.5 text-left text-[10px] font-semibold ${e.type === 'note' ? noteColor(e.value.color).card : 'border-blue-100 bg-blue-50 text-blue-950'}`}
                  onClick={() => select(date)}
                >
                  {e.start && e.start + ' '}
                  {labelEntry(e)}
                </button>
              ))}
          </div>
        ))}
        <div className="sticky left-0 z-10 border-r border-slate-200 bg-white text-right text-[11px] font-semibold text-slate-600">
          {hours.map((h) => (
            <div key={h} className="border-b border-slate-100 pr-1 pt-1" style={{ height: H }}>
              {hourFmt(h)}
            </div>
          ))}
        </div>
        {dates.map((date) => {
          const timed = (byDate[date] || []).filter(
            (e) => validTime(e.start) && minute(e.start) >= offset && minute(e.start) < 24 * 60,
          );
          const blocks = laneLayout(timed);
          return (
            <div
              className={`relative min-w-0 border-r border-slate-200 ${date === selected ? 'bg-blue-50/30' : 'bg-white'}`}
              style={{
                height: hours.length * H,
                backgroundImage:
                  'linear-gradient(to bottom,transparent calc(100% - 1px),var(--color-rule) calc(100% - 1px))',
                backgroundSize: `100% ${H}px`,
              }}
              key={'timeline' + date}
            >
              {blocks.map(({ item, start, end, lane, width }) => {
                const top = ((start - offset) / 60) * H,
                  height = Math.max(31, ((end - start) / 60) * H - 2),
                  left = (lane / width) * 100;
                const color =
                  item.type === 'note'
                    ? noteColor(item.value.color).card
                    : item.value.status === 'pending'
                      ? 'border-amber-200 bg-amber-50 text-amber-950'
                      : 'border-blue-200 bg-blue-50 text-blue-950';
                return (
                  <div
                    className="absolute z-10 p-0.5"
                    style={{ top, height, left: left + '%', width: 100 / width + '%' }}
                    key={eventKey(item)}
                  >
                    <button
                      type="button"
                      className={`flex h-full w-full min-w-0 flex-col justify-center overflow-hidden rounded-md border px-1.5 text-left text-[11px] leading-tight hover:brightness-95 ${color}`}
                      aria-label={labelEntry(item) + ' · ' + item.start + ' · ' + dayName(date)}
                      onClick={() => select(date)}
                      title={labelEntry(item) + ' · ' + item.start}
                    >
                      <span className="w-full truncate font-extrabold">{labelEntry(item)}</span>
                      <span className="w-full truncate">
                        {item.start}
                        {item.type === 'note' && item.value.endTime
                          ? '–' + trimTime(item.value.endTime)
                          : ''}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
function laneLayout(items: Entry[]) {
  const records = items
    .map((item) => {
      const start = minute(item.start),
        noteEnd =
          item.type === 'note' && validTime(trimTime(item.value.endTime))
            ? minute(trimTime(item.value.endTime))
            : null;
      return {
        item,
        start,
        end: Math.min(24 * 60, Math.max(start + 37, noteEnd || start + 60)),
        lane: 0,
        width: 1,
      };
    })
    .sort((a, b) => a.start - b.start);
  let group: typeof records = [],
    ends: number[] = [],
    busyUntil = 0;
  const finish = () => {
    for (const b of group) b.width = ends.length;
    group = [];
    ends = [];
  };
  for (const block of records) {
    if (block.start >= busyUntil) finish();
    const cleared = ends.findIndex((e) => e <= block.start);
    block.lane = cleared < 0 ? ends.length : cleared;
    ends[block.lane] = block.end;
    group.push(block);
    busyUntil = Math.max(busyUntil, block.end);
  }
  finish();
  return records;
}
function WeeklyAgenda({
  dates,
  selected,
  byDate,
  select,
}: {
  dates: string[];
  selected: string;
  byDate: Record<string, Entry[]>;
  select: (s: string) => void;
}) {
  return (
    <div className="grid gap-2" aria-label="Chương trình trong tuần">
      {dates.map((date) => {
        const events = byDate[date] || [];
        return (
          <section key={date} className="ws-cal-agenda-day" aria-label={dayName(date)}>
            <button
              type="button"
              aria-pressed={date === selected}
              disabled={!validDate(date)}
              onClick={() => select(date)}
            >
              <span className="capitalize">{dayName(date)}</span>
              <span className="shrink-0 text-[10px] text-slate-600">{events.length} mục</span>
            </button>
            {events.length > 0 ? (
              <ul className="divide-y divide-slate-100">
                {events.map((e) => (
                  <li key={eventKey(e)}>
                    <button
                      type="button"
                      onClick={() => select(date)}
                      className="grid w-full grid-cols-[55px_minmax(0,1fr)] gap-1.5 px-2 py-2 text-left text-xs hover:bg-blue-50"
                    >
                      <time className="font-bold text-slate-700">{e.start || 'Cả ngày'}</time>
                      <span className="flex min-w-0 items-start gap-1.5">
                        <span className="mt-0.5">
                          <Dot
                            tone={
                              e.type === 'note'
                                ? noteColor(e.value.color).dot
                                : bookingState(e.value.status).dot
                            }
                          />
                        </span>
                        <span className="min-w-0 break-words">
                          <strong className="block">{labelEntry(e)}</strong>
                          <small className="text-slate-600">
                            {e.type === 'note'
                              ? 'Ghi chú riêng'
                              : bookingState(e.value.status).label}
                          </small>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-2 py-2 text-xs text-slate-600">Chưa có mục nào.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
