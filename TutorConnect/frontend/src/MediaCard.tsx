import './ui-library.css';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiUrl, safeExternalUrl } from './api';
import { UiIcon } from './UiIcon';

export type Media = {
  id: number;
  tutorId: number;
  tutorName?: string;
  tutorRating?: number;
  kind: 'video' | 'course' | 'assessment' | 'image';
  uploadMime?: string | null;
  uploadBytes?: number;
  visibility: 'public' | 'enrolled';
  host?: string | null;
  openCount?: number;
  createdAt?: string;
  title: string;
  description: string;
  subjectName?: string | null;
  embed: string | null;
  url: string;
  status?: string;
  adminNote?: string | null;
  subjectId?: number | null;
  lessons: { id: number; title: string; url: string; embed: string }[];
};
export function allowedPlayer(src: string) {
  try {
    return [
      'https://www.youtube-nocookie.com',
      'https://player.vimeo.com',
      'https://drive.google.com',
    ].includes(new URL(src).origin);
  } catch {
    return false;
  }
}
function Player({ src, title, local = false }: { src: string; title: string; local?: boolean }) {
  const [on, setOn] = useState(false),
    [failed, setFailed] = useState(false);
  const turn = useRef(false),
    control = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (turn.current) control.current?.focus({ preventScroll: true });
  }, [on]);
  function toggle() {
    turn.current = true;
    setFailed(false);
    setOn((v) => !v);
  }
  if (!local && !allowedPlayer(src))
    return <div className="lib-player-empty">Chưa có video xem trước.</div>;
  // Do not instantiate third-party frames or request thumbnails until explicit play.
  return on ? (
    <div className="lib-live-player">
      <button ref={control} className="lib-player-close" type="button" onClick={toggle}>
        Đóng video
      </button>
      {local ? (
        <>
          <video
            className="aspect-video w-full bg-black"
            src={src}
            controls
            playsInline
            preload="metadata"
            aria-label={title}
            onError={() => setFailed(true)}
          />
          {failed && (
            <p role="alert" className="p-2 text-sm">
              Không thể phát video. Kiểm tra quyền xem hoặc định dạng mã hóa của video.
            </p>
          )}
        </>
      ) : (
        <iframe
          className="aspect-video w-full rounded-md border-0 bg-black"
          src={src}
          title={title}
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        />
      )}
    </div>
  ) : (
    <button
      ref={control}
      type="button"
      onClick={toggle}
      className="lib-player-trigger"
      aria-label={'Phát: ' + title}
    >
      <span className="lib-player-mark">
        <UiIcon name="play" size={22} />
      </span>
      <span>Phát video</span>
    </button>
  );
}
function FileImage({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p role="alert" className="p-3 text-sm">
      Ảnh không còn khả dụng. Hãy tải lại danh sách học liệu.
    </p>
  ) : (
    <a href={src} target="_blank" rel="noreferrer" aria-label={'Xem ảnh: ' + title}>
      <img
        className="w-full aspect-video object-contain bg-[var(--color-soft)]"
        src={src}
        alt={title}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </a>
  );
}
export function AssessmentRow({
  m,
  showTutor = false,
  childId,
  review = false,
}: {
  m: Media;
  showTutor?: boolean;
  childId?: number;
  review?: boolean;
}) {
  const date = m.createdAt?.slice(0, 10).split('-').reverse().join('/');
  const href = review
    ? safeExternalUrl(m.url)
    : '/api/assessments/' + m.id + '/open' + (childId ? '?childId=' + childId : '');
  return (
    <article className="tc-assessment-row" data-testid="assessment">
      <span className="tc-assessment-dot" aria-hidden="true" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="tc-chip">
            {m.visibility === 'enrolled' ? 'Dành cho lớp đã đăng ký' : 'Miễn phí'}
          </span>
          {m.subjectName && <span>{m.subjectName}</span>}
        </div>
        <h3 className="mt-2 break-words text-[15px] font-extrabold text-ink">{m.title}</h3>
        {m.description && <p className="mt-1 break-words text-sm text-muted">{m.description}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {date && <span>Đăng {date}</span>}
          <span>{m.openCount ?? 0} lượt mở</span>
          {m.host && <span className="break-all">↗ {m.host}</span>}
          {showTutor && (
            <Link to={'/tutors/' + m.tutorId} className="font-bold text-brand">
              {m.tutorName}
            </Link>
          )}
        </p>
      </div>
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="tc-btn tc-btn-outline shrink-0"
          aria-label={(review ? 'Xem liên kết: ' : 'Làm bài: ') + m.title}
        >
          {review ? 'Xem liên kết' : 'Làm bài ↗'}
        </a>
      )}
    </article>
  );
}
export function MediaCard({
  m,
  showTutor = false,
  childId,
  review = false,
}: {
  m: Media;
  showTutor?: boolean;
  childId?: number;
  review?: boolean;
}) {
  return m.kind === 'assessment' ? (
    <AssessmentRow m={m} showTutor={showTutor} childId={childId} review={review} />
  ) : (
    <VideoCard m={m} showTutor={showTutor} childId={childId} />
  );
}
function VideoCard({ m, showTutor, childId }: { m: Media; showTutor: boolean; childId?: number }) {
  const [lesson, setLesson] = useState(0),
    lessons = Array.isArray(m.lessons) ? m.lessons : [],
    active = Math.min(lesson, Math.max(0, lessons.length - 1)),
    cur = m.kind === 'course' ? lessons[active] : null;
  const local = !!m.uploadMime,
    src = local
      ? apiUrl('/media/' + m.id + '/file') + (childId ? '?childId=' + childId : '')
      : (cur ? cur.embed : m.embed) || '';
  return (
    <article className="tc-panel tc38-media-card flex min-w-0 flex-col gap-2.5 p-4!">
      {m.kind === 'image' && local ? (
        <FileImage key={src} src={src} title={m.title} />
      ) : (
        <Player
          key={m.id + ':' + active + ':' + src}
          src={src}
          title={cur ? cur.title : m.title}
          local={local}
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={
            'rounded-full px-2 py-0.5 text-[11px] font-bold ' +
            (m.kind === 'course' ? 'bg-violet-100 text-violet-800' : 'bg-blue-100 text-blue-800')
          }
        >
          {m.kind === 'course' ? 'Khóa học' : m.kind === 'image' ? 'Ảnh học liệu' : 'Video'}
        </span>
        <span className="tc-chip">
          {m.visibility === 'enrolled' ? 'Dành cho lớp đã đăng ký' : 'Miễn phí'}
        </span>
        {m.subjectName && <span className="tc-chip">{m.subjectName}</span>}
      </div>
      <h3 className="font-extrabold text-ink">{m.title}</h3>
      {m.description && <p className="line-clamp-3 text-xs text-muted">{m.description}</p>}
      {m.kind === 'course' && lessons.length > 0 && (
        <section className="lib-playlist" aria-label="Các bài trong khóa học">
          <div className="lib-playlist-head">
            <p role="status">
              Bài {active + 1} / {lessons.length}
            </p>
            {lessons.length > 1 && (
              <div>
                <button
                  type="button"
                  onClick={() => setLesson(active - 1)}
                  disabled={active === 0}
                  aria-label="Bài trước"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => setLesson(active + 1)}
                  disabled={active === lessons.length - 1}
                  aria-label="Bài tiếp theo"
                >
                  ›
                </button>
              </div>
            )}
          </div>
          <ol>
            {lessons.map((l, i) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => setLesson(i)}
                  aria-current={i === active ? 'true' : undefined}
                >
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  <span>{l.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      {showTutor && (
        <p className="mt-auto border-t border-line pt-2 text-xs">
          Gia sư:{' '}
          <Link className="font-bold text-brand hover:underline" to={'/tutors/' + m.tutorId}>
            {m.tutorName}
          </Link>
          {m.tutorRating ? (
            <span className="text-amber-800"> · ★ {Number(m.tutorRating).toFixed(1)}</span>
          ) : null}
        </p>
      )}
    </article>
  );
}
