import './ui-learning-workspace.css';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MediaCard, type Media } from './MediaCard';
import { MediaManager } from './Vetting';
import { PageHead, Pane, Label, field, Load, Place, outline, useRemote } from './kit';
import './ui-library.css';

type ClassRow = { tutorId: number; subjectId: number; tutorName: string; subjectName: string };
type ClassResult = {
  classes: ClassRow[];
  selected: ClassRow | null;
  profileChildId: number | null;
  items: Media[];
};
type Child = { id: number; nickname: string; withdrawnAt: string | null };

export function TutorLearning() {
  return (
    <div className="lw-workspace">
      <PageHead
        eyebrow="GIẢNG DẠY"
        title="Học liệu & bài kiểm tra"
        desc="Tạo học liệu mẫu hoặc nội dung riêng cho học sinh đã đăng ký đúng môn."
      />
      <MediaManager />
    </div>
  );
}
export function ClassLearning() {
  const [search, setSearch] = useSearchParams();
  const booking = search.get('booking') || '';
  const [child, setChild] = useState(''),
    [key, setKey] = useState(''),
    [tab, setTab] = useState<'materials' | 'assessments'>('materials');
  const family = useRemote<Child[]>('/family/children');
  const q = new URLSearchParams();
  if (booking) q.set('bookingId', booking);
  else if (child) q.set('childId', child);
  if (!booking && key) {
    const [t, s] = key.split(':');
    q.set('tutorId', t);
    q.set('subjectId', s);
  }
  const r = useRemote<ClassResult>('/student/class-media' + (q.size ? '?' + q : ''));
  const selected = r.data?.selected,
    active = selected ? selected.tutorId + ':' + selected.subjectId : '';
  const scopeChild = booking ? String(r.data?.profileChildId || '') : child;
  const items =
    r.data?.items.filter((x) =>
      tab === 'assessments' ? x.kind === 'assessment' : x.kind !== 'assessment',
    ) ?? [];
  return (
    <div className="lw-workspace">
      <PageHead
        eyebrow="KHU VỰC HỌC TẬP"
        title="Học liệu & bài kiểm tra"
        desc="Chỉ xem nội dung của đúng gia sư và môn có buổi học đã xác nhận hoặc đã hoàn thành."
        side={
          <Link className={outline} to="/library">
            Thư viện miễn phí ↗
          </Link>
        }
      />
      <div className="lw-cols">
        <aside className="lw-side" aria-label="Bộ chọn lớp">
          <Pane title="Lớp đã đăng ký">
            <div className="lw-select-grid">
              <Label title="Hồ sơ học">
                <select
                  aria-label="Hồ sơ học"
                  className={field}
                  value={scopeChild}
                  onChange={(e) => {
                    setChild(e.target.value);
                    setKey('');
                    if (booking) setSearch({});
                  }}
                >
                  <option value="">Tài khoản của tôi</option>
                  {family.data
                    ?.filter((c) => !c.withdrawnAt)
                    .map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.nickname}
                      </option>
                    ))}
                </select>
              </Label>
              <Label title="Gia sư và môn học">
                <select
                  aria-label="Gia sư và môn học"
                  className={field}
                  value={active}
                  disabled={!r.data?.classes.length}
                  onChange={(e) => {
                    setChild(scopeChild);
                    setKey(e.target.value);
                    if (booking) setSearch({});
                  }}
                >
                  {!selected && <option value="">Chưa có lớp phù hợp</option>}
                  {r.data?.classes.map((c) => (
                    <option
                      value={c.tutorId + ':' + c.subjectId}
                      key={c.tutorId + ':' + c.subjectId}
                    >
                      {c.tutorName} · {c.subjectName}
                    </option>
                  ))}
                </select>
              </Label>
            </div>
            {family.error && <Load error={family.error} reload={family.reload} />}
          </Pane>
          {selected && (
            <div className="lw-class-context">
              <p className="lw-kicker">LỚP ĐANG XEM</p>
              <strong>{selected.subjectName}</strong>
              <span>{selected.tutorName}</span>
            </div>
          )}
        </aside>
        <div className="lw-primary">
          {!r.data ? (
            r.error && (key || booking) ? (
              <Pane title="Lớp không còn khả dụng">
                <p className="mb-3 text-sm text-muted">{r.error}</p>
                <button
                  className={outline}
                  onClick={() => {
                    setKey('');
                    if (booking) setSearch({});
                    r.reload();
                  }}
                >
                  Tải lại danh sách lớp
                </button>
              </Pane>
            ) : (
              <Load error={r.error} reload={r.reload} />
            )
          ) : !selected ? (
            <Pane title="Chưa có lớp đã xác nhận">
              <Place>
                Yêu cầu đang chờ, đã hủy hoặc bị từ chối chưa mở quyền truy cập.{' '}
                <Link className="font-semibold text-brand underline" to="/student/bookings">
                  Xem yêu cầu học
                </Link>
                .
              </Place>
            </Pane>
          ) : (
            <Pane
              title={selected.subjectName + ' · ' + selected.tutorName}
              aside={
                <button className={outline} type="button" onClick={r.reload}>
                  Cập nhật
                </button>
              }
            >
              <div className="rd-library-controls lw-class-tabs mb-4">
                <nav aria-label="Nội dung lớp">
                  {(
                    [
                      ['materials', 'Ảnh, video & khóa học'],
                      ['assessments', 'Bài kiểm tra'],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      className="rd-lib-pill"
                      aria-pressed={tab === v}
                      onClick={() => setTab(v)}
                    >
                      {l} (
                      {
                        r.data!.items.filter((m) =>
                          v === 'assessments' ? m.kind === 'assessment' : m.kind !== 'assessment',
                        ).length
                      }
                      )
                    </button>
                  ))}
                </nav>
              </div>
              {tab === 'assessments' && (
                <p className="mb-3 text-sm text-muted">
                  Đề mở ở trang do gia sư cung cấp. Số lượt mở không phải số bài đã nộp.
                </p>
              )}
              {items.length ? (
                <div
                  className={
                    tab === 'assessments'
                      ? 'tc-assessment-list lw-material-list'
                      : 'lw-material-grid'
                  }
                >
                  {items.map((m) => (
                    <MediaCard
                      key={m.id}
                      m={m}
                      childId={scopeChild ? Number(scopeChild) : undefined}
                    />
                  ))}
                </div>
              ) : (
                <Place>
                  Gia sư chưa có{' '}
                  {tab === 'assessments' ? 'bài kiểm tra' : 'ảnh, video hoặc khóa học'} đã duyệt cho
                  môn này.
                </Place>
              )}
            </Pane>
          )}
        </div>
      </div>
    </div>
  );
}
