import './ui-learning-workspace.css';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, json, type User } from './api';
import { Feedback, money, useLoad } from './components';
import './ui-admin.css';
import './ui-transfer-demo.css';
import { receiptLabel, receiptReasons, TutorReceiptActions, type Receipt } from './TutorReceipt';
type PayStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'cancelled';
type Transfer = { accountCode: string; reference: string; amount: number; currency: 'VND' };
const blockLabel = {
  'not-buyer':
    'Chỉ học viên hoặc phụ huynh đứng tên yêu cầu này có thể tạo giao dịch. Tài khoản gia sư chỉ xem trạng thái.',
  'waiting-confirmation':
    'Chờ gia sư xác nhận lịch. Sau khi lịch có ngày giờ, học viên có thể tạo giao dịch.',
  'missing-schedule': 'Buổi học chưa có ngày và giờ cụ thể. Vui lòng hoàn tất đặt lịch trước.',
  'lesson-closed':
    'Buổi học đã kết thúc, bị hủy hoặc bị từ chối. Không thể tạo giao dịch mới cho lịch này.',
  'tutor-unavailable':
    'Tài khoản gia sư hiện không khả dụng. Không thể tạo giao dịch cho lịch này.',
  'amount-unavailable': 'Học phí của buổi này chưa hợp lệ. Không thể tạo giao dịch.',
  'pending-unavailable':
    'Giao dịch đang chờ kết quả hoặc không còn khả dụng. Hãy cập nhật trạng thái trước khi thử lại.',
} as const;
type Payment = {
  blockedReason?: keyof typeof blockLabel;
  mode: 'demo' | 'vnpay-sandbox';
  method?: 'demo' | 'vnpay-sandbox' | 'transfer-demo' | 'tutor-transfer-demo';
  amount: number;
  currency: 'VND';
  status: PayStatus;
  canPay: boolean;
  reference?: string;
  checkoutUrl?: string;
  transferAvailable?: boolean;
  tutorTransferAvailable?: boolean;
  tutorReceipt?: Receipt;
  transfer?: Transfer;
};
type Booking = { id: number; status: string; date: string | null; time: string | null };
const statusLabels: Record<PayStatus, string> = {
  unpaid: 'Chưa thanh toán',
  pending: 'Chờ kết quả',
  paid: 'Đã thanh toán thử',
  failed: 'Giao dịch thử không thành công',
  cancelled: 'Đã hủy',
};
const tones: Record<PayStatus, string> = {
  unpaid: 'neutral',
  pending: 'warning',
  paid: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};
const button = 'tc32-console-button tc32-console-button--primary';
const outline = 'tc32-console-button';
function TransferSlip({
  transfer,
  busy,
  canConfirm,
  manual = false,
  confirm,
  cancel,
}: {
  transfer: Transfer;
  busy: boolean;
  canConfirm: boolean;
  manual?: boolean;
  confirm: (accountCode: string, reference: string, amount: number) => void;
  cancel: () => void;
}) {
  const [notice, setNotice] = useState('');
  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v);
      setNotice('Đã sao chép.');
    } catch {
      setNotice('Không thể sao chép tự động. Hãy bôi đen mã và sao chép.');
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    confirm(
      String(f.get('accountCode')).trim(),
      String(f.get('reference')).trim(),
      Number(f.get('amount')),
    );
  }
  return (
    <div className="tc-transfer-slip">
      <h3>Phiếu chuyển khoản mô phỏng</h3>
      <p>
        Đây không phải tài khoản ngân hàng. Không chuyển tiền thật. Phiếu chỉ dùng cho đúng buổi học
        này.
      </p>
      <dl>
        <div>
          <dt>Mã tài khoản nhận mô phỏng</dt>
          <dd>
            <code>{transfer.accountCode}</code>
            <button
              className={outline}
              type="button"
              onClick={() => void copy(transfer.accountCode)}
            >
              Sao chép tài khoản
            </button>
          </dd>
        </div>
        <div>
          <dt>Nội dung chuyển khoản</dt>
          <dd>
            <code>{transfer.reference}</code>
            <button className={outline} type="button" onClick={() => void copy(transfer.reference)}>
              Sao chép nội dung
            </button>
          </dd>
        </div>
        <div>
          <dt>Số tiền phải khớp</dt>
          <dd>
            <strong>{money(transfer.amount)}</strong>
          </dd>
        </div>
      </dl>
      {notice && <p role="status">{notice}</p>}
      {canConfirm && (
        <form onSubmit={submit} aria-label="Đối chiếu chuyển khoản thử">
          <p>
            {manual
              ? 'Nhập đúng thông tin rồi báo đã chuyển. Học phí chỉ được ghi nhận sau khi gia sư xác nhận.'
              : 'Nhập thông tin để thử đối chiếu. Sai số tiền hoặc mã sẽ không được ghi nhận.'}
          </p>
          <label>
            Mã tài khoản nhận
            <input
              className="tc-input"
              name="accountCode"
              required
              maxLength={27}
              placeholder="TCDEMO-…"
              defaultValue={transfer.accountCode}
            />
          </label>
          <label>
            Mã nội dung
            <input
              className="tc-input"
              name="reference"
              required
              maxLength={64}
              defaultValue={transfer.reference}
            />
          </label>
          <label>
            Số tiền thử (VND)
            <input
              className="tc-input"
              name="amount"
              required
              type="number"
              min="1"
              max="9999999999"
              step="1"
              inputMode="numeric"
              placeholder="Nhập đúng số tiền"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy}>
              {manual ? 'Báo đã chuyển (thử nghiệm)' : 'Đối chiếu mô phỏng'}
            </button>
            <button className={outline} type="button" disabled={busy} onClick={cancel}>
              Hủy phiếu
            </button>
          </div>
        </form>
      )}
      {!canConfirm && (
        <button className={outline} type="button" disabled={busy} onClick={cancel}>
          Hủy phiếu
        </button>
      )}
    </div>
  );
}
function gateway(url: string | undefined) {
  try {
    const x = new URL(url || '');
    return x.protocol === 'https:' &&
      x.hostname === 'sandbox.vnpayment.vn' &&
      x.port === '' &&
      x.username === '' &&
      x.password === '' &&
      x.pathname === '/paymentv2/vpcpay.html'
      ? x.href
      : null;
  } catch {
    return null;
  }
}
export default function PaymentCard({ booking, user }: { booking: Booking; user: User }) {
  const panelId = useId();
  const [open, setOpen] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return q.has('payment') && q.get('booking') === String(booking.id);
  });
  const [changed, setChanged] = useState<Payment | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const path = '/bookings/' + booking.id + '/payment';
  const remote = useLoad(
    (s) => (open ? api<Payment>(path, { signal: s }) : Promise.resolve(null)),
    [open, booking.id, booking.status, version].join(':'),
  );
  const p = changed || remote.value;
  if (!['pending', 'accepted', 'completed', 'cancelled', 'rejected'].includes(booking.status))
    return null;
  const canStart = user.role === 'student' && p?.canPay && p.status !== 'paid';
  const manual = p?.method === 'tutor-transfer-demo';
  const refresh = () => {
    setError('');
    setChanged(null);
    setVersion((v) => v + 1);
  };
  async function action(kind: 'start' | 'transfer' | 'manual' | 'paid' | 'failed') {
    setBusy(true);
    setError('');
    try {
      const data =
        kind === 'start' || kind === 'transfer' || kind === 'manual'
          ? await api<Payment>(
              path,
              json(
                'POST',
                kind === 'manual'
                  ? { method: 'tutor-transfer-demo' }
                  : kind === 'transfer'
                    ? { method: 'transfer-demo' }
                    : {},
              ),
            )
          : await api<Payment>(
              path + '/demo',
              json('POST', { result: kind, reference: p?.reference }),
            );
      setChanged(data);
      if (kind === 'start' && data.mode === 'vnpay-sandbox') {
        const target = gateway(data.checkoutUrl);
        if (target) window.location.assign(target);
        else if (data.status === 'pending')
          setError('Chưa nhận được liên kết VNPAY Sandbox hợp lệ.');
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function submitTransfer(
    data:
      | { result: 'paid'; reference: string; accountCode: string; amount: number }
      | { result: 'cancelled'; reference: string },
  ) {
    setBusy(true);
    setError('');
    try {
      const payload = manual
        ? data.result === 'paid'
          ? {
              action: 'report',
              reference: data.reference,
              accountCode: data.accountCode,
              amount: data.amount,
            }
          : { action: 'cancel', reference: data.reference }
        : data;
      setChanged(
        await api<Payment>(
          path + (manual ? '/tutor-transfer-demo' : '/transfer-demo'),
          json('POST', payload),
        ),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tc32-payment-card lw-payment-card" aria-label="Học phí thử nghiệm">
      <button
        className="tc32-payment-disclosure"
        type="button"
        aria-label="Thanh toán học phí"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((v) => !v);
          setChanged(null);
          setError('');
        }}
      >
        <span className="tc32-stat-icon" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 10h18m-13 5h4" />
          </svg>
        </span>
        <span>
          <strong>Thanh toán học phí</strong>
          <small>Giao dịch thử nghiệm</small>
        </span>
        <span className="tc32-payment-chevron" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
      </button>
      <div id={panelId} hidden={!open} className="tc32-payment-body">
        {open && (
          <>
            <div className="tc32-sandbox-note">
              <strong>Không thu tiền thật</strong>
              <span>Chỉ dùng thông tin thử nghiệm.</span>
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-900">
                {error}
              </p>
            )}
            <Feedback
              pending={remote.pending && !changed}
              error={remote.failure}
              retry={() => {
                setChanged(null);
                remote.retry();
              }}
            >
              {p && (
                <>
                  <div className="lw-payment-split">
                    <div className="lw-payment-balance">
                      <div className="tc32-payment-summary">
                        <div>
                          <span>Học phí buổi học</span>
                          <strong>{p.amount > 0 ? money(p.amount) : 'Chưa có học phí'}</strong>
                        </div>
                        <span
                          role="status"
                          className={'tc32-detail-pill tc32-tone-' + tones[p.status]}
                        >
                          {receiptLabel(p.status, p.tutorReceipt) || statusLabels[p.status]}
                        </span>
                        {p.reference && (
                          <p>
                            Mã giao dịch: <code>{p.reference}</code>
                          </p>
                        )}
                      </div>
                      {p.mode === 'vnpay-sandbox' && (
                        <p className="tc32-secondary">
                          VNPAY Sandbox · Hệ thống cập nhật sau khi máy chủ xác minh.
                        </p>
                      )}
                      {user.role === 'student' && !canStart && (
                        <Link
                          className="mt-2 inline-block text-brand underline"
                          to="/student/payments"
                        >
                          Xem các buổi có thể thanh toán
                        </Link>
                      )}
                      {p.mode === 'demo' && (
                        <p className="tc32-secondary">
                          {manual
                            ? 'Chuyển khoản mô phỏng · Do gia sư xác nhận, không kết nối ngân hàng.'
                            : p.method === 'transfer-demo'
                              ? 'Đối chiếu chuyển khoản mô phỏng · Không kết nối ngân hàng.'
                              : 'Mô phỏng nội bộ · Không kết nối ngân hàng và không nhập thông tin thẻ.'}
                        </p>
                      )}
                    </div>
                    <div className="lw-payment-actions">
                      <p className="lw-kicker">THAO TÁC GIAO DỊCH</p>
                      {p.blockedReason && !(manual && user.role === 'tutor') && (
                        <p className="tc-payment-availability mb-2">
                          {blockLabel[p.blockedReason]}
                        </p>
                      )}
                      {p.status === 'paid' && (
                        <p className="tc-payment-availability mb-2">
                          Buổi học đã được thanh toán thử. Không cần thanh toán lại.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {canStart && (p.status !== 'pending' || p.mode === 'vnpay-sandbox') && (
                          <button
                            className={button}
                            type="button"
                            disabled={busy}
                            onClick={() => void action('start')}
                          >
                            {p.mode === 'demo'
                              ? 'Tạo thanh toán mô phỏng'
                              : p.status === 'pending'
                                ? 'Mở lại VNPAY Sandbox'
                                : 'Mở VNPAY Sandbox'}
                          </button>
                        )}
                        {canStart && p.transferAvailable && p.status !== 'pending' && (
                          <button
                            className={outline}
                            type="button"
                            disabled={busy}
                            onClick={() => void action('transfer')}
                          >
                            Tạo mã chuyển khoản mô phỏng
                          </button>
                        )}
                        {canStart && p.tutorTransferAvailable && p.status !== 'pending' && (
                          <button
                            className={outline}
                            type="button"
                            disabled={busy}
                            onClick={() => void action('manual')}
                          >
                            Chuyển khoản chờ gia sư xác nhận
                          </button>
                        )}
                        {user.role === 'student' &&
                          p.mode === 'demo' &&
                          p.method !== 'transfer-demo' &&
                          !manual &&
                          p.status === 'pending' && (
                            <>
                              <button
                                className={button}
                                type="button"
                                disabled={busy}
                                onClick={() => void action('paid')}
                              >
                                Mô phỏng thành công
                              </button>
                              <button
                                className={outline}
                                type="button"
                                disabled={busy}
                                onClick={() => void action('failed')}
                              >
                                Mô phỏng thất bại
                              </button>
                            </>
                          )}
                        <button className={outline} type="button" disabled={busy} onClick={refresh}>
                          Cập nhật trạng thái
                        </button>
                      </div>
                    </div>
                  </div>
                  {manual && p.tutorReceipt?.canReview && p.reference && (
                    <div className="mt-3">
                      <TutorReceiptActions
                        bookingId={booking.id}
                        reference={p.reference}
                        amount={p.amount}
                        bookingStatus={booking.status}
                        onUpdated={refresh}
                      />
                    </div>
                  )}
                  {manual && p.tutorReceipt?.reason && (
                    <p className="tc32-secondary">
                      Lý do: {receiptReasons[p.tutorReceipt.reason]}.{' '}
                      {user.role === 'student'
                        ? 'Bạn có thể tạo phiếu mới nếu buổi học vẫn đủ điều kiện.'
                        : ''}
                    </p>
                  )}
                  {manual &&
                    p.status === 'pending' &&
                    p.tutorReceipt?.reportedAt &&
                    user.role === 'student' && (
                      <p className="tc32-secondary">
                        Phiếu đã gửi đến gia sư. Chưa được tính là đã thanh toán.
                      </p>
                    )}
                  {p.transfer &&
                    p.transferAvailable &&
                    p.status === 'pending' &&
                    !p.tutorReceipt?.reportedAt &&
                    (canStart || manual) && (
                      <TransferSlip
                        key={p.transfer.reference}
                        transfer={p.transfer}
                        busy={busy}
                        manual={manual}
                        canConfirm={!!canStart}
                        confirm={(accountCode, reference, amount) =>
                          void submitTransfer({ result: 'paid', accountCode, reference, amount })
                        }
                        cancel={() =>
                          void submitTransfer({
                            result: 'cancelled',
                            reference: p.transfer!.reference,
                          })
                        }
                      />
                    )}
                  {p.transfer && !p.transferAvailable && p.status === 'pending' && (
                    <p className="tc32-secondary">Chuyển khoản mô phỏng hiện không được bật.</p>
                  )}
                  {p.status === 'paid' && booking.status === 'cancelled' && (
                    <p className="tc32-secondary">
                      Lịch đã hủy. Bản thử nghiệm không xử lý hoàn tiền tự động.
                    </p>
                  )}
                </>
              )}
            </Feedback>
          </>
        )}
      </div>
    </section>
  );
}
