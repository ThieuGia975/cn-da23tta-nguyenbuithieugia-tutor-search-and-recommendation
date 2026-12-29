import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type Catalog, type Tutor, type TutorPage, type User, type Taxon } from './api';
import { displayTutorPrice, Favorite, Feedback, modeLabel, useLoad } from './components';
import { MediaCard, type Media } from './MediaCard';
import { SubjectIcon, buildSubjectMarks } from './SubjectIcon';
import { UiIcon, type IconName } from './UiIcon';
import { traVinhMathSearch } from './market';
import './ui-home.css';

type HomeReview = {
  id: number;
  tutorId: number;
  tutorName: string;
  subjectName: string;
  rating: number;
  comment: string;
};
type HomeStats = { students: number; reviews: number; reviewItems: HomeReview[] };

const faq = [
  [
    'Tôi có thể tìm gia sư cho từng khối lớp không?',
    'Có. Bạn có thể chọn lớp ngay tại mục Theo chương trình hoặc dùng bộ lọc ở trang Tìm gia sư.',
  ],
  [
    'Hệ thống gợi ý gia sư dựa vào thông tin nào?',
    'Bạn có thể nhập môn, cấp lớp, khu vực, ngân sách và lịch rảnh; kết quả giải thích tiêu chí phù hợp và tiêu chí còn thiếu.',
  ],
  [
    'Khi nào lịch được xác nhận?',
    'Yêu cầu vẫn ở trạng thái chờ cho đến khi gia sư xác nhận nhận dạy. Bạn có thể theo dõi yêu cầu trong không gian học tập.',
  ],
  [
    'Tôi đăng ký làm gia sư như thế nào?',
    'Chọn vai trò Gia sư khi tạo tài khoản. Bổ sung hồ sơ, lịch rảnh và minh chứng chuyên môn, sau đó gửi để quản trị viên xét duyệt.',
  ],
];
const steps = [
  {
    icon: 'search',
    title: 'Tìm người phù hợp',
    copy: 'Lọc theo môn, cấp lớp và khu vực hoặc nhận gợi ý có lý do.',
  },
  {
    icon: 'calendar',
    title: 'Gửi yêu cầu học',
    copy: 'Đọc hồ sơ, đối chiếu học phí, chọn khung giờ rồi gửi yêu cầu.',
  },
  {
    icon: 'book',
    title: 'Theo dõi buổi học',
    copy: 'Theo dõi xác nhận, trao đổi với gia sư và viết đánh giá sau buổi học.',
  },
] satisfies { icon: IconName; title: string; copy: string }[];
const capabilities = [
  {
    heading: 'Biết vì sao hồ sơ phù hợp',
    copy: 'Chọn tiêu chí bắt buộc và ưu tiên riêng. Mỗi hồ sơ gợi ý giải thích những điểm khớp và những gì còn thiếu.',
    to: '/recommend',
    action: 'Thiết lập tiêu chí',
  },
  {
    heading: 'Xem cách dạy trước khi chọn',
    copy: 'Mở video giới thiệu và bài dạy mẫu đã được duyệt. Xem miễn phí, không cần tài khoản.',
    to: '/library',
    action: 'Mở thư viện học liệu',
  },
  {
    heading: 'Đặt theo lịch của bạn',
    copy: 'Kiểm tra từng ngày trong hồ sơ gia sư. Chọn giờ còn trống và gửi yêu cầu để gia sư xác nhận.',
    to: '/tutors',
    action: 'Tìm gia sư để đặt lịch',
  },
] as const;
const reviewsPerPage = 3;
function ReviewShowcase({ items }: { items: HomeReview[] }) {
  const [page, setPage] = useState(0),
    total = Math.ceil(items.length / reviewsPerPage);
  const current = Math.max(0, Math.min(page, total - 1)),
    start = current * reviewsPerPage;
  if (!items.length) return null;
  return (
    <section id="nhan-xet" className="tc-design-reviews" aria-labelledby="tc-reviews-title">
      <div className="tc-design-wrap">
        <div className="tc-design-review-heading">
          <header>
            <p className="tc-design-review-kicker">
              <UiIcon name="star" size={16} /> Góc học viên
            </p>
            <h2 id="tc-reviews-title">Học viên nói gì sau buổi học?</h2>
            <p>
              Trích từ các đánh giá công khai 4–5 sao sau buổi học đã hoàn thành. Tên tài khoản học
              viên không được hiển thị tại đây.
            </p>
          </header>
          {total > 1 && (
            <div
              className="tc-design-review-controls"
              role="group"
              aria-label="Điều hướng nhận xét"
            >
              <button
                type="button"
                aria-label="Xem nhóm nhận xét trước"
                aria-controls="tc-home-review-list"
                aria-disabled={current === 0}
                onClick={() => {
                  if (current > 0) setPage(current - 1);
                }}
              >
                <span aria-hidden="true">←</span>
              </button>
              <p role="status" aria-live="polite" aria-atomic="true">
                Trang <strong>{current + 1}</strong> / {total}
              </p>
              <button
                type="button"
                aria-label="Xem nhóm nhận xét tiếp theo"
                aria-controls="tc-home-review-list"
                aria-disabled={current >= total - 1}
                onClick={() => {
                  if (current < total - 1) setPage(current + 1);
                }}
              >
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </div>
        <ul className="tc-design-review-grid" id="tc-home-review-list">
          {items.slice(start, start + reviewsPerPage).map((r) => (
            <li className="tc-design-review" key={r.id}>
              <figure>
                <span aria-hidden="true" className="tc-design-review-mark">
                  “
                </span>
                <blockquote>{r.comment}</blockquote>
                <figcaption className="tc-design-attribution">
                  <span className="tc-design-review-profile-mark" aria-hidden="true">
                    <svg
                      width="37"
                      height="37"
                      viewBox="0 0 40 40"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M8 25c-2-4-1-12 4-16 6-5 17-3 19 4 2 6-2 10-2 15-1 4-5 7-9 6-5-2-4-7-9-9-1-1-2-1-3 0zM14 16c2-1 4 0 5 1m5-1c1-1 3-1 5 0m-7 2c0 3-2 4-2 5m-1 4c2 2 5 2 7 0" />
                    </svg>
                  </span>
                  <div>
                    <strong>Học viên LearnBridge</strong>
                    <p>
                      {r.subjectName} ·{' '}
                      <Link to={'/tutors/' + r.tutorId}>Xem gia sư {r.tutorName}</Link>
                    </p>
                  </div>
                  <span className="tc-design-review-score">
                    <UiIcon name="star" size={16} />
                    <span aria-hidden="true">{r.rating}/5</span>
                    <span className="sr-only">{r.rating} trên 5 sao</span>
                  </span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
function FeatureStage() {
  const [active, setActive] = useState(0),
    id = useId(),
    part = capabilities[active];
  const labels = ['Gợi ý gia sư', 'Học thử', 'Đặt lịch'];
  function keyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % labels.length
        : e.key === 'ArrowLeft'
          ? (i + labels.length - 1) % labels.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? labels.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    setActive(next);
    document.getElementById(id + '-tab-' + next)?.focus();
  }
  return (
    <section
      className="tc-design-capabilities"
      id="trai-nghiem"
      aria-labelledby="tc-capability-title"
    >
      <div className="tc-design-wrap">
        <h2 id="tc-capability-title">Từ nhu cầu đến buổi học</h2>
        <div className="tc46-stage-tabs" role="tablist" aria-label="Trải nghiệm học">
          {labels.map((label, i) => (
            <button
              type="button"
              role="tab"
              id={id + '-tab-' + i}
              aria-selected={active === i}
              aria-controls={id + '-panel'}
              tabIndex={active === i ? 0 : -1}
              key={label}
              onClick={() => setActive(i)}
              onKeyDown={(e) => keyDown(e, i)}
            >
              <span aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <article
          className="tc-design-chapter tc46-feature-stage"
          data-stage={active}
          role="tabpanel"
          tabIndex={0}
          id={id + '-panel'}
          aria-labelledby={id + '-tab-' + active}
        >
          <div className="tc46-feature-copy">
            <h3>{part.heading}</h3>
            <p>{part.copy}</p>
            <Link className="tc-design-action" to={part.to}>
              {part.action}
            </Link>
          </div>
          <CapabilityArt index={active} />
        </article>
      </div>
    </section>
  );
}
function gradeGroup(g: Taxon) {
  if (g.group) return g.group;
  const n = +(g.name.match(/\d+/)?.[0] || 0);
  return n >= 1 && n <= 5
    ? 'Tiểu học'
    : n >= 6 && n <= 9
      ? 'Trung học cơ sở'
      : n >= 10 && n <= 12
        ? 'Trung học phổ thông'
        : 'Khác';
}
function PortraitCard({ tutor, user }: { tutor: Tutor; user: User | null }) {
  const avatar = tutor.avatar && /^\/api\/avatars\/\d+$/.test(tutor.avatar) ? tutor.avatar : null;
  const href = '/tutors/' + tutor.id;
  return (
    <article className="tc-design-portrait">
      <Link className="tc-design-portrait-image" to={href} aria-label={'Mở hồ sơ ' + tutor.name}>
        {avatar ? (
          <img src={avatar} alt="" width={272} height={340} loading="lazy" />
        ) : (
          <div className="tc-avatar-placeholder" aria-label="Chưa có ảnh đại diện">
            <strong>
              {tutor.name
                .trim()
                .split(/\s+/)
                .slice(-2)
                .map((n) => n[0])
                .join('')
                .toUpperCase()}
            </strong>
            <small>Chưa có ảnh đại diện</small>
          </div>
        )}
      </Link>
      <div className="tc-design-portrait-copy">
        <div className="tc-design-portrait-title">
          <h3>
            <Link to={href}>{tutor.name}</Link>
          </h3>
          <Favorite tutor={tutor} allowed={user?.role === 'student'} />
        </div>
        <p>{tutor.headline || tutor.education || 'Gia sư LearnBridge'}</p>
        {!!tutor.subjects?.length && <p>{tutor.subjects.slice(0, 4).join(' · ')}</p>}
        <p>
          {[
            tutor.city,
            modeLabel(tutor.mode),
            tutor.experience ? tutor.experience + ' năm kinh nghiệm' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p>
          <strong>{tutor.rating ? '★ ' + Number(tutor.rating).toFixed(1) : 'Chưa có điểm'}</strong>{' '}
          · {tutor.reviews || 0} đánh giá
        </p>
        {(tutor.verified || !!tutor.mediaCount) && (
          <p>
            {[
              tutor.verified ? 'Đã xác minh minh chứng' : null,
              tutor.mediaCount ? 'Có học liệu miễn phí' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        <p>
          <strong>{displayTutorPrice(tutor)}</strong> / buổi 60 phút
        </p>
        <div className="tc-design-portrait-actions">
          <Link className="tc-design-action" to={href}>
            Xem hồ sơ
          </Link>
          <Link to={'/compare?ids=' + tutor.id} aria-label={'So sánh ' + tutor.name}>
            So sánh
          </Link>
        </div>
      </div>
    </article>
  );
}
function CapabilityArt({ index }: { index: number }) {
  if (index === 1)
    return (
      <figure className="tc-design-chapter-art tc-design-study">
        <img
          src="/photos/study.jpg"
          width={1200}
          height={900}
          alt="Gia sư hướng dẫn học viên làm bài"
          loading="lazy"
        />
      </figure>
    );
  return (
    <figure className="tc-design-chapter-art tc-design-workflow">
      <figcaption>
        {index === 0 ? 'Chi tiết gợi ý' : 'Khung giờ học'} <small>Minh họa</small>
      </figcaption>
      {index === 0 ? (
        <dl>
          <div>
            <dt>Tiêu chí bắt buộc</dt>
            <dd>Toán · Lớp 9</dd>
          </div>
          <div>
            <dt>Ưu tiên</dt>
            <dd>Học phí phù hợp</dd>
          </div>
        </dl>
      ) : (
        <div className="tc-design-workflow-slots">
          <span>08:00</span>
          <span>14:00</span>
          <span>19:00</span>
        </div>
      )}
      <p>
        {index === 0
          ? 'Lý do được giải thích theo từng hồ sơ.'
          : 'Xem giờ trống thực tế trên hồ sơ gia sư.'}
      </p>
    </figure>
  );
}
export default function Home({ user }: { user: User | null }) {
  const navigate = useNavigate(),
    meta = useLoad((s) => api<Catalog>('/meta', { signal: s }), 'home-meta'),
    stats = useLoad((s) => api<HomeStats>('/home-stats', { signal: s }), 'home-stats');
  const library = useLoad(
    (s) => api<{ items: Media[] }>('/library', { signal: s }),
    'home-library',
  );
  const tutors = useLoad(
    (s) => api<TutorPage>('/tutors?sort=rating', { signal: s }),
    'home-featured-' + (user?.id || 0),
  );
  const example = traVinhMathSearch(meta.value);
  const subjects = meta.value?.subjects || [],
    marks = buildSubjectMarks(subjects);
  const groups = (meta.value?.grades || []).reduce<Record<string, Taxon[]>>((all, g) => {
    (all[gradeGroup(g)] ??= []).push(g);
    return all;
  }, {});
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = new URLSearchParams();
    new FormData(e.currentTarget).forEach((v, k) => {
      if (String(v).trim()) q.set(k, String(v).trim());
    });
    navigate({ pathname: '/tutors', search: q.toString() });
  }
  return (
    <main id="main" className="tc-design-home">
      <section className="tc-design-hero" aria-labelledby="tc-design-title">
        <div className="tc-design-wrap">
          <div className="tc-design-hero-copy">
            <h1 id="tc-design-title">
              Tìm đúng gia sư.
              <br />
              Học theo cách của bạn
            </h1>
            <p>
              Từ môn học đến ngân sách, chọn người dạy phù hợp. Xem bài mẫu và lịch trống trước khi
              đặt buổi học.
            </p>
          </div>
          <div className="tc-design-trust" aria-label="Cách LearnBridge hỗ trợ bạn">
            <span>
              <UiIcon name="shield" size={22} />
              Hồ sơ gia sư đã duyệt
            </span>
            <span>
              <UiIcon name="clock" size={22} />
              Chọn giờ và hình thức học
            </span>
            <span>
              <UiIcon name="star" size={22} />
              {!!stats.value?.reviewItems.length ? (
                <a href="#nhan-xet">Đánh giá sau buổi học</a>
              ) : (
                <>Đánh giá sau buổi học</>
              )}
            </span>
          </div>
          <div className="tc46-opening-grid">
            <article className="tc46-opening-card tc46-opening-find">
              <h2>Tìm gia sư phù hợp</h2>
              <p>Lọc theo môn, cấp lớp và nhu cầu học tập.</p>
              <Link className="tc-design-action" to="/tutors">
                Tìm gia sư
              </Link>
              <img src="/photos/learning.jpg" alt="" width={740} height={310} />
            </article>
            <article className="tc46-opening-card tc46-opening-teach">
              <h2>Trở thành gia sư</h2>
              <p>Chia sẻ kiến thức theo thời gian của bạn.</p>
              <Link
                className="tc-design-action"
                to={user?.role === 'tutor' ? '/tutor' : '/register?role=tutor'}
              >
                {user?.role === 'tutor' ? 'Khu vực gia sư' : 'Đăng ký dạy'}
              </Link>
              <img src="/photos/teaching.jpg" alt="" width={460} height={310} />
            </article>
          </div>
        </div>
      </section>

      <section className="tc-design-proof">
        <div className="tc-design-wrap">
          <div className="tc-design-search-split">
            <div>
              <h2>Tìm theo nhu cầu học</h2>
              <p>Chọn từ khóa và hình thức học hoặc khám phá theo môn, lớp và ngân sách.</p>
            </div>
            <div>
              <form
                id="quick-search"
                className="tc-design-quick-search"
                role="search"
                aria-label="Tìm gia sư nhanh"
                onSubmit={search}
              >
                <label>
                  <span>Tên gia sư hoặc môn học</span>
                  <input
                    aria-label="Tên gia sư hoặc môn học"
                    name="q"
                    maxLength={100}
                    placeholder="Ví dụ: Toán học, tiếng Anh"
                  />
                </label>
                <label>
                  <span>Hình thức học</span>
                  <select aria-label="Hình thức học" name="mode" defaultValue="">
                    <option value="">Mọi hình thức</option>
                    <option value="online">Trực tuyến</option>
                    <option value="offline">Trực tiếp</option>
                  </select>
                </label>
                <button className="tc-design-action" type="submit">
                  Tìm gia sư
                </button>
              </form>
              <div className="tc-design-shortcuts">
                {example && <Link to={example}>Toán lớp 9 ở Trà Vinh</Link>}
                <Link to="/recommend">Nhận gợi ý cá nhân</Link>
                <a href="#subjects">Khám phá môn học</a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="tc-design-discovery" id="subjects" aria-labelledby="tc-subjects-title">
        <div className="tc-design-wrap">
          <h2 id="tc-subjects-title">Bạn muốn học môn gì?</h2>
          <p className="tc-design-subhead">
            Chọn một môn để xem gia sư, rồi lọc tiếp theo cấp lớp và nhu cầu.
          </p>
          <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}>
            {subjects.length ? (
              <ul className="tc-design-pills">
                {subjects.map((subject) => (
                  <li key={subject.id}>
                    <Link to={'/tutors?subjectId=' + subject.id}>
                      <SubjectIcon small mark={marks.get(subject.id)} />
                      {subject.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Danh mục môn học đang được cập nhật.</p>
            )}
          </Feedback>
          <div className="tc-design-catalog" id="hoc-thu">
            <div className="tc-design-section-head">
              <div>
                <h3>Xem gia sư dạy trước khi chọn</h3>
                <p>Bài học mẫu và khóa học do gia sư đăng, qua xét duyệt của quản trị viên.</p>
              </div>
              <Link to="/library">Mở thư viện</Link>
            </div>
            <Feedback pending={library.pending} error={library.failure} retry={library.retry}>
              {library.value?.items.length ? (
                <div className="tc-design-cards">
                  {library.value.items.slice(0, 8).map((m) => (
                    <MediaCard key={m.id} m={m} showTutor />
                  ))}
                </div>
              ) : (
                <p>
                  Chưa có bài học mẫu công khai. Bạn vẫn có thể{' '}
                  <Link to="/tutors">xem hồ sơ gia sư</Link>.
                </p>
              )}
            </Feedback>
          </div>
        </div>
      </section>

      <section className="tc46-proof tc-design-wrap" aria-labelledby="tc46-proof-title">
        <div>
          <h2 id="tc46-proof-title">Học theo cách của bạn</h2>
          <p>Xem hồ sơ, chọn khung giờ rồi gửi yêu cầu cho gia sư phù hợp.</p>
          <Link className="tc-design-action" to="/recommend">
            Nhận gợi ý
          </Link>
        </div>
      </section>
      <ReviewShowcase items={stats.value?.reviewItems || []} />

      <FeatureStage />

      <section className="tc-design-benefits" id="how-it-works" aria-labelledby="tc-steps-title">
        <div className="tc-design-wrap">
          <h2 id="tc-steps-title">Từ tìm kiếm đến buổi học</h2>
          <ol>
            {steps.map(({ icon, title, copy }) => (
              <li key={title}>
                <UiIcon name={icon} size={32} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="tc-design-people" aria-labelledby="tc-people-title">
        <div className="tc-design-wrap">
          <div className="tc-design-section-head">
            <div>
              <h2 id="tc-people-title">Gặp các gia sư nổi bật</h2>
              <p>Danh sách sắp xếp theo đánh giá học viên, chỉ gồm hồ sơ đã được duyệt.</p>
            </div>
            <Link to="/tutors?sort=rating">Xem danh sách</Link>
          </div>
          <Feedback pending={tutors.pending} error={tutors.failure} retry={tutors.retry}>
            {tutors.value?.items.length ? (
              <div className="tc-design-cards">
                {tutors.value.items.slice(0, 8).map((t) => (
                  <PortraitCard tutor={t} user={user} key={t.id} />
                ))}
              </div>
            ) : (
              <p>Hiện chưa có hồ sơ gia sư đã duyệt.</p>
            )}
          </Feedback>
        </div>
      </section>

      <section className="tc-design-grades" aria-labelledby="tc-grades-title">
        <div className="tc-design-wrap">
          <div className="tc-design-section-head">
            <div>
              <h2 id="tc-grades-title">Tìm đúng cấp lớp</h2>
              <p>Chọn lớp đang học hoặc cấp học cần ôn tập.</p>
            </div>
            <Link to="/tutors">Tất cả gia sư</Link>
          </div>
          <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}>
            {Object.keys(groups).length ? (
              <div className="tc-design-grade-grid">
                {Object.entries(groups).map(([name, items]) => (
                  <article key={name}>
                    <h3>{name}</h3>
                    <ul className="tc-design-pills">
                      {items.map((grade) => (
                        <li key={grade.id}>
                          <Link to={'/tutors?gradeId=' + grade.id}>{grade.name}</Link>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            ) : (
              <p>Danh mục cấp lớp đang được cập nhật.</p>
            )}
          </Feedback>
        </div>
      </section>

      <section className="tc-design-faq tc-design-wrap" id="faq" aria-labelledby="tc-faq-title">
        <h2 id="tc-faq-title">Câu hỏi thường gặp</h2>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="tc-design-closing tc-design-wrap" aria-labelledby="tc-closing-title">
        <div className="tc-design-conversion">
          <h2 id="tc-closing-title">
            <Link to="/recommend">Tìm người đồng hành học tập</Link>
          </h2>
          <p>Chọn môn học, ngân sách và lịch rảnh để bắt đầu.</p>
          <img src="/photos/classroom.jpg" alt="" width={1100} height={254} loading="lazy" />
        </div>
      </section>
    </main>
  );
}
