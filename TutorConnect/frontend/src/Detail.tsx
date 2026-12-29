import { holdDuration, holdStamp } from './BookingHolds';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, json, errorText, type Tutor, type User } from './api';
import {
  Avatar,
  Favorite,
  displayTutorPrice,
  Feedback,
  SlotsGrid,
  money,
  modeLabel,
  useLoad,
} from './components';
import { allowedPlayer, MediaCard, type Media } from './MediaCard';
import { ChildSelect } from './Privacy';
import { LessonSeriesPanel, TutorReviewReply, type ReviewReplies } from './LessonsPlus';
import { StartChat } from './Chat';
import { ReportButton as ProfileReportButton } from './Trust';
import './ui-booking.css';
import './ui-design-discovery.css';
import type { MarketEntry } from './market';

const vnDate = (value = new Date()) => {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join('-');
};
const maxDate = () => vnDate(new Date(Date.now() + 90 * 86400000));
function queryDate(value: string | null) {
  if (!value || !/^(20[0-9]{2})-(0[1-9]|1[0-2])-([0-2][0-9]|3[01])$/.test(value)) return '';
  const dt = new Date(value + 'T12:00:00Z');
  return Number.isFinite(dt.getTime()) &&
    dt.toISOString().slice(0, 10) === value &&
    value >= vnDate() &&
    value <= maxDate()
    ? value
    : '';
}
const timeQuery = (v: string | null) => (v && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v) ? v : '');
const asLocal = (date: string, time: string) => {
  const timestamp = new Date(date + 'T' + time + ':00+07:00');
  if (
    !Number.isFinite(+timestamp) ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ===
      new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }).resolvedOptions().timeZone
  )
    return '';
  const formatter = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hourCycle: 'h23',
  });
  return formatter.format(timestamp);
};
type SlotState = { time: string; state: 'free' | 'held' | 'booked' | 'busy' };
const stateText: Record<string, string> = {
  held: 'Đang có yêu cầu chờ xác nhận',
  booked: 'Đã có lịch học',
  busy: 'Gia sư bận',
};
function getMarket(state: unknown): MarketEntry | undefined {
  const market = (state as { market?: MarketEntry } | null)?.market;
  return market &&
    typeof market.origin === 'string' &&
    /^\/(tutors|recommend)(\?|$)/.test(market.origin)
    ? market
    : undefined;
}
function BookingPanel({ tutor, user }: { tutor: Tutor; user: User | null }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search),
    market = getMarket(location.state);
  const subject =
    market?.subjectId && tutor.subjectIds?.includes(market.subjectId) ? market.subjectId : '';
  const [subjectId, setSubjectId] = useState(
    Number(subject) || (tutor.subjectIds.length === 1 ? tutor.subjectIds[0] : 0),
  );
  const selectedRate =
    tutor.subjectRates?.find((x) => x.subjectId === subjectId)?.rate ?? tutor.price;
  const grade = market?.gradeId && tutor.gradeIds?.includes(market.gradeId) ? market.gradeId : '';
  const mode =
    market?.mode && (tutor.mode === 'both' || tutor.mode === market.mode)
      ? market.mode
      : tutor.mode === 'offline'
        ? 'offline'
        : 'online';
  const requestedDate = queryDate(params.get('date')),
    requestedTime = timeQuery(params.get('time'));
  const [date, setDate] = useState(requestedDate),
    [time, setTime] = useState('');
  const [preselect, setPreselect] = useState(requestedDate && requestedTime ? requestedTime : '');
  const slots = useLoad(
    async (signal) => ({
      date,
      ...(date
        ? await api<{ slots: string[]; states: SlotState[] }>(
            '/bookings/slots?' + new URLSearchParams({ tutorId: String(tutor.id), date }),
            { signal },
          )
        : { slots: [], states: [] }),
    }),
    tutor.id + '|' + date,
  );
  const current = slots.value?.date === date ? slots.value : undefined;
  const available = !!current?.slots.includes(time) && !slots.pending;
  const policy = useLoad(
    (s) => api<{ minutes: number }>('/bookings/hold-policy', { signal: s }),
    'booking-hold-policy',
  );
  const [saving, setSaving] = useState(false),
    [success, setSuccess] = useState<{ id: number; holdExpiresAt: string | null } | null>(null),
    [failure, setFailure] = useState('');
  useEffect(() => {
    if (!preselect || slots.pending || !current) return;
    setPreselect('');
    if (current.slots.includes(preselect)) setTime(preselect);
    else setFailure('Khung giờ từ danh sách không còn trống. Bạn có thể chọn một giờ khác.');
  }, [current, preselect, slots.pending]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!date || !time || !available || saving) return;
    const f = new FormData(e.currentTarget);
    setSaving(true);
    setFailure('');
    setSuccess(null);
    try {
      const saved = await api<{ id: number; holdExpiresAt: string | null }>(
        '/bookings',
        json('POST', {
          tutorId: tutor.id,
          subjectId: Number(f.get('subjectId')),
          expectedPrice: selectedRate,
          gradeId: Number(f.get('gradeId')) || undefined,
          mode: f.get('mode'),
          date,
          time,
          childId: Number(f.get('childId')) || undefined,
          fitToken:
            typeof location.state?.fitToken === 'string' ? location.state.fitToken : undefined,
          message: String(f.get('message') || '').trim(),
        }),
      );
      setSuccess(saved);
      setTime('');
      slots.retry();
    } catch (e) {
      // Trùng giờ: hiện lý do + giờ khác còn trống, làm mới lưới giờ để chọn lại ngay.
      setFailure(errorText(e));
      setTime('');
      slots.retry();
    } finally {
      setSaving(false);
    }
  }
  const states = current?.states || [];
  return (
    <section
      className="tc-panel bk-book"
      id="dat-lich"
      aria-labelledby="bk-book-title"
      tabIndex={-1}
    >
      <header className="bk-book-header">
        <div className="bk-kicker">ĐẶT LỊCH</div>
        <h2 id="bk-book-title">Chọn buổi học</h2>
        <p>
          <strong>
            {subjectId
              ? selectedRate > 0
                ? money(selectedRate)
                : 'Chưa cập nhật'
              : displayTutorPrice(tutor)}
          </strong>{' '}
          <span>/ buổi 60 phút</span>
        </p>
      </header>
      <ol className="mp-book-steps" aria-label="Quy trình đặt lịch">
        <li>Chọn ngày và giờ</li>
        <li>Gửi yêu cầu</li>
        <li>Chờ gia sư xác nhận</li>
      </ol>
      {user?.role === 'student' ? (
        <form onSubmit={submit} className="space-y-3">
          <fieldset disabled={saving} className="space-y-3">
            <ChildSelect user={user} />
            <div className="bk-form-grid">
              <label className="tc-field">
                Môn học
                <select
                  className="tc-input"
                  name="subjectId"
                  required
                  value={subjectId || ''}
                  onChange={(e) => {
                    setSubjectId(Number(e.target.value));
                    setFailure('');
                    setSuccess(null);
                  }}
                  aria-label="Môn học đặt một buổi"
                >
                  <option value="" disabled>
                    Chọn môn học
                  </option>
                  {tutor.subjectIds?.map((id, i) => (
                    <option value={id} key={id}>
                      {tutor.subjects[i] || 'Môn ' + id}
                    </option>
                  ))}
                </select>
              </label>
              {!!tutor.gradeIds?.length && (
                <label className="tc-field">
                  Cấp lớp
                  <select className="tc-input" name="gradeId" defaultValue={grade}>
                    <option value="">Không bắt buộc</option>
                    {tutor.gradeIds.map((id, i) => (
                      <option value={id} key={id}>
                        {tutor.grades[i] || 'Lớp ' + id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="tc-field">
                Hình thức
                <select name="mode" className="tc-input" defaultValue={mode} required>
                  {tutor.mode !== 'offline' && <option value="online">Trực tuyến</option>}
                  {tutor.mode !== 'online' && <option value="offline">Trực tiếp</option>}
                </select>
              </label>
              <label className="tc-field">
                Ngày học
                <input
                  className="tc-input"
                  type="date"
                  required
                  min={vnDate()}
                  max={maxDate()}
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setTime('');
                    setPreselect('');
                    setSuccess(null);
                    setFailure('');
                  }}
                />
              </label>
            </div>
            <div>
              <div className="bk-slot-header">
                <p id="bk-slots" className="tc-field">
                  Khung giờ
                </p>
                <span>Giờ Việt Nam · UTC+7</span>
              </div>
              {!date ? (
                <p className="bk-empty">Chọn ngày để xem giờ gia sư nhận dạy.</p>
              ) : slots.pending || (!current && !slots.failure) ? (
                <p className="bk-empty" role="status">
                  Đang kiểm tra khung giờ…
                </p>
              ) : (
                states.length > 0 && (
                  <div className="bk-slots" role="radiogroup" aria-labelledby="bk-slots">
                    {states.map((slot) => (
                      <label key={slot.time} className="bk-slot" data-slot={slot.state}>
                        <input
                          className="sr-only"
                          type="radio"
                          name="lessonSlot"
                          value={slot.time}
                          checked={time === slot.time}
                          disabled={slot.state !== 'free'}
                          onChange={() => {
                            setTime(slot.time);
                            setFailure('');
                            setSuccess(null);
                          }}
                        />
                        <span className="bk-slot-time">{slot.time}</span>
                        <span className="bk-slot-state">
                          {slot.state === 'free'
                            ? 'Còn trống'
                            : slot.state === 'held'
                              ? 'Chờ duyệt'
                              : slot.state === 'booked'
                                ? 'Đã đặt'
                                : 'Bận'}
                        </span>
                        <span className="sr-only">{stateText[slot.state] || ''}</span>
                      </label>
                    ))}
                  </div>
                )
              )}
              {available && asLocal(date, time) && (
                <p className="mt-2 text-xs text-muted">
                  Theo múi giờ thiết bị: {asLocal(date, time)}
                </p>
              )}
              {date && slots.failure && <Feedback error={slots.failure} retry={slots.retry} />}
              {date && !slots.pending && !slots.failure && !states.length && (
                <p className="mt-1 rounded-xl bg-amber-50 p-2 text-xs text-amber-900">
                  Gia sư không nhận dạy vào ngày này. Hãy chọn ngày khác.
                </p>
              )}
              {date && !slots.pending && !!states.length && !current?.slots.length && (
                <p className="mt-1 rounded-xl bg-amber-50 p-2 text-xs text-amber-900">
                  Ngày này đã kín giờ. Hãy chọn ngày khác.
                </p>
              )}
            </div>
            <label className="tc-field">
              Lời nhắn cho gia sư
              <textarea
                name="message"
                rows={3}
                maxLength={1000}
                className="tc-input"
                placeholder="Mục tiêu, trình độ hiện tại hoặc nội dung muốn học…"
              />
            </label>
          </fieldset>
          {subjectId > 0 && selectedRate <= 0 && (
            <p className="text-sm text-muted">Gia sư chưa công bố học phí cho môn này.</p>
          )}
          {failure && (
            <div role="alert" className="tc-danger">
              {failure}
            </div>
          )}
          {success && (
            <div
              className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
              role="status"
            >
              Đã gửi yêu cầu
              {success.holdExpiresAt
                ? ' · giữ chỗ đến ' + holdStamp(success.holdExpiresAt) + ' (giờ VN)'
                : ''}
              .{' '}
              <Link to={'/student/bookings?booking=' + success.id} className="font-bold underline">
                Xem lịch của tôi →
              </Link>
            </div>
          )}
          <button
            type="submit"
            className="tc-btn tc-btn-brand w-full"
            disabled={saving || !available || !subjectId || selectedRate <= 0}
          >
            {saving ? 'Đang gửi…' : 'Gửi yêu cầu đặt lịch'}
          </button>
          <p className="text-xs text-muted">
            Chưa thu phí khi gửi yêu cầu.{' '}
            {policy.value
              ? 'Gia sư có tối đa ' +
                holdDuration(policy.value.minutes) +
                ' để phản hồi và không quá giờ bắt đầu buổi học.'
              : 'Yêu cầu chỉ giữ chỗ đến hạn phản hồi, không quá giờ bắt đầu.'}
          </p>
        </form>
      ) : user ? (
        <p className="text-sm text-muted">
          Chỉ tài khoản học sinh hoặc phụ huynh mới gửi được yêu cầu học.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            Đăng nhập bằng tài khoản học sinh hoặc phụ huynh để chọn giờ và gửi yêu cầu.
          </p>
          <Link
            state={{ returnTo: location.pathname + location.search + location.hash, market }}
            to="/login/student"
            className="tc-btn tc-btn-brand w-full"
          >
            Đăng nhập để gửi yêu cầu
          </Link>
        </>
      )}
    </section>
  );
}
const reasons: [string, string][] = [
  ['offensive', 'Ngôn từ xúc phạm'],
  ['fake', 'Nghi đánh giá giả'],
  ['spam', 'Spam / quảng cáo'],
  ['privacy', 'Lộ thông tin cá nhân'],
  ['other', 'Lý do khác'],
];
function ReportButton({ reviewId, user }: { reviewId: number; user: User | null }) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState('offensive'),
    [detail, setDetail] = useState(''),
    [msg, setMsg] = useState<{ t: string; err?: boolean }>(),
    [busy, setBusy] = useState(false);
  if (!user || user.role === 'admin') return null;
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(undefined);
    try {
      await api('/reviews/' + reviewId + '/report', json('POST', { reason, detail }));
      setMsg({ t: 'Đã gửi báo cáo. Quản trị viên sẽ xem xét.' });
      setOpen(false);
    } catch (x) {
      setMsg({ t: errorText(x), err: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-1">
      <button
        type="button"
        className="text-xs font-semibold text-slate-500 underline hover:text-rose-700"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Báo cáo nội dung
      </button>
      {open && (
        <form
          onSubmit={send}
          className="mt-2 grid gap-2 rounded-xl border border-line bg-white p-3"
        >
          <select
            aria-label="Lý do báo cáo"
            className="tc-input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {reasons.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <textarea
            aria-label="Mô tả thêm"
            className="tc-input"
            rows={2}
            maxLength={500}
            required={reason === 'other'}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="Mô tả ngắn (bắt buộc nếu chọn lý do khác)"
          />
          <div className="flex gap-2">
            <button className="tc-btn tc-btn-brand text-xs" disabled={busy}>
              Gửi báo cáo
            </button>
            <button
              type="button"
              className="tc-btn tc-btn-outline text-xs"
              onClick={() => setOpen(false)}
            >
              Hủy
            </button>
          </div>
        </form>
      )}
      {msg && (
        <p
          role={msg.err ? 'alert' : 'status'}
          className={'mt-1 text-xs ' + (msg.err ? 'text-rose-700' : 'text-emerald-800')}
        >
          {msg.t}
        </p>
      )}
    </div>
  );
}
export default function Detail({ user }: { user: User | null }) {
  const { id } = useParams();
  const location = useLocation();
  const source = getMarket(location.state)?.origin;
  const [bookingSeen, setBookingSeen] = useState(false);
  const row = useLoad(
    (s) => api<Tutor>('/tutors/' + encodeURIComponent(id || ''), { signal: s }),
    [id, user?.id].join('|'),
  );
  const media = useLoad(
    (s) => api<Media[]>('/tutors/' + encodeURIComponent(id || '') + '/media', { signal: s }),
    String(id),
  );
  const listedMedia = media.value?.filter((m) => String(m.tutorId) === id) || [];
  const intro = listedMedia.find((m) => m.kind === 'video' && !!m.embed && allowedPlayer(m.embed));
  const moreMedia = listedMedia.filter((m) => m.id !== intro?.id);
  const [pickedMedia, setPickedMedia] = useState<number | null>(null);
  const [anchor, setAnchor] = useState(() => window.location.hash);
  useEffect(() => {
    const sync = () => setAnchor(window.location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [location.hash]);
  const ordered = intro ? [intro, ...moreMedia] : moreMedia;
  const selection = ordered.find((m) => m.id === pickedMedia) || ordered[0];
  const ready = !!row.value && !row.pending;
  useEffect(() => {
    if (!ready) return;
    const booking = document.getElementById('dat-lich');
    if (!booking) return;
    const observer = new IntersectionObserver(
      ([entry]) => setBookingSeen(!!entry?.isIntersecting),
      { threshold: 0.06 },
    );
    observer.observe(booking);
    const jump =
      location.hash === '#dat-lich'
        ? requestAnimationFrame(() => booking.scrollIntoView({ block: 'start' }))
        : 0;
    return () => {
      observer.disconnect();
      if (jump) cancelAnimationFrame(jump);
    };
  }, [id, ready, location.hash, location.search]);
  const reviewReplies = useLoad(
    (s) =>
      api<ReviewReplies>('/tutors/' + encodeURIComponent(id || '') + '/review-replies', {
        signal: s,
      }),
    String(id) + '|' + String(user?.id),
  );
  useEffect(() => {
    if (!row.value) return;
    const t = row.value,
      prior = document.title,
      desc = document.querySelector('meta[name="description"]'),
      old = desc?.getAttribute('content');
    document.title = t.name + ' · Gia sư ' + (t.subjects?.[0] || '') + ' | LearnBridge';
    desc?.setAttribute(
      'content',
      (t.headline || 'Xem hồ sơ, lịch dạy và đánh giá của gia sư ' + t.name + ' trên LearnBridge.')
        .trim()
        .slice(0, 160),
    );
    return () => {
      document.title = prior;
      if (old !== null && old !== undefined) desc?.setAttribute('content', old);
    };
  }, [row.value]);
  const links = [
    ['gioi-thieu', 'Tổng quan'],
    ['mon-day', 'Môn dạy'],
    ...(intro || moreMedia.length ? [['hoc-thu', 'Video & học thử']] : []),
    ['lich-ranh', 'Lịch rảnh'],
    ['danh-gia', 'Đánh giá'],
    ['dat-lich', 'Đặt lịch'],
  ];
  const t = row.value;
  return (
    <main className="tc-profile bk-profile tc-design-profile" id="main">
      <div className="site-container">
        <nav className="bk-breadcrumb" aria-label="Đường dẫn">
          <Link to={source || '/tutors'}>
            ‹{' '}
            {source?.startsWith('/recommend')
              ? 'Về tiêu chí gợi ý'
              : source
                ? 'Về kết quả tìm kiếm'
                : 'Danh sách gia sư'}
          </Link>
          {t && (
            <>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{t.name}</span>
            </>
          )}
        </nav>
        <Feedback pending={row.pending} error={row.failure} retry={row.retry}>
          {t && (
            <div className="bk-layout">
              <div className="bk-main">
                <section className="tc-panel bk-hero" id="gioi-thieu">
                  <div className="bk-hero-main">
                    <Avatar name={t.name} src={t.avatar} large />
                    <div className="bk-identity">
                      <p className="bk-kicker">HỒ SƠ GIA SƯ</p>
                      <h1>{t.name}</h1>
                      {t.headline && <p className="bk-lead">{t.headline}</p>}
                      <p className="bk-where">
                        {[
                          t.occupation,
                          [t.district, t.city].filter(Boolean).join(', '),
                          modeLabel(t.mode),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <Favorite tutor={t} allowed={user?.role === 'student'} />
                  </div>
                  <div className="bk-badges">
                    {t.approved && <span>✓ Hồ sơ đã duyệt</span>}
                    {t.verified && <span>✓ Đã xác minh minh chứng</span>}
                  </div>
                  <div className="bk-facts">
                    <a href="#danh-gia">
                      <span>{t.rating ? '★ ' + Number(t.rating).toFixed(1) : 'Chưa có'}</span>
                      <small>{t.reviews || 0} đánh giá</small>
                    </a>
                    <div>
                      <span>{t.experience ? t.experience + ' năm' : 'Chưa cập nhật'}</span>
                      <small>Kinh nghiệm</small>
                    </div>
                    <div>
                      <span>{displayTutorPrice(t)}</span>
                      <small>Học phí / 60 phút</small>
                    </div>
                  </div>
                  <div className="bk-hero-actions">
                    <a href="#dat-lich" className="tc-btn tc-btn-brand">
                      Đặt buổi học
                    </a>
                    <StartChat tutorId={t.id} user={user} className="tc-btn tc-btn-outline" />
                    <Link to={'/compare?ids=' + t.id} className="tc-btn tc-btn-outline">
                      So sánh
                    </Link>
                    {user && user.role !== 'admin' && !t.isOwn && (
                      <ProfileReportButton
                        scope="profile"
                        threadId={t.id}
                        className="tc-btn tc-btn-outline"
                      />
                    )}
                  </div>
                </section>
                <nav className="bk-tabs" aria-label="Nội dung hồ sơ">
                  {links.map(([id, label]) => (
                    <a
                      href={'#' + id}
                      key={id}
                      aria-current={anchor === '#' + id ? 'location' : undefined}
                    >
                      {label}
                    </a>
                  ))}
                </nav>
                {(intro || moreMedia.length > 0) && (
                  <section className="tc-panel bk-card bk-media" id="hoc-thu">
                    <p className="bk-kicker">XEM TRƯỚC KHI ĐẶT</p>
                    <h2>
                      {selection?.kind === 'assessment'
                        ? 'Bài kiểm tra'
                        : selection?.kind === 'course'
                          ? 'Bài dạy mẫu'
                          : 'Video giới thiệu'}
                    </h2>
                    <p className="bk-caption">Nội dung do gia sư đăng và đã được duyệt.</p>
                    {selection && (
                      <div className="tc38-profile-gallery">
                        <div className="tc38-gallery-stage" id="gallery-preview">
                          <MediaCard key={selection.id} m={selection} />
                        </div>
                        {ordered.length > 1 && (
                          <nav
                            aria-label="Danh sách video và bài học"
                            className="tc38-gallery-index"
                          >
                            {ordered.map((m, i) => (
                              <button
                                key={m.id}
                                type="button"
                                aria-pressed={m.id === selection.id}
                                aria-controls="gallery-preview"
                                onClick={() => setPickedMedia(m.id)}
                              >
                                <b>{String(i + 1).padStart(2, '0')}</b>
                                <span>
                                  <strong>{m.title}</strong>
                                  <small>
                                    {m.kind === 'course'
                                      ? 'Khóa học thử'
                                      : m.kind === 'assessment'
                                        ? 'Bài kiểm tra'
                                        : 'Video giới thiệu'}
                                  </small>
                                </span>
                              </button>
                            ))}
                          </nav>
                        )}
                      </div>
                    )}
                  </section>
                )}
                <section className="tc-panel bk-card">
                  <p className="bk-kicker">TÌM HIỂU GIA SƯ</p>
                  <h2>Giới thiệu &amp; phương pháp</h2>
                  {t.education && <p className="bk-caption">{t.education}</p>}
                  <p className="bk-copy">{t.bio || 'Gia sư chưa cập nhật phần giới thiệu.'}</p>
                  {t.teachingMethod && (
                    <>
                      <h3>Phương pháp giảng dạy</h3>
                      <p className="bk-copy">{t.teachingMethod}</p>
                    </>
                  )}
                  {t.achievements && (
                    <>
                      <h3>Thành tích &amp; kinh nghiệm</h3>
                      <p className="bk-copy">{t.achievements}</p>
                    </>
                  )}
                  {!!t.goals?.length && (
                    <div className="bk-pills">
                      {t.goals.map((g) => (
                        <span key={g}>{g}</span>
                      ))}
                    </div>
                  )}
                </section>
                <section className="tc-panel bk-card" id="mon-day">
                  <h2>Môn dạy &amp; cấp lớp</h2>
                  <div className="mt-3" aria-label="Học phí theo từng môn">
                    <h3 className="mb-2 text-sm font-bold">Học phí theo từng môn / 60 phút</h3>
                    <dl className="grid gap-1">
                      {t.subjectRates?.map((r) => (
                        <div
                          key={r.subjectId}
                          className="flex items-center justify-between gap-3 border-b border-slate-100 py-1 text-sm"
                        >
                          <dt>{t.subjects[t.subjectIds.indexOf(r.subjectId)]}</dt>
                          <dd className="font-semibold">
                            {r.rate > 0 ? money(r.rate) : 'Chưa cập nhật'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="bk-pills bk-subject-links">
                    {t.subjects?.map((s, i) => (
                      <Link key={s + i} to={'/tutors?subjectId=' + t.subjectIds[i]}>
                        {s}
                      </Link>
                    ))}
                  </div>
                  <p className="bk-caption">{t.grades?.join(' · ') || 'Chưa cập nhật cấp lớp.'}</p>
                </section>
                <section className="tc-panel bk-card" id="lich-ranh">
                  <div className="bk-slot-header">
                    <h2>Lịch nhận dạy hằng tuần</h2>
                    <span>Giờ Việt Nam · UTC+7</span>
                  </div>
                  <p className="bk-caption">
                    Đây là lịch lặp lại. Chọn ngày trong phần đặt lịch để xem các giờ còn trống thực
                    tế.
                  </p>
                  {t.availability?.length ? (
                    <SlotsGrid value={t.availability} />
                  ) : (
                    <p className="bk-empty">Gia sư chưa cập nhật lịch rảnh.</p>
                  )}
                  <a href="#dat-lich" className="bk-inline-link">
                    Kiểm tra giờ trống →
                  </a>
                </section>
                <section className="tc-panel bk-card" id="danh-gia">
                  <div className="bk-review-summary">
                    <div>
                      <p className="bk-kicker">PHẢN HỒI TỪ HỌC VIÊN</p>
                      <h2>Đánh giá sau buổi học</h2>
                    </div>
                    {!!t.reviews && (
                      <strong>
                        ★ {Number(t.rating).toFixed(1)} <small>· {t.reviews} đánh giá</small>
                      </strong>
                    )}
                  </div>
                  <p className="bk-caption">
                    Mỗi buổi học đã hoàn thành chỉ được đánh giá một lần.
                  </p>
                  {t.reviewItems?.length ? (
                    <ul className="bk-reviews">
                      {t.reviewItems.map((r) => (
                        <li key={r.id}>
                          <div className="bk-review-head">
                            <strong>{r.name}</strong>
                            <span aria-label={r.rating + ' trên 5 sao'}>
                              ★ {Number(r.rating).toFixed(1)}
                            </span>
                          </div>
                          <small>
                            ✓ Buổi học đã hoàn thành{r.subjectName ? ' · ' + r.subjectName : ''}
                            {r.lessonDate
                              ? ' · ' + r.lessonDate.split('-').reverse().join('/')
                              : ''}
                          </small>
                          {r.comment && <p className="bk-copy">{r.comment}</p>}
                          <ReportButton reviewId={r.id} user={user} />
                          <TutorReviewReply
                            reviewId={r.id}
                            reply={
                              reviewReplies.value?.items.find((x) => x.reviewId === r.id)?.body
                            }
                            editable={!!reviewReplies.value?.editable}
                            refresh={reviewReplies.retry}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="bk-empty">Chưa có đánh giá nào.</p>
                  )}
                </section>
              </div>
              <aside className="bk-book-rail" aria-label="Đặt lịch với gia sư">
                <BookingPanel key={t.id + ':' + location.search} tutor={t} user={user} />
                <LessonSeriesPanel key={t.id} tutor={t} user={user} />
              </aside>
              {(!user || user.role === 'student') && !bookingSeen && (
                <div className="bk-mobile-cta">
                  <div>
                    <strong>{displayTutorPrice(t)}</strong>
                    <small>60 phút · giờ Việt Nam</small>
                  </div>
                  <a href="#dat-lich" className="tc-btn tc-btn-brand">
                    Chọn lịch học
                  </a>
                </div>
              )}
            </div>
          )}
        </Feedback>
      </div>
    </main>
  );
}
