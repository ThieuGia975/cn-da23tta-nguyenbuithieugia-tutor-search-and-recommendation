import './ui-learning-workspace.css';
import { holdStamp } from './BookingHolds';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, json, type Tutor, type User } from './api';
import { Feedback, money, useLoad } from './components';

const btn = 'tc-btn tc-btn-brand text-sm',
  outline = 'tc-btn tc-btn-outline text-sm';
type Trial = { mode: 'off' | 'free' | 'paid'; price: number };
const trialLabel = { off: 'Không nhận học thử', free: 'Học thử miễn phí', paid: 'Học thử có phí' };
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
type Plan = {
  seriesId: number | null;
  bookingIds: number[];
  dates: string[];
  totalPrice: number;
  holdExpiresAt: string | null;
};
export function LessonSeriesPanel({ tutor, user }: { tutor: Tutor; user: User | null }) {
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState<'series' | 'trial'>('series');
  const [date, setDate] = useState(''),
    [weeks, setWeeks] = useState(8),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [subjectId, setSubjectId] = useState(tutor.subjectIds[0] || 0);
  const [plan, setPlan] = useState<Plan>();
  const trial = useLoad(
    (s) => api<Trial>('/tutors/' + tutor.id + '/trial', { signal: s }),
    String(tutor.id),
  );
  const children = useLoad(
    (s) =>
      open && user?.role === 'student'
        ? api<{ id: number; nickname: string }[]>('/lesson-children', { signal: s })
        : Promise.resolve([]),
    String(open) + ':' + user?.id,
  );
  const slots = useLoad(
    async (signal) => ({
      date,
      ...(date && open
        ? await api<{ slots: string[] }>(
            '/bookings/slots?' + new URLSearchParams({ tutorId: String(tutor.id), date }),
            { signal },
          )
        : { slots: [] }),
    }),
    date + ':' + tutor.id + ':' + open,
  );
  const currentSlots = slots.value?.date === date ? slots.value.slots : [];
  const canTrial = trial.value?.mode !== undefined && trial.value.mode !== 'off';
  const price =
    kind === 'series'
      ? (tutor.subjectRates?.find((s) => s.subjectId === subjectId)?.rate ?? tutor.price)
      : Number(trial.value?.price || 0);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (busy || !date || slots.pending || !currentSlots.includes(String(f.get('time')))) return;
    setBusy(true);
    setMessage('');
    setPlan(undefined);
    try {
      setPlan(
        await api<Plan>(
          kind === 'series' ? '/lesson-series' : '/lesson-trials',
          json('POST', {
            tutorId: tutor.id,
            subjectId: Number(f.get('subjectId')),
            gradeId: Number(f.get('gradeId')) || null,
            childId: Number(f.get('childId')) || null,
            mode: f.get('mode'),
            date,
            time: f.get('time'),
            weeks,
            expectedPrice: price,
          }),
        ),
      );
      slots.retry();
    } catch (error) {
      setMessage(errorText(error));
      slots.retry();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tc-panel bk-package lw-package space-y-3" id="goi-hoc">
      <header>
        <p className="bk-kicker">LỰA CHỌN KHÁC</p>
        <h2>Gói học hàng tuần &amp; học thử</h2>
        <p className="mt-1 text-sm text-muted">
          {trial.value?.mode === 'free'
            ? 'Gia sư có buổi học thử miễn phí.'
            : trial.value?.mode === 'paid'
              ? 'Học thử ' + money(trial.value.price) + '/buổi.'
              : 'Đặt nhiều buổi cùng thứ và khung giờ.'}
        </p>
      </header>
      {user?.role === 'student' ? (
        <>
          <button
            className={outline}
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Đóng biểu mẫu' : 'Chọn gói học hoặc học thử'}
          </button>
          {open && (
            <form className="space-y-3" onSubmit={submit}>
              <fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
                <label className="tc-field">
                  Loại lịch
                  <select
                    className="tc-input"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as typeof kind)}
                  >
                    <option value="series">Gói học hàng tuần</option>
                    {canTrial && <option value="trial">Buổi học thử</option>}
                  </select>
                </label>
                {kind === 'series' && (
                  <label className="tc-field">
                    Số tuần, mỗi tuần một buổi
                    <input
                      className="tc-input"
                      type="number"
                      min={2}
                      max={12}
                      value={weeks}
                      onChange={(e) => setWeeks(Number(e.target.value))}
                      required
                    />
                  </label>
                )}
                <label className="tc-field">
                  Môn học
                  <select
                    name="subjectId"
                    className="tc-input"
                    required
                    value={subjectId || ''}
                    onChange={(e) => {
                      setSubjectId(Number(e.target.value));
                      setPlan(undefined);
                      setMessage('');
                    }}
                    aria-label="Môn học cho gói hoặc học thử"
                  >
                    {tutor.subjectIds.map((id, i) => (
                      <option key={id} value={id}>
                        {tutor.subjects[i] || id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tc-field">
                  Cấp lớp
                  <select name="gradeId" className="tc-input">
                    <option value="">Không chọn</option>
                    {tutor.gradeIds.map((id, i) => (
                      <option key={id} value={id}>
                        {tutor.grades[i] || id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tc-field">
                  Người học
                  <select name="childId" className="tc-input">
                    <option value="">Tài khoản chính</option>
                    {children.value?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nickname}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tc-field">
                  Hình thức
                  <select name="mode" className="tc-input">
                    {tutor.mode !== 'offline' && <option value="online">Trực tuyến</option>}
                    {tutor.mode !== 'online' && <option value="offline">Trực tiếp</option>}
                  </select>
                </label>
                <label className="tc-field">
                  Ngày học đầu tiên
                  <input
                    className="tc-input"
                    type="date"
                    required
                    min={today()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label className="tc-field">
                  Giờ Việt Nam
                  <select
                    key={date}
                    name="time"
                    className="tc-input"
                    required
                    disabled={!date || slots.pending}
                  >
                    <option value="">{slots.pending ? 'Đang tải…' : 'Chọn giờ còn trống'}</option>
                    {currentSlots.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
              </fieldset>
              {date && slots.failure && <Feedback error={slots.failure} retry={slots.retry} />}
              {date && !slots.pending && !slots.failure && !currentSlots.length && (
                <p className="text-sm text-muted">Không còn giờ rảnh ngày này.</p>
              )}
              <p className="bk-estimate lw-quote">
                {kind === 'series' ? (
                  <>
                    Dự kiến <strong>{money(price * weeks)}</strong> ({money(price)} × {weeks}). Tất
                    cả ngày phải trống; nếu có trùng thì không tạo buổi nào. Gia sư xác nhận từng
                    buổi, không thu trước toàn gói.
                  </>
                ) : (
                  <>
                    Mức phí: <strong>{price ? money(price) : 'Miễn phí'}</strong> / 60 phút. Mỗi tài
                    khoản chỉ gửi một yêu cầu học thử cho gia sư này.
                  </>
                )}
              </p>
              {message && (
                <p role="alert" className="tc-danger">
                  {message}
                </p>
              )}
              {plan && (
                <p role="status" className="text-sm font-semibold text-emerald-800">
                  Đã gửi {plan.bookingIds.length} buổi chờ xác nhận.
                  {plan.holdExpiresAt && (
                    <> Hạn sớm nhất: {holdStamp(plan.holdExpiresAt)} (giờ VN).</>
                  )}
                  {plan.seriesId && (
                    <>
                      {' '}
                      <Link className="underline" to={'/student/series?series=' + plan.seriesId}>
                        Theo dõi từng buổi trong gói
                      </Link>
                      .
                    </>
                  )}{' '}
                  <Link
                    className="underline"
                    to={'/student/bookings?booking=' + plan.bookingIds[0]}
                  >
                    Xem yêu cầu đầu tiên
                  </Link>{' '}
                  ·{' '}
                  <Link className="underline" to="/student/bookings">
                    Xem tất cả
                  </Link>
                </p>
              )}
              <button
                className={btn}
                type="submit"
                disabled={
                  busy ||
                  slots.pending ||
                  !currentSlots.length ||
                  !subjectId ||
                  (kind === 'series' && price <= 0)
                }
              >
                {busy ? 'Đang kiểm tra…' : 'Gửi yêu cầu'}
              </button>
            </form>
          )}
        </>
      ) : !user ? (
        <Link className={outline} to="/login">
          Đăng nhập để đặt lịch
        </Link>
      ) : null}
    </section>
  );
}

export function TutorTrialSettings() {
  const remote = useLoad(
    (s) => api<Trial>('/profile/trial-settings', { signal: s }),
    'trial-settings',
  );
  const [draft, setDraft] = useState<Trial>(),
    [notice, setNotice] = useState(''),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const current = draft || remote.value;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    setBusy(true);
    setNotice('');
    try {
      setDraft(await api<Trial>('/profile/trial-settings', json('PUT', current)));
      setFailed(false);
      setNotice('Đã lưu cấu hình học thử.');
    } catch (error) {
      setFailed(true);
      setNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tc-panel lw-surface">
      <p className="lw-kicker">BUỔI HỌC ĐẦU TIÊN</p>
      <h2 className="tc-heading text-lg">Cấu hình buổi học thử</h2>
      <Feedback pending={remote.pending} error={remote.failure} retry={remote.retry}>
        {current && (
          <form onSubmit={submit} className="mt-3 grid max-w-lg gap-3">
            <label className="tc-field">
              Chính sách học thử
              <select
                className="tc-input"
                value={current.mode}
                onChange={(e) => setDraft({ ...current, mode: e.target.value as Trial['mode'] })}
              >
                {Object.entries(trialLabel).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {current.mode === 'paid' && (
              <label className="tc-field">
                Học phí thử (VNĐ / 60 phút)
                <input
                  className="tc-input"
                  type="number"
                  min={1000}
                  max={100000000}
                  step={1}
                  required
                  value={current.price || ''}
                  onChange={(e) => setDraft({ ...current, price: Number(e.target.value) })}
                />
              </label>
            )}
            <p className="text-xs text-muted">
              Mỗi tài khoản chỉ gửi một yêu cầu học thử. Cấu hình mới không đổi học phí của yêu cầu
              cũ.
            </p>
            {notice && (
              <p
                role={failed ? 'alert' : 'status'}
                className={failed ? 'tc-danger' : 'text-sm text-emerald-800'}
              >
                {notice}
              </p>
            )}
            <button className={btn + ' justify-self-start'} disabled={busy}>
              Lưu thiết lập
            </button>
          </form>
        )}
      </Feedback>
    </section>
  );
}

type Booking = {
  id: number;
  status: string;
  date: string | null;
  time: string | null;
  lessonKind?: string | null;
  lessonPrice?: number | null;
  seriesId?: number | null;
};
type Issue = {
  bookingId: number;
  kind: 'no-show' | 'late-cancel';
  status: 'open' | 'resolved' | 'dismissed';
  decision?: string | null;
  adminNote?: string | null;
  createdAt?: string;
};
type IssueView = {
  item: Issue | null;
  notes: { userId: number; role: string; evidence: string }[];
};
const issueKind = { 'no-show': 'Vắng buổi học', 'late-cancel': 'Hủy muộn' };
const issueState = { open: 'Chờ xử lý', resolved: 'Đã xử lý', dismissed: 'Không chấp nhận' };
const decisions: Record<string, string> = {
  'student-no-show': 'Học viên vắng',
  'tutor-no-show': 'Gia sư vắng',
  'late-cancel-confirmed': 'Xác nhận hủy muộn',
  dismissed: 'Không chấp nhận yêu cầu',
};
function Evidence({ view }: { view: IssueView }) {
  return (
    <div className="space-y-2 text-sm">
      {view.item && (
        <p>
          <strong>{issueKind[view.item.kind]}</strong> · {issueState[view.item.status]}
        </p>
      )}
      {view.item?.decision && (
        <p className="rounded-lg bg-blue-50 p-2">
          <strong>{decisions[view.item.decision]}</strong> · {view.item.adminNote}
        </p>
      )}
      {view.notes.map((n) => (
        <div key={n.userId} className="rounded-lg bg-slate-50 p-2 whitespace-pre-wrap break-words">
          <strong>{n.role === 'tutor' ? 'Gia sư' : 'Học viên/phụ huynh'}: </strong>
          {n.evidence}
        </div>
      ))}
    </div>
  );
}
export function BookingIssuePanel({
  booking,
  user,
  refresh,
}: {
  booking: Booking;
  user: User;
  refresh: () => void;
}) {
  const path = '/bookings/' + booking.id + '/dispute';
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [text, setText] = useState('');
  const remote = useLoad(
    (s) =>
      open ? api<IssueView>(path, { signal: s }) : Promise.resolve({ item: null, notes: [] }),
    path + ':' + open,
  );
  const view = remote.value;
  const start =
      booking.date && booking.time
        ? Date.parse(booking.date + 'T' + booking.time + ':00+07:00')
        : NaN,
    now = Date.now();
  const kinds =
    booking.status === 'accepted' && Number.isFinite(start)
      ? now >= start + 900000 && now <= start + 7 * 86400000
        ? ['no-show']
        : now < start && now >= start - 12 * 3600000
          ? ['late-cancel']
          : []
      : [];
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await api(
        view?.item ? path + '/evidence' : path,
        json(view?.item ? 'PUT' : 'POST', { kind: kinds[0], evidence: text }),
      );
      setText('');
      remote.retry();
      refresh();
    } catch (error) {
      setMsg(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lw-surface lw-detail-block space-y-2 border border-line p-3">
      {booking.lessonKind && (
        <p className="text-sm font-bold text-indigo-900">
          {booking.lessonKind === 'series'
            ? 'Gói hàng tuần #' + booking.seriesId
            : booking.lessonKind === 'trial-free'
              ? 'Buổi học thử miễn phí'
              : 'Học thử có phí'}
          {Number(booking.lessonPrice) > 0
            ? ' · ' + money(Number(booking.lessonPrice)) + '/buổi'
            : ''}
        </p>
      )}
      <button className={outline} type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open
          ? 'Đóng mục sự cố'
          : kinds[0] === 'late-cancel'
            ? 'Hủy muộn / báo sự cố'
            : 'Sự cố buổi học'}
      </button>
      {open && (
        <Feedback pending={remote.pending} error={remote.failure} retry={remote.retry}>
          {view && (
            <>
              <Evidence view={view} />
              {(view.item?.status === 'open' || (!view.item && kinds.length > 0)) && (
                <form className="grid gap-2" onSubmit={submit}>
                  <label className="tc-field">
                    {view.item ? 'Tường trình của bạn' : issueKind[kinds[0] as Issue['kind']]}
                    <textarea
                      className="tc-input"
                      rows={3}
                      required
                      minLength={10}
                      maxLength={1600}
                      placeholder={
                        view.notes.find((n) => n.userId === user.id)?.evidence ||
                        'Ghi thời điểm, sự việc và các chi tiết liên quan. Không dán thông tin nhạy cảm.'
                      }
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </label>
                  {!view.item && kinds[0] === 'late-cancel' && (
                    <label className="text-sm font-semibold">
                      <input required type="checkbox" /> Tôi xác nhận hủy buổi này; lịch sẽ được
                      giải phóng.
                    </label>
                  )}
                  <button className={btn + ' justify-self-start'} disabled={busy}>
                    {view.item ? 'Lưu tường trình' : 'Gửi báo cáo'}
                  </button>
                </form>
              )}
              {!view.item && !kinds.length && (
                <p className="text-xs text-muted">
                  Hủy muộn trong 12 giờ trước buổi đã xác nhận. Báo vắng từ 15 phút sau giờ bắt đầu
                  đến hết 7 ngày. Không tự thu phí hay hoàn tiền.
                </p>
              )}
              {msg && (
                <p role="alert" className="tc-danger">
                  {msg}
                </p>
              )}
            </>
          )}
        </Feedback>
      )}
    </div>
  );
}
export function AdminLessonDisputes() {
  const remote = useLoad(
    (s) => api<Issue[]>('/admin/lesson-disputes', { signal: s }),
    'admin-lesson-disputes',
  );
  const [id, setId] = useState<number>(),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const selected = useLoad(
    (s) =>
      id ? api<IssueView>('/admin/lesson-disputes/' + id, { signal: s }) : Promise.resolve(null),
    String(id),
  );
  async function resolve(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await api(
        '/admin/lesson-disputes/' + id,
        json('PATCH', { decision: f.get('decision'), note: f.get('note') }),
      );
      remote.retry();
      selected.retry();
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tc-panel lw-surface space-y-3">
      <p className="lw-kicker">QUẢN TRỊ YÊU CẦU</p>
      <h1 className="tc-heading text-xl">Sự cố buổi học</h1>
      <Feedback pending={remote.pending} error={remote.failure} retry={remote.retry}>
        {!!remote.value?.length ? (
          <ul className="grid gap-2">
            {remote.value.map((x) => (
              <li key={x.bookingId}>
                <button
                  className={outline}
                  type="button"
                  aria-pressed={id === x.bookingId}
                  onClick={() => {
                    setId(x.bookingId);
                    setMessage('');
                  }}
                >
                  #{x.bookingId} · {issueKind[x.kind]} · {issueState[x.status]}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Chưa có yêu cầu xử lý.</p>
        )}
      </Feedback>
      {!!id && (
        <Feedback pending={selected.pending} error={selected.failure} retry={selected.retry}>
          {selected.value?.item && (
            <>
              <Evidence view={selected.value} />
              {selected.value.item.status === 'open' && (
                <form key={id} className="grid max-w-xl gap-2" onSubmit={resolve}>
                  <label className="tc-field">
                    Kết luận
                    <select className="tc-input" name="decision" required defaultValue="">
                      <option value="" disabled>
                        Chọn kết luận
                      </option>
                      {Object.entries(decisions)
                        .filter(
                          ([k]) =>
                            k === 'dismissed' ||
                            (selected.value?.item?.kind === 'late-cancel'
                              ? k === 'late-cancel-confirmed'
                              : k.endsWith('no-show')),
                        )
                        .map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="tc-field">
                    Lý do
                    <textarea
                      className="tc-input"
                      name="note"
                      required
                      minLength={10}
                      maxLength={900}
                    />
                  </label>
                  <p className="text-xs text-muted">
                    Quyết định này không tự thu tiền hoặc hoàn tiền.
                  </p>
                  {message && (
                    <p role="alert" className="tc-danger">
                      {message}
                    </p>
                  )}
                  <button className={btn + ' justify-self-start'} disabled={busy}>
                    Lưu kết luận
                  </button>
                </form>
              )}
            </>
          )}
        </Feedback>
      )}
    </section>
  );
}
export type ReviewReplies = { editable: boolean; items: { reviewId: number; body: string }[] };
export function TutorReviewReply({
  reviewId,
  reply,
  editable,
  refresh,
}: {
  reviewId: number;
  reply?: string;
  editable: boolean;
  refresh: () => void;
}) {
  const [draft, setDraft] = useState<string>(),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault();
    setFailure('');
    setBusy(true);
    try {
      await api('/reviews/' + reviewId + '/reply', json('PUT', { body: draft }));
      setDraft(undefined);
      refresh();
    } catch (ex) {
      setFailure(errorText(ex));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 space-y-2">
      {reply && (
        <p className="rounded-lg bg-indigo-50 p-2 text-sm whitespace-pre-wrap break-words">
          <strong>Phản hồi của gia sư: </strong>
          {reply}
        </p>
      )}
      {editable && draft === undefined && (
        <button type="button" className={outline} onClick={() => setDraft(reply || '')}>
          {reply ? 'Sửa phản hồi' : 'Phản hồi đánh giá'}
        </button>
      )}
      {editable && draft !== undefined && (
        <form className="grid gap-2" onSubmit={save}>
          <label className="tc-field">
            Phản hồi công khai
            <textarea
              className="tc-input"
              rows={3}
              minLength={3}
              maxLength={1000}
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={btn} disabled={busy}>
              Lưu phản hồi
            </button>
            <button
              className={outline}
              type="button"
              disabled={busy}
              onClick={() => setDraft(undefined)}
            >
              Đóng
            </button>
            {reply && (
              <button
                className={outline}
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm('Xóa phản hồi công khai này?')) return;
                  setBusy(true);
                  try {
                    await api('/reviews/' + reviewId + '/reply', { method: 'DELETE' });
                    setDraft(undefined);
                    refresh();
                  } catch (e) {
                    setFailure(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Xóa
              </button>
            )}
          </div>
        </form>
      )}
      {failure && (
        <p role="alert" className="tc-danger">
          {failure}
        </p>
      )}
    </div>
  );
}
