import './ui-learning-workspace.css';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, json, type User } from './api';
import { Feedback, money, useLoad } from './components';
import './ui-admin.css';
type State = 'pending' | 'releasable' | 'settled' | 'frozen' | 'refund_required' | 'refunded';
type Action = 'settle' | 'refund' | 'adjustment';
type Entry = {
  id: number;
  kind: 'capture' | Action;
  grossDelta: number;
  feeDelta: number;
  reason: string;
  createdAt: string;
};
type LedgerItem = {
  bookingId: number;
  studentName: string;
  tutorName: string;
  subjectName: string;
  date: string | null;
  time: string | null;
  mode: 'demo' | 'vnpay-sandbox';
  paymentReference: string;
  initialAmount: number;
  gross: number;
  fee: number;
  net: number;
  refund: number;
  adjustments: number;
  commissionBps: number;
  state: State;
  disputed: boolean;
  entries: Entry[];
};
type ApiData = {
  sandbox: true;
  currency: 'VND';
  totals: {
    gross: number;
    refund: number;
    fee: number;
    net: number;
    pending: number;
    releasable: number;
    settled: number;
    frozen: number;
    refundRequired: number;
  };
  reconciliation: { uncaptured: number; refundRequired: number; frozen: number };
  items: LedgerItem[];
  page: number;
  pages: number;
  total: number;
};
const labels: Record<State, string> = {
  pending: 'Chờ buổi học hoàn thành',
  releasable: 'Có thể quyết toán thử',
  settled: 'Đã quyết toán thử',
  frozen: 'Đóng băng vì khiếu nại',
  refund_required: 'Chờ hoàn do hủy',
  refunded: 'Đã hoàn thử đủ',
};
const colors: Record<State, string> = {
  pending: 'neutral',
  releasable: 'info',
  settled: 'success',
  frozen: 'danger',
  refund_required: 'warning',
  refunded: 'neutral',
};
const kinds = {
  capture: 'Ghi nhận thanh toán thử',
  settle: 'Quyết toán mô phỏng',
  refund: 'Hoàn trên sổ thử',
  adjustment: 'Điều chỉnh trên sổ thử',
} as const;
const field = 'tc32-finance-field';
const ghost = 'tc32-console-button';
const primary = 'tc32-console-button tc32-console-button--primary';
const localDate = (v: string | null) =>
  v ? v.slice(0, 10).split('-').reverse().join('/') : 'Chưa chốt ngày';
const makeKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
function Line({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-start justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <dt className="text-slate-600">{label}</dt>
      <dd className="shrink-0 text-right font-semibold">{value}</dd>
    </div>
  );
}
function Operation({
  item,
  action,
  close,
  updated,
}: {
  item: LedgerItem;
  action: Action;
  close: () => void;
  updated: () => void;
}) {
  const [reason, setReason] = useState(''),
    [amount, setAmount] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    [failure, setFailure] = useState(''),
    [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<{ body: string; key: string }>();
  const n = Number(amount);
  const amountOk =
    action === 'settle' ||
    (Number.isSafeInteger(n) &&
      n !== 0 &&
      (action === 'refund'
        ? n > 0 && n <= item.gross
        : item.gross + n >= 0 && item.gross + n <= 9_999_999_999));
  const signed = action === 'refund' ? -n : n;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !confirmed || !amountOk || reason.trim().length < 3) return;
    const data = {
      kind: action,
      reason: reason.trim(),
      ...(action === 'settle' ? {} : { amount: n }),
    };
    const fingerprint = JSON.stringify(data),
      key = attempt?.body === fingerprint ? attempt.key : makeKey();
    setAttempt({ body: fingerprint, key });
    setBusy(true);
    setFailure('');
    try {
      await api('/ledger/bookings/' + item.bookingId + '/actions', json('POST', { ...data, key }));
      updated();
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="tc32-ledger-operation space-y-3" onSubmit={submit}>
      <h3 className="font-bold">{kinds[action]}</h3>
      <p className="text-xs text-slate-700">
        Chỉ thêm bút toán vào sổ thử. Không gửi lệnh hoàn hay chuyển tiền đến ngân hàng hoặc VNPAY
        Sandbox.
      </p>
      {action !== 'settle' && (
        <label className="grid gap-1 text-sm font-semibold">
          {action === 'refund' ? 'Số tiền hoàn thử (VND)' : 'Chênh lệch (VND, có thể nhập số âm)'}
          <input
            className={field}
            autoFocus
            required
            type="number"
            step="1"
            min={action === 'refund' ? 1 : -item.gross}
            max={action === 'refund' ? item.gross : 9_999_999_999 - item.gross}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          {amount && amountOk && (
            <span className="text-xs font-normal text-slate-700">
              Số dư dự kiến: {money(item.gross + signed)}.
            </span>
          )}
        </label>
      )}
      <label className="grid gap-1 text-sm font-semibold">
        Lý do đối soát
        <textarea
          className={field}
          minLength={3}
          maxLength={250}
          required
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ví dụ: Điều chỉnh theo kết luận xử lý khiếu nại"
        />
      </label>
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        Tôi xác nhận chỉ ghi sổ mô phỏng, không chuyển tiền thật.
      </label>
      {failure && (
        <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          disabled={busy || !confirmed || !amountOk || reason.trim().length < 3}
          className={primary}
        >
          {busy ? 'Đang ghi sổ…' : 'Xác nhận ghi sổ'}
        </button>
        <button disabled={busy} type="button" onClick={close} className={ghost}>
          Hủy
        </button>
      </div>
    </form>
  );
}
function BookingLedger({
  item,
  user,
  reload,
}: {
  item: LedgerItem;
  user: User;
  reload: () => void;
}) {
  const admin = user.role === 'admin',
    [action, setAction] = useState<Action>();
  const active = item.state !== 'frozen' && item.state !== 'refunded';
  return (
    <details className="tc32-ledger-row">
      <summary>
        <span className="tc32-ledger-subject">
          <small>Yêu cầu #{item.bookingId}</small>
          <strong>{item.subjectName}</strong>
          <span>{admin ? item.studentName + ' → ' + item.tutorName : item.studentName}</span>
        </span>
        <span className="tc32-ledger-date">
          {localDate(item.date)}
          {item.time ? ' · ' + item.time : ''}
          <small>{item.mode === 'demo' ? 'Mô phỏng nội bộ' : 'VNPAY Sandbox'}</small>
        </span>
        <span className={'tc32-detail-pill tc32-tone-' + colors[item.state]}>
          {labels[item.state]}
        </span>
        <span className="tc32-ledger-money">
          <strong>{money(item.net)}</strong>
          <small>Thực nhận mô phỏng</small>
        </span>
        <span className="tc32-ledger-expand" aria-hidden="true" />
      </summary>
      <div className="tc32-ledger-details">
        <div className="lw-ledger-split">
          <dl className="tc32-ledger-breakdown">
            <Line label="Số tiền đã ghi nhận thử" value={money(item.initialAmount)} />
            {item.refund > 0 && <Line label="Hoàn thử lũy kế" value={money(item.refund)} />}
            {item.adjustments !== 0 && (
              <Line label="Chênh lệch điều chỉnh" value={money(item.adjustments)} />
            )}
            <Line
              label={'Phí mô phỏng (' + String(item.commissionBps / 100).replace('.', ',') + '%)'}
              value={money(item.fee)}
            />
            <Line label="Thực nhận mô phỏng" value={money(item.net)} />
          </dl>
          <div className="lw-ledger-actions">
            {item.state === 'frozen' && (
              <p className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-900">
                Buổi này có khiếu nại chưa giải quyết. Không thể ghi quyết toán, hoàn hoặc điều
                chỉnh khi đang đóng băng.
              </p>
            )}
            {item.state === 'refund_required' && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
                Buổi học đã hủy sau khi có giao dịch thử. Số tiền còn lại chờ quản trị ghi nhận hoàn
                thử.
              </p>
            )}
            <details className="rounded-lg border border-slate-200 p-2.5">
              <summary className="cursor-pointer text-sm font-semibold">
                Lịch sử bút toán ({item.entries.length})
              </summary>
              <ul className="mt-2 divide-y divide-slate-100">
                {item.entries.map((e) => (
                  <li key={e.id} className="min-w-0 py-2 text-xs">
                    <p className="font-bold">
                      {kinds[e.kind]} · {localDate(e.createdAt)}
                      {e.grossDelta ? ' · ' + money(e.grossDelta) : ''}
                    </p>
                    <p className="break-words text-slate-600">
                      {e.reason}
                      {e.feeDelta ? ' · Phí: ' + money(e.feeDelta) : ''}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 break-all text-xs text-slate-500">
                Mã giao dịch thử: {item.paymentReference}
              </p>
            </details>
            {admin && active && (
              <div className="flex flex-wrap gap-2">
                {item.state === 'releasable' && (
                  <button type="button" className={primary} onClick={() => setAction('settle')}>
                    Quyết toán thử
                  </button>
                )}
                <button type="button" className={ghost} onClick={() => setAction('refund')}>
                  Ghi nhận hoàn thử
                </button>
                {item.state !== 'refund_required' && (
                  <button type="button" className={ghost} onClick={() => setAction('adjustment')}>
                    Điều chỉnh
                  </button>
                )}
              </div>
            )}
            {action && admin && active && (
              <Operation
                key={action}
                item={item}
                action={action}
                close={() => setAction(undefined)}
                updated={() => {
                  setAction(undefined);
                  reload();
                }}
              />
            )}
            <Link
              to={'/' + user.role + '/bookings?booking=' + item.bookingId}
              className="inline-flex rounded-lg text-xs font-bold text-blue-700 hover:underline"
            >
              Mở yêu cầu học →
            </Link>
          </div>
        </div>
      </div>
    </details>
  );
}
const count = (v: number) => v.toLocaleString('vi-VN');
export default function Earnings({ user }: { user: User }) {
  const admin = user.role === 'admin';
  const [draft, setDraft] = useState({ from: '', to: '', state: '' }),
    [filters, setFilters] = useState(draft),
    [page, setPage] = useState(1);
  const [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const search = new URLSearchParams(Object.entries(filters).filter(([, v]) => !!v));
  const csv = search.toString();
  search.set('page', String(page));
  const path = '/ledger?' + search.toString();
  const data = useLoad((signal) => api<ApiData>(path, { signal }), user.id + ':' + path);
  async function reconcile() {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const r = await api<{ processed: number; exceptions: number[] }>(
        '/ledger/reconcile',
        json('POST', {}),
      );
      setNotice(
        'Đã xử lý ' +
          count(r.processed) +
          ' giao dịch thử chưa ghi nhận.' +
          (r.exceptions.length ? ' Giao dịch cần kiểm tra: ' + r.exceptions.join(', ') + '.' : ''),
      );
      data.retry();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tc32-finance lw-finance" aria-label="Thu nhập và đối soát thử nghiệm">
      <header className="tc32-finance-head">
        <div>
          <p className="tc32-console-kicker">
            <span aria-hidden="true" /> THU NHẬP / SỔ ĐỐI SOÁT
          </p>
          <h1>{admin ? 'Đối soát giao dịch thử' : 'Thu nhập thử nghiệm'}</h1>
          <p>Theo dõi phần thu, phí và số thực nhận theo từng buổi có giao dịch thử.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={(admin ? '/admin-api' : '/api') + '/ledger/export.csv' + (csv ? '?' + csv : '')}
            className={ghost}
          >
            Xuất CSV
          </a>
          {admin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void reconcile()}
              className={primary}
            >
              {busy ? 'Đang đối soát…' : 'Đối soát phí thử'}
            </button>
          )}
        </div>
      </header>
      <div className="tc32-sandbox-note">
        <strong>Sổ mô phỏng · VND</strong>
        <span>Không thu, giữ, chuyển hoặc rút tiền thật. Không có ví hay tài khoản ký quỹ.</span>
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}
      <form
        className="tc32-ledger-filter"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters(draft);
          setPage(1);
        }}
      >
        <label className="grid min-w-0 gap-1 text-xs font-semibold">
          Từ ngày học
          <input
            className={field}
            type="date"
            max={draft.to || undefined}
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-semibold">
          Đến ngày học
          <input
            className={field}
            type="date"
            min={draft.from || undefined}
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-semibold">
          Trạng thái
          <select
            className={field}
            value={draft.state}
            onChange={(e) => setDraft({ ...draft, state: e.target.value })}
          >
            <option value="">Tất cả</option>
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={ghost}>
          Áp dụng bộ lọc
        </button>
      </form>
      <Feedback pending={data.pending} error={data.failure} retry={data.retry}>
        {data.value && (
          <div className="space-y-4">
            <section
              className="tc32-finance-metrics tc32-finance-metrics--four"
              aria-label="Số tiền theo trạng thái của bộ lọc"
            >
              {[
                ['Chờ hoàn thành', data.value.totals.pending, 'Chưa đủ điều kiện quyết toán thử'],
                ['Có thể quyết toán thử', data.value.totals.releasable, 'Buổi học đã hoàn thành'],
                ['Đã quyết toán thử', data.value.totals.settled, 'Đã ghi bút toán trên sổ'],
                ['Đóng băng', data.value.totals.frozen, 'Chờ xử lý khiếu nại'],
              ].map(([label, n, note]) => (
                <div key={label}>
                  <p>{label}</p>
                  <strong>{money(Number(n))}</strong>
                  <small>{note}</small>
                </div>
              ))}
            </section>
            {admin && (
              <section className="tc32-admin-card tc32-finance-rollup grid gap-5 p-4 sm:grid-cols-2">
                <div>
                  <h2 className="font-semibold">Tổng sổ theo bộ lọc</h2>
                  <dl>
                    <Line label="Số tiền còn lại" value={money(data.value.totals.gross)} />
                    <Line label="Phí thử" value={money(data.value.totals.fee)} />
                    <Line label="Thực nhận thử" value={money(data.value.totals.net)} />
                    <Line label="Đã hoàn thử" value={money(data.value.totals.refund)} />
                  </dl>
                </div>
                <div>
                  <h2 className="font-semibold">Điểm cần rà soát</h2>
                  <dl>
                    <Line label="Chưa ghi sổ" value={count(data.value.reconciliation.uncaptured)} />
                    <Line
                      label="Khiếu nại đang mở"
                      value={count(data.value.reconciliation.frozen)}
                    />
                    <Line
                      label="Buổi hủy chờ hoàn thử"
                      value={count(data.value.reconciliation.refundRequired)}
                    />
                    <Line
                      label="Số tiền chờ hoàn"
                      value={money(data.value.totals.refundRequired)}
                    />
                  </dl>
                </div>
              </section>
            )}
            <section className="tc32-admin-card">
              <div className="tc32-admin-card-head">
                <div>
                  <h2>Sổ giao dịch theo buổi</h2>
                  <p>Mở từng yêu cầu để xem chi tiết tính phí và bút toán.</p>
                </div>
                <span className="tc32-secondary" role="status">
                  {count(data.value.total)} buổi
                </span>
              </div>
              {data.value.items.length ? (
                <>
                  <div className="tc32-ledger-cols" aria-hidden="true">
                    <span>Yêu cầu học</span>
                    <span>Lịch / Kênh</span>
                    <span>Trạng thái</span>
                    <span>Thực nhận thử</span>
                    <span />
                  </div>
                  {data.value.items.map((item) => (
                    <BookingLedger
                      key={item.bookingId}
                      item={item}
                      user={user}
                      reload={() => {
                        setNotice('Đã ghi bút toán mô phỏng.');
                        setError('');
                        data.retry();
                      }}
                    />
                  ))}
                </>
              ) : (
                <p className="tc32-finance-empty">
                  Chưa có buổi với thanh toán thử phù hợp bộ lọc này.
                </p>
              )}
            </section>
            {data.value.pages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  disabled={page <= 1}
                  type="button"
                  className={ghost}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Trang trước
                </button>
                <p className="text-xs text-slate-700">
                  Trang {page}/{data.value.pages} · {count(data.value.total)} buổi
                </p>
                <button
                  disabled={page >= data.value.pages}
                  type="button"
                  className={ghost}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Trang sau
                </button>
              </div>
            )}
          </div>
        )}
      </Feedback>
    </section>
  );
}
