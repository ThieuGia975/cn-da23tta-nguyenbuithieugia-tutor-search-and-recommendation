import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, json, type User } from './api';
import {
  Label,
  Load,
  Notice,
  PageHead,
  Pane,
  Pill,
  Place,
  button,
  outline,
  field,
  useAction,
  useRemote,
  vnDate,
} from './kit';
import type { JournalEntry } from './Journal';
import './ui-homework.css';

export type HomeworkDetails = {
  assignment: { name: string; bytes: number } | null;
  submission: { name: string; bytes: number } | null;
  note: string;
  submittedAt: string | null;
  attempt: number;
  late: boolean;
  score: number | null;
  feedback: string;
  reviewedAt: string | null;
};
export const homeworkStatuses = {
  assigned: ['Chưa nộp', 'amber'],
  submitted: ['Đã nộp, chờ chấm', 'blue'],
  done: ['Hoàn thành', 'green'],
  redo: ['Cần làm lại', 'red'],
  none: ['Không có bài tập', 'gray'],
} as const;
const accept = '.pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp';
const maxFile = 10 * 1024 * 1024;
const day = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const stamp = (v: string) =>
  new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
const scoreText = (s: number) => s.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '/10';
function upload(file: File, meta: Record<string, string>, method: 'POST' | 'PUT') {
  if (file.size === 0 || file.size > maxFile)
    throw new Error('Tệp phải có dung lượng từ 1 byte đến 10 MB.');
  if (/\.(jpe?g|png|webp)$/i.test(file.name) && file.size > 5 * 1024 * 1024)
    throw new Error('Ảnh tối đa 5 MB.');
  const data = new TextEncoder().encode(JSON.stringify({ ...meta, name: file.name }));
  const prefix = new Uint8Array(4);
  new DataView(prefix.buffer).setUint32(0, data.length);
  return {
    method,
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Blob([prefix, data, file]),
  };
}
function FileLink({
  id,
  kind,
  file,
}: {
  id: number;
  kind: 'assignment' | 'submission';
  file: { name: string; bytes: number };
}) {
  return (
    <a className="hw-file" href={'/api/bookings/' + id + '/homework/file/' + kind} download>
      <span aria-hidden="true" className="hw-file-icon">
        ↓
      </span>
      <span className="hw-file-info">
        <strong>{file.name}</strong>
        <small>
          {(file.bytes / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB · Tải tệp
        </small>
      </span>
    </a>
  );
}
export function HomeworkStatus({ entry, today = day() }: { entry: JournalEntry; today?: string }) {
  const [label, tone] = homeworkStatuses[entry.homeworkStatus];
  const overdue =
    ['assigned', 'redo'].includes(entry.homeworkStatus) &&
    !!entry.homeworkDue &&
    entry.homeworkDue < today;
  return (
    <span className="hw-badges">
      <Pill tone={tone}>{label}</Pill>
      {overdue && <Pill tone="red">Quá hạn</Pill>}
      {entry.homework?.late && <Pill tone="amber">Nộp trễ</Pill>}
    </span>
  );
}
export function HomeworkPanel({
  entry: e,
  role,
  reload,
}: {
  entry: JournalEntry;
  role: 'student' | 'tutor';
  reload: () => void;
}) {
  const info = e.homework;
  const [assignment, setAssignment] = useState<File | null>(null),
    [submission, setSubmission] = useState<File | null>(null);
  const [note, setNote] = useState(''),
    [grade, setGrade] = useState(''),
    [feedback, setFeedback] = useState('');
  const [decision, setDecision] = useState<'done' | 'redo'>('done');
  const [fileReset, setFileReset] = useState(0);
  const action = useAction(reload),
    base = '/bookings/' + e.bookingId + '/homework';
  const submitAllowed =
    role === 'student' &&
    (['assigned', 'redo'].includes(e.homeworkStatus) ||
      (e.homeworkStatus === 'submitted' && !info?.attempt));
  const reviewAllowed = role === 'tutor' && e.homeworkStatus === 'submitted';
  const assignAllowed = role === 'tutor' && e.homeworkStatus === 'assigned' && !info?.attempt;
  async function sendSubmission(ev: FormEvent) {
    ev.preventDefault();
    if (
      await action.run(
        () =>
          api(
            base + '/submission',
            submission ? upload(submission, { note }, 'POST') : json('POST', { note }),
          ),
        'Đã nộp bài và gửi thông báo cho gia sư.',
      )
    ) {
      setSubmission(null);
      setNote('');
      setFileReset((x) => x + 1);
    }
  }
  async function sendAssignment(ev: FormEvent) {
    ev.preventDefault();
    if (!assignment) return;
    if (
      await action.run(
        () => api(base + '/assignment', upload(assignment, {}, 'PUT')),
        'Đã lưu tệp đề bài.',
      )
    ) {
      setAssignment(null);
      setFileReset((x) => x + 1);
    }
  }
  async function sendReview(ev: FormEvent) {
    ev.preventDefault();
    if (
      await action.run(
        () =>
          api(
            base + '/review',
            json('PUT', {
              status: decision,
              attempt: info?.attempt || 0,
              score: grade.trim() === '' ? null : Number(grade),
              feedback,
            }),
          ),
        decision === 'done' ? 'Đã chấm bài và thông báo học sinh.' : 'Đã yêu cầu học sinh làm lại.',
      )
    ) {
      setGrade('');
      setFeedback('');
      setDecision('done');
    }
  }
  if (!e.homeworkTitle) return null;
  return (
    <section className="hw-panel" aria-label={'Bài tập: ' + e.homeworkTitle}>
      <header className="hw-panel-head">
        <div>
          <p className="hw-kicker">BÀI TẬP</p>
          <h3>{e.homeworkTitle}</h3>
          <p className="hw-muted">
            {e.homeworkDue
              ? 'Hạn nộp ' + vnDate(e.homeworkDue) + ' (23:59 giờ Việt Nam)'
              : 'Không đặt hạn nộp'}
          </p>
        </div>
        <HomeworkStatus entry={e} />
      </header>
      {info?.assignment && (
        <div className="hw-section">
          <strong>Đề bài đính kèm</strong>
          <FileLink id={e.bookingId} kind="assignment" file={info.assignment} />
        </div>
      )}
      {assignAllowed && (
        <form className="hw-form" onSubmit={sendAssignment}>
          <Label
            title={info?.assignment ? 'Thay tệp đề bài' : 'Đính kèm đề bài'}
            help="PDF, DOCX, XLSX tối đa 10 MB; ảnh tối đa 5 MB."
          >
            <input
              key={'assignment-' + fileReset}
              type="file"
              className={field}
              accept={accept}
              onChange={(ev) => setAssignment(ev.target.files?.[0] || null)}
            />
          </Label>
          <div className="hw-actions">
            <button className={outline} type="submit" disabled={!assignment || action.busy}>
              Lưu tệp đề bài
            </button>
            {info?.assignment && (
              <button
                className={outline}
                type="button"
                disabled={action.busy}
                onClick={() =>
                  void action.run(
                    () => api(base + '/assignment', { method: 'DELETE' }),
                    'Đã gỡ tệp đề bài.',
                  )
                }
              >
                Gỡ tệp đề
              </button>
            )}
          </div>
        </form>
      )}
      {!!info?.attempt ? (
        <div className="hw-section">
          <strong>Bài làm · Lần nộp {info.attempt}</strong>
          {info.submittedAt && (
            <p className="hw-muted">
              Nộp lúc {stamp(info.submittedAt)}
              {info.late ? ' · Nộp trễ' : ''}
            </p>
          )}
          {info.submission && (
            <FileLink id={e.bookingId} kind="submission" file={info.submission} />
          )}
          {info.note && <p className="hw-text">{info.note}</p>}
        </div>
      ) : ['submitted', 'done', 'redo'].includes(e.homeworkStatus) ? (
        <p className="hw-muted">
          Trạng thái được đánh dấu trước đó; chưa có tệp hoặc nội dung bài làm lưu trong hệ thống.
        </p>
      ) : null}
      {info?.reviewedAt && (
        <div className="hw-section hw-review">
          <strong>
            Nhận xét của gia sư{info.score !== null ? ' · ' + scoreText(info.score) : ''}
          </strong>
          {info.feedback && <p className="hw-text">{info.feedback}</p>}
          <small className="hw-muted">Chấm lúc {stamp(info.reviewedAt)}</small>
        </div>
      )}
      {submitAllowed && (
        <form className="hw-form" onSubmit={sendSubmission}>
          <Label
            title="Tệp bài làm"
            help="Một tệp PDF, DOCX, XLSX (tối đa 10 MB) hoặc ảnh (tối đa 5 MB). Có thể nộp câu trả lời bằng chữ."
          >
            <input
              key={'submission-' + fileReset}
              type="file"
              className={field}
              accept={accept}
              onChange={(ev) => setSubmission(ev.target.files?.[0] || null)}
            />
          </Label>
          <Label title="Câu trả lời / Lời nhắn">
            <textarea
              className={field}
              rows={3}
              maxLength={1500}
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
              placeholder="Ghi câu trả lời hoặc lưu ý cho gia sư"
            />
          </Label>
          {e.homeworkStatus === 'redo' && (
            <p className="hw-muted">
              Bản nộp lại thay bài làm đang lưu; nhận xét và điểm cũ được đặt lại để chấm lần mới.
            </p>
          )}
          <button
            className={button}
            type="submit"
            disabled={action.busy || (!submission && !note.trim())}
          >
            {e.homeworkStatus === 'redo' ? 'Nộp lại bài' : 'Nộp bài'}
          </button>
        </form>
      )}
      {reviewAllowed && (
        <form className="hw-form" onSubmit={sendReview}>
          <div className="hw-form-row">
            <Label title="Kết quả chấm">
              <select
                className={field}
                value={decision}
                onChange={(ev) => setDecision(ev.target.value as 'done' | 'redo')}
              >
                <option value="done">Hoàn thành bài tập</option>
                <option value="redo">Yêu cầu làm lại</option>
              </select>
            </Label>
            <Label title="Điểm bài tập /10 (không bắt buộc)">
              <input
                type="number"
                className={field}
                min="0"
                max="10"
                step="0.01"
                value={grade}
                onChange={(ev) => setGrade(ev.target.value)}
                placeholder="Ví dụ: 8.5"
              />
            </Label>
          </div>
          <Label title="Nhận xét bài làm">
            <textarea
              className={field}
              rows={3}
              maxLength={1500}
              value={feedback}
              required={decision === 'redo' || grade.trim() === ''}
              onChange={(ev) => setFeedback(ev.target.value)}
              placeholder="Nhận xét, gợi ý sửa bài"
            />
          </Label>
          <button className={button} type="submit" disabled={action.busy}>
            Lưu kết quả chấm
          </button>
        </form>
      )}
      {action.result && <Notice {...action.result} />}
    </section>
  );
}
type HomeworkList = {
  entries: JournalEntry[];
  subjects: { id: number; name: string }[];
  learners: { key: string; label: string }[];
  summary: Record<
    'total' | 'assigned' | 'submitted' | 'done' | 'redo' | 'overdue' | 'late',
    number
  >;
  today: string;
  total: number;
  page: number;
  pages: number;
};
export function HomeworkPage({ user }: { user: User }) {
  const role = user.role === 'tutor' ? 'tutor' : 'student';
  const [params, setParams] = useSearchParams();
  const focus = params.get('booking') || '';
  const [subject, setSubject] = useState(''),
    [learner, setLearner] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const query = new URLSearchParams({ page: String(page) });
  if (subject) query.set('subjectId', subject);
  if (learner) query.set('learner', learner);
  if (status) query.set('status', status);
  if (focus) query.set('bookingId', focus);
  const remote = useRemote<HomeworkList>('/homework?' + query);
  const data = remote.data;
  const choose = (setter: (v: string) => void, v: string) => {
    setter(v);
    setPage(1);
    if (focus) setParams({});
  };
  return (
    <div className="hw-workspace">
      <PageHead
        eyebrow="HỌC TẬP"
        title={role === 'tutor' ? 'Quản lý bài tập' : 'Bài tập của tôi'}
        desc={
          role === 'tutor'
            ? 'Theo dõi, lọc bài tập theo môn và người học; xem tệp, chấm điểm hoặc yêu cầu nộp lại.'
            : 'Xem đề bài, nộp bài và theo dõi nhận xét riêng của gia sư.'
        }
        side={
          <Link to={'/' + role + '/journal'} className={outline}>
            Nhật ký học tập
          </Link>
        }
      />
      {!data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <>
          <div className="hw-stats">
            {(
              [
                ['', 'Tất cả', data.summary.total],
                ['assigned', 'Chưa nộp', data.summary.assigned],
                ['submitted', 'Chờ chấm', data.summary.submitted],
                ['redo', 'Cần làm lại', data.summary.redo],
                ['done', 'Hoàn thành', data.summary.done],
                ['overdue', 'Quá hạn', data.summary.overdue],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                className="hw-stat"
                type="button"
                aria-pressed={status === value}
                onClick={() => choose(setStatus, value)}
              >
                <span>{label}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
          <Pane
            title="Bộ lọc bài tập"
            aside={
              <button
                className={outline}
                type="button"
                onClick={() => {
                  setSubject('');
                  setLearner('');
                  setStatus('');
                  setPage(1);
                  setParams({});
                }}
              >
                Xóa bộ lọc
              </button>
            }
          >
            <div className="hw-filters">
              <Label title="Môn học">
                <select
                  className={field}
                  aria-label="Môn học"
                  value={subject}
                  onChange={(ev) => choose(setSubject, ev.target.value)}
                >
                  <option value="">Tất cả môn</option>
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Label>
              <Label title="Người học">
                <select
                  className={field}
                  aria-label="Người học"
                  value={learner}
                  onChange={(ev) => choose(setLearner, ev.target.value)}
                >
                  <option value="">Tất cả người học</option>
                  {data.learners.map((l) => (
                    <option key={l.key} value={l.key}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </Label>
              <Label title="Trạng thái">
                <select
                  className={field}
                  aria-label="Trạng thái"
                  value={status}
                  onChange={(ev) => choose(setStatus, ev.target.value)}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="assigned">Chưa nộp</option>
                  <option value="submitted">Chờ chấm</option>
                  <option value="redo">Cần làm lại</option>
                  <option value="done">Hoàn thành</option>
                  <option value="overdue">Quá hạn</option>
                  <option value="late">Đã nộp trễ</option>
                </select>
              </Label>
            </div>
            {focus && (
              <p className="hw-muted mt-3">
                Đang xem bài tập được mở từ thông báo.{' '}
                <button className="underline" onClick={() => setParams({})}>
                  Xem tất cả
                </button>
              </p>
            )}
            <p className="hw-muted mt-3" role="status">
              {data.total} bài tập phù hợp · Trang {data.page}/{data.pages}
            </p>
          </Pane>
          {data.entries.length ? (
            data.entries.map((e) => (
              <article key={e.bookingId} className="hw-manager-card">
                <header className="hw-manager-meta">
                  <div>
                    <strong>{e.subjectName}</strong>
                    <span>
                      {role === 'tutor' ? e.learnerLabel : e.tutorName + ' · ' + e.learnerLabel} ·
                      Buổi {vnDate(e.date)} {e.time}
                    </span>
                  </div>
                  <Link className="hw-link" to={'/' + role + '/journal?booking=' + e.bookingId}>
                    Xem nhật ký
                  </Link>
                </header>
                <HomeworkPanel entry={e} role={role} reload={remote.reload} />
                <Link className="hw-link" to={'/' + role + '/progress?booking=' + e.bookingId}>
                  Tiến độ & kết quả của buổi học →
                </Link>
              </article>
            ))
          ) : (
            <Place>
              {role === 'tutor'
                ? 'Chưa có bài tập phù hợp. Hãy giao bài trong nhật ký của buổi học đã hoàn thành.'
                : 'Không có bài tập phù hợp với bộ lọc.'}
            </Place>
          )}
          {data.pages > 1 && (
            <nav className="hw-actions" aria-label="Phân trang bài tập">
              <button
                className={outline}
                disabled={data.page <= 1}
                onClick={() => setPage(data.page - 1)}
              >
                Trang trước
              </button>
              <span>
                Trang {data.page}/{data.pages}
              </span>
              <button
                className={outline}
                disabled={data.page >= data.pages}
                onClick={() => setPage(data.page + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
