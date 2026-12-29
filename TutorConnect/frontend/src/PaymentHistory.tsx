import './ui-learning-workspace.css';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type User } from './api';
import { Feedback, money, useLoad } from './components';
import './ui-admin.css';
import { receiptLabel, receiptReasons, TutorReceiptActions, type Receipt } from './TutorReceipt';

type DueBooking = {
  id: number;
  subjectName: string;
  tutorName: string;
  status: string;
  date: string | null;
  time: string | null;
  lessonPrice?: number | null;
};
type Entry = {
  bookingId: number;
  tutorName: string;
  studentName: string;
  subjectName: string;
  createdAt?: string;
  paidAt?: string | null;
  mode: 'demo' | 'vnpay-sandbox';
  method?: 'demo' | 'vnpay-sandbox' | 'transfer-demo' | 'tutor-transfer-demo';
  tutorReceipt?: Receipt;
  bookingStatus?: string;
  status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'cancelled';
  amount: number;
  reference?: string;
};
type CourseTransfer = {
  courseId: number;
  courseTitle: string;
  studentName: string;
  reference: string;
  amount: number;
  state: 'pending' | 'paid' | 'cancelled';
  reportedAt: string;
  reason: Receipt['reason'];
  canReview: boolean;
  canReceive: boolean;
};
const labels = {
  unpaid: 'Chưa thanh toán',
  pending: 'Chờ kết quả',
  paid: 'Đã thanh toán thử',
  failed: 'Thất bại',
  cancelled: 'Đã hủy',
};
const tones = {
  unpaid: 'neutral',
  pending: 'warning',
  paid: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};
const normalize = (v: string) =>
  v
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
const dateLabel = (v?: string | null) =>
  v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10).split('-').reverse().join('/') : '—';
function CardGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18m-13 5h4" />
    </svg>
  );
}
function CourseTransfers() {
  const data = useLoad(
    (signal) => api<CourseTransfer[]>('/tutor/course-transfers', { signal }),
    'course-transfers',
  );
  const [pendingOnly, setPendingOnly] = useState(false);
  const items = (data.value || []).filter((row) => !pendingOnly || row.state === 'pending');
  return (
    <section className="tc32-admin-card" aria-label="Chuyển khoản khóa học">
      <div className="tc32-admin-card-head">
        <div>
          <h2>Chuyển khoản khóa học</h2>
          <p>
            Phiếu do học viên báo đã chuyển. Xác nhận nhận tiền thử để mở giáo trình cho học viên.
          </p>
        </div>
      </div>
      <div className="tc32-finance-filters">
        <label>
          <select
            aria-label="Trạng thái chuyển khoản khóa học"
            value={pendingOnly ? 'pending' : 'all'}
            onChange={(e) => setPendingOnly(e.target.value === 'pending')}
          >
            <option value="all">Tất cả phiếu khóa học</option>
            <option value="pending">Chờ gia sư xác nhận</option>
          </select>
        </label>
      </div>
      <Feedback pending={data.pending} error={data.failure} retry={data.retry}>
        {items.length ? (
          <div
            className="tc32-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Bảng phiếu chuyển khoản khóa học"
          >
            <table className="tc32-data-table tc32-pay-table">
              <thead>
                <tr>
                  <th scope="col">Khóa học / Học viên</th>
                  <th scope="col">Số tiền</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Ngày báo chuyển</th>
                  <th scope="col">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.reference}>
                    <th scope="row">
                      <Link className="underline" to={'/courses/' + row.courseId}>
                        {row.courseTitle}
                      </Link>
                      <small>
                        {row.studentName} · #{row.courseId}
                      </small>
                      <small>
                        <code>{row.reference}</code>
                      </small>
                    </th>
                    <td className="tc32-number" data-column="Số tiền">
                      {money(row.amount)}
                    </td>
                    <td data-column="Trạng thái">
                      <span
                        className={
                          'tc32-detail-pill tc32-tone-' +
                          (row.state === 'paid'
                            ? 'success'
                            : row.state === 'pending'
                              ? 'warning'
                              : 'danger')
                        }
                      >
                        {row.state === 'paid'
                          ? 'Gia sư xác nhận (thử nghiệm)'
                          : row.state === 'pending'
                            ? 'Chờ gia sư xác nhận'
                            : 'Gia sư báo chưa nhận'}
                      </span>
                      {row.reason && <small className="block">{receiptReasons[row.reason]}</small>}
                    </td>
                    <td data-column="Ngày báo chuyển">{dateLabel(row.reportedAt)}</td>
                    <td>
                      {row.canReview && (
                        <TutorReceiptActions
                          courseId={row.courseId}
                          allowCourseReceipt={row.canReceive}
                          reference={row.reference}
                          amount={row.amount}
                          onUpdated={data.retry}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="tc32-finance-empty">Không có phiếu khóa học phù hợp.</p>
        )}
      </Feedback>
    </section>
  );
}
export default function PaymentHistory({ user }: { user: User }) {
  const r = useLoad((signal) => api<Entry[]>('/payments', { signal }), 'payments-' + user.id);
  const bookings = useLoad(
    (signal) =>
      user.role === 'student' ? api<DueBooking[]>('/bookings', { signal }) : Promise.resolve([]),
    'payment-due-' + user.id,
  );
  const [query, setQuery] = useState(''),
    [status, setStatus] = useState<Entry['status'] | 'review' | ''>('');
  const entries = r.value || [];
  const filtered = useMemo(
    () =>
      entries.filter(
        (item) =>
          (!status ||
            (status === 'review' ? item.tutorReceipt?.canReview : item.status === status)) &&
          normalize(
            [
              item.bookingId,
              item.subjectName,
              item.reference,
              item.studentName,
              item.tutorName,
            ].join(' '),
          ).includes(normalize(query.trim())),
      ),
    [entries, status, query],
  );
  const paid = entries.filter((item) => item.status === 'paid'),
    pending = entries.filter((item) => item.status === 'pending').length;
  const due = useMemo(() => {
    const done = new Set(entries.filter((x) => x.status === 'paid').map((x) => x.bookingId));
    return (bookings.value || [])
      .filter(
        (x) =>
          x.status === 'accepted' && x.date && x.time && x.lessonPrice !== 0 && !done.has(x.id),
      )
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .slice(0, 12);
  }, [bookings.value, entries]);
  return (
    <section className="tc32-finance lw-finance" aria-label="Lịch sử thanh toán thử nghiệm">
      <header className="tc32-finance-head">
        <div>
          <p className="tc32-console-kicker">
            <CardGlyph /> THANH TOÁN / GIAO DỊCH
          </p>
          <h1>{user.role === 'admin' ? 'Giao dịch thử nghiệm' : 'Thanh toán học phí'}</h1>
          <p>
            {user.role === 'student'
              ? 'Mở yêu cầu có lịch đã xác nhận để chọn thao tác thanh toán hoặc tạo mã chuyển khoản mô phỏng.'
              : 'Kiểm tra phiếu học viên đã gửi và ghi nhận đã nhận hoặc chưa nhận tiền thử.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="tc32-console-button" to={'/' + user.role + '/bookings'}>
            Xem yêu cầu học <span aria-hidden="true">→</span>
          </Link>
          {user.role === 'student' && (
            <Link className="tc32-console-button" to="/student/courses">
              Khóa học của tôi <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </header>
      {user.role === 'tutor' && (
        <nav aria-label="Mục học phí" className="flex flex-wrap gap-2">
          <a className="tc32-console-button" href="#phieu-buoi-hoc">
            Buổi học
          </a>
          <a className="tc32-console-button" href="#phieu-khoa-hoc">
            Khóa học
          </a>
        </nav>
      )}
      <div className="tc32-sandbox-note">
        <strong>Môi trường thử nghiệm</strong>
        <span>Không thu tiền thật. Dữ liệu có thể đến từ mô phỏng nội bộ hoặc VNPAY Sandbox.</span>
      </div>
      {user.role === 'student' && (
        <section className="tc32-admin-card" aria-label="Buổi học có thể thanh toán">
          <div className="tc32-admin-card-head">
            <div>
              <h2>Buổi học có thể thanh toán</h2>
              <p>Chọn một buổi đã xác nhận để mở phiếu và xem số tiền cần đóng.</p>
            </div>
          </div>
          <Feedback
            pending={bookings.pending || r.pending}
            error={bookings.failure || r.failure}
            retry={() => {
              bookings.retry();
              r.retry();
            }}
          >
            {due.length ? (
              <ul className="m-0 divide-y divide-line p-3">
                {due.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <strong>
                        {b.subjectName} · #{b.id}
                      </strong>
                      <p className="text-sm text-muted">
                        {b.tutorName} · {dateLabel(b.date)} {b.time?.slice(0, 5)}
                      </p>
                    </div>
                    <Link
                      className="tc32-console-button"
                      to={'/student/bookings?booking=' + b.id + '&payment=due'}
                      aria-label={'Thanh toán buổi học #' + b.id}
                    >
                      Mở thanh toán
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tc32-finance-empty">Chưa có buổi học cần thanh toán.</p>
            )}
          </Feedback>
        </section>
      )}
      <Feedback pending={r.pending} error={r.failure} retry={r.retry}>
        {r.value && (
          <>
            <section className="tc32-finance-metrics" aria-label="Tổng quan giao dịch hiện có">
              <div>
                <p>Số tiền thanh toán thử</p>
                <strong>{money(paid.reduce((sum, row) => sum + Number(row.amount), 0))}</strong>
                <small>Chỉ cộng các mục báo đã thanh toán thử</small>
              </div>
              <div>
                <p>Giao dịch đã xác nhận</p>
                <strong>{paid.length}</strong>
                <small>Trong {entries.length} mục được tải</small>
              </div>
              <div>
                <p>Chờ kết quả</p>
                <strong>{pending}</strong>
                <small>Chưa xem là đã thanh toán</small>
              </div>
            </section>
            <section id="phieu-buoi-hoc" className="tc32-admin-card">
              <div className="tc32-admin-card-head">
                <div>
                  <h2>Giao dịch buổi học</h2>
                  <p>
                    Tối đa 150 giao dịch, một phiếu mới nhất cho mỗi buổi học. Gia sư thấy các phiếu
                    chờ xác nhận ở đầu danh sách.
                  </p>
                </div>
              </div>
              <div className="tc32-finance-filters">
                <label>
                  Tìm theo yêu cầu
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tên, môn hoặc mã…"
                  />
                </label>
                <label>
                  Trạng thái
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Entry['status'] | 'review' | '')}
                  >
                    <option value="">Tất cả</option>
                    {user.role === 'tutor' && <option value="review">Chờ gia sư xác nhận</option>}
                    {Object.entries(labels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <p role="status">{filtered.length} kết quả</p>
              </div>
              {filtered.length ? (
                <>
                  <div
                    className="tc32-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Bảng giao dịch thử nghiệm có thể cuộn ngang"
                  >
                    <table className="tc32-data-table tc32-pay-table">
                      <thead>
                        <tr>
                          <th scope="col">Yêu cầu học</th>
                          <th scope="col">Số tiền</th>
                          <th scope="col">Trạng thái</th>
                          <th scope="col">Kênh</th>
                          <th scope="col">Ngày tạo</th>
                          <th scope="col">
                            <span className="sr-only">Thao tác</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((item) => (
                          <tr key={item.bookingId}>
                            <th scope="row">
                              <strong>
                                {item.subjectName}{' '}
                                <span className="tc32-secondary">#{item.bookingId}</span>
                              </strong>
                              <small>
                                {user.role === 'student'
                                  ? item.tutorName
                                  : user.role === 'tutor'
                                    ? item.studentName
                                    : item.studentName + ' → ' + item.tutorName}
                              </small>
                              {item.reference && (
                                <small>
                                  Mã: <code>{item.reference}</code>
                                </small>
                              )}
                            </th>
                            <td className="tc32-number" data-column="Số tiền">
                              {money(item.amount)}
                            </td>
                            <td data-column="Trạng thái">
                              <span className={'tc32-detail-pill tc32-tone-' + tones[item.status]}>
                                {receiptLabel(item.status, item.tutorReceipt) ||
                                  labels[item.status]}
                              </span>
                              {item.tutorReceipt?.reason && (
                                <small className="block">
                                  {receiptReasons[item.tutorReceipt.reason]}
                                </small>
                              )}
                            </td>
                            <td data-column="Kênh">
                              {item.method === 'tutor-transfer-demo'
                                ? 'Gia sư xác nhận (thử nghiệm)'
                                : item.method === 'transfer-demo'
                                  ? 'Chuyển khoản mô phỏng'
                                  : item.mode === 'demo'
                                    ? 'Mô phỏng thường'
                                    : 'VNPAY Sandbox'}
                            </td>
                            <td data-column="Ngày tạo">{dateLabel(item.createdAt)}</td>
                            <td>
                              <div className="grid gap-2">
                                {item.tutorReceipt?.canReview && item.reference && (
                                  <TutorReceiptActions
                                    key={item.reference}
                                    bookingId={item.bookingId}
                                    reference={item.reference}
                                    amount={item.amount}
                                    bookingStatus={item.bookingStatus || ''}
                                    onUpdated={r.retry}
                                  />
                                )}
                                <Link
                                  className="tc32-console-button"
                                  to={
                                    '/' +
                                    user.role +
                                    '/bookings?booking=' +
                                    item.bookingId +
                                    '&payment=history'
                                  }
                                  aria-label={'Mở yêu cầu học #' + item.bookingId}
                                >
                                  Mở yêu cầu <span aria-hidden="true">→</span>
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="tc32-finance-empty">
                  {entries.length
                    ? 'Không có giao dịch phù hợp với bộ lọc.'
                    : 'Chưa có giao dịch thử nghiệm nào.'}
                </p>
              )}
            </section>
          </>
        )}
      </Feedback>
      {user.role === 'tutor' && (
        <div id="phieu-khoa-hoc">
          <CourseTransfers />
        </div>
      )}
    </section>
  );
}
