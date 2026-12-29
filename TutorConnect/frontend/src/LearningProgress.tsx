import { useState, useEffect, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, json, type User, type Catalog } from './api';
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
  useAction,
  useRemote,
  vnDate,
} from './kit';
import './ui-learning-progress.css';
import './ui-homework.css';

type Metrics = {
  planned: number;
  completed: number;
  logs: number;
  homework: number;
  homeworkDone: number;
  homeworkScored: number;
  homeworkAverage: number | null;
  scored: number;
  average: number | null;
  assessed: number;
};
type Learner = { key: string; label: string };
type Taxon = { id: number; name: string };
type Session = {
  id: number;
  date: string;
  time: string;
  status: 'accepted' | 'completed';
  subjectName: string;
  tutorName: string;
  homeworkTitle: string | null;
  homeworkStatus: string | null;
  homeworkDue: string | null;
  homeworkScore: number | null;
  homeworkAttempt: number;
  homeworkFeedback: string | null;
  homeworkLate: boolean;
  hasResult: boolean;
  assessmentTitle: string | null;
  score: number | null;
  comprehension: number | null;
  participation: number | null;
  punctuality: 'on_time' | 'late' | null;
  feedback: string | null;
  updatedAt: string | null;
};
type Goal = {
  id: number;
  title: string;
  unit: string;
  target: number;
  current: number;
  deadline: string | null;
  subjectId: number | null;
  subjectName: string | null;
};
type Course = { id: number; title: string; subjectName: string; total: number; completed: number };
type Report = {
  learners: Learner[];
  selected: Learner | null;
  subjects: Taxon[];
  range: { start: string; end: string; days: number };
  metrics: Metrics;
  days: (Metrics & { date: string })[];
  sessions: Session[];
  sessionCount: number;
  goals: Goal[];
  courses: Course[];
};

const pct = (part: number, total: number) => (total ? Math.round((100 * part) / total) : 0);
const format = (v: number | null) =>
  v === null ? 'Chưa có điểm' : v.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '/10';
const skill = (v: number | null) =>
  v === null
    ? 'Chưa đánh giá'
    : ['', 'Cần hỗ trợ nhiều', 'Cần hỗ trợ', 'Đạt yêu cầu', 'Tốt', 'Rất tốt'][v];
const hw: Record<string, string> = {
  none: 'Không có bài tập',
  assigned: 'Cần nộp',
  submitted: 'Đã nộp, chờ chấm',
  done: 'Đã xác nhận hoàn thành',
  redo: 'Cần làm lại',
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const today = () => iso(Date.now() + 7 * 3600000);
function dateAt(day: string) {
  return Date.parse(day + 'T00:00:00Z');
}

function ProgressBar({ part, total, label }: { part: number; total: number; label: string }) {
  return (
    <div className="lp-bar-wrap">
      <progress aria-label={label} max={Math.max(1, total)} value={part} />
      <span>
        {part}/{total} · {pct(part, total)}%
      </span>
    </div>
  );
}
function MetricsView({ m }: { m: Metrics }) {
  return (
    <div className="lp-metrics">
      <article className="lp-stat">
        <span>Buổi đã học</span>
        <strong>
          {m.completed}
          <small> / {m.planned}</small>
        </strong>
        <ProgressBar part={m.completed} total={m.planned} label="Buổi đã hoàn thành" />
        <small>Trên số buổi đã xác nhận hoặc hoàn thành trong kỳ.</small>
      </article>
      <article className="lp-stat">
        <span>Bài tập hoàn thành</span>
        <strong>
          {m.homeworkDone}
          <small> / {m.homework}</small>
        </strong>
        <ProgressBar part={m.homeworkDone} total={m.homework} label="Bài tập hoàn thành" />
        <small>Chỉ tính bài tập đã được gia sư xác nhận.</small>
        <small>
          Điểm bài tập: {format(m.homeworkAverage)} ({m.homeworkScored} bài đã chấm và hoàn thành).
        </small>
      </article>
      <article className="lp-stat">
        <span>Điểm trung bình</span>
        <strong>
          {m.average === null
            ? '—'
            : m.average.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}
          <small>{m.average !== null ? ' /10' : ''}</small>
        </strong>
        <small>{m.scored} buổi có điểm. Không quy đổi chưa có điểm thành 0.</small>
      </article>
      <article className="lp-stat">
        <span>Nhận xét đã ghi</span>
        <strong>
          {m.logs}
          <small> nhật ký</small>
        </strong>
        <small>{m.assessed} buổi có đánh giá của gia sư.</small>
      </article>
    </div>
  );
}
function Chart({ report }: { report: Report }) {
  const [interval, setInterval] = useState<'week' | 'month'>('week');
  const start = dateAt(report.range.start),
    end = dateAt(report.range.end);
  const buckets = new Map<
    string,
    { planned: number; completed: number; scored: number; scoreSum: number; label: string }
  >();
  function bucketKey(date: string) {
    const d = new Date(dateAt(date));
    if (interval === 'month') return date.slice(0, 7) + '-01';
    return iso(+d - ((d.getUTCDay() + 6) % 7) * 86400000);
  }
  for (let day = start; day <= end; day += 86400000) {
    const key = bucketKey(iso(day));
    if (!buckets.has(key))
      buckets.set(key, {
        planned: 0,
        completed: 0,
        scored: 0,
        scoreSum: 0,
        label: interval === 'month' ? key.slice(0, 7).split('-').reverse().join('/') : vnDate(key),
      });
  }
  for (const d of report.days) {
    const b = buckets.get(bucketKey(d.date));
    if (!b) continue;
    b.planned += d.planned;
    b.completed += d.completed;
    b.scored += d.scored;
    b.scoreSum += (d.average ?? 0) * d.scored;
  }
  const data = [...buckets.values()];
  const max = Math.max(1, ...data.map((d) => d.planned));
  return (
    <Pane
      title="Biểu đồ quá trình học"
      aside={
        <div className="lp-switch lp-no-print">
          <button
            type="button"
            aria-pressed={interval === 'week'}
            className={interval === 'week' ? button : outline}
            onClick={() => setInterval('week')}
          >
            Tuần
          </button>
          <button
            type="button"
            aria-pressed={interval === 'month'}
            className={interval === 'month' ? button : outline}
            onClick={() => setInterval('month')}
          >
            Tháng
          </button>
        </div>
      }
    >
      <p className="lp-muted">
        Các cột biểu diễn số buổi đã xác nhận hoặc hoàn thành. Điểm trung bình tính từ các đánh giá
        có điểm /10; không được hiểu là mức độ tiến bộ trên mọi môn.
      </p>
      <div className="lp-legend" aria-hidden="true">
        <span>
          <i className="lp-dot expected" />
          Đã xác nhận / hoàn thành
        </span>
        <span>
          <i className="lp-dot done" />
          Đã hoàn thành
        </span>
      </div>
      <div className="lp-chart-scroll" aria-label="Biểu đồ số buổi học" tabIndex={0}>
        <div className="lp-chart">
          {data.map((d, i) => (
            <div className="lp-column" key={i}>
              <b>
                {d.completed}/{d.planned}
              </b>
              <div className="lp-column-area">
                <div className="lp-expected" style={{ height: (d.planned / max) * 100 + '%' }}>
                  <div className="lp-done" style={{ height: pct(d.completed, d.planned) + '%' }} />
                </div>
              </div>
              <small className="lp-period" title={d.label}>
                <span>{d.label.slice(0, d.label.lastIndexOf('/'))}</span>
                <span className="lp-period-year">
                  {d.label.slice(d.label.lastIndexOf('/') + 1)}
                </span>
              </small>
            </div>
          ))}
        </div>
      </div>
      <section className="lp-chart-table">
        <h3>Dữ liệu theo {interval === 'week' ? 'tuần (thứ Hai)' : 'tháng'}</h3>
        <div className="lp-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Kỳ</th>
                <th scope="col">Đã học / tổng</th>
                <th scope="col">Điểm trung bình</th>
                <th scope="col">Số điểm</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={i}>
                  <th scope="row">{d.label}</th>
                  <td>
                    {d.completed}/{d.planned}
                  </td>
                  <td>{format(d.scored ? d.scoreSum / d.scored : null)}</td>
                  <td>{d.scored}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Pane>
  );
}
function ScoreTrend({ report }: { report: Report }) {
  const days = report.days.filter((d) => d.scored > 0 && d.average !== null);
  return (
    <Pane title="Diễn biến điểm số">
      {!days.length ? (
        <Place>Chưa có điểm đánh giá trong khoảng thời gian đã chọn.</Place>
      ) : (
        <>
          <p className="lp-muted">
            Mỗi cột là điểm trung bình theo ngày học, thang 10. Ngày không có điểm không được vẽ.
          </p>
          <div className="lp-chart-scroll" tabIndex={0}>
            <div
              className="lp-chart"
              role="img"
              aria-label="Biểu đồ điểm theo ngày, dữ liệu chi tiết ở bảng bên dưới"
            >
              {days.map((d) => (
                <div className="lp-column" key={d.date}>
                  <b>{format(d.average)}</b>
                  <div className="lp-column-area">
                    <div className="lp-score" style={{ height: (d.average ?? 0) * 10 + '%' }} />
                  </div>
                  <small className="lp-period" title={vnDate(d.date)}>
                    <span>{vnDate(d.date).slice(0, 5)}</span>
                    <span className="lp-period-year">{vnDate(d.date).slice(-4)}</span>
                  </small>
                </div>
              ))}
            </div>
          </div>
          <div className="lp-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Ngày học</th>
                  <th>Điểm trung bình</th>
                  <th>Số điểm</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{vnDate(d.date)}</th>
                    <td>{format(d.average)}</td>
                    <td>{d.scored}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Pane>
  );
}
function ResultForm({ s, reload, close }: { s: Session; reload: () => void; close: () => void }) {
  const [form, setForm] = useState({
    assessmentTitle: s.assessmentTitle || '',
    score: s.score === null ? '' : String(s.score),
    comprehension: s.comprehension === null ? '' : String(s.comprehension),
    participation: s.participation === null ? '' : String(s.participation),
    punctuality: s.punctuality || '',
    feedback: s.feedback || '',
  });
  const action = useAction();
  const update = (key: keyof typeof form, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  const numeric = (v: string) => (v === '' ? null : Number(v));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (
      await action.run(
        () =>
          api(
            '/learning-progress/results/' + s.id,
            json('PUT', {
              ...form,
              score: numeric(form.score),
              comprehension: numeric(form.comprehension),
              participation: numeric(form.participation),
              punctuality: form.punctuality || null,
            }),
          ),
        'Đã lưu đánh giá.',
      )
    ) {
      reload();
      close();
    }
  };
  return (
    <form className="lp-form lp-no-print" onSubmit={submit}>
      <Label title="Tên bài đánh giá (nếu có điểm)">
        <input
          className={field}
          maxLength={140}
          value={form.assessmentTitle}
          onChange={(e) => update('assessmentTitle', e.target.value)}
          required={form.score !== ''}
          minLength={form.score !== '' ? 2 : undefined}
        />
      </Label>
      <Label title="Điểm /10 (tùy chọn)">
        <input
          className={field}
          type="number"
          min={0}
          max={10}
          step=".01"
          value={form.score}
          onChange={(e) => update('score', e.target.value)}
          placeholder="Không chấm điểm"
        />
      </Label>
      {(['comprehension', 'participation'] as const).map((k) => (
        <Label key={k} title={k === 'comprehension' ? 'Mức độ tiếp thu' : 'Mức độ tham gia'}>
          <select className={field} value={form[k]} onChange={(e) => update(k, e.target.value)}>
            <option value="">Chưa đánh giá</option>
            {[1, 2, 3, 4, 5].map((v) => (
              <option key={v} value={v}>
                {v}/5 · {skill(v)}
              </option>
            ))}
          </select>
        </Label>
      ))}
      <Label title="Chuyên cần buổi đã học">
        <select
          className={field}
          value={form.punctuality}
          onChange={(e) => update('punctuality', e.target.value)}
        >
          <option value="">Chưa ghi nhận</option>
          <option value="on_time">Đúng giờ</option>
          <option value="late">Đi trễ</option>
        </select>
      </Label>
      <Label title="Nhận xét và đề xuất cải thiện">
        <textarea
          className={field}
          rows={3}
          maxLength={1500}
          value={form.feedback}
          onChange={(e) => update('feedback', e.target.value)}
        />
      </Label>
      <div className="lp-actions">
        <button className={button} disabled={action.busy}>
          Lưu kết quả
        </button>
        <button className={outline} type="button" onClick={close}>
          Hủy
        </button>
      </div>
      {action.result && <Notice {...action.result} />}
    </form>
  );
}
function SessionCard({
  s,
  tutor,
  learner,
  reload,
}: {
  s: Session;
  tutor: boolean;
  learner: string;
  reload: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const action = useAction(reload);
  return (
    <article className="lp-entry" id={'lp-result-' + s.id}>
      <header>
        <div>
          <p className="lp-muted">
            {vnDate(s.date)} · {s.time || 'Chưa có giờ'}
          </p>
          <h3>
            {s.subjectName} <small>· {s.tutorName}</small>
          </h3>
        </div>
        <span className={'lp-badge ' + (s.status === 'completed' ? 'lp-completed' : '')}>
          {s.status === 'completed' ? 'Đã học' : 'Đã xác nhận'}
        </span>
      </header>
      {s.homeworkTitle && (
        <p className="lp-info">
          <b>Bài tập:</b> {s.homeworkTitle} · {hw[s.homeworkStatus || 'none']}
          {s.homeworkDue ? ' · Hạn ' + vnDate(s.homeworkDue) : ''}
          {s.homeworkScore != null ? ' · Điểm bài tập ' + format(s.homeworkScore) : ''}
          {s.homeworkAttempt ? ' · Lần nộp ' + s.homeworkAttempt : ''}
          {s.homeworkLate ? ' · Nộp trễ' : ''}
          {' · '}
          <Link
            className="hw-link"
            to={(tutor ? '/tutor' : '/student') + '/homework?booking=' + s.id}
          >
            Xem bài tập
          </Link>
        </p>
      )}
      {s.hasResult ? (
        <>
          <dl className="lp-eval">
            <div>
              <dt>{s.assessmentTitle || 'Điểm đánh giá'}</dt>
              <dd>{format(s.score)}</dd>
            </div>
            <div>
              <dt>Tiếp thu</dt>
              <dd>{skill(s.comprehension)}</dd>
            </div>
            <div>
              <dt>Tham gia</dt>
              <dd>{skill(s.participation)}</dd>
            </div>
            <div>
              <dt>Chuyên cần</dt>
              <dd>
                {s.punctuality === 'on_time'
                  ? 'Đúng giờ'
                  : s.punctuality === 'late'
                    ? 'Đi trễ'
                    : 'Chưa ghi nhận'}
              </dd>
            </div>
          </dl>
          {s.feedback && (
            <p className="lp-info">
              <b>Nhận xét: </b>
              {s.feedback}
            </p>
          )}
        </>
      ) : (
        <p className="lp-muted">
          {s.status === 'completed'
            ? 'Chưa có đánh giá riêng của gia sư.'
            : 'Chờ buổi học hoàn thành.'}
        </p>
      )}
      <div className="lp-actions lp-no-print">
        <Link
          className={outline}
          to={
            (tutor ? '/tutor' : '/student') +
            '/journal?booking=' +
            s.id +
            (tutor ? '' : '&child=' + encodeURIComponent(learner))
          }
        >
          Nhật ký buổi học
        </Link>
        {tutor && s.status === 'completed' && !edit && (
          <>
            <button type="button" className={button} onClick={() => setEdit(true)}>
              {s.hasResult ? 'Sửa đánh giá' : 'Ghi đánh giá'}
            </button>
            {s.hasResult && (
              <button
                type="button"
                className={outline}
                disabled={action.busy}
                onClick={() => {
                  if (window.confirm('Xóa đánh giá của buổi học này?'))
                    void action.run(
                      () => api('/learning-progress/results/' + s.id, { method: 'DELETE' }),
                      'Đã xóa đánh giá.',
                    );
                }}
              >
                Xóa
              </button>
            )}
          </>
        )}
      </div>
      {edit && <ResultForm s={s} reload={reload} close={() => setEdit(false)} />}
      {action.result && <Notice {...action.result} />}
    </article>
  );
}
function GoalForm({
  g,
  subjects,
  learner,
  reload,
  close,
}: {
  g?: Goal;
  subjects: Taxon[];
  learner: string;
  reload: () => void;
  close: () => void;
}) {
  const [form, setForm] = useState({
    title: g?.title || '',
    unit: g?.unit || 'bài',
    target: String(g?.target ?? 10),
    current: String(g?.current ?? 0),
    deadline: g?.deadline || '',
    subjectId: g?.subjectId ? String(g.subjectId) : '',
  });
  const action = useAction();
  const update = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      ...form,
      target: Number(form.target),
      current: Number(form.current),
      deadline: form.deadline || null,
      subjectId: form.subjectId ? Number(form.subjectId) : null,
    };
    if (
      await action.run(
        () =>
          api(
            '/learning-progress/goals' + (g ? '/' + g.id : ''),
            json(g ? 'PUT' : 'POST', g ? body : { ...body, learner }),
          ),
        'Đã lưu mục tiêu.',
      )
    ) {
      reload();
      close();
    }
  };
  return (
    <form className="lp-form lp-no-print" onSubmit={submit}>
      <Label title="Mục tiêu cụ thể">
        <input
          className={field}
          required
          minLength={3}
          maxLength={140}
          value={form.title}
          onChange={(e) => update('title', e.target.value)}
          placeholder="Ví dụ: Hoàn thành 20 bài luyện phương trình"
        />
      </Label>
      <Label title="Môn học">
        <select
          className={field}
          value={form.subjectId}
          onChange={(e) => update('subjectId', e.target.value)}
        >
          <option value="">Mục tiêu chung</option>
          {subjects.map((s) => (
            <option value={s.id} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Label>
      <Label title="Đơn vị đo">
        <input
          className={field}
          required
          maxLength={40}
          value={form.unit}
          onChange={(e) => update('unit', e.target.value)}
          placeholder="bài, chương, phút…"
        />
      </Label>
      <Label title="Chỉ tiêu">
        <input
          className={field}
          type="number"
          required
          min={1}
          max={10000}
          value={form.target}
          onChange={(e) => update('target', e.target.value)}
        />
      </Label>
      <Label title="Đã thực hiện">
        <input
          className={field}
          type="number"
          required
          min={0}
          max={form.target || 10000}
          value={form.current}
          onChange={(e) => update('current', e.target.value)}
        />
      </Label>
      <Label title="Hạn mục tiêu (tùy chọn)">
        <input
          className={field}
          type="date"
          value={form.deadline}
          onChange={(e) => update('deadline', e.target.value)}
        />
      </Label>
      <div className="lp-actions">
        <button className={button} disabled={action.busy}>
          Lưu mục tiêu
        </button>
        <button className={outline} type="button" onClick={close}>
          Hủy
        </button>
      </div>
      {action.result && <Notice {...action.result} />}
    </form>
  );
}
function GoalCard({
  g,
  subjects,
  learner,
  reload,
}: {
  g: Goal;
  subjects: Taxon[];
  learner: string;
  reload: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const action = useAction(reload);
  return (
    <article className="lp-entry">
      <header>
        <div>
          <h3>{g.title}</h3>
          <p className="lp-muted">
            {g.subjectName || 'Mục tiêu chung'}
            {g.deadline ? ' · Hạn ' + vnDate(g.deadline) : ''}
          </p>
        </div>
        <span className={'lp-badge ' + (g.current === g.target ? 'lp-completed' : '')}>
          {g.current === g.target
            ? 'Đã đạt'
            : g.deadline && g.deadline < today()
              ? 'Quá hạn'
              : 'Đang thực hiện'}
        </span>
      </header>
      <p>
        {g.current} / {g.target} {g.unit}
      </p>
      <ProgressBar part={g.current} total={g.target} label={'Tiến độ mục tiêu ' + g.title} />
      {!edit ? (
        <div className="lp-actions lp-no-print">
          <button className={button} type="button" onClick={() => setEdit(true)}>
            Cập nhật tiến độ
          </button>
          <button
            className={outline}
            type="button"
            disabled={action.busy}
            onClick={() => {
              if (window.confirm('Xóa mục tiêu này?'))
                void action.run(
                  () => api('/learning-progress/goals/' + g.id, { method: 'DELETE' }),
                  'Đã xóa mục tiêu.',
                );
            }}
          >
            Xóa
          </button>
        </div>
      ) : (
        <GoalForm
          g={g}
          subjects={subjects}
          learner={learner}
          reload={reload}
          close={() => setEdit(false)}
        />
      )}
      {action.result && <Notice {...action.result} />}
    </article>
  );
}
function Goals({ report, reload }: { report: Report; reload: () => void }) {
  const [add, setAdd] = useState(false);
  const meta = useRemote<Catalog>('/meta');
  const subjects = meta.data?.subjects || report.subjects;
  return (
    <Pane
      title="Mục tiêu cá nhân"
      aside={
        <button type="button" className={button + ' lp-no-print'} onClick={() => setAdd((a) => !a)}>
          {add ? 'Đóng' : 'Thêm mục tiêu'}
        </button>
      }
    >
      <p className="lp-muted">
        Tiến độ do người học hoặc phụ huynh cập nhật; không phải điểm đánh giá tự động. Mục tiêu
        không giới hạn theo khoảng ngày báo cáo.
      </p>
      {add && report.selected && (
        <GoalForm
          subjects={subjects}
          learner={report.selected.key}
          reload={reload}
          close={() => setAdd(false)}
        />
      )}
      {!report.goals.length ? (
        <Place>Chưa có mục tiêu phù hợp.</Place>
      ) : (
        <div className="lp-list">
          {report.goals.map((g) => (
            <GoalCard
              g={g}
              key={g.id}
              subjects={subjects}
              learner={report.selected!.key}
              reload={reload}
            />
          ))}
        </div>
      )}
    </Pane>
  );
}

export function LearningProgress({ user }: { user: User }) {
  const tutor = user.role === 'tutor';
  const [search] = useSearchParams();
  const [focus, setFocus] = useState(search.get('booking') || '');
  const [learner, setLearner] = useState(''),
    [subject, setSubject] = useState('');
  const [from, setFrom] = useState(iso(dateAt(today()) - 89 * 86400000)),
    [to, setTo] = useState(today());
  const [range, setRange] = useState<Record<string, string>>(
    (): Record<string, string> => (focus ? {} : { from, to }),
  );
  const query = new URLSearchParams(range);
  if (focus) query.set('bookingId', focus);
  if (learner) query.set('learner', learner);
  if (subject) query.set('subjectId', subject);
  const remote = useRemote<Report>('/learning-progress?' + query.toString()),
    data = remote.data;
  useEffect(() => {
    if (data) {
      setFrom(data.range.start);
      setTo(data.range.end);
    }
  }, [data?.range.start, data?.range.end]);
  const clearFocus = () => {
    if (focus) {
      setFocus('');
      setLearner(data?.selected?.key || '');
      setRange({ from, to });
    }
  };
  return (
    <div className="lp-workspace">
      <PageHead
        eyebrow="KẾ HOẠCH & KẾT QUẢ"
        title="Tiến độ & kết quả học tập"
        desc={
          tutor
            ? 'Theo dõi các buổi đã dạy và ghi đánh giá cho từng người học.'
            : 'Theo dõi các buổi đã học, nhận xét, mục tiêu và điểm đánh giá của bạn.'
        }
        side={
          <button
            type="button"
            disabled={!data?.selected}
            className={outline + ' lp-no-print'}
            onClick={() => window.print()}
          >
            In báo cáo / lưu PDF
          </button>
        }
      />
      <section className="lp-filters lp-no-print" aria-label="Bộ lọc báo cáo">
        <Label title="Người học">
          <select
            className={field}
            value={learner || data?.selected?.key || ''}
            disabled={!data?.learners.length}
            onChange={(e) => {
              clearFocus();
              setLearner(e.target.value);
              setSubject('');
            }}
          >
            {!data?.learners.length && <option value="">Chưa có hồ sơ</option>}
            {data?.learners.map((l) => (
              <option value={l.key} key={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </Label>
        <Label title="Môn học">
          <select
            className={field}
            value={subject}
            onChange={(e) => {
              clearFocus();
              setSubject(e.target.value);
            }}
          >
            <option value="">Tất cả môn</option>
            {data?.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Label>
        <form
          className="lp-date-form"
          onSubmit={(e) => {
            e.preventDefault();
            clearFocus();
            setRange({ from, to });
          }}
        >
          <Label title="Từ ngày">
            <input
              className={field}
              required
              type="date"
              max={to}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Label>
          <Label title="Đến ngày">
            <input
              className={field}
              required
              type="date"
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Label>
          <button className={button}>Áp dụng</button>
        </form>
      </section>
      {!data ? (
        <>
          <Load error={remote.error} reload={remote.reload} />
          {remote.error && (
            <button
              className={outline}
              onClick={() => {
                setFocus('');
                setLearner('');
                setSubject('');
                setRange({ from: iso(dateAt(today()) - 89 * 86400000), to: today() });
                setFrom(iso(dateAt(today()) - 89 * 86400000));
                setTo(today());
              }}
            >
              Đặt lại bộ lọc
            </button>
          )}
        </>
      ) : !data.selected ? (
        <Place>Chưa có người học đã xác nhận với bạn.</Place>
      ) : (
        <>
          <p className="lp-report-scope">
            <b>{data.selected.label}</b> ·{' '}
            {data.subjects.find((s) => String(s.id) === subject)?.name || 'Tất cả môn'} ·{' '}
            {vnDate(data.range.start)} – {vnDate(data.range.end)}
          </p>
          {focus && data.sessions.some((s) => String(s.id) === focus) && (
            <a className={outline + ' lp-no-print'} href={'#lp-result-' + focus}>
              Đến buổi có cập nhật
            </a>
          )}
          <MetricsView m={data.metrics} />
          <div className="lp-chart-grid">
            <Chart report={data} />
            <ScoreTrend report={data} />
          </div>
          {!tutor && <Goals key={data.selected.key} report={data} reload={remote.reload} />}
          {!tutor && data.selected.key === 'self' && (
            <Pane title="Tiến độ khóa học đã đăng ký">
              <p className="lp-muted">
                Tự đánh dấu hoàn thành từng bài; theo tài khoản chính, không gắn với hồ sơ con và
                không giới hạn theo ngày báo cáo.
              </p>
              {!data.courses.length ? (
                <Place>Chưa có khóa học đã đăng ký.</Place>
              ) : (
                <div className="lp-list">
                  {data.courses.map((c) => (
                    <article className="lp-entry" key={c.id}>
                      <h3>{c.title}</h3>
                      <p className="lp-muted">{c.subjectName}</p>
                      <ProgressBar
                        part={Number(c.completed)}
                        total={Number(c.total)}
                        label={'Tiến độ ' + c.title}
                      />
                      <Link className={outline + ' lp-no-print'} to={'/courses/' + c.id}>
                        Mở khóa học
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </Pane>
          )}
          <Pane title="Hồ sơ kết quả theo buổi">
            <p className="lp-muted">
              Điểm từ gia sư nhập thủ công; hệ thống không tự chấm bài kiểm tra bên ngoài.{' '}
              {data.sessionCount > data.sessions.length
                ? 'Hiển thị 150 buổi mới nhất, hãy thu hẹp khoảng ngày để xem phần còn lại.'
                : 'Các buổi đã xác nhận hoặc hoàn thành trong kỳ.'}
            </p>
            {!data.sessions.length ? (
              <Place>Chưa có buổi học phù hợp.</Place>
            ) : (
              <div className="lp-list">
                {data.sessions.map((s) => (
                  <SessionCard
                    key={s.id}
                    s={s}
                    tutor={tutor}
                    learner={data.selected!.key}
                    reload={remote.reload}
                  />
                ))}
              </div>
            )}
          </Pane>
          <p className="lp-muted">
            Báo cáo này chỉ dành cho người được phép xem. Khi lưu PDF, kiểm tra tên hồ sơ và lưu tệp
            ở nơi an toàn. Kết quả định lượng chỉ phản ánh các buổi có dữ liệu đã ghi.
          </p>
        </>
      )}
    </div>
  );
}
