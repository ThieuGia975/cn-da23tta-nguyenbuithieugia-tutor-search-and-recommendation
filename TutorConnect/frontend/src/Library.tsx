import { Link, useSearchParams } from 'react-router-dom';
import { api, type Catalog } from './api';
import { Feedback, useLoad } from './components';
import { UiIcon } from './UiIcon';
import './ui-library.css';
import './ui-design-discovery.css';

import { MediaCard, type Media } from './MediaCard';
export { MediaCard, type Media } from './MediaCard';

export function MediaGallery({ tutorId }: { tutorId: number }) {
  const r = useLoad(
    (s) => api<Media[]>('/tutors/' + tutorId + '/media', { signal: s }),
    'media-' + tutorId,
  );
  return (
    <section className="tc-panel rd-profile-library" id="hoc-thu">
      <div>
        <p className="tc-eyebrow">HỌC LIỆU CỦA GIA SƯ</p>
        <h2 className="tc-heading text-lg">Ảnh, video, khóa học và đề luyện tập</h2>
        <p className="mb-4 text-sm text-muted">
          Nội dung được duyệt trước khi hiển thị. Xem cách gia sư giảng trước khi bạn đặt lịch.
        </p>
      </div>
      <Feedback pending={r.pending} error={r.failure} retry={r.retry}>
        {r.value?.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {r.value.map((m) => (
              <MediaCard key={m.id} m={m} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Gia sư chưa có nội dung công khai.</p>
        )}
      </Feedback>
    </section>
  );
}
export default function Library() {
  const [q, setQ] = useSearchParams(),
    qs = q.toString(),
    kind = q.get('kind') || '';
  const meta = useLoad((s) => api<Catalog>('/meta', { signal: s }), 'lib-meta');
  const r = useLoad(
    (s) => api<{ items: Media[] }>('/library' + (qs ? '?' + qs : ''), { signal: s }),
    qs,
  );
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(q);
    v ? n.set(k, v) : n.delete(k);
    setQ(n);
  };
  const subject = q.get('subjectId') || '';
  const subjectName = meta.value?.subjects.find((s) => String(s.id) === subject)?.name;
  const kinds = [
    ['', 'Tất cả'],
    ['image', 'Ảnh học liệu'],
    ['video', 'Video'],
    ['course', 'Bài dạy mẫu'],
    ['assessment', 'Bài kiểm tra'],
  ];
  const activeKind = kinds.find(([key]) => key === kind)?.[1];
  const featured =
    (!kind && !subject ? r.value?.items.filter((m) => m.kind !== 'assessment').slice(0, 4) : []) ||
    [];
  const shelf = featured.length >= 3 ? featured : [];
  const remaining = r.value?.items.filter((m) => !shelf.some((x) => x.id === m.id)) || [];
  return (
    <main id="main" className="rd-library tc38-library tc-design-library">
      <div className="rd-library-hero">
        <div className="site-container rd-library-heroin">
          <div>
            <nav className="rd-lib-crumb" aria-label="Đường dẫn">
              <Link to="/">Trang chủ</Link>
              <UiIcon name="chevron" size={13} />
              <span>Học liệu miễn phí</span>
            </nav>
            <p className="tc-eyebrow">THƯ VIỆN LEARNBRIDGE</p>
            <h1>Thử một bài trước khi chọn gia sư</h1>
            <p>
              Khám phá ảnh học liệu, video, khóa học và đề luyện tập miễn phí đã được duyệt. Không
              cần tài khoản để xem.
            </p>
          </div>
        </div>
      </div>
      <div className="tc-design-catalog">
        <div className="site-container rd-library-content tc-design-catalog-inner">
          <div className="rd-library-heading">
            <h2>Nội dung đã duyệt</h2>
            {r.value && <span aria-live="polite">{r.value.items.length} nội dung hiển thị</span>}
          </div>
          <div className="rd-library-controls">
            <nav aria-label="Loại học liệu">
              {kinds.map(([k, l]) => (
                <button
                  className="rd-lib-pill"
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => set('kind', k)}
                >
                  {l}
                </button>
              ))}
            </nav>
            <label className="tc-field">
              Môn học
              <select
                className="tc-input"
                value={q.get('subjectId') || ''}
                disabled={meta.pending || !!meta.failure}
                onChange={(e) => set('subjectId', e.target.value)}
              >
                <option value="">Tất cả môn</option>
                {meta.value?.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {(kind || subject) && (
            <div className="lib-refine" aria-label="Bộ lọc đang dùng">
              <span>Đang lọc</span>
              {kind && (
                <button
                  type="button"
                  onClick={() => set('kind', '')}
                  aria-label={'Bỏ bộ lọc loại ' + (activeKind || 'học liệu')}
                >
                  {activeKind || 'Loại học liệu'} <span aria-hidden="true">×</span>
                </button>
              )}
              {subject && (
                <button
                  type="button"
                  onClick={() => set('subjectId', '')}
                  aria-label={'Bỏ bộ lọc môn ' + (subjectName || 'học')}
                >
                  {subjectName || 'Môn đã chọn'} <span aria-hidden="true">×</span>
                </button>
              )}
            </div>
          )}
          {meta.failure && <Feedback error={meta.failure} retry={meta.retry} />}
          <Feedback pending={r.pending} error={r.failure} retry={r.retry}>
            {r.value &&
              (r.value.items.length ? (
                <div className="lib-catalog">
                  {shelf.length > 0 && (
                    <section className="lib-shelf" aria-label="Xem trước bài giảng">
                      <h3>Xem trước bài giảng</h3>
                      <div className="rd-library-grid">
                        {shelf.map((m) => (
                          <MediaCard key={m.id} m={m} showTutor />
                        ))}
                      </div>
                    </section>
                  )}
                  {remaining.length > 0 && (
                    <section aria-label={shelf.length ? 'Nội dung khác' : 'Kết quả lọc học liệu'}>
                      {shelf.length > 0 && <h3 className="lib-more-title">Học liệu khác</h3>}
                      <div className={kind === 'assessment' ? 'grid gap-2' : 'rd-library-grid'}>
                        {remaining.map((m) => (
                          <MediaCard key={m.id} m={m} showTutor />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <div className="tc-state">
                  <UiIcon name="book" size={28} className="mx-auto mb-3" />
                  <h3 className="font-bold text-ink">Chưa có học liệu phù hợp</h3>
                  <p className="mb-3">Thử xem tất cả môn học hoặc loại nội dung khác.</p>
                  <button type="button" onClick={() => setQ({})} className="tc-btn tc-btn-outline">
                    Bỏ bộ lọc
                  </button>
                </div>
              ))}
          </Feedback>
        </div>
      </div>
    </main>
  );
}
