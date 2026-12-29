import type { MarketEntry } from './market';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { UiIcon } from './UiIcon';
import './ui-public.css';
import { api, errorText, type Tutor, type User, type Availability } from './api';

export const money = (n: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(n);
export const modeLabel = (m?: string) =>
  ({ online: 'Trực tuyến', offline: 'Trực tiếp', both: 'Trực tuyến và trực tiếp' })[m || ''] ||
  'Chưa cập nhật';
export const dayLabels = {
  2: 'Thứ 2',
  3: 'Thứ 3',
  4: 'Thứ 4',
  5: 'Thứ 5',
  6: 'Thứ 6',
  7: 'Thứ 7',
  8: 'Chủ nhật',
};
export const slotLabels = { morning: 'Sáng', afternoon: 'Chiều', evening: 'Tối' };
export const DAYS = Object.entries(dayLabels).map(([k, v]) => [+k, v] as const);
export const SLOTS = Object.entries(slotLabels);
export const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((i) => i.charAt(0).toUpperCase())
    .join('');

export function useLoad<T>(loader: (signal: AbortSignal) => Promise<T>, key: string) {
  const [value, setValue] = useState<T | null>(null),
    [failure, setFailure] = useState(''),
    [pending, setPending] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setPending(true);
    setFailure('');
    setValue(null);
    loader(controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setValue(d);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setFailure(errorText(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
    // The caller supplies a stable key for the URL or request identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);
  return { value, failure, pending, retry: () => setRetry((n) => n + 1) };
}
export function Feedback({
  pending,
  error,
  retry,
  children,
}: {
  pending?: boolean;
  error?: string;
  retry?: () => void;
  children?: ReactNode;
}) {
  if (pending)
    return (
      <div className="tc-state tc-fetching" role="status" aria-busy="true">
        <span className="tc-spinner" aria-hidden="true" />
        Đang tải dữ liệu…
      </div>
    );
  if (error)
    return (
      <div className="tc-danger" role="alert">
        <p>{error}</p>
        {retry && (
          <button className="tc-btn tc-btn-outline mt-2" onClick={retry}>
            Thử lại
          </button>
        )}
      </div>
    );
  return <>{children}</>;
}
export function Brand() {
  return (
    <Link to="/" className="rd-brand" aria-label="LearnBridge – Trang chủ">
      <span className="rd-brand-mark">
        <img className="lb-brand-icon" src="/learnbridge-mark.svg" width="32" height="32" alt="" />
      </span>
      <span>
        Learn<span>Bridge</span>
        <small>KẾT NỐI TRI THỨC</small>
      </span>
    </Link>
  );
}
const footerSections = [
  {
    heading: 'Khám phá',
    links: [
      ['/tutors', 'Tất cả gia sư'],
      ['/recommend', 'Gợi ý theo tiêu chí'],
      ['/compare', 'So sánh gia sư'],
      ['/library', 'Học liệu miễn phí'],
      ['/courses', 'Khóa học'],
    ],
  },
  {
    heading: 'Hỗ trợ',
    links: [
      ['/#how-it-works', 'Cách hoạt động'],
      ['/#faq', 'Câu hỏi thường gặp'],
      ['/assistant', 'Trợ lý tìm gia sư'],
      ['/register?role=tutor', 'Trở thành gia sư'],
    ],
  },
  {
    heading: 'Chính sách',
    links: [
      ['/privacy', 'Quyền riêng tư'],
      ['/terms', 'Điều khoản sử dụng'],
    ],
  },
];
export function Footer() {
  return (
    <footer className="rd-footer mt-auto">
      <div className="site-container">
        <div className="rd-footer-grid">
          <div>
            <Brand />
            <p>
              Tìm, so sánh và đặt lịch với gia sư phù hợp với môn học, mục tiêu và thời gian của
              bạn.
            </p>
          </div>
          {footerSections.map((s) => (
            <div key={s.heading}>
              <h2>{s.heading}</h2>
              <ul>
                {s.links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to}>{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="rd-footer-bottom">
          <span>© {new Date().getFullYear()} LearnBridge</span>
          <span>Học tập đúng hướng, kết nối đúng người.</span>
        </div>
      </div>
    </footer>
  );
}
function portrait(name: string, src?: string | null, large = false) {
  const verified = src && /^\/api\/avatars\/\d+$/.test(src) ? src : null;
  return (
    <div className={'rd-portrait' + (large ? ' rd-portrait-large' : '')}>
      {verified ? (
        <img src={verified} alt="" loading="lazy" width={180} height={180} />
      ) : (
        <div className="tc-avatar-placeholder" aria-label="Chưa có ảnh đại diện">
          <strong>
            {name
              .trim()
              .split(/\s+/)
              .slice(-2)
              .map((n) => n[0])
              .join('')
              .toUpperCase()}
          </strong>
          {large && <small>Chưa có ảnh đại diện</small>}
        </div>
      )}
    </div>
  );
}
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const dayFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
function SearchCard({
  tutor,
  user,
  origin,
}: {
  tutor: Tutor;
  user?: User | null;
  origin?: MarketEntry;
}) {
  const state = origin ? { market: origin } : undefined;
  const [open, setOpen] = useState(false),
    [date, setDate] = useState('');
  const link = '/tutors/' + tutor.id,
    today = dateFormat.format(new Date());
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today + 'T05:00:00Z');
    d.setUTCDate(d.getUTCDate() + i);
    return { iso: dateFormat.format(d), label: dayFormat.format(d) };
  });
  const shownDate = date || today;
  const slots = useLoad(
    (signal) =>
      open
        ? api<{ slots: string[] }>(
            '/bookings/slots?' +
              new URLSearchParams({ tutorId: String(tutor.id), date: shownDate }),
            { signal },
          )
        : Promise.resolve({ slots: [] }),
    [tutor.id, shownDate, open].join(':'),
  );
  const trial = useLoad(
    (signal) =>
      open
        ? api<{ mode: 'off' | 'free' | 'paid'; price: number }>(link + '/trial', { signal })
        : Promise.resolve({ mode: 'off' as const, price: 0 }),
    [tutor.id, open].join(':'),
  );
  function visit(t: string) {
    return link + '?' + new URLSearchParams({ date: shownDate, time: t }) + '#dat-lich';
  }
  return (
    <article className="rd-search-card">
      <Link
        state={state}
        to={link}
        aria-label={'Mở hồ sơ ' + tutor.name}
        className="rd-card-portrait"
      >
        {portrait(tutor.name, tutor.avatar, true)}
      </Link>
      <div className="rd-card-copy">
        <div className="rd-card-title">
          <h3>
            <Link state={state} to={link}>
              {tutor.name}
            </Link>
          </h3>
          {tutor.verified && (
            <span title="Đã xác minh minh chứng" className="rd-verified">
              <UiIcon name="shield" size={17} />
              <span className="sr-only">Đã xác minh minh chứng</span>
            </span>
          )}
        </div>
        <p className="rd-card-headline">
          {tutor.headline || tutor.education || 'Gia sư LearnBridge'}
        </p>
        <div className="rd-card-meta">
          <span>
            <UiIcon name="book" size={16} />
            {tutor.subjects?.slice(0, 3).join(', ') || 'Chưa cập nhật môn dạy'}
          </span>
          {Number(tutor.experience) > 0 && (
            <span>
              <UiIcon name="clock" size={16} />
              {tutor.experience} năm kinh nghiệm
            </span>
          )}
          {tutor.city && (
            <span>
              <UiIcon name="map" size={16} />
              {tutor.city}
            </span>
          )}
        </div>
        {tutor.bio && <p className="rd-card-bio">{tutor.bio}</p>}
        <div className="rd-card-tags">
          <span>{modeLabel(tutor.mode)}</span>
          {origin?.gradeId && tutor.gradeIds?.includes(origin.gradeId) && (
            <span className="mp-match-grade">
              ✓ {tutor.grades[tutor.gradeIds.indexOf(origin.gradeId)]}
            </span>
          )}
          {!!tutor.mediaCount && (
            <Link state={state} to={link + '#hoc-thu'}>
              <UiIcon name="play" size={12} /> Có học liệu miễn phí
            </Link>
          )}
        </div>
      </div>
      <div className="rd-card-aside">
        <div className="rd-card-metrics">
          <div>
            <span>
              <UiIcon name="star" size={17} />
              <strong>{Number(tutor.rating) > 0 ? Number(tutor.rating).toFixed(1) : 'Mới'}</strong>
            </span>
            <small>{tutor.reviews || 0} đánh giá</small>
          </div>
          <div>
            <strong>{displayTutorPrice(tutor)}</strong>
            <small>/ buổi 60 phút</small>
          </div>
          <Favorite tutor={tutor} allowed={user?.role === 'student'} />
        </div>
        <button
          className="tc-btn tc-btn-brand"
          type="button"
          aria-expanded={open}
          aria-controls={'rd-slot-' + tutor.id}
          onClick={() => setOpen(!open)}
        >
          <UiIcon name="calendar" size={16} />
          {open ? 'Ẩn lịch trống' : 'Xem giờ trống'}
        </button>
        <div className="rd-card-links">
          <Link state={state} to={link}>
            Xem hồ sơ
          </Link>
          <Link to={'/compare?ids=' + tutor.id} aria-label={'So sánh ' + tutor.name}>
            So sánh
          </Link>
        </div>
      </div>
      <section
        className="rd-card-availability"
        id={'rd-slot-' + tutor.id}
        hidden={!open}
        aria-label={'Giờ trống của ' + tutor.name}
      >
        {open && (
          <>
            <div className="rd-avail-head">
              <span>
                <UiIcon name="clock" size={16} /> Giờ Việt Nam (GMT+7)
              </span>
              {trial.value && trial.value.mode !== 'off' && (
                <Link className="rd-trial-cta" state={state} to={link + '#goi-hoc'}>
                  <UiIcon name="arrow" size={14} />
                  {trial.value.mode === 'free'
                    ? 'Đặt học thử miễn phí'
                    : 'Đặt học thử · ' + money(trial.value.price)}
                </Link>
              )}
            </div>
            <div className="rd-avail-days" aria-label="Chọn ngày">
              {days.map((d) => (
                <button
                  type="button"
                  key={d.iso}
                  onClick={() => setDate(d.iso)}
                  className="rd-day"
                  aria-pressed={shownDate === d.iso}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <Feedback pending={slots.pending} error={slots.failure} retry={slots.retry}>
              {slots.value?.slots.length ? (
                <div className="rd-avail-times">
                  {slots.value.slots.slice(0, 8).map((t) => (
                    <Link
                      className="tc-btn tc-btn-outline"
                      key={t}
                      state={state}
                      to={visit(t)}
                      aria-label={'Chọn ' + t + ' cho ' + tutor.name}
                    >
                      {t}
                    </Link>
                  ))}
                  {slots.value.slots.length > 8 && (
                    <Link state={state} to={link + '?date=' + shownDate + '#dat-lich'}>
                      Xem hết giờ
                    </Link>
                  )}
                </div>
              ) : (
                <p className="rd-avail-empty">Không có giờ trống ngày này. Hãy chọn ngày khác.</p>
              )}
            </Feedback>
          </>
        )}
      </section>
    </article>
  );
}
export function Avatar({
  name,
  src,
  large = false,
}: {
  name: string;
  src?: string | null;
  large?: boolean;
}) {
  const size = large ? 'size-20 text-2xl sm:size-26' : 'size-12 text-sm';
  return src && /^\/api\/avatars\/\d+$/.test(src) ? (
    <img
      src={src}
      width={large ? 104 : 48}
      height={large ? 104 : 48}
      loading="lazy"
      className={`${size} shrink-0 rounded-[10px] object-cover`}
      alt=""
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${size} grid shrink-0 place-items-center rounded-[10px] bg-[#e6f0ff] font-extrabold text-brand`}
    >
      {initials(name)}
    </span>
  );
}
export function Favorite({ tutor, allowed }: { tutor: Tutor; allowed: boolean }) {
  const [saved, setSaved] = useState(!!tutor.favorite),
    [saving, setSaving] = useState(false),
    [failure, setFailure] = useState('');
  useEffect(() => {
    setSaved(!!tutor.favorite);
    setFailure('');
  }, [tutor.id, tutor.favorite]);
  if (!allowed) return null;
  async function toggle() {
    setSaving(true);
    setFailure('');
    try {
      const r = await api<{ favorite: boolean }>('/favorites/' + tutor.id, {
        method: saved ? 'DELETE' : 'PUT',
      });
      setSaved(r.favorite);
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div>
      <button
        className={`grid size-10 place-items-center rounded-full border border-line text-xl ${saved ? 'bg-rose-50 text-rose-700' : 'text-slate-600 hover:text-rose-700'}`}
        type="button"
        onClick={() => void toggle()}
        disabled={saving}
        aria-pressed={saved}
        aria-label={saved ? 'Bỏ lưu gia sư' : 'Lưu gia sư'}
      >
        <UiIcon name="heart" fill={saved ? 'currentColor' : 'none'} size={19} />
      </button>
      {failure && (
        <small role="alert" className="block text-red-800">
          {failure}
        </small>
      )}
    </div>
  );
}
export function displayTutorPrice(t: Pick<Tutor, 'price' | 'priceScope'>) {
  return t.price > 0
    ? (t.priceScope === 'minimum' ? 'Từ ' : t.priceScope === 'matched-max' ? 'Tối đa ' : '') +
        money(t.price)
    : 'Chưa cập nhật';
}
export function TutorCard(props: {
  tutor: Tutor;
  user?: User | null;
  fitToken?: string;
  origin?: MarketEntry;
  variant?: 'search' | 'tile';
}) {
  if (props.variant === 'search')
    return <SearchCard tutor={props.tutor} user={props.user} origin={props.origin} />;
  return <TutorTile {...props} />;
}
function TutorTile({
  tutor,
  user,
  fitToken,
  origin,
}: {
  tutor: Tutor;
  user?: User | null;
  fitToken?: string;
  origin?: MarketEntry;
}) {
  const state = fitToken || origin ? { fitToken, market: origin } : undefined;
  const explained = (tutor.score ?? null) !== null;
  return (
    <article className="tc-panel rd-tutor-tile flex h-full min-w-0 flex-col gap-3 p-4! transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex min-w-0 items-start gap-3">
        <div className="w-12 shrink-0">{portrait(tutor.name, tutor.avatar)}</div>
        <div className="min-w-0 flex-1">
          <h3 className="font-extrabold text-ink">
            <Link to={'/tutors/' + tutor.id} state={state} className="break-words hover:underline">
              {tutor.name}
            </Link>
          </h3>
          <p className="line-clamp-1 text-xs text-muted">
            {tutor.education || 'Gia sư LearnBridge'}
          </p>
          <p className="mt-1 text-xs text-muted">
            <span className="font-bold text-[#995000]">
              ★ {tutor.rating ? Number(tutor.rating).toFixed(1) : 'Chưa có'}
            </span>{' '}
            · {tutor.reviews || 0} đánh giá từ buổi học đã hoàn thành
          </p>
          <p className="mt-1 flex flex-wrap gap-1">
            {tutor.verified && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                Đã xác minh minh chứng
              </span>
            )}
            {!!tutor.mediaCount && (
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                Có học liệu miễn phí
              </span>
            )}
          </p>
        </div>
        <Favorite tutor={tutor} allowed={user?.role === 'student'} />
      </div>
      {explained && (
        <div className="mp-fit-explained rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <div className="flex justify-between gap-2 font-bold">
            <span title="Điểm xếp hạng theo tiêu chí bạn nhập, không phải độ chính xác của AI">
              Điểm phù hợp theo tiêu chí
            </span>
            <span>{Math.round(tutor.score!)}/100</span>
          </div>
          <progress
            className="h-2 w-full accent-blue-700"
            max={100}
            value={Math.round(tutor.score!)}
            aria-label="Điểm phù hợp theo tiêu chí"
          />
          {tutor.summary ? (
            <p className="mt-1.5 font-semibold text-blue-950">{tutor.summary}</p>
          ) : null}
          {!!tutor.reasons?.length && (
            <details className="mp-fit-reasons">
              <summary>Vì sao phù hợp? ({tutor.reasons.length})</summary>
              <ul>
                {tutor.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </details>
          )}
          {!!tutor.missed?.length && (
            <ul className="mt-1.5 list-none space-y-0.5 text-amber-900">
              <li className="font-semibold">Tiêu chí còn thiếu</li>
              {tutor.missed.map((m) => (
                <li key={m.key + m.text}>△ {m.text}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {tutor.headline && <p className="line-clamp-2 text-xs text-muted">{tutor.headline}</p>}
      <div className="flex flex-wrap gap-1">
        {(tutor.subjects || []).slice(0, 4).map((s) => (
          <span className="tc-chip" key={s}>
            {s}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted">
        {[
          tutor.city,
          modeLabel(tutor.mode),
          tutor.experience ? tutor.experience + ' năm kinh nghiệm' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="text-xs text-muted">
          <strong className="text-[15px] font-black text-[color:var(--tc-accent,var(--accent-dark))]">
            {displayTutorPrice(tutor)}
          </strong>{' '}
          / buổi 60 phút
        </span>
        <span className="flex flex-wrap gap-1.5">
          <Link to={'/tutors/' + tutor.id} state={state} className="tc-btn tc-btn-brand text-xs">
            Xem hồ sơ
          </Link>
          <Link
            to={'/compare?ids=' + tutor.id}
            aria-label={'So sánh ' + tutor.name}
            className="tc-btn tc-btn-outline text-xs"
          >
            So sánh
          </Link>
        </span>
      </div>
    </article>
  );
}
export const selectedSlot = (list: Availability[], day: number, slot: string) =>
  list.some((a) => a.day === day && a.slot === slot);
export function SlotsGrid({
  value,
  onChange,
}: {
  value: Availability[];
  onChange?: (value: Availability[]) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table
        className="w-full min-w-100 border-separate border-spacing-1 text-center text-xs"
        aria-label="Lịch theo tuần"
      >
        <thead>
          <tr>
            <th scope="col" className="p-1">
              Buổi
            </th>
            {DAYS.map(([day, label]) => (
              <th className="bg-slate-50 p-2" key={day} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SLOTS.map(([slot, label]) => (
            <tr key={slot}>
              <th scope="row" className="bg-slate-50 p-2">
                {label}
              </th>
              {DAYS.map(([day, dayLabel]) => {
                const checked = selectedSlot(value, day, slot);
                return (
                  <td
                    className={`rounded p-2 ${checked ? 'bg-violet-100 font-bold text-violet-900' : 'bg-slate-50 text-muted'}`}
                    key={day}
                  >
                    {onChange ? (
                      <input
                        type="checkbox"
                        className="size-4 accent-emerald-700"
                        checked={checked}
                        aria-label={dayLabel + ', ' + label}
                        onChange={() =>
                          onChange(
                            checked
                              ? value.filter((a) => a.day !== day || a.slot !== slot)
                              : [...value, { day, slot }],
                          )
                        }
                      />
                    ) : checked ? (
                      'Rảnh'
                    ) : (
                      '—'
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
