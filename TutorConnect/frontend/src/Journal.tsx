import './ui-learning-workspace.css';
import { useFamily } from './Privacy';
import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, json, type User } from './api';
import { HomeworkPanel, HomeworkStatus, type HomeworkDetails } from './Homework';
import {
  Label,
  Load,
  Notice,
  PageHead,
  Pane,
  Place,
  button,
  field,
  outline,
  sublink,
  useAction,
  useRemote,
  vnDate,
} from './kit';

export type JournalEntry = {
  id: number;
  bookingId: number;
  covered: string;
  improve: string;
  nextGoal: string;
  homeworkTitle: string;
  homeworkDue: string | null;
  homeworkStatus: 'none' | 'assigned' | 'submitted' | 'done' | 'redo';
  date: string | null;
  time: string;
  subjectId: number;
  subjectName: string;
  tutorName: string;
  studentName: string;
  tutorId: number;
  updatedAt: string;
  learnerKey: string;
  learnerLabel: string;
  homework: HomeworkDetails;
};
type Pending = {
  id: number;
  date: string | null;
  time: string;
  subjectName: string;
  studentName: string;
};
type Timeline = { entries: JournalEntry[]; pendingLogs: Pending[]; openHomework: number };
// Gia sư ghi nhật ký sau buổi học: nội dung đã học, điểm cần cải thiện, bài tập/mục tiêu buổi tới.
export function JournalForm({
  bookingId,
  entry,
  onSaved,
}: {
  bookingId: number;
  entry?: JournalEntry | null;
  onSaved: () => void;
}) {
  const [covered, setCovered] = useState(entry?.covered || ''),
    [improve, setImprove] = useState(entry?.improve || ''),
    [nextGoal, setNextGoal] = useState(entry?.nextGoal || '');
  const [title, setTitle] = useState(entry?.homeworkTitle || ''),
    [due, setDue] = useState(entry?.homeworkDue || '');
  const action = useAction();
  const titleLocked = !!(
    entry?.homework?.assignment ||
    entry?.homework?.attempt ||
    entry?.homework?.reviewedAt
  );
  const dueLocked = !!(entry?.homework?.attempt || entry?.homework?.reviewedAt);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (
      await action.run(
        () =>
          api(
            '/bookings/' + bookingId + '/journal',
            json('PUT', {
              covered,
              improve,
              nextGoal,
              homeworkTitle: title,
              homeworkDue: due || null,
            }),
          ),
        'Đã lưu nhật ký và thông báo cho học sinh.',
      )
    )
      onSaved();
  };
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Label title="Nội dung đã học">
        <textarea
          className={field}
          required
          minLength={3}
          maxLength={2000}
          rows={2}
          value={covered}
          onChange={(e) => setCovered(e.target.value)}
          placeholder="Ví dụ: Giải hệ phương trình bằng phương pháp thế"
        />
      </Label>
      <Label title="Điểm cần cải thiện">
        <textarea
          className={field}
          required
          minLength={3}
          maxLength={2000}
          rows={2}
          value={improve}
          onChange={(e) => setImprove(e.target.value)}
          placeholder="Ví dụ: Cần luyện giải hệ phương trình"
        />
      </Label>
      <Label title="Mục tiêu buổi tới">
        <textarea
          className={field}
          required
          minLength={3}
          maxLength={1500}
          rows={2}
          value={nextGoal}
          onChange={(e) => setNextGoal(e.target.value)}
          placeholder="Ví dụ: Giải đúng 8/10 bài hệ phương trình"
        />
      </Label>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Label title="Bài tập (không bắt buộc)">
          <input
            className={field}
            maxLength={200}
            value={title}
            disabled={titleLocked}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: 10 bài hệ phương trình trang 45"
          />
        </Label>
        <Label title="Hạn nộp">
          <input
            type="date"
            className={field}
            value={due}
            onChange={(e) => setDue(e.target.value)}
            disabled={!title || dueLocked}
          />
        </Label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={action.busy}>
          {entry ? 'Cập nhật nhật ký' : 'Lưu nhật ký'}
        </button>
        {action.result && <Notice {...action.result} />}
      </div>
      <p className="text-xs text-slate-500">
        Chỉ học sinh/phụ huynh của buổi học này và bạn xem được nhật ký. Sau khi lưu, dùng phần bài
        tập để đính kèm đề bài.{' '}
        {titleLocked && 'Tên bài tập đã có tệp hoặc bài nộp nên được giữ nguyên.'}
      </p>
    </form>
  );
}
export function EntryCard({
  e,
  role,
  reload,
  focus,
}: {
  e: JournalEntry;
  role: 'student' | 'tutor';
  reload: () => void;
  focus?: boolean;
}) {
  const [edit, setEdit] = useState(false);
  return (
    <article
      id={'journal-' + e.bookingId}
      className={
        'lw-journal-card relative border bg-white p-4 sm:p-5 ' +
        (focus ? 'border-blue-500 ring-2 ring-blue-200' : 'border-slate-200')
      }
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold tracking-wide text-slate-500">
            {vnDate(e.date)} · {e.time}
          </p>
          <h3 className="text-lg font-extrabold">
            {e.subjectName}{' '}
            <span className="text-sm font-semibold text-slate-500">
              · {role === 'student' ? e.tutorName : e.studentName}
            </span>
          </h3>
        </div>
        {e.homeworkTitle && edit && <HomeworkStatus entry={e} />}
      </header>
      {edit && role === 'tutor' ? (
        <div className="mt-3">
          <JournalForm
            bookingId={e.bookingId}
            entry={e}
            onSaved={() => {
              setEdit(false);
              reload();
            }}
          />
        </div>
      ) : (
        <dl className="lw-journal-grid mt-3 grid gap-3 text-sm">
          <div className="lw-journal-point is-blue">
            <dt className="text-xs font-extrabold text-blue-800">ĐÃ HỌC</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words">{e.covered}</dd>
          </div>
          <div className="lw-journal-point is-amber">
            <dt className="text-xs font-extrabold text-amber-800">CẦN CẢI THIỆN</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words">{e.improve}</dd>
          </div>
          <div className="lw-journal-point is-green">
            <dt className="text-xs font-extrabold text-emerald-800">MỤC TIÊU BUỔI TỚI</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words">{e.nextGoal}</dd>
          </div>
        </dl>
      )}
      {e.homeworkTitle && !edit && (
        <div className="mt-3">
          <HomeworkPanel entry={e} role={role} reload={reload} />
        </div>
      )}
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>Cập nhật {vnDate(e.updatedAt)}</span>
        {role === 'tutor' && !edit && (
          <button className={sublink} onClick={() => setEdit(true)}>
            Sửa nhật ký
          </button>
        )}
      </footer>
    </article>
  );
}
export function JournalPage({ user }: { user: User }) {
  const qs = new URLSearchParams(useLocation().search),
    role = user.role as 'student' | 'tutor',
    focus = Number(qs.get('booking') || 0);
  const [subject, setSubject] = useState(''),
    [childId, setChild] = useState(qs.get('child') || '');
  const child = useFamily(user);
  const filters = new URLSearchParams();
  if (subject) filters.set('subjectId', subject);
  if (childId) filters.set('childId', childId);
  const remote = useRemote<Timeline>('/journal?' + filters);
  const all = useRemote<Timeline>('/journal');
  const subjects = [
    ...new Map(
      (all.data?.entries || []).map((e) => [String(e.subjectId), e.subjectName]),
    ).entries(),
  ];
  return (
    <div className="lw-workspace">
      <PageHead
        eyebrow="NHẬT KÝ HỌC TẬP"
        title="Dòng thời gian học tập"
        desc={
          role === 'student'
            ? 'Nhận xét, điểm cần cải thiện, bài tập và mục tiêu sau mỗi buổi học đã hoàn thành. Chỉ tài khoản thuộc lớp học đó xem được.'
            : 'Ghi lại nội dung sau mỗi buổi đã hoàn thành để học sinh/phụ huynh theo dõi tiến độ.'
        }
        side={
          <div className="flex flex-wrap items-center gap-3">
            <Link className={outline} to={'/' + role + '/homework'}>
              {role === 'tutor' ? 'Quản lý bài tập' : 'Bài tập của tôi'}
            </Link>
            {remote.data && (
              <div className="lw-counter">
                <p className="text-3xl font-black text-blue-800">{remote.data.openHomework}</p>
                <p className="text-xs text-slate-600">bài tập đang mở</p>
              </div>
            )}
          </div>
        }
      />
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <>
          {role === 'tutor' && remote.data.pendingLogs.length > 0 && (
            <Pane title={'Cần ghi nhật ký (' + remote.data.pendingLogs.length + ')'}>
              <div className="grid gap-4">
                {remote.data.pendingLogs.map((p) => (
                  <details
                    key={p.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/50 p-3"
                    open={focus === p.id}
                  >
                    <summary className="cursor-pointer font-bold">
                      {p.subjectName} · {p.studentName} · {vnDate(p.date)} {p.time}
                    </summary>
                    <div className="mt-3">
                      <JournalForm
                        bookingId={p.id}
                        onSaved={() => {
                          remote.reload();
                          all.reload();
                        }}
                      />
                    </div>
                  </details>
                ))}
              </div>
            </Pane>
          )}
          <div className="lw-cols">
            <aside className="lw-side">
              <Pane title="Lọc dòng thời gian">
                <div className="lw-select-grid">
                  {role === 'student' && (
                    <Label title="Lọc theo người học">
                      <select
                        className={field}
                        value={childId}
                        onChange={(e) => setChild(e.target.value)}
                      >
                        <option value="">Tất cả hồ sơ</option>
                        <option value="self">Tài khoản chính</option>
                        {child.value
                          ?.filter((x) => !x.withdrawnAt)
                          .map((x) => (
                            <option value={x.id} key={x.id}>
                              {x.nickname}
                            </option>
                          ))}
                      </select>
                    </Label>
                  )}
                  <Label title="Lọc theo môn">
                    <select
                      className={field}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    >
                      <option value="">Tất cả môn</option>
                      {subjects.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </Label>
                </div>
                <p className="lw-caption" role="status">
                  {remote.data.entries.length} mục nhật ký phù hợp
                </p>
              </Pane>
            </aside>
            <div className="lw-primary">
              {remote.data.entries.length ? (
                <ol className="relative grid gap-4 border-l-2 border-blue-100 pl-4 sm:pl-6">
                  {remote.data.entries.map((e) => (
                    <li key={e.id} className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute top-6 -left-[25px] size-3 rounded-full border-2 border-white bg-blue-600 sm:-left-[33px]"
                      />
                      <EntryCard
                        e={e}
                        role={role}
                        reload={() => {
                          remote.reload();
                          all.reload();
                        }}
                        focus={focus === e.bookingId}
                      />
                    </li>
                  ))}
                </ol>
              ) : (
                <Place>
                  {role === 'student'
                    ? 'Chưa có nhật ký. Sau khi gia sư đánh dấu hoàn thành và ghi nhận xét, nội dung sẽ hiện ở đây.'
                    : 'Chưa có nhật ký nào. Hãy hoàn thành buổi học trong mục Yêu cầu học rồi ghi nhật ký.'}{' '}
                  <Link className={sublink} to={'/' + user.role + '/bookings'}>
                    Mở yêu cầu học
                  </Link>
                </Place>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
// Dùng trong thẻ yêu cầu học: học sinh xem nhật ký, gia sư ghi nhật ký.
export function JournalInline({
  bookingId,
  role,
  status,
}: {
  bookingId: number;
  role: 'student' | 'tutor';
  status: string;
}) {
  const [open, setOpen] = useState(false);
  const remote = useRemote<{ entry: JournalEntry | null }>(
    open && status === 'completed' ? '/bookings/' + bookingId + '/journal' : '',
  );
  if (status !== 'completed') return null;
  return (
    <div className="border-t border-slate-100 pt-3">
      <button className={outline} aria-expanded={open} onClick={() => setOpen(!open)}>
        {role === 'tutor' ? 'Nhật ký buổi học' : 'Xem nhận xét & mục tiêu tiếp theo'}
      </button>
      {open && (
        <div className="mt-3">
          {!remote.data ? (
            <Load error={remote.error} reload={remote.reload} />
          ) : remote.data.entry ? (
            <EntryCard e={remote.data.entry} role={role} reload={remote.reload} />
          ) : role === 'tutor' ? (
            <JournalForm bookingId={bookingId} onSaved={remote.reload} />
          ) : (
            <Place>Gia sư chưa ghi nhật ký cho buổi này.</Place>
          )}
        </div>
      )}
    </div>
  );
}
export function JournalStrip({ user }: { user: User }) {
  const remote = useRemote<Timeline>('/journal');
  const items = (remote.data?.entries || []).slice(0, 3);
  return (
    <Pane
      title="Nhật ký học tập gần đây"
      aside={
        <Link className={sublink} to={'/' + user.role + '/journal'}>
          Xem tất cả →
        </Link>
      }
    >
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : items.length ? (
        <div className="grid gap-3 md:grid-cols-3">
          {items.map((e) => (
            <Link
              key={e.id}
              to={'/' + user.role + '/journal?booking=' + e.bookingId}
              className="rounded-xl border border-slate-200 p-3 hover:border-blue-300 hover:bg-blue-50"
            >
              <p className="text-xs font-bold text-slate-500">
                {vnDate(e.date)} · {e.subjectName}
              </p>
              <p className="mt-1 line-clamp-2 text-sm">
                <strong>Cần cải thiện:</strong> {e.improve}
              </p>
              <p className="mt-1 line-clamp-2 text-sm text-emerald-800">
                <strong>Tiếp theo:</strong> {e.nextGoal}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <Place>Chưa có nhật ký học tập nào.</Place>
      )}
      {remote.data && remote.data.openHomework > 0 && (
        <p className="mt-3 text-sm font-semibold text-amber-800">
          Bạn có {remote.data.openHomework} bài tập đang cần nộp.
        </p>
      )}
    </Pane>
  );
}
