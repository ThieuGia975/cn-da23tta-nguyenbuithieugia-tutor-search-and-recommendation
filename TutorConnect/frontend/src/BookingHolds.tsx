import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { type User } from './api';
import { Load, Place, Pill, panel, sublink, useRemote, vnDate } from './kit';
import { UiIcon } from './UiIcon';
export const holdStamp = (utc: string | null | undefined) => {
  const d = utc ? new Date(utc) : null;
  return d && Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(d)
    : '';
};
export const holdDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h ? h + ' giờ' : '', m ? m + ' phút' : ''].filter(Boolean).join(' ');
};
export function HoldWindow({
  status,
  expiresAt,
  expired,
}: {
  status: string;
  expiresAt?: string | null;
  expired?: boolean;
}) {
  const stamp = holdStamp(expiresAt);
  if (expired)
    return (
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        <UiIcon name="clock" size={16} className="mt-0.5 shrink-0" />
        <div>
          <strong>Hết hạn giữ chỗ</strong>
          {stamp && (
            <span>
              {' '}
              lúc <time dateTime={expiresAt!}>{stamp}</time>
            </span>
          )}
          . Yêu cầu này không còn giữ giờ; hãy kiểm tra lịch trống trước khi đặt lại.
        </div>
      </div>
    );
  if (status !== 'pending' || !stamp) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-950">
      <UiIcon name="clock" size={16} className="mt-0.5 shrink-0" />
      <div>
        <strong>
          Giữ chỗ đến <time dateTime={expiresAt!}>{stamp}</time>
        </strong>{' '}
        (giờ Việt Nam). Quá hạn mà chưa xác nhận thì hệ thống tự mở lại khung giờ.
      </div>
    </div>
  );
}
type Phase = 'pending' | 'accepted' | 'completed' | 'expired' | 'cancelled' | 'rejected';
const states: Record<Phase, { label: string; tone: 'amber' | 'blue' | 'green' | 'gray' | 'red' }> =
  {
    pending: { label: 'Chờ phản hồi', tone: 'amber' },
    accepted: { label: 'Đã xác nhận', tone: 'blue' },
    completed: { label: 'Đã hoàn thành', tone: 'green' },
    expired: { label: 'Hết hạn giữ chỗ', tone: 'amber' },
    cancelled: { label: 'Đã hủy', tone: 'gray' },
    rejected: { label: 'Đã từ chối', tone: 'red' },
  };
type Sessions = {
  id: number;
  subject: string;
  date: string | null;
  time: string | null;
  status: Phase;
  holdExpiresAt: string | null;
  holdExpiredAt: string | null;
};
type Series = {
  id: number;
  tutorId: number;
  tutorName: string;
  studentName: string;
  weeks: number;
  pricePerLesson: number;
  sessions: Sessions[];
  counts: Record<Phase, number>;
};
type Result = { items: Series[]; next: number | null };
const money = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});
const safeId = (raw: string | null) =>
  raw && /^\d{1,10}$/.test(raw) && Number(raw) <= 2147483647 && Number(raw) > 0 ? raw : '';
export default function SeriesWorkspace({ user }: { user: User }) {
  const [q] = useSearchParams(),
    base = '/' + user.role;
  const exact = safeId(q.get('series')),
    before = safeId(q.get('before'));
  const path = '/lesson-series' + (exact ? '/' + exact : before ? '?before=' + before : '');
  const r = useRemote<Result>(path);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') r.reload();
    }, 15000);
    return () => clearInterval(timer);
  }, [r.reload]);
  return (
    <div className="space-y-4">
      <header className="ws-page-title">
        <div>
          <p className="ws-eyebrow">THEO DÕI LỊCH ĐỊNH KỲ</p>
          <h1>{exact ? 'Chi tiết gói học #' + exact : 'Gói học hàng tuần'}</h1>
          <p>
            Mỗi buổi được xác nhận riêng. Buổi hết hạn không ảnh hưởng đến các buổi đã xác nhận.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(exact || before) && (
            <Link to={base + '/series'} className="tc-btn tc-btn-outline">
              Tất cả gói học
            </Link>
          )}
          {user.role === 'student' && (
            <Link to="/tutors" className="tc-btn tc-btn-brand">
              Tìm gia sư
            </Link>
          )}
        </div>
      </header>
      {!r.data || r.error ? (
        <Load error={r.error} reload={r.reload} />
      ) : r.data.items.length ? (
        <div className="space-y-4">
          {r.data.items.map((g) => {
            const remains = g.counts.pending + g.counts.accepted,
              name = user.role === 'student' ? g.tutorName : g.studentName;
            return (
              <article key={g.id} className={panel} aria-labelledby={'series-' + g.id}>
                <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="tc-eyebrow text-[#1649c5]">
                      GÓI #{g.id} · {g.weeks} BUỔI DỰ KIẾN
                    </p>
                    <h2 id={'series-' + g.id} className="tc-heading text-xl">
                      {g.sessions[0]?.subject || 'Gói học'} · {name}
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {money.format(g.pricePerLesson)} mỗi buổi; không thu trước toàn gói.
                    </p>
                  </div>
                  {!exact && (
                    <Link className="tc-btn tc-btn-outline" to={base + '/series?series=' + g.id}>
                      Mở riêng gói #{g.id}
                    </Link>
                  )}
                </header>
                <div
                  className="flex flex-wrap items-center gap-2 pb-3"
                  aria-label="Tổng hợp trạng thái"
                >
                  <strong className="mr-1 text-sm text-slate-800">
                    {remains} buổi chờ phản hồi hoặc đã xác nhận
                  </strong>
                  {(Object.keys(states) as Phase[])
                    .filter((k) => g.counts[k] > 0)
                    .map((k) => (
                      <Pill key={k} tone={states[k].tone}>
                        {states[k].label}: {g.counts[k]}
                      </Pill>
                    ))}
                </div>
                {g.sessions.length ? (
                  <ol className="divide-y divide-slate-200 border-t border-slate-200">
                    {g.sessions.map((s, i) => (
                      <li
                        key={s.id}
                        className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                      >
                        <div>
                          <p className="font-semibold">
                            Buổi {i + 1} <span className="font-normal text-muted">· #{s.id}</span>
                          </p>
                          <p className="text-sm text-muted">
                            {s.date ? vnDate(s.date) : 'Chưa có ngày'}
                            {s.time ? ' · ' + s.time : ''}
                          </p>
                        </div>
                        <div>
                          <Pill tone={states[s.status].tone}>{states[s.status].label}</Pill>
                          {(s.status === 'pending' || s.status === 'expired') &&
                            holdStamp(s.holdExpiresAt) && (
                              <p className="mt-1 text-xs text-muted">
                                Hạn:{' '}
                                <time dateTime={s.holdExpiresAt!}>
                                  {holdStamp(s.holdExpiresAt)}
                                </time>{' '}
                                (giờ VN)
                              </p>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <Link
                            to={base + '/bookings?booking=' + s.id}
                            className={sublink}
                            aria-label={'Mở yêu cầu ' + s.id}
                          >
                            Mở yêu cầu
                          </Link>
                          {s.status === 'expired' && user.role === 'student' && (
                            <Link to={'/tutors/' + g.tutorId + '#dat-lich'} className={sublink}>
                              Kiểm tra lịch mới
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Place>Gói này không còn buổi học nào trong hệ thống.</Place>
                )}
              </article>
            );
          })}
          {r.data.next && (
            <Link className="tc-btn tc-btn-outline" to={base + '/series?before=' + r.data.next}>
              Xem các gói cũ hơn
            </Link>
          )}
        </div>
      ) : (
        <Place>
          Chưa có gói học nào. Gói mới xuất hiện tại đây sau khi học viên gửi yêu cầu học hàng tuần.
        </Place>
      )}
    </div>
  );
}
