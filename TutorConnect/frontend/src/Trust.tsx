import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, json } from './api';
import {
  button,
  field,
  Label,
  Load,
  Notice,
  outline,
  Pane,
  PageHead,
  Pill,
  Place,
  useAction,
  useRemote,
  vnDate,
} from './kit';
import './ui-trust.css';

export type ReportScope = 'direct' | 'booking';
type Scope = ReportScope | 'profile';
export const TRUST_UPDATED = 'tutorconnect:trust-updated';
const reasons = {
  harassment: 'Quấy rối hoặc xúc phạm',
  spam: 'Tin rác hoặc gửi lặp lại',
  off_platform: 'Yêu cầu liên hệ hoặc thanh toán bên ngoài',
  fraud: 'Nghi ngờ lừa đảo',
  fake_credentials: 'Nghi ngờ minh chứng hoặc hồ sơ giả',
  other: 'Lý do khác',
};
type Reason = keyof typeof reasons;
type State = 'pending' | 'reviewing' | 'resolved' | 'dismissed';
type Action = 'none' | 'warn' | 'suspend' | 'ban';
type Report = {
  id: number;
  scope: Scope;
  threadId: number;
  reporterId: number;
  reporterName: string;
  subjectId: number;
  subjectName: string;
  reason: Reason;
  detail: string;
  status: State;
  note: string;
  createdAt: string;
  reviewedAt: string | null;
  messageId: number | null;
  evidence: string | null;
  evidenceAt: string | null;
  action: Action | null;
  actionUntil: string | null;
  accountState: 'active' | 'locked' | 'suspended';
};
type Appeal = {
  id: number;
  reportId: number;
  subjectName: string;
  reason: string;
  text: string;
  status: 'pending' | 'accepted' | 'rejected';
  resolution: string | null;
  createdAt: string;
};
const states: Record<State, string> = {
  pending: 'Chờ xử lý',
  reviewing: 'Đang xem xét',
  resolved: 'Đã xử lý',
  dismissed: 'Đã đóng',
};
const account = { active: 'Đang hoạt động', locked: 'Đã khóa', suspended: 'Tạm khóa' };
const measures: Record<Action, string> = {
  none: 'Không áp dụng',
  warn: 'Cảnh cáo',
  suspend: 'Tạm khóa có thời hạn',
  ban: 'Khóa không thời hạn',
};
const appealStates = { pending: 'Chờ xem xét', accepted: 'Đã chấp nhận', rejected: 'Đã từ chối' };
const scopes = { direct: 'Trao đổi trực tiếp', booking: 'Yêu cầu học', profile: 'Hồ sơ gia sư' };
export const trustDate = (val: string | null | undefined) => {
  if (!val) return 'Không xác định';
  const iso = val.replace(' ', 'T'),
    time = new Date(/(?:Z|[+-]\d\d:\d\d)$/i.test(iso) ? iso : iso + 'Z');
  return Number.isNaN(+time)
    ? vnDate(val)
    : new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(time) + ' (giờ Việt Nam)';
};
function moderationChanged() {
  window.dispatchEvent(new Event(TRUST_UPDATED));
}

export function ReportButton({
  scope,
  threadId,
  messageId,
  className,
}: {
  scope: Scope;
  threadId: number;
  messageId?: number;
  className?: string;
}) {
  const label = messageId
    ? 'Báo cáo tin nhắn'
    : scope === 'profile'
      ? 'Báo cáo hồ sơ'
      : 'Báo cáo người dùng';
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    title = useId();
  const [open, setOpen] = useState(false),
    [done, setDone] = useState(false),
    [reason, setReason] = useState<Reason>(scope === 'profile' ? 'fake_credentials' : 'harassment'),
    [detail, setDetail] = useState('');
  const action = useAction();
  useEffect(() => {
    const d = dialog.current;
    if (open && !d?.open) d?.showModal();
  }, [open]);
  function close() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    if (action.busy || done) return;
    const pre =
      scope === 'direct' ? '/conversations/' : scope === 'profile' ? '/tutors/' : '/bookings/';
    if (
      await action.run(
        () =>
          api(
            pre + threadId + '/report',
            json('POST', { reason, detail: detail.trim(), ...(messageId ? { messageId } : {}) }),
          ),
        'Đã gửi báo cáo.',
      )
    ) {
      setDone(true);
      setDetail('');
    }
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className || outline + ' text-xs!'}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <dialog
          aria-labelledby={title}
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            if (!action.busy) close();
          }}
          className="tc-trust-dialog"
        >
          <div className="tc-trust-dialog-head">
            <h2 id={title}>{label}</h2>
            <button
              type="button"
              className={outline}
              aria-label="Đóng báo cáo"
              disabled={action.busy}
              onClick={close}
            >
              ×
            </button>
          </div>
          {done ? (
            <>
              <Notice message="Đã gửi báo cáo đến quản trị viên. Người được báo cáo không nhận nội dung bạn nhập." />
              <button type="button" className={button + ' mt-3'} onClick={close}>
                Xong
              </button>
            </>
          ) : (
            <form className="grid gap-3" onSubmit={send}>
              <p className="tc-trust-hint">
                {messageId
                  ? 'Chỉ nội dung văn bản của tin nhắn này được đính kèm để quản trị viên xem xét. Tin nhắn khác và ảnh riêng không được gửi.'
                  : scope === 'profile'
                    ? 'Quản trị viên nhận lý do và mô tả bạn gửi, không nhận tài liệu riêng của bạn.'
                    : 'Quản trị viên không nhận lịch sử tin nhắn hay tệp của cuộc trò chuyện qua báo cáo này. Để đính kèm một tin cụ thể, hãy báo cáo từ chính tin đó.'}{' '}
                Không nhập mật khẩu, số thẻ hoặc dữ liệu riêng tư không cần thiết.
              </p>
              <Label title="Lý do">
                <select
                  aria-label="Lý do"
                  className={field}
                  value={reason}
                  onChange={(e) => setReason(e.target.value as Reason)}
                >
                  {Object.entries(reasons).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Label>
              <Label title="Mô tả sự việc" help="Tối thiểu 10 và tối đa 1.000 ký tự.">
                <textarea
                  aria-label="Mô tả sự việc"
                  className={field}
                  rows={4}
                  minLength={10}
                  maxLength={1000}
                  required
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                />
              </Label>
              {action.result?.error && <Notice {...action.result} />}
              <button
                className={button + ' justify-self-start'}
                type="submit"
                disabled={action.busy || detail.trim().length < 10}
              >
                {action.busy ? 'Đang gửi…' : 'Gửi báo cáo'}
              </button>
            </form>
          )}
        </dialog>
      )}
    </>
  );
}
function Decision({ report, reload }: { report: Report; reload: () => void }) {
  const [state, setState] = useState<Exclude<State, 'pending'> | ''>(''),
    [note, setNote] = useState('');
  const [measure, setMeasure] = useState<Action>('none'),
    [days, setDays] = useState(7),
    [publicReason, setPublicReason] = useState(''),
    [ack, setAck] = useState(false);
  const validMeasure = state === 'resolved' && measure !== 'none';
  const action = useAction(() => {
    reload();
    moderationChanged();
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      action.busy ||
      !state ||
      note.trim().length < 5 ||
      (validMeasure && (!ack || publicReason.trim().length < 10))
    )
      return;
    await action.run(
      () =>
        api(
          '/admin/trust/' + report.id,
          json('PATCH', {
            status: state,
            note: note.trim(),
            ...(state === 'resolved' ? { action: measure } : {}),
            ...(validMeasure ? { publicReason: publicReason.trim() } : {}),
            ...(validMeasure && measure === 'suspend' ? { days } : {}),
          }),
        ),
      'Đã cập nhật báo cáo.',
    );
  }
  return (
    <form className="tc-trust-decision" onSubmit={submit}>
      <Label title="Quyết định">
        <select
          className={field}
          aria-label="Quyết định"
          required
          value={state}
          onChange={(e) => {
            setState(e.target.value as typeof state);
            setAck(false);
          }}
        >
          <option value="" disabled>
            Chọn quyết định
          </option>
          {report.status === 'pending' && <option value="reviewing">Đang xem xét</option>}
          <option value="resolved">Đã xử lý</option>
          <option value="dismissed">Đóng không xử lý thêm</option>
        </select>
      </Label>
      {state === 'resolved' && (
        <Label title="Biện pháp">
          <select
            className={field}
            aria-label="Biện pháp"
            value={measure}
            onChange={(e) => {
              setMeasure(e.target.value as Action);
              setAck(false);
            }}
          >
            {Object.entries(measures).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Label>
      )}
      {validMeasure && measure === 'suspend' && (
        <Label title="Thời hạn">
          <select
            className={field}
            aria-label="Thời hạn"
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value));
              setAck(false);
            }}
          >
            {[1, 3, 7, 14, 30].map((n) => (
              <option value={n} key={n}>
                {n} ngày
              </option>
            ))}
          </select>
        </Label>
      )}
      <Label title="Ghi chú nội bộ" help="Chỉ người có quyền quản trị được xem.">
        <textarea
          className={field}
          minLength={5}
          maxLength={500}
          required
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi lại căn cứ ra quyết định…"
        />
      </Label>
      {validMeasure && (
        <>
          <Label
            title="Lý do thông báo cho tài khoản"
            help="10–220 ký tự. Không đưa tên người báo cáo hoặc bằng chứng riêng tư vào nội dung này."
          >
            <textarea
              className={field}
              minLength={10}
              maxLength={220}
              required
              rows={2}
              value={publicReason}
              onChange={(e) => {
                setPublicReason(e.target.value);
                setAck(false);
              }}
            />
          </Label>
          <label className="tc-trust-confirm">
            <input
              type="checkbox"
              required
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />{' '}
            Tôi xác nhận áp dụng {measures[measure].toLowerCase()} cho tài khoản này.
          </label>
        </>
      )}
      {action.result && <Notice {...action.result} />}
      <button
        className={button + ' justify-self-start'}
        disabled={
          action.busy ||
          !state ||
          note.trim().length < 5 ||
          (validMeasure && (!ack || publicReason.trim().length < 10))
        }
      >
        {action.busy ? 'Đang lưu…' : 'Lưu quyết định'}
      </button>
    </form>
  );
}
function AppealDecision({ appeal, reload }: { appeal: Appeal; reload: () => void }) {
  const [status, setStatus] = useState<'accepted' | 'rejected' | ''>(''),
    [note, setNote] = useState(''),
    [ack, setAck] = useState(false);
  const action = useAction(() => {
    reload();
    moderationChanged();
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (action.busy || !status || !ack || note.trim().length < 10) return;
    await action.run(
      () => api('/admin/trust/appeals/' + appeal.id, json('PATCH', { status, note: note.trim() })),
      'Đã lưu kết quả khiếu nại.',
    );
  }
  return (
    <form onSubmit={submit} className="tc-trust-decision">
      <Label title="Kết quả">
        <select
          className={field}
          aria-label="Kết quả khiếu nại"
          required
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setAck(false);
          }}
        >
          <option value="" disabled>
            Chọn kết quả
          </option>
          <option value="accepted">Chấp nhận khiếu nại</option>
          <option value="rejected">Từ chối khiếu nại</option>
        </select>
      </Label>
      <Label title="Phản hồi cho người khiếu nại" help="10–500 ký tự.">
        <textarea
          className={field}
          rows={2}
          value={note}
          required
          minLength={10}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </Label>
      <label className="tc-trust-confirm">
        <input type="checkbox" checked={ack} required onChange={(e) => setAck(e.target.checked)} />{' '}
        Tôi xác nhận đã xem xét. Nếu chấp nhận, chỉ biện pháp còn hiệu lực thuộc đúng báo cáo này
        được gỡ.
      </label>
      {action.result && <Notice {...action.result} />}
      <button
        className={button + ' justify-self-start'}
        disabled={action.busy || !status || !ack || note.trim().length < 10}
      >
        Lưu kết quả khiếu nại
      </button>
    </form>
  );
}
export function TrustModeration() {
  const [query] = useSearchParams(),
    rawFocus = Number(query.get('report')),
    focusId = Number.isSafeInteger(rawFocus) && rawFocus > 0 ? rawFocus : 0;
  const [view, setView] = useState<'reports' | 'appeals'>('reports'),
    [filter, setFilter] = useState<State | ''>('');
  const remote = useRemote<Report[]>(
    view === 'reports'
      ? '/admin/trust' + (focusId ? '?report=' + focusId : filter ? '?status=' + filter : '')
      : '',
  );
  const appeal = useRemote<Appeal[]>(view === 'appeals' ? '/admin/trust/appeals' : '');
  useEffect(() => {
    if (view !== 'reports' || !focusId || !remote.data) return;
    const el = document.getElementById('tc-trust-case-' + focusId);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
    }
  }, [view, focusId, remote.data]);
  return (
    <>
      <PageHead
        eyebrow="AN TOÀN TÀI KHOẢN"
        title="Báo cáo vi phạm"
        desc="Xem xét báo cáo hồ sơ và cuộc trò chuyện. Chỉ có bằng chứng văn bản của tin được báo cáo cụ thể. Hệ thống không tự xử phạt. Khóa tài khoản không tự hủy lịch hoặc thay đổi thanh toán."
      />
      <div className="tc-trust-views" aria-label="Hàng chờ kiểm duyệt">
        <button
          type="button"
          className={outline}
          aria-pressed={view === 'reports'}
          onClick={() => setView('reports')}
        >
          Báo cáo
        </button>
        <button
          type="button"
          className={outline}
          aria-pressed={view === 'appeals'}
          onClick={() => setView('appeals')}
        >
          Khiếu nại
        </button>
      </div>
      {view === 'reports' ? (
        <>
          {focusId ? (
            <Link className="tc-trust-link" to="/admin/trust">
              ← Xem tất cả báo cáo
            </Link>
          ) : (
            <div className="max-w-sm">
              <Label title="Trạng thái báo cáo">
                <select
                  className={field}
                  aria-label="Trạng thái báo cáo"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as typeof filter)}
                >
                  <option value="">Tất cả</option>
                  {Object.entries(states).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Label>
            </div>
          )}
          {!remote.data ? (
            <Load error={remote.error} reload={remote.reload} />
          ) : !remote.data.length ? (
            <Place>
              {focusId ? 'Không tìm thấy báo cáo này.' : 'Không có báo cáo trong trạng thái này.'}
            </Place>
          ) : (
            <div className="tc-trust-grid">
              {remote.data.map((r) => (
                <div
                  className="tc-trust-case"
                  key={r.id}
                  id={'tc-trust-case-' + r.id}
                  tabIndex={r.id === focusId ? -1 : undefined}
                  data-trust-highlight={r.id === focusId}
                >
                  <Pane
                    title={'#' + r.id + ' · ' + (reasons[r.reason] || r.reason)}
                    aside={
                      <Pill
                        tone={
                          r.status === 'pending' || r.status === 'reviewing'
                            ? 'amber'
                            : r.status === 'resolved'
                              ? 'green'
                              : 'gray'
                        }
                      >
                        {states[r.status]}
                      </Pill>
                    }
                  >
                    <dl className="tc-trust-meta">
                      <div>
                        <dt>Người gửi: </dt>
                        <dd>{r.reporterName}</dd>
                      </div>
                      <div>
                        <dt>Tài khoản được báo cáo: </dt>
                        <dd>
                          {r.subjectName} · {account[r.accountState]}
                        </dd>
                      </div>
                      <div>
                        <dt>Nguồn: </dt>
                        <dd>
                          {scopes[r.scope]} #{r.threadId} · {vnDate(r.createdAt)}
                        </dd>
                      </div>
                    </dl>
                    <p className="tc-trust-note">{r.detail}</p>
                    {r.messageId != null && (
                      <details className="tc-trust-evidence">
                        <summary>Bằng chứng · Tin nhắn #{r.messageId}</summary>
                        {r.evidence != null ? (
                          <>
                            <p>{trustDate(r.evidenceAt)}</p>
                            <blockquote>{r.evidence}</blockquote>
                          </>
                        ) : (
                          <p>Bằng chứng không còn khả dụng.</p>
                        )}
                      </details>
                    )}
                    {r.scope === 'profile' && (
                      <Link className="tc-trust-link" to={'/tutors/' + r.threadId}>
                        Xem hồ sơ công khai
                      </Link>
                    )}
                    {r.action && r.action !== 'none' && (
                      <p className="tc-trust-note">
                        <strong>Biện pháp: </strong>
                        {measures[r.action]}
                        {r.actionUntil ? ' · đến ' + trustDate(r.actionUntil) : ''}
                      </p>
                    )}
                    {r.note && (
                      <p className="tc-trust-note">
                        <strong>Ghi chú nội bộ: </strong>
                        {r.note}
                      </p>
                    )}
                    {(r.status === 'pending' || r.status === 'reviewing') && (
                      <Decision key={r.id + '-' + r.status} report={r} reload={remote.reload} />
                    )}
                  </Pane>
                </div>
              ))}
            </div>
          )}
        </>
      ) : !appeal.data ? (
        <Load error={appeal.error} reload={appeal.reload} />
      ) : !appeal.data.length ? (
        <Place>Chưa có khiếu nại.</Place>
      ) : (
        <div className="tc-trust-grid">
          {appeal.data.map((a) => (
            <Pane
              key={a.id}
              title={'Khiếu nại #' + a.id + ' · Báo cáo #' + a.reportId}
              aside={
                <Pill
                  tone={
                    a.status === 'pending' ? 'amber' : a.status === 'accepted' ? 'green' : 'gray'
                  }
                >
                  {appealStates[a.status]}
                </Pill>
              }
            >
              <dl className="tc-trust-meta">
                <div>
                  <dt>Tài khoản: </dt>
                  <dd>{a.subjectName}</dd>
                </div>
                <div>
                  <dt>Lý do thông báo: </dt>
                  <dd>{a.reason}</dd>
                </div>
                <div>
                  <dt>Ngày gửi: </dt>
                  <dd>{vnDate(a.createdAt)}</dd>
                </div>
              </dl>
              <p className="tc-trust-note">{a.text}</p>
              {a.status === 'pending' ? (
                <AppealDecision appeal={a} reload={appeal.reload} />
              ) : (
                <p className="tc-trust-note">
                  <strong>Phản hồi: </strong>
                  {a.resolution || 'Không có nội dung.'}
                </p>
              )}
            </Pane>
          ))}
        </div>
      )}
    </>
  );
}
