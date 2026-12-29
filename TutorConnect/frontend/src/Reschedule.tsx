import './ui-learning-workspace.css';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText, json, type User } from './api';
import { Feedback, useLoad } from './components';
type Booking = {
  id: number;
  tutorId: number;
  date: string | null;
  time: string | null;
  status: string;
};
type ProposalStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
type Proposal = {
  id: number;
  proposedBy: number;
  oldDate: string;
  oldTime: string;
  newDate: string;
  newTime: string;
  note: string;
  status: ProposalStatus;
};
const status: Record<ProposalStatus, string> = {
  pending: 'Chờ phản hồi',
  accepted: 'Đã xác nhận',
  declined: 'Đã từ chối',
  withdrawn: 'Đã rút',
  expired: 'Hết hiệu lực',
};
const button = 'tc-btn tc-btn-brand text-xs';
const small = 'tc-btn tc-btn-outline text-xs';
const label = (d: string, t: string) => d.split('-').reverse().join('/') + ' lúc ' + t;
function todayVN() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return [get('year'), get('month'), get('day')].join('-');
}
export function Reschedule({
  booking,
  user,
  refresh,
  autoOpen = false,
}: {
  booking: Booking;
  user: User;
  refresh: () => void;
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [version, setVersion] = useState(0);
  const [date, setDate] = useState(''),
    [time, setTime] = useState(''),
    [note, setNote] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  const p = '/bookings/' + booking.id + '/reschedules';
  const editable =
    booking.status === 'accepted' &&
    !!booking.date &&
    !!booking.time &&
    new Date(booking.date + 'T' + booking.time + ':00+07:00').getTime() > Date.now();
  const history = useLoad(
    (s) => (open ? api<{ items: Proposal[] }>(p, { signal: s }) : Promise.resolve({ items: [] })),
    [open, booking.id, booking.date, booking.time, booking.status, version].join(':'),
  );
  const hours = useLoad(
    (s) =>
      open && date && editable
        ? api<{ slots: string[] }>(
            '/bookings/slots?tutorId=' + booking.tutorId + '&date=' + encodeURIComponent(date),
            { signal: s },
          )
        : Promise.resolve({ slots: [] }),
    [open, date, booking.tutorId, editable, version].join(':'),
  );
  const proposals = history.value?.items || [],
    pending = proposals.find((x) => x.status === 'pending');
  useEffect(() => {
    setTime('');
  }, [date]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!date || !time || !hours.value?.slots.includes(time)) return;
    await act(
      'POST',
      { date, time, note },
      'Đã gửi đề xuất. Lịch cũ vẫn được giữ đến khi bên kia đồng ý.',
    );
  };
  async function act(method: string, body: unknown, successMessage: string) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api(p, json(method, body));
      setSuccess(successMessage);
      setVersion((v) => v + 1);
      setDate('');
      setTime('');
      setNote('');
      refresh();
    } catch (e) {
      setError(errorText(e));
      setVersion((v) => v + 1);
    } finally {
      setBusy(false);
    }
  }
  if (
    !booking.date ||
    !booking.time ||
    booking.status === 'pending' ||
    booking.status === 'rejected'
  )
    return null;
  return (
    <div className="lw-reschedule space-y-3 border-t border-line pt-3">
      <button
        className={small}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {editable ? 'Đổi lịch / xem đề xuất' : 'Lịch sử đổi lịch'}
      </button>
      {open && (
        <div className="lw-surface lw-detail-block space-y-3 border border-blue-100 bg-blue-50/60 p-3">
          <p className="text-sm text-slate-700">
            Giờ Việt Nam. Giờ đề xuất không được giữ chỗ; lịch cũ chỉ đổi khi bên kia xác nhận và
            giờ mới vẫn còn trống.
          </p>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">
              {error}
            </p>
          )}
          {success && (
            <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">
              {success}
            </p>
          )}
          <Feedback pending={history.pending} error={history.failure} retry={history.retry}>
            {pending && editable && (
              <div className="space-y-2 rounded-lg border border-blue-100 bg-white p-3 text-sm">
                <strong>
                  {pending.proposedBy === user.id ? 'Bạn đã đề xuất' : 'Bên kia đề xuất'}
                </strong>
                <p>
                  {label(pending.oldDate, pending.oldTime)} →{' '}
                  <strong>{label(pending.newDate, pending.newTime)}</strong>
                </p>
                {pending.note && (
                  <p className="whitespace-pre-wrap break-words text-slate-600">{pending.note}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {pending.proposedBy === user.id ? (
                    <button
                      type="button"
                      className={small}
                      disabled={busy}
                      onClick={() =>
                        void act(
                          'PATCH',
                          { proposalId: pending.id, action: 'withdraw' },
                          'Đã rút đề xuất. Giữ nguyên lịch cũ.',
                        )
                      }
                    >
                      Rút đề xuất
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void act(
                            'PATCH',
                            { proposalId: pending.id, action: 'accept' },
                            'Đã cập nhật lịch học mới.',
                          )
                        }
                      >
                        Xác nhận giờ mới
                      </button>
                      <button
                        type="button"
                        className={small}
                        disabled={busy}
                        onClick={() =>
                          void act(
                            'PATCH',
                            { proposalId: pending.id, action: 'decline' },
                            'Đã từ chối. Giữ nguyên lịch cũ.',
                          )
                        }
                      >
                        Từ chối đổi lịch
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            {!pending && editable && (
              <form className="grid gap-3" onSubmit={submit}>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-sm font-semibold">
                    Ngày đề xuất
                    <input
                      required
                      type="date"
                      min={todayVN()}
                      className="tc-input"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Giờ đề xuất
                    <select
                      required
                      className="tc-input"
                      value={time}
                      disabled={!date || hours.pending}
                      onChange={(e) => setTime(e.target.value)}
                    >
                      <option value="">
                        {date ? (hours.pending ? 'Đang kiểm tra…' : 'Chọn giờ') : 'Chọn ngày trước'}
                      </option>
                      {hours.value?.slots
                        .filter((h) => date !== booking.date || h !== booking.time)
                        .map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                    </select>
                  </label>
                </div>
                {date && !hours.pending && hours.failure && (
                  <p className="text-sm text-red-800">
                    {hours.failure}{' '}
                    <button className="underline" type="button" onClick={hours.retry}>
                      Thử lại
                    </button>
                  </p>
                )}
                {date && !hours.pending && !hours.failure && !hours.value?.slots.length && (
                  <p className="text-sm text-slate-600">
                    Không có giờ phù hợp trong ngày này. Hãy thử ngày khác.
                  </p>
                )}
                <label className="text-sm font-semibold">
                  Lý do (không bắt buộc)
                  <textarea
                    className="tc-input"
                    rows={2}
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button
                  className={button + ' justify-self-start'}
                  type="submit"
                  disabled={busy || hours.pending || !time}
                >
                  Gửi đề xuất đổi lịch
                </button>
              </form>
            )}
            <div>
              <h3 className="mb-1 text-sm font-bold">Lịch sử đề xuất</h3>
              {!proposals.length ? (
                <p className="text-xs text-slate-600">Chưa có đề xuất nào.</p>
              ) : (
                <ul className="space-y-1 text-xs text-slate-700">
                  {proposals.map((x) => (
                    <li key={x.id} className="break-words">
                      <strong>{status[x.status]}</strong> · {label(x.oldDate, x.oldTime)} →{' '}
                      {label(x.newDate, x.newTime)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Feedback>
        </div>
      )}
    </div>
  );
}
