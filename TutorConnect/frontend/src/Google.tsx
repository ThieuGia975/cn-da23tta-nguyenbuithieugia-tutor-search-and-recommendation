import './ui-learning-workspace.css';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, json, safeExternalUrl, type User } from './api';
import {
  Label,
  Load,
  Notice,
  PageHead,
  Pane,
  Pill,
  button,
  danger,
  field,
  fileToBase64,
  outline,
  sublink,
  useAction,
  useRemote,
} from './kit';

type Feature = { key: string; label: string; desc: string; granted: boolean };
type Status = { configured: boolean; connected: boolean; email: string; features: Feature[] };
type Course = { id: string; name: string; section: string; link: string };
const icons: Record<string, string> = {
  calendar: '📅',
  tasks: '✅',
  classroom: '🎓',
  meet: '🎥',
  drive: '📁',
  gmail: '✉️',
};

export function Integrations({ user }: { user: User }) {
  const status = useRemote<Status>('/google/status'),
    action = useAction(status.reload),
    loc = useLocation();
  const flag = new URLSearchParams(loc.search),
    [picked, setPicked] = useState<string[]>(['calendar', 'meet']);
  const [out, setOut] = useState<{ message: string; error?: boolean }>();
  const run = async (label: string, path: string, fmt: (r: any) => string) => {
    setOut(undefined);
    await action.run(async () => {
      const r = await api(path, json('POST', {}));
      setOut({ message: fmt(r) });
    }, label);
  };
  const s = status.data;
  return (
    <div className="lw-workspace lw-google">
      <PageHead
        eyebrow="TÍCH HỢP GOOGLE"
        title="Kết nối Google Workspace"
        desc="Đồng bộ lịch, công việc, lớp học, phòng học, tài liệu và email nhắc lịch. Bạn chọn từng quyền và có thể ngắt kết nối bất kỳ lúc nào."
      />
      {flag.get('google') === 'ok' && <Notice message="Đã kết nối Google thành công." />}
      {flag.get('google') === 'error' && (
        <Notice
          error
          message={
            'Kết nối Google không thành công: ' + (flag.get('reason') || 'vui lòng thử lại.')
          }
        />
      )}
      {!s ? (
        <Load error={status.error} reload={status.reload} />
      ) : !s.configured ? (
        <Pane title="Chưa bật tích hợp">
          <p className="text-sm text-slate-700">
            Máy chủ chưa có thông tin OAuth của Google. Quản trị hệ thống cần tạo OAuth Client trong
            Google Cloud, bật các API tương ứng và khai báo <code>GOOGLE_CLIENT_ID</code>,{' '}
            <code>GOOGLE_CLIENT_SECRET</code>, <code>GOOGLE_REDIRECT_URI</code> (xem
            docs/GOOGLE-TICH-HOP.md).
          </p>
        </Pane>
      ) : (
        <>
          <Pane
            title={
              s.connected ? 'Đã kết nối' + (s.email ? ' · ' + s.email : '') : 'Chọn quyền cần dùng'
            }
            aside={
              s.connected ? (
                <button
                  className={danger}
                  disabled={action.busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Ngắt kết nối Google? Dữ liệu đã đẩy sang Google vẫn còn trong tài khoản của bạn.',
                      )
                    )
                      void action.run(
                        () => api('/google/connection', json('DELETE')),
                        'Đã ngắt kết nối.',
                      );
                  }}
                >
                  Ngắt kết nối
                </button>
              ) : undefined
            }
          >
            <ul className="lw-service-grid">
              {s.features.map((f) => (
                <li key={f.key} className="lw-service-card">
                  <span aria-hidden="true" className="text-2xl">
                    {icons[f.key]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">
                      {f.label} {f.granted && <Pill tone="green">Đã cấp quyền</Pill>}
                    </p>
                    <p className="text-xs text-slate-600">{f.desc}</p>
                    {!f.granted && (
                      <label className="mt-2 flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={picked.includes(f.key)}
                          onChange={(e) =>
                            setPicked((p) =>
                              e.target.checked ? [...p, f.key] : p.filter((x) => x !== f.key),
                            )
                          }
                        />
                        Cấp quyền này
                      </label>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {s.features.some((f) => !f.granted) && (
                <button
                  className={button}
                  disabled={
                    action.busy ||
                    !picked.filter((k) => !s.features.find((f) => f.key === k)?.granted).length
                  }
                  onClick={() =>
                    void action.run(async () => {
                      const r = await api<{ url: string }>(
                        '/google/connect',
                        json('POST', { features: picked }),
                      );
                      const dest = safeExternalUrl(r.url);
                      if (!dest || new URL(dest).origin !== 'https://accounts.google.com')
                        throw new Error('Địa chỉ Google không hợp lệ.');
                      window.location.assign(dest);
                    }, 'Đang chuyển tới Google…')
                  }
                >
                  {s.connected ? 'Cấp thêm quyền' : 'Kết nối Google'}
                </button>
              )}
              <p className="text-xs text-slate-500">
                Hệ thống chỉ dùng quyền tối thiểu (Drive: chỉ tệp do LearnBridge tạo; Gmail: chỉ gửi
                thư). Mã truy cập được mã hóa trong cơ sở dữ liệu.
              </p>
            </div>
          </Pane>
          {s.connected && (
            <Pane title="Đồng bộ">
              <div className="flex flex-wrap gap-3">
                <button
                  className={button}
                  disabled={action.busy || !s.features.find((f) => f.key === 'calendar')?.granted}
                  onClick={() =>
                    void run(
                      'Đã đồng bộ lịch.',
                      '/google/calendar/sync',
                      (r) =>
                        'Calendar: tạo ' +
                        r.created +
                        ', cập nhật ' +
                        r.updated +
                        ', gỡ ' +
                        r.removed +
                        ' sự kiện (chỉ buổi đã xác nhận).',
                    )
                  }
                >
                  Đồng bộ {user.role === 'tutor' ? 'lịch dạy' : 'lịch học'} → Calendar
                </button>
                <button
                  className={outline}
                  disabled={action.busy || !s.features.find((f) => f.key === 'tasks')?.granted}
                  onClick={() =>
                    void run(
                      'Đã đồng bộ công việc.',
                      '/google/tasks/sync',
                      (r) =>
                        'Tasks: tạo ' +
                        r.created +
                        ', cập nhật ' +
                        r.updated +
                        ', hoàn thành ' +
                        r.completed +
                        ' công việc.',
                    )
                  }
                >
                  Đồng bộ ghi chú{user.role === 'student' ? ' & bài tập' : ''} → Tasks
                </button>
              </div>
              {out && (
                <div className="mt-3">
                  <Notice {...out} />
                </div>
              )}
              {action.result?.error && (
                <div className="mt-3">
                  <Notice {...action.result} />
                </div>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Đồng bộ một chiều từ LearnBridge sang Google. Hãy đổi lịch trên LearnBridge để tránh
                lệch dữ liệu. Chỉ buổi học đã xác nhận mới được đẩy sang Calendar.
              </p>
            </Pane>
          )}
          {s.connected && s.features.find((f) => f.key === 'classroom')?.granted && (
            <ClassroomPane user={user} />
          )}
        </>
      )}
    </div>
  );
}
function ClassroomPane({ user }: { user: User }) {
  const list = useRemote<{ items: Course[] }>('/google/classroom/courses'),
    action = useAction(list.reload),
    [name, setName] = useState('');
  return (
    <Pane title="Google Classroom">
      {user.role === 'tutor' && (
        <form
          className="mb-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void action
              .run(
                () => api('/google/classroom/courses', json('POST', { name })),
                'Đã tạo lớp trong Classroom.',
              )
              .then((ok) => ok && setName(''));
          }}
        >
          <Label title="Tên lớp mới">
            <input
              className={field}
              required
              minLength={3}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Toán 9 - Lan Anh"
            />
          </Label>
          <button className={button} disabled={action.busy}>
            Tạo lớp
          </button>
        </form>
      )}
      {!list.data ? (
        <Load error={list.error} reload={list.reload} />
      ) : list.data.items.length ? (
        <ul className="lw-document-list">
          {list.data.items.map((c) => (
            <li key={c.id} className="lw-document">
              <span>
                <small className="lw-kicker">LỚP HỌC</small>
                <strong>{c.name}</strong>
                {c.section && <span className="text-slate-500"> · {c.section}</span>}
              </span>
              {safeExternalUrl(c.link) && (
                <a
                  className={sublink}
                  href={safeExternalUrl(c.link)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Mở Classroom ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">Chưa có lớp nào đang hoạt động.</p>
      )}
      {action.result && (
        <div className="mt-3">
          <Notice {...action.result} />
        </div>
      )}
      {user.role === 'tutor' && (
        <p className="mt-3 text-xs text-slate-500">
          Mời học sinh và giao bài từ nhật ký buổi học ở thẻ yêu cầu học. Tài khoản cần được Google
          cho phép dùng Classroom (thường là tài khoản giáo dục).
        </p>
      )}
    </Pane>
  );
}
type B = { id: number; status: string; mode: string; subjectName: string };
// Công cụ Google ngay trong thẻ yêu cầu học: Meet, Gmail nhắc lịch, Drive, Classroom.
export function GoogleBookingTools({ booking, user }: { booking: B; user: User }) {
  const [open, setOpen] = useState(false);
  const status = useRemote<Status>(open ? '/google/status' : '');
  const docs = useRemote<{
    items: { id: number; name: string; link: string; ownerName: string }[];
  }>(open ? '/bookings/' + booking.id + '/documents' : '');
  const courses = useRemote<{ items: Course[] }>(
    open &&
      user.role === 'tutor' &&
      status.data?.features.find((f) => f.key === 'classroom')?.granted
      ? '/google/classroom/courses'
      : '',
  );
  const action = useAction(),
    [out, setOut] = useState<string>(),
    [course, setCourse] = useState(''),
    [meet, setMeet] = useState<string | null>(null),
    [note, setNote] = useState('');
  useEffect(() => {
    if (!open) setOut(undefined);
  }, [open]);
  if (!['accepted', 'completed'].includes(booking.status)) return null;
  const g = (k: string) => !!status.data?.features.find((f) => f.key === k)?.granted,
    s = status.data;
  const call = (label: string, path: string, body: unknown, fmt: (r: any) => string) =>
    action.run(async () => {
      setOut(fmt(await api(path, json('POST', body))));
    }, label);
  return (
    <div className="border-t border-slate-100 pt-3">
      <button className={outline} aria-expanded={open} onClick={() => setOpen(!open)}>
        Công cụ Google
      </button>
      {open && (
        <div className="lw-surface lw-detail-block mt-3 grid gap-3 p-3 text-sm">
          {!s ? (
            <Load error={status.error} reload={status.reload} />
          ) : !s.configured ? (
            <p>Tích hợp Google chưa được bật trên máy chủ.</p>
          ) : !s.connected ? (
            <p>
              Bạn chưa kết nối Google.{' '}
              <a className={sublink} href={'/' + user.role + '/integrations'}>
                Kết nối ngay →
              </a>
            </p>
          ) : (
            <>
              <div className="lw-google-actions flex flex-wrap gap-2">
                {user.role === 'tutor' && booking.status === 'accepted' && (
                  <button
                    className={button}
                    disabled={action.busy || !g('meet')}
                    title={g('meet') ? '' : 'Cần cấp quyền Google Meet'}
                    onClick={() =>
                      void call(
                        'Đã tạo phòng Meet.',
                        '/bookings/' + booking.id + '/meet',
                        {},
                        (r) => {
                          setMeet(r.url);
                          return (r.created ? 'Đã tạo phòng: ' : 'Phòng đã có: ') + r.url;
                        },
                      )
                    }
                  >
                    🎥 Tạo phòng Meet
                  </button>
                )}
                <button
                  className={outline}
                  disabled={action.busy || !g('calendar') || booking.status !== 'accepted'}
                  onClick={() =>
                    void call(
                      'Đã đồng bộ.',
                      '/google/calendar/sync',
                      {},
                      (r) => 'Calendar: tạo ' + r.created + ', cập nhật ' + r.updated + '.',
                    )
                  }
                >
                  📅 Thêm vào Calendar
                </button>
                {booking.status === 'accepted' && (
                  <>
                    <input
                      className={field + ' max-w-60'}
                      aria-label="Lời nhắn kèm email nhắc lịch"
                      maxLength={300}
                      placeholder="Lời nhắn kèm theo (tùy chọn)"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                    <button
                      className={outline}
                      disabled={action.busy || !g('gmail')}
                      onClick={() =>
                        void call(
                          'Đã gửi.',
                          '/google/gmail/remind',
                          { requestId: booking.id, note: note || undefined },
                          (r) => r.message,
                        )
                      }
                    >
                      ✉️ Gửi email nhắc lịch
                    </button>
                  </>
                )}
              </div>
              {safeExternalUrl(meet) && (
                <p>
                  Phòng học:{' '}
                  <a
                    className={sublink}
                    href={safeExternalUrl(meet)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {meet}
                  </a>
                </p>
              )}
              {g('drive') && (
                <div className="lw-google-module">
                  <p className="lw-kicker">GOOGLE DRIVE</p>
                  <p className="mb-1 font-bold">Tài liệu học tập</p>
                  <input
                    type="file"
                    aria-label="Tải tài liệu lên Drive"
                    accept=".pdf,.png,.jpg,.jpeg,.txt,.docx"
                    className="lw-file-input text-xs"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 4 * 1024 * 1024) {
                        setOut('Tệp phải nhỏ hơn 4 MiB.');
                        return;
                      }
                      await action.run(async () => {
                        const r = await api<{ note: string; name: string }>(
                          '/google/drive/upload',
                          json('POST', {
                            requestId: booking.id,
                            name: f.name,
                            mime: f.type || 'application/pdf',
                            dataBase64: await fileToBase64(f),
                          }),
                        );
                        setOut('Đã tải ' + r.name + '. ' + r.note);
                        docs.reload();
                      }, 'Đã tải lên Drive.');
                      e.target.value = '';
                    }}
                  />
                  <ul className="lw-document-list mt-2">
                    {docs.data?.items.map((d) => (
                      <li key={d.id} className="lw-document">
                        <a
                          className={sublink}
                          href={safeExternalUrl(d.link)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {d.name} ↗
                        </a>{' '}
                        <span className="text-xs text-slate-500">· {d.ownerName}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {user.role === 'tutor' && g('classroom') && (
                <div className="lw-google-module grid gap-2">
                  <p className="lw-kicker">GOOGLE CLASSROOM</p>
                  <p className="font-bold">Lớp và bài tập</p>
                  <div className="flex flex-wrap gap-2">
                    <select
                      className={field + ' max-w-64'}
                      aria-label="Chọn lớp"
                      value={course}
                      onChange={(e) => setCourse(e.target.value)}
                    >
                      <option value="">Chọn lớp…</option>
                      {courses.data?.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className={outline}
                      disabled={!course || action.busy}
                      onClick={() =>
                        void call(
                          'Đã mời.',
                          '/google/classroom/invite',
                          { courseId: course, requestId: booking.id },
                          (r) => r.message,
                        )
                      }
                    >
                      Mời học sinh
                    </button>
                    <button
                      className={outline}
                      disabled={!course || action.busy || booking.status !== 'completed'}
                      title={
                        booking.status === 'completed'
                          ? ''
                          : 'Giao bài sau khi hoàn thành buổi học và ghi nhật ký'
                      }
                      onClick={() =>
                        void call(
                          'Đã giao bài.',
                          '/google/classroom/assign',
                          { courseId: course, requestId: booking.id },
                          (r) => r.message,
                        )
                      }
                    >
                      Giao bài từ nhật ký
                    </button>
                  </div>
                </div>
              )}
              {out && <Notice message={out} />}
              {action.result?.error && <Notice {...action.result} />}
            </>
          )}
        </div>
      )}
    </div>
  );
}
