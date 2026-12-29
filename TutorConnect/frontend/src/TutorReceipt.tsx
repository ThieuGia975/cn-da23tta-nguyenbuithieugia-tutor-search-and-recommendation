import { useState, type FormEvent } from 'react';
import { api, errorText, json } from './api';
import { money } from './components';

export const receiptReasons = {
  'not-found': 'Chưa thấy giao dịch',
  'wrong-amount': 'Số tiền không khớp',
  'wrong-reference': 'Nội dung chuyển không khớp',
} as const;
export type Receipt = {
  reportedAt: string | null;
  reviewedAt: string | null;
  reason: keyof typeof receiptReasons | null;
  canReview: boolean;
};
export type ReceiptStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'cancelled';
export function receiptLabel(status: ReceiptStatus, receipt?: Receipt) {
  if (!receipt) return;
  if (status === 'paid') return 'Gia sư xác nhận (thử nghiệm)';
  if (status === 'failed') return 'Gia sư báo chưa nhận';
  if (status === 'pending')
    return receipt.reportedAt ? 'Chờ gia sư xác nhận' : 'Chờ học viên báo đã chuyển';
}

export function TutorReceiptActions({
  bookingId,
  reference,
  amount,
  bookingStatus,
  courseId,
  allowCourseReceipt,
  onUpdated,
}: {
  bookingId?: number;
  courseId?: number;
  reference: string;
  amount: number;
  bookingStatus?: string;
  allowCourseReceipt?: boolean;
  onUpdated: () => void;
}) {
  const [choice, setChoice] = useState<'received' | 'not-received' | null>(null);
  const [reason, setReason] = useState<keyof typeof receiptReasons>('not-found');
  const [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  const canReceive = courseId
    ? allowCourseReceipt
    : ['accepted', 'completed'].includes(bookingStatus || '');
  const item = courseId ? 'khóa học #' + courseId : 'buổi #' + bookingId;
  const path = courseId
    ? '/tutor/courses/' + courseId + '/checkout/review-transfer'
    : '/bookings/' + bookingId + '/payment/tutor-transfer-demo/review';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!choice || busy) return;
    setBusy(true);
    setFailure('');
    try {
      await api(
        path,
        json(
          'POST',
          choice === 'received'
            ? { action: choice, reference }
            : { action: choice, reference, reason },
        ),
      );
      setChoice(null);
      onUpdated();
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!choice)
    return (
      <div className="flex flex-wrap gap-2">
        {canReceive && (
          <button
            type="button"
            className="tc32-console-button tc32-console-button--primary"
            onClick={() => setChoice('received')}
          >
            Đã nhận tiền
          </button>
        )}
        <button
          type="button"
          className="tc32-console-button"
          onClick={() => setChoice('not-received')}
        >
          Chưa nhận tiền
        </button>
      </div>
    );
  return (
    <form
      onSubmit={submit}
      className="grid gap-2 whitespace-normal"
      aria-label={'Xác nhận học phí ' + item}
    >
      <p className="text-sm">
        {choice === 'received'
          ? 'Ghi nhận đã nhận ' + money(amount) + ' cho ' + item + '? Đây là xác nhận thử nghiệm.'
          : 'Chọn lý do để học viên biết cần kiểm tra lại gì.'}
      </p>
      {choice === 'not-received' && (
        <label className="text-sm">
          Lý do
          <select
            className="tc-input w-full"
            disabled={busy}
            value={reason}
            onChange={(e) => setReason(e.target.value as keyof typeof receiptReasons)}
          >
            {Object.entries(receiptReasons).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="tc32-console-button tc32-console-button--primary" disabled={busy}>
          Xác nhận ghi nhận
        </button>
        <button
          type="button"
          className="tc32-console-button"
          disabled={busy}
          onClick={() => {
            setChoice(null);
            setFailure('');
          }}
        >
          Quay lại
        </button>
      </div>
      {failure && (
        <p role="alert" className="text-sm">
          {failure}
        </p>
      )}
    </form>
  );
}
