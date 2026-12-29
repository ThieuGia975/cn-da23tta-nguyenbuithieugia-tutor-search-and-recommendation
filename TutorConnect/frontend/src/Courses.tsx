import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, json, type Catalog, type Taxon, type User } from './api';
import {
  button,
  field,
  Label,
  Load,
  Notice,
  outline,
  Pane,
  Place,
  useAction,
  useRemote,
} from './kit';
import { money } from './components';
import './ui-courses.css';
import { receiptReasons, type Receipt } from './TutorReceipt';

type Status = 'draft' | 'pending' | 'published' | 'archived' | 'rejected';
type Course = {
  id: number;
  title: string;
  description: string;
  subjectId: number;
  subjectName: string;
  tutorId: number;
  tutorName: string;
  price: number;
  status: Status;
  lessonsCount: number;
};
type Enrollment = { amount: number; enrolledAt: string };
type Lesson = {
  id: number;
  title: string;
  body: string | null;
  resourceUrl: string | null;
  preview: boolean;
  locked?: boolean;
  completed?: boolean;
};
type Order = {
  reference: string;
  amount: number;
  method: 'transfer-demo' | 'demo' | 'tutor-transfer-demo';
  receipt?: Omit<Receipt, 'canReview'>;
  state: 'pending' | 'paid' | 'expired' | 'cancelled';
  expiresAt: string;
  accountCode?: string;
  transferMemo?: string;
};
type Detail = Course & {
  lessons: Lesson[];
  enrollment: Enrollment | null;
  order: Order | null;
  canEnroll: boolean;
  canPayCourses: boolean;
};
type StaffCourse = Course & { reviewNote: string | null; revision: number; lessons?: Lesson[] };
type LessonDraft = { title: string; body: string; resourceUrl: string; preview: boolean };
type Draft = {
  title: string;
  description: string;
  subjectId: string;
  price: string;
  lessons: LessonDraft[];
};
const label: Record<Status, string> = {
  draft: 'Bản nháp',
  pending: 'Chờ duyệt',
  published: 'Đang mở',
  archived: 'Đã lưu trữ',
  rejected: 'Cần chỉnh sửa',
};
const emptyLesson = (): LessonDraft => ({ title: '', body: '', resourceUrl: '', preview: false });
const emptyDraft = (subjectId = ''): Draft => ({
  title: '',
  description: '',
  subjectId,
  price: '0',
  lessons: [emptyLesson()],
});
const formatPrice = (n: number) => (n > 0 ? money(n) : 'Miễn phí');
const safeLink = (s: string | null) => {
  if (!s) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined;
  } catch {
    return undefined;
  }
};
function Heading({
  kicker,
  title,
  children,
}: {
  kicker: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="tc-course-head">
      <span>{kicker}</span>
      <h1>{title}</h1>
      {children && <div>{children}</div>}
    </header>
  );
}
function Tile({ c, children }: { c: Course; children?: ReactNode }) {
  return (
    <article className="tc-course-tile">
      <span className="tc-course-tag">{c.subjectName}</span>
      <h2>
        <Link to={'/courses/' + c.id}>{c.title}</Link>
      </h2>
      <p>{c.description}</p>
      <dl>
        <div>
          <dt>Gia sư</dt>
          <dd>
            <Link to={'/tutors/' + c.tutorId}>{c.tutorName}</Link>
          </dd>
        </div>
        <div>
          <dt>Giáo trình</dt>
          <dd>{c.lessonsCount} bài</dd>
        </div>
      </dl>
      <footer>
        <strong>{formatPrice(c.price)}</strong>
        <Link className={outline} to={'/courses/' + c.id}>
          Xem khóa học
        </Link>
      </footer>
      {children}
    </article>
  );
}
function CatalogList() {
  const catalog = useRemote<Catalog>('/meta'),
    [keyword, setKeyword] = useState(''),
    [subject, setSubject] = useState(''),
    [query, setQuery] = useState('');
  const list = useRemote<Course[]>('/courses' + (query ? '?' + query : ''));
  function search(e: FormEvent) {
    e.preventDefault();
    const q = new URLSearchParams();
    if (keyword.trim()) q.set('q', keyword.trim());
    if (subject) q.set('subjectId', subject);
    setQuery(q.toString());
  }
  return (
    <main id="main" className="site-container tc-course-stack">
      <Heading kicker="Chương trình theo môn" title="Khóa học gia sư">
        <p>
          Khám phá giáo trình theo từng bài. Xem trước, kiểm tra học phí và đăng ký khóa phù hợp với
          bạn.
        </p>
      </Heading>
      <form className="tc-course-filters" onSubmit={search}>
        <Label title="Tìm khóa học">
          <input
            type="search"
            className={field}
            maxLength={100}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </Label>
        <Label title="Môn học">
          <select className={field} value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">Tất cả môn</option>
            {(catalog.data?.subjects || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Label>
        <button className={button}>Lọc khóa học</button>
      </form>
      {!list.data ? (
        <Load error={list.error} reload={list.reload} />
      ) : list.data.length ? (
        <div className="tc-course-grid">
          {list.data.map((c) => (
            <Tile key={c.id} c={c} />
          ))}
        </div>
      ) : (
        <Place>Chưa có khóa học phù hợp trong danh mục.</Place>
      )}
    </main>
  );
}
function LessonProgressToggle({
  lesson,
  courseId,
  reload,
}: {
  lesson: Lesson;
  courseId: number;
  reload?: () => void;
}) {
  const [checked, setChecked] = useState(!!lesson.completed);
  const action = useAction(reload);
  useEffect(() => setChecked(!!lesson.completed), [lesson.completed]);
  return (
    <>
      <label className="mt-3 flex items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          disabled={action.busy}
          onChange={async (e) => {
            const next = e.target.checked,
              old = checked;
            setChecked(next);
            const saved = await action.run(
              () =>
                api(
                  '/learning-progress/courses/' + courseId + '/lessons/' + lesson.id,
                  json('PUT', { completed: next }),
                ),
              next ? 'Đã đánh dấu hoàn thành.' : 'Đã bỏ đánh dấu.',
            );
            if (!saved) setChecked(old);
          }}
        />
        Đã hoàn thành bài học
      </label>
      {action.result && <Notice {...action.result} />}
    </>
  );
}
function LessonCards({
  lessons,
  courseId,
  reload,
}: {
  lessons: Lesson[];
  courseId?: number;
  reload?: () => void;
}) {
  return (
    <ol className="tc-course-lessonlist">
      {lessons.map((l, i) => (
        <li key={l.id}>
          <details>
            <summary>
              <span className="tc-course-lesson-num">{i + 1}</span>
              <strong>{l.title}</strong>
              <small>
                {l.completed
                  ? 'Đã hoàn thành'
                  : l.locked
                    ? 'Cần đăng ký'
                    : l.preview
                      ? 'Xem trước'
                      : 'Bài học'}
              </small>
            </summary>
            <div>
              {l.locked ? (
                <p>Đăng ký khóa học để mở nội dung bài này.</p>
              ) : (
                <>
                  {l.body && <p className="tc-course-lesson-copy">{l.body}</p>}
                  {safeLink(l.resourceUrl) && (
                    <a
                      className={outline}
                      href={safeLink(l.resourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mở tài liệu (trang ngoài)
                    </a>
                  )}
                  {courseId && l.completed !== undefined && (
                    <LessonProgressToggle lesson={l} courseId={courseId} reload={reload} />
                  )}
                </>
              )}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}
function Checkout({ c, reload }: { c: Detail; reload: () => void }) {
  const action = useAction(reload);
  const [method, setMethod] = useState<Order['method']>('transfer-demo'),
    [amount, setAmount] = useState(''),
    [accountCode, setAccountCode] = useState(''),
    [copied, setCopied] = useState('');
  const p = '/courses/' + c.id;
  const pending = c.order?.state === 'pending' ? c.order : null;
  const start = async () => {
    setAmount('');
    setAccountCode('');
    setCopied('');
    await action.run(
      () => api(p + '/checkout', json('POST', { method })),
      'Đã lập giao dịch mô phỏng.',
    );
  };
  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!pending) return;
    const manual = pending.method === 'tutor-transfer-demo';
    await action.run(
      () =>
        api(
          p + '/checkout/' + (manual ? 'report-transfer' : 'confirm-demo'),
          json(
            'POST',
            pending.accountCode
              ? {
                  reference: pending.reference,
                  amount: Number(amount),
                  accountCode: accountCode.trim(),
                }
              : { reference: pending.reference },
          ),
        ),
      manual ? 'Đã gửi báo chuyển khoản thử cho gia sư.' : 'Đã đăng ký khóa học.',
    );
  };
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      setCopied('Đã sao chép.');
    } catch {
      setCopied('Bạn có thể bôi đen và sao chép mã thủ công.');
    }
  }
  if (c.enrollment)
    return (
      <Notice
        message={
          c.enrollment.amount > 0
            ? 'Đã đăng ký · học phí mô phỏng ' + money(c.enrollment.amount)
            : 'Đã đăng ký khóa học miễn phí.'
        }
      />
    );
  return (
    <div className="tc-course-stack">
      {action.result && <Notice {...action.result} />}
      {!c.canEnroll ? (
        <Place>Khóa học không nhận đăng ký mới.</Place>
      ) : c.price === 0 ? (
        <button
          className={button}
          disabled={action.busy}
          onClick={() =>
            void action.run(
              () => api(p + '/enroll', json('POST', {})),
              'Đã đăng ký khóa học miễn phí.',
            )
          }
        >
          Đăng ký miễn phí
        </button>
      ) : !c.canPayCourses ? (
        <Place>
          Thanh toán khóa học đang tắt. Chức năng này chỉ chạy khi cấu hình thanh toán mô phỏng được
          bật.
        </Place>
      ) : pending?.receipt?.reportedAt ? (
        <div className="tc-course-invoice">
          <h3>Chờ gia sư xác nhận</h3>
          <p>
            Phiếu <code>{pending.reference}</code> · {money(pending.amount)}. Giáo trình chưa mở cho
            đến khi gia sư xác nhận.
          </p>
          <button className={outline} type="button" onClick={reload}>
            Cập nhật trạng thái
          </button>
        </div>
      ) : pending ? (
        <form className="tc-course-invoice" onSubmit={confirm}>
          <h3>Giao dịch mô phỏng</h3>
          <p>Không gửi tiền thật. Đây không phải tài khoản ngân hàng.</p>
          <dl>
            <div>
              <dt>Mã giao dịch</dt>
              <dd>
                <code>{pending.reference}</code>
              </dd>
            </div>
            <div>
              <dt>Số tiền chính xác</dt>
              <dd>
                <strong>{money(pending.amount)}</strong>
              </dd>
            </div>
            {pending.accountCode && (
              <div>
                <dt>Mã tài khoản thử</dt>
                <dd>
                  <code>{pending.accountCode}</code>
                </dd>
              </div>
            )}
            {pending.transferMemo && (
              <div>
                <dt>Nội dung chuyển thử</dt>
                <dd>
                  <code>{pending.transferMemo}</code>
                </dd>
              </div>
            )}
            <div>
              <dt>Hết hạn lúc</dt>
              <dd>{new Date(pending.expiresAt).toLocaleString('vi-VN')}</dd>
            </div>
          </dl>
          {!!pending.accountCode && (
            <>
              <div className="tc-course-actions">
                <button
                  className={outline}
                  type="button"
                  onClick={() => void copy(pending.accountCode!)}
                >
                  Sao chép mã tài khoản
                </button>
                <button
                  className={outline}
                  type="button"
                  onClick={() => void copy(pending.reference)}
                >
                  Sao chép nội dung
                </button>
              </div>
              {copied && <p role="status">{copied}</p>}
              <Label title="Nhập mã tài khoản chuyển thử">
                <input
                  className={field}
                  required
                  maxLength={40}
                  value={accountCode}
                  onChange={(e) => setAccountCode(e.target.value)}
                />
              </Label>
              <Label title="Nhập số tiền chuyển thử (VND)">
                <input
                  type="number"
                  className={field}
                  required
                  min={1}
                  max={500000000}
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Label>
            </>
          )}
          <div className="tc-course-actions">
            <button className={button} disabled={action.busy}>
              {pending.method === 'tutor-transfer-demo'
                ? 'Báo đã chuyển (thử nghiệm)'
                : 'Xác nhận thanh toán thử'}
            </button>
            <button
              className={outline}
              type="button"
              disabled={action.busy}
              onClick={() =>
                void action.run(
                  () => api(p + '/checkout/cancel', json('POST', { reference: pending.reference })),
                  'Đã hủy giao dịch thử.',
                )
              }
            >
              Hủy giao dịch
            </button>
          </div>
        </form>
      ) : (
        <>
          {c.order?.receipt?.reason && (
            <p role="status">
              Gia sư báo chưa nhận: {receiptReasons[c.order.receipt.reason]}. Bạn có thể tạo phiếu
              mới.
            </p>
          )}
          {c.order?.state === 'expired' && (
            <p>Giao dịch cũ đã hết hạn. Tạo giao dịch mới để tiếp tục.</p>
          )}
          <Label title="Phương thức thanh toán">
            <select
              className={field}
              value={method}
              onChange={(e) => setMethod(e.target.value as Order['method'])}
            >
              <option value="transfer-demo">Chuyển khoản theo mã (mô phỏng)</option>
              <option value="demo">Thanh toán trực tuyến (mô phỏng)</option>
              <option value="tutor-transfer-demo">Chuyển khoản chờ gia sư xác nhận</option>
            </select>
          </Label>
          <button className={button} disabled={action.busy} onClick={() => void start()}>
            Tạo giao dịch thử
          </button>
        </>
      )}
    </div>
  );
}
function CourseDetail({ id, user }: { id: string; user?: User | null }) {
  const loc = useRemote<Detail>('/courses/' + id),
    c = loc.data;
  return (
    <main id="main" className="site-container tc-course-stack">
      <p>
        <Link className="underline" to="/courses">
          Danh mục khóa học
        </Link>
      </p>
      {!c ? (
        <Load error={loc.error} reload={loc.reload} />
      ) : (
        <>
          <Heading kicker={c.subjectName} title={c.title}>
            <p>{c.description}</p>
            <p>
              Gia sư:{' '}
              <Link className="underline" to={'/tutors/' + c.tutorId}>
                {c.tutorName}
              </Link>{' '}
              · {c.lessonsCount} bài · {label[c.status]}
            </p>
          </Heading>
          <div className="tc-course-detailgrid">
            <Pane title="Giáo trình">
              {c.enrollment && (
                <div className="mb-4">
                  <p className="mb-2 font-semibold">
                    Đã hoàn thành {c.lessons.filter((l) => l.completed).length}/{c.lessons.length}{' '}
                    bài (tự theo dõi)
                  </p>
                  <progress
                    aria-label="Tiến độ khóa học"
                    className="w-full"
                    max={Math.max(1, c.lessons.length)}
                    value={c.lessons.filter((l) => l.completed).length}
                  />
                  <Link className="underline" to="/student/progress">
                    Xem tiến độ học tập
                  </Link>
                </div>
              )}
              {c.lessons.length ? (
                <LessonCards
                  lessons={c.lessons}
                  courseId={c.enrollment ? c.id : undefined}
                  reload={loc.reload}
                />
              ) : (
                <Place>Chưa có bài học.</Place>
              )}
            </Pane>
            <Pane title="Đăng ký khóa học">
              <p className="tc-course-price">{formatPrice(c.price)}</p>
              {user?.role === 'student' ? (
                <Checkout key={id} c={c} reload={loc.reload} />
              ) : user ? (
                <p>Đăng ký bằng tài khoản học sinh hoặc phụ huynh.</p>
              ) : (
                <Link className={button} to="/login/student" state={{ returnTo: '/courses/' + id }}>
                  Đăng nhập để đăng ký
                </Link>
              )}
            </Pane>
          </div>
        </>
      )}
    </main>
  );
}
export function CourseCatalog({ user }: { user?: User | null } = {}) {
  const { id } = useParams();
  return id ? <CourseDetail key={id} id={id} user={user} /> : <CatalogList />;
}
type Owned = { items: StaffCourse[]; subjects: Taxon[] };
function TutorEditor({
  course,
  subjects,
  onDone,
  onClose,
}: {
  course?: StaffCourse;
  subjects: Taxon[];
  onDone: () => void;
  onClose: () => void;
}) {
  const initial = (): Draft =>
    course
      ? {
          title: course.title,
          description: course.description,
          subjectId: String(course.subjectId),
          price: String(course.price),
          lessons: (course.lessons || []).map((l) => ({
            title: l.title,
            body: l.body || '',
            resourceUrl: l.resourceUrl || '',
            preview: !!l.preview,
          })),
        }
      : emptyDraft(String(subjects[0]?.id || ''));
  const [form, setForm] = useState<Draft>(initial),
    action = useAction(onDone);
  function patchLesson(i: number, changes: Partial<LessonDraft>) {
    setForm((f) => ({
      ...f,
      lessons: f.lessons.map((l, j) => (i === j ? { ...l, ...changes } : l)),
    }));
  }
  function move(i: number, change: number) {
    setForm((f) => {
      const a = [...f.lessons];
      const [l] = a.splice(i, 1);
      a.splice(i + change, 0, l);
      return { ...f, lessons: a };
    });
  }
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(() =>
      api(
        '/tutor/courses' + (course ? '/' + course.id : ''),
        json(course ? 'PUT' : 'POST', {
          ...form,
          subjectId: Number(form.subjectId),
          price: Number(form.price),
          ...(course ? { revision: course.revision } : {}),
        }),
      ),
    );
  };
  return (
    <Pane title={course ? 'Sửa khóa học' : 'Tạo khóa học'}>
      <form className="tc-course-stack" onSubmit={save}>
        {action.result && <Notice {...action.result} />}
        <Label title="Tên khóa học">
          <input
            className={field}
            required
            minLength={3}
            maxLength={140}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Label>
        <div className="tc-course-fields">
          <Label title="Môn học">
            <select
              className={field}
              required
              value={form.subjectId}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Label>
          <Label title="Học phí cả khóa (VND)">
            <input
              type="number"
              className={field}
              min={0}
              max={500000000}
              step={1}
              required
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </Label>
        </div>
        <Label title="Mô tả khóa học">
          <textarea
            className={field}
            required
            minLength={8}
            maxLength={2000}
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Label>
        {form.lessons.map((l, i) => (
          <fieldset className="tc-course-editlesson" key={i}>
            <legend>Bài {i + 1}</legend>
            <div className="tc-course-actions">
              <button
                type="button"
                className={outline}
                disabled={!i}
                onClick={() => move(i, -1)}
                aria-label={'Chuyển bài ' + (i + 1) + ' lên'}
              >
                Lên
              </button>
              <button
                type="button"
                className={outline}
                disabled={i === form.lessons.length - 1}
                onClick={() => move(i, 1)}
                aria-label={'Chuyển bài ' + (i + 1) + ' xuống'}
              >
                Xuống
              </button>
              <button
                type="button"
                className={outline}
                onClick={() =>
                  setForm({ ...form, lessons: form.lessons.filter((_, j) => i !== j) })
                }
              >
                Bỏ bài {i + 1}
              </button>
            </div>
            <Label title={'Tiêu đề bài ' + (i + 1)}>
              <input
                required
                className={field}
                minLength={2}
                maxLength={140}
                value={l.title}
                onChange={(e) => patchLesson(i, { title: e.target.value })}
              />
            </Label>
            <Label title={'Nội dung bài ' + (i + 1)}>
              <textarea
                className={field}
                maxLength={2000}
                rows={3}
                value={l.body}
                onChange={(e) => patchLesson(i, { body: e.target.value })}
              />
            </Label>
            <Label title={'Liên kết tài liệu bài ' + (i + 1)}>
              <input
                className={field}
                type="url"
                placeholder="https://..."
                maxLength={1000}
                value={l.resourceUrl}
                onChange={(e) => patchLesson(i, { resourceUrl: e.target.value })}
              />
            </Label>
            <label>
              <input
                type="checkbox"
                checked={l.preview}
                onChange={(e) => patchLesson(i, { preview: e.target.checked })}
              />{' '}
              Cho xem miễn phí trước khi đăng ký
            </label>
          </fieldset>
        ))}
        <div className="tc-course-actions">
          <button
            className={outline}
            type="button"
            disabled={form.lessons.length >= 10}
            onClick={() => setForm({ ...form, lessons: [...form.lessons, emptyLesson()] })}
          >
            Thêm bài học
          </button>
          <button className={button} disabled={action.busy || !subjects.length}>
            Lưu bản nháp
          </button>
          <button className={outline} type="button" onClick={onClose}>
            Đóng biểu mẫu
          </button>
        </div>
      </form>
    </Pane>
  );
}
function TutorEditLoader({
  id,
  subjects,
  onDone,
  onClose,
}: {
  id: number;
  subjects: Taxon[];
  onDone: () => void;
  onClose: () => void;
}) {
  const item = useRemote<StaffCourse>('/tutor/courses/' + id);
  return item.data ? (
    <TutorEditor course={item.data} subjects={subjects} onDone={onDone} onClose={onClose} />
  ) : (
    <Load error={item.error} reload={item.reload} />
  );
}
export function TutorCourses() {
  const owned = useRemote<Owned>('/tutor/courses');
  const [editor, setEditor] = useState<number | null>(null),
    action = useAction(owned.reload);
  const done = () => {
    setEditor(null);
    owned.reload();
  };
  function setStatus(c: StaffCourse, s: 'submit' | 'withdraw' | 'archive') {
    if (s === 'archive' && !window.confirm('Đóng đăng ký mới? Người đã đăng ký vẫn truy cập được.'))
      return;
    void action.run(() =>
      api('/tutor/courses/' + c.id + '/status', json('POST', { action: s, revision: c.revision })),
    );
  }
  return (
    <section className="tc-course-stack">
      <Heading kicker="Không gian gia sư" title="Quản lý khóa học">
        <p>Tạo giáo trình riêng, đặt học phí cho cả khóa và gửi quản trị viên xét duyệt.</p>
      </Heading>
      {!owned.data ? (
        <Load error={owned.error} reload={owned.reload} />
      ) : (
        <>
          <div>
            <button
              className={button}
              disabled={!owned.data.subjects.length}
              onClick={() => setEditor(0)}
            >
              Tạo khóa học
            </button>
            {!owned.data.subjects.length && <p>Thêm môn học vào hồ sơ để tạo khóa học.</p>}
          </div>
          {editor === 0 ? (
            <TutorEditor
              subjects={owned.data.subjects}
              onDone={done}
              onClose={() => setEditor(null)}
            />
          ) : editor ? (
            <TutorEditLoader
              key={editor}
              id={editor}
              subjects={owned.data.subjects}
              onDone={done}
              onClose={() => setEditor(null)}
            />
          ) : null}
          {action.result && <Notice {...action.result} />}
          {owned.data.items.length ? (
            <div className="tc-course-grid">
              {owned.data.items.map((c) => (
                <Pane key={c.id} title={c.title}>
                  <p>
                    {c.subjectName} · {c.lessonsCount} bài · {formatPrice(c.price)}
                  </p>
                  <p className="tc-course-tag">{label[c.status]}</p>
                  {c.reviewNote && <p>Ghi chú duyệt: {c.reviewNote}</p>}
                  <div className="tc-course-actions">
                    {['draft', 'rejected'].includes(c.status) && (
                      <>
                        <button className={outline} onClick={() => setEditor(c.id)}>
                          Sửa
                        </button>
                        <button
                          className={button}
                          disabled={action.busy}
                          onClick={() => setStatus(c, 'submit')}
                        >
                          Gửi duyệt
                        </button>
                      </>
                    )}
                    {c.status === 'pending' && (
                      <button
                        className={outline}
                        disabled={action.busy}
                        onClick={() => setStatus(c, 'withdraw')}
                      >
                        Rút lại
                      </button>
                    )}
                    {c.status === 'published' && (
                      <button
                        className={outline}
                        disabled={action.busy}
                        onClick={() => setStatus(c, 'archive')}
                      >
                        Lưu trữ
                      </button>
                    )}
                    <Link className={outline} to={'/courses/' + c.id}>
                      Xem nội dung
                    </Link>
                  </div>
                </Pane>
              ))}
            </div>
          ) : (
            <Place>Bạn chưa tạo khóa học nào.</Place>
          )}
        </>
      )}
    </section>
  );
}
export function StudentCourses() {
  const list = useRemote<(Course & { enrollment: Enrollment })[]>('/courses/enrollments/mine');
  return (
    <section className="tc-course-stack">
      <Heading kicker="Không gian học sinh" title="Khóa học của tôi">
        <p>Xem lại giáo trình bạn đã đăng ký, kể cả khi khóa học đã đóng đăng ký mới.</p>
      </Heading>
      <div>
        <Link to="/courses" className={button}>
          Tìm khóa học
        </Link>
      </div>
      {!list.data ? (
        <Load error={list.error} reload={list.reload} />
      ) : list.data.length ? (
        <div className="tc-course-grid">
          {list.data.map((c) => (
            <Tile key={c.id} c={{ ...c, price: c.enrollment.amount }}>
              <p>Đã đăng ký · {label[c.status]}</p>
            </Tile>
          ))}
        </div>
      ) : (
        <Place>Chưa có khóa học đã đăng ký.</Place>
      )}
    </section>
  );
}
function Review({ id, reload, onClose }: { id: number; reload: () => void; onClose: () => void }) {
  const detail = useRemote<StaffCourse>('/admin/courses/' + id);
  const [note, setNote] = useState(''),
    [decision, setDecision] = useState<'publish' | 'reject'>('publish'),
    action = useAction(() => {
      reload();
      detail.reload();
    });
  const c = detail.data;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (c)
      void action.run(() =>
        api(
          '/admin/courses/' + id + '/review',
          json('POST', { decision, note, revision: c.revision }),
        ),
      );
  };
  return (
    <Pane
      title={c?.title || 'Chi tiết thẩm định'}
      aside={
        <button className={outline} onClick={onClose}>
          Đóng chi tiết
        </button>
      }
    >
      {!c ? (
        <Load error={detail.error} reload={detail.reload} />
      ) : (
        <div className="tc-course-stack">
          <p>{c.description}</p>
          <p>
            {c.tutorName} · {c.subjectName} · {formatPrice(c.price)} · {label[c.status]}
          </p>
          {c.lessons?.length ? (
            <LessonCards lessons={c.lessons} />
          ) : (
            <Place>Chưa có bài học.</Place>
          )}
          {action.result && <Notice {...action.result} />}
          {c.reviewNote && <p>Ghi chú duyệt: {c.reviewNote}</p>}
          {c.status === 'pending' && (
            <form className="tc-course-stack" onSubmit={submit}>
              <Label title="Quyết định">
                <select
                  className={field}
                  value={decision}
                  onChange={(e) => setDecision(e.target.value as typeof decision)}
                >
                  <option value="publish">Duyệt và công khai</option>
                  <option value="reject">Từ chối</option>
                </select>
              </Label>
              <Label title="Ghi chú thẩm định">
                <textarea
                  className={field}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  required={decision === 'reject'}
                  minLength={decision === 'reject' ? 5 : 0}
                  maxLength={500}
                />
              </Label>
              <div>
                <button className={button} disabled={action.busy}>
                  Lưu quyết định
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </Pane>
  );
}
export function AdminCourses() {
  const queue = useRemote<StaffCourse[]>('/admin/courses'),
    [id, setId] = useState<number | null>(null);
  return (
    <section className="tc-course-stack">
      <Heading kicker="Quản trị nội dung" title="Duyệt khóa học">
        <p>
          Kiểm tra giáo trình và tài liệu trước khi công khai. Khóa đã đăng ký vẫn học được khi gia
          sư lưu trữ.
        </p>
      </Heading>
      {id ? <Review key={id} id={id} reload={queue.reload} onClose={() => setId(null)} /> : null}
      {!queue.data ? (
        <Load error={queue.error} reload={queue.reload} />
      ) : queue.data.length ? (
        <div className="tc-course-grid">
          {queue.data.map((c) => (
            <Pane key={c.id} title={c.title}>
              <p>
                {c.tutorName} · {c.subjectName} · {c.lessonsCount} bài
              </p>
              <p>{label[c.status]}</p>
              <div className="tc-course-actions">
                <button className={outline} onClick={() => setId(c.id)}>
                  Xem và thẩm định
                </button>
              </div>
            </Pane>
          ))}
        </div>
      ) : (
        <Place>Chưa có khóa học gửi duyệt.</Place>
      )}
    </section>
  );
}
