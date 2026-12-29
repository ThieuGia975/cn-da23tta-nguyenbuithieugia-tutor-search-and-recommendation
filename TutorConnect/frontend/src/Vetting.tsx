import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, json, type Catalog, type User } from './api';
import {
  Label,
  Load,
  Notice,
  PageHead,
  Pane,
  Pill,
  Place,
  button,
  danger,
  field,
  imageToDataUrl,
  outline,
  sublink,
  useAction,
  useRemote,
  vnDate,
} from './kit';
import type { Media } from './Library';
import { UiIcon } from './UiIcon';
import './ui-vetting-v38.css';

type Check = {
  key: string;
  label: string;
  required: boolean;
  ok: boolean;
  verified?: boolean;
  hint?: string;
};
type Verification = {
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  items: Check[];
  readyToSubmit: boolean;
  readyToApprove: boolean;
};
type Doc = {
  id: number;
  kind: string;
  title: string;
  issuer: string;
  year: number | null;
  mime: string;
  bytes: number;
  purgeAt?: string | null;
  purgedAt?: string | null;
  status: 'pending' | 'verified' | 'rejected';
  adminNote: string | null;
  createdAt: string;
};
export const docKinds: Record<string, string> = {
  id_card: 'Giấy tờ tùy thân (CCCD/CMND)',
  degree: 'Bằng cấp / bảng điểm',
  certificate: 'Chứng chỉ (IELTS, nghiệp vụ…)',
  student_card: 'Thẻ sinh viên',
  teaching_photo: 'Ảnh buổi dạy / lớp học',
  other: 'Minh chứng khác',
};
const docTone = {
  pending: ['Chờ xác minh', 'amber'],
  verified: ['Đã xác minh', 'green'],
  rejected: ['Bị từ chối', 'red'],
} as const;
const mediaTone = {
  pending: ['Chờ duyệt', 'amber'],
  approved: ['Đã duyệt', 'green'],
  rejected: ['Bị từ chối', 'red'],
} as const;

function Documents({ onChange }: { onChange: () => void }) {
  const remote = useRemote<Doc[]>('/tutor/documents'),
    action = useAction(() => {
      remote.reload();
      onChange();
    });
  const [kind, setKind] = useState('id_card'),
    [title, setTitle] = useState(''),
    [issuer, setIssuer] = useState(''),
    [year, setYear] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(''),
    [local, setLocal] = useState('');
  const picker = useRef<HTMLInputElement>(null),
    formId = 'evidence-form';
  const active = remote.data?.filter((d) => !d.purgedAt && d.bytes > 0).length || 0;
  useEffect(() => {
    setPreview('');
    if (!file) return;
    let current = true;
    void imageToDataUrl(file)
      .then((data) => {
        if (current) setPreview(data);
      })
      .catch((e) => {
        if (current) setLocal(e instanceof Error ? e.message : 'Không xem trước được ảnh.');
      });
    return () => {
      current = false;
    };
  }, [file]);
  function clearFile() {
    setFile(null);
    if (picker.current) picker.current.value = '';
  }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) return;
    setLocal('');
    try {
      const dataUrl = await imageToDataUrl(file);
      if (
        await action.run(
          () =>
            api(
              '/tutor/documents',
              json('POST', { kind, title, issuer, year: year ? Number(year) : null, dataUrl }),
            ),
          'Đã tải minh chứng lên. Quản trị viên sẽ xem xét.',
        )
      ) {
        setTitle('');
        setIssuer('');
        setYear('');
        clearFile();
      }
    } catch (x) {
      setLocal(x instanceof Error ? x.message : 'Không xử lý được ảnh.');
    }
  };
  return (
    <section className="tc38-evidence" aria-labelledby="evidence-title">
      <div className="tc38-evidence-heading">
        <div>
          <p>Hồ sơ gia sư / Minh chứng</p>
          <h2 id="evidence-title">Ảnh minh chứng</h2>
        </div>
        <span>
          <UiIcon name="shield" size={15} /> Quyền xem giới hạn
        </span>
      </div>
      <div className="tc38-evidence-layout">
        <form id={formId} onSubmit={submit} className="tc38-evidence-card tc38-evidence-form">
          <div className="tc38-card-title">
            <h3>Thông tin minh chứng</h3>
            <p>Điền nội dung mô tả trước khi gửi quản trị viên.</p>
          </div>
          <Label title="Loại minh chứng">
            <select className={field} value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(docKinds).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Label>
          <Label title="Tên / mô tả ngắn">
            <input
              className={field}
              required
              minLength={3}
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Bằng Cử nhân Sư phạm Toán"
            />
          </Label>
          <div className="tc38-evidence-meta">
            <Label title="Đơn vị cấp (không bắt buộc)">
              <input
                className={field}
                maxLength={150}
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                placeholder="Ví dụ: Trường đại học"
              />
            </Label>
            <Label title="Năm cấp (không bắt buộc)">
              <input
                className={field}
                type="number"
                min={1960}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </Label>
          </div>
          <div className="tc38-evidence-privacy">
            <UiIcon name="shield" size={19} />
            <div>
              <strong>Bảo vệ tài liệu xác minh</strong>
              <p>
                Chỉ bạn và người duyệt được cấp quyền mới xem được ảnh. Trong quá trình kiểm thử,
                không tải giấy tờ thật hoặc ảnh trẻ em.
              </p>
            </div>
          </div>
        </form>
        <div className="tc38-evidence-card tc38-evidence-side">
          <div className="tc38-card-title">
            <h3>Chọn ảnh và xem trước</h3>
            <p>JPEG, PNG hoặc WebP · tối đa 8 ảnh đã lưu.</p>
          </div>
          {preview ? (
            <figure className="tc38-evidence-preview">
              <img src={preview} alt="Ảnh minh chứng đang chọn" />
              <figcaption>{file?.name}</figcaption>
            </figure>
          ) : (
            <div className="tc38-evidence-placeholder">
              <UiIcon name="book" size={25} />
              <strong>Chưa chọn ảnh</strong>
              <span>Ảnh sẽ hiện ở đây trước khi gửi.</span>
            </div>
          )}
          <Label title="Tệp ảnh (JPEG, PNG hoặc WebP)">
            <input
              ref={picker}
              className="tc38-file-picker"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const next = e.target.files?.[0] || null;
                setLocal('');
                if (next && !/^image\/(jpeg|png|webp)$/.test(next.type)) {
                  clearFile();
                  setLocal('Chỉ nhận ảnh JPEG, PNG hoặc WebP.');
                  return;
                }
                setFile(next);
              }}
            />
          </Label>
          <div className="tc38-evidence-actions">
            <button
              form={formId}
              type="submit"
              className={button}
              disabled={action.busy || !file || active >= 8}
            >
              {action.busy ? 'Đang tải lên…' : 'Tải minh chứng lên'}
            </button>
            {file && (
              <button type="button" className={outline} disabled={action.busy} onClick={clearFile}>
                Bỏ ảnh đã chọn
              </button>
            )}
          </div>
          {active >= 8 && <p className="text-xs text-slate-600">Đã đạt giới hạn 8 ảnh đang lưu.</p>}
          {(local || action.result) && (
            <Notice
              message={local || action.result!.message}
              error={!!local || action.result?.error}
            />
          )}
        </div>
      </div>
      <div className="tc38-evidence-gallery">
        <div className="tc38-card-title">
          <h3>Minh chứng đã gửi</h3>
          <p>{active}/8 ảnh đang lưu. Nhấn ảnh để xem kích thước gốc.</p>
        </div>
        {!remote.data ? (
          <Load error={remote.error} reload={remote.reload} />
        ) : remote.data.length ? (
          <ul className="tc38-evidence-list">
            {remote.data.map((d) => {
              const [label, tone] = docTone[d.status];
              const img = '/api/documents/' + d.id + '/file';
              return (
                <li key={d.id} className="tc38-evidence-item">
                  {d.purgedAt || !d.bytes ? (
                    <span className="tc38-evidence-removed">Đã gỡ ảnh</span>
                  ) : (
                    <a
                      href={img}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={'Xem ảnh ' + d.title}
                    >
                      <img src={img} alt="" loading="lazy" />
                    </a>
                  )}
                  <div className="tc38-evidence-copy">
                    <p>
                      <Pill tone={tone}>{label}</Pill>
                    </p>
                    <h4>{d.title}</h4>
                    <p>
                      {docKinds[d.kind]}
                      {d.issuer ? ' · ' + d.issuer : ''}
                      {d.year ? ' · ' + d.year : ''}
                    </p>
                    {d.adminNote && <p className="text-rose-800">Quản trị viên: {d.adminNote}</p>}
                    {d.purgeAt && !d.purgedAt && <p>Gỡ ảnh vào {vnDate(d.purgeAt)}</p>}
                    {d.status !== 'verified' && (
                      <button
                        className="mt-1 text-xs font-semibold text-rose-700 underline"
                        disabled={action.busy}
                        onClick={() => {
                          if (window.confirm('Xóa minh chứng này?'))
                            void action.run(
                              () => api('/tutor/documents/' + d.id, json('DELETE')),
                              'Đã xóa minh chứng.',
                            );
                        }}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Place>
            Chưa có minh chứng nào. Hãy tải ảnh giấy tờ tùy thân và một bằng cấp, chứng chỉ hoặc thẻ
            sinh viên.
          </Place>
        )}
      </div>
    </section>
  );
}
type Lesson = { title: string; url: string };
export function MediaManager() {
  const remote = useRemote<Media[]>('/tutor/media'),
    meta = useRemote<Catalog['subjects']>('/tutor/media/subjects'),
    action = useAction(remote.reload);
  const [editing, setEditing] = useState<number | null>(null),
    [kind, setKind] = useState<Media['kind']>('video'),
    [visibility, setVisibility] = useState<Media['visibility']>('public'),
    [title, setTitle] = useState(''),
    [desc, setDesc] = useState(''),
    [subjectId, setSubjectId] = useState(''),
    [url, setUrl] = useState(''),
    [lessons, setLessons] = useState<Lesson[]>([{ title: '', url: '' }]);
  const [source, setSource] = useState<'link' | 'file'>('file'),
    [file, setFile] = useState<File | null>(null),
    [existing, setExisting] = useState<Media | null>(null),
    [preview, setPreview] = useState(''),
    [pickerVersion, setPickerVersion] = useState(0);
  useEffect(() => {
    setPreview('');
    if (!file) return;
    const src = URL.createObjectURL(file);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  const reset = () => {
    setPickerVersion((x) => x + 1);
    setFile(null);
    setExisting(null);
    setSource('file');
    setEditing(null);
    setKind('video');
    setVisibility('public');
    setTitle('');
    setDesc('');
    setSubjectId('');
    setUrl('');
    setLessons([{ title: '', url: '' }]);
  };
  const edit = (m: Media) => {
    setPickerVersion((x) => x + 1);
    setExisting(m);
    setFile(null);
    setSource(m.uploadMime ? 'file' : 'link');
    setEditing(m.id);
    setKind(m.kind);
    setVisibility(m.visibility);
    setTitle(m.title);
    setDesc(m.description);
    setSubjectId(m.subjectId ? String(m.subjectId) : '');
    setUrl(m.url);
    setLessons(
      m.lessons.length
        ? m.lessons.map((l) => ({ title: l.title, url: l.url }))
        : [{ title: '', url: '' }],
    );
    window.scrollTo({
      top: document.getElementById('media-form')?.offsetTop || 0,
      behavior: 'smooth',
    });
  };
  const uploaded = kind === 'image' || (kind === 'video' && source === 'file');
  const keep = !!(uploaded && existing?.uploadMime && existing.kind === kind && !file);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      kind,
      visibility,
      title,
      description: desc,
      subjectId: subjectId ? Number(subjectId) : null,
      url: !uploaded && kind !== 'course' ? url : undefined,
      lessons: kind === 'course' ? lessons.filter((l) => l.title || l.url) : undefined,
      keepUpload: keep || undefined,
    };
    if (
      await action.run(async () => {
        if (uploaded && file) {
          if (file.size > (kind === 'image' ? 5 : 25) * 1024 * 1024)
            throw new Error(kind === 'image' ? 'Ảnh tối đa 5 MB.' : 'Video tối đa 25 MB.');
          const meta = new TextEncoder().encode(JSON.stringify(body)),
            length = new Uint8Array(4);
          new DataView(length.buffer).setUint32(0, meta.byteLength);
          return api('/tutor/media-upload' + (editing ? '/' + editing : ''), {
            method: editing ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: new Blob([length, meta, file]),
          });
        }
        if (uploaded && !keep) throw new Error('Vui lòng chọn tệp học liệu.');
        return api(
          editing ? '/tutor/media/' + editing : '/tutor/media',
          json(editing ? 'PUT' : 'POST', body),
        );
      }, 'Đã gửi nội dung. Quản trị viên sẽ duyệt trước khi nội dung hiển thị.')
    )
      reset();
  };
  return (
    <Pane title="Quản lý học liệu và bài kiểm tra" id="media-form">
      <p className="mb-3 rounded-xl bg-violet-50 p-3 text-sm text-violet-900">
        Tải ảnh JPEG, PNG, WebP (tối đa 5 MB) hoặc video MP4, WebM (tối đa 25 MB) trực tiếp. Bạn vẫn
        có thể dùng YouTube, Vimeo hoặc Google Drive. Bài kiểm tra dùng liên kết HTTPS do bạn cung
        cấp. Chọn <strong>Dành cho lớp đã đăng ký</strong> để giới hạn theo gia sư và môn học. Hãy
        đặt quyền tại dịch vụ lưu trữ nếu cần ngăn người học chia sẻ liên kết.
      </p>
      <div className="tc38-media-editor">
        <form className="tc38-evidence-card tc38-evidence-form" onSubmit={submit}>
          <fieldset disabled={action.busy} className="grid gap-3 min-w-0">
            <div className="grid gap-3 sm:grid-cols-3">
              <Label title="Loại">
                <select
                  aria-label="Loại"
                  className={field}
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as Media['kind']);
                    setFile(null);
                    setSource('file');
                  }}
                >
                  <option value="video">Video bài giảng</option>
                  <option value="image">Ảnh học liệu</option>
                  <option value="course">Khóa học (nhiều video)</option>
                  <option value="assessment">Bài kiểm tra (liên kết ngoài)</option>
                </select>
              </Label>
              <Label title="Tiêu đề">
                <input
                  className={field}
                  required
                  minLength={5}
                  maxLength={150}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Label>
              <Label title="Môn học">
                <select
                  aria-label="Môn học"
                  className={field}
                  required={visibility === 'enrolled' || kind === 'assessment'}
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                >
                  <option value="">Không chọn</option>
                  {meta.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Label title="Ai được xem?">
                <select
                  aria-label="Ai được xem?"
                  className={field}
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Media['visibility'])}
                >
                  <option value="public">Miễn phí · công khai</option>
                  <option value="enrolled">Dành cho lớp đã đăng ký</option>
                </select>
              </Label>
              {meta.error && <Load error={meta.error} reload={meta.reload} />}
            </div>
            <Label title="Mô tả ngắn">
              <textarea
                className={field}
                rows={2}
                maxLength={1000}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Nội dung, đối tượng phù hợp, thời lượng…"
              />
            </Label>
            {kind === 'video' && (
              <Label title="Nguồn video">
                <select
                  className={field}
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value as 'link' | 'file');
                    setFile(null);
                  }}
                >
                  <option value="file">Tải video từ thiết bị</option>
                  <option value="link">Dùng liên kết video</option>
                </select>
              </Label>
            )}
            {uploaded ? (
              <div className="grid gap-2">
                <Label title={kind === 'image' ? 'Tệp ảnh học liệu' : 'Tệp video học liệu'}>
                  <input
                    key={kind + ':' + editing + ':' + source + ':' + pickerVersion}
                    type="file"
                    className="tc38-file-picker"
                    accept={
                      kind === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm'
                    }
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    required={!keep}
                  />
                </Label>
                {file ? (
                  <p className="text-xs break-all">
                    {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                ) : keep ? (
                  <p className="text-xs">
                    Giữ tệp hiện tại ({(existing!.uploadBytes! / 1024 / 1024).toFixed(2)} MB). Chọn
                    tệp mới nếu muốn thay.
                  </p>
                ) : null}
                <p className="text-xs text-muted">
                  Chỉ đăng nội dung bạn có quyền sử dụng. Không tải dữ liệu cá nhân của học sinh.
                </p>
              </div>
            ) : kind !== 'course' ? (
              <Label title={kind === 'assessment' ? 'Liên kết bài kiểm tra' : 'Liên kết video'}>
                <input
                  className={field}
                  required
                  type="url"
                  maxLength={500}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={
                    kind === 'assessment'
                      ? 'https://forms.google.com/…'
                      : 'https://www.youtube.com/watch?v=…'
                  }
                />
              </Label>
            ) : (
              <div className="grid gap-2">
                <p className="text-sm font-medium">Danh sách bài học</p>
                {lessons.map((l, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                    <input
                      className={field}
                      aria-label={'Tên bài ' + (i + 1)}
                      placeholder={'Bài ' + (i + 1)}
                      maxLength={150}
                      value={l.title}
                      onChange={(e) =>
                        setLessons((x) =>
                          x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)),
                        )
                      }
                    />
                    <input
                      className={field}
                      aria-label={'Liên kết bài ' + (i + 1)}
                      type="url"
                      placeholder="https://youtu.be/…"
                      maxLength={500}
                      value={l.url}
                      onChange={(e) =>
                        setLessons((x) =>
                          x.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)),
                        )
                      }
                    />
                    <button
                      type="button"
                      className={outline}
                      disabled={lessons.length < 2}
                      onClick={() => setLessons((x) => x.filter((_, j) => j !== i))}
                    >
                      Xóa
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className={outline + ' justify-self-start'}
                  disabled={lessons.length >= 20}
                  onClick={() => setLessons((x) => [...x, { title: '', url: '' }])}
                >
                  + Thêm bài học
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button className={button} disabled={action.busy}>
                {action.busy ? 'Đang gửi…' : editing ? 'Lưu & gửi duyệt lại' : 'Gửi duyệt'}
              </button>
              {editing && (
                <button type="button" className={outline} onClick={reset}>
                  Hủy sửa
                </button>
              )}
              {action.result && <Notice {...action.result} />}
            </div>
          </fieldset>
        </form>
        <aside
          className="tc38-evidence-card tc38-evidence-side"
          aria-label="Xem trước thẻ học liệu"
        >
          <div className="tc38-card-title">
            <h3>Xem trước thẻ học liệu</h3>
            <p>Chưa công bố. Chỉ xem bố cục của nội dung đang nhập.</p>
          </div>
          {uploaded && (preview || keep) ? (
            kind === 'image' ? (
              <img
                className="w-full max-h-72 object-contain"
                alt="Ảnh học liệu xem trước"
                src={preview || '/api/media/' + existing!.id + '/file'}
              />
            ) : (
              <video
                className="w-full max-h-72 bg-black"
                controls
                playsInline
                preload="metadata"
                src={preview || '/api/media/' + existing!.id + '/file'}
              />
            )
          ) : (
            <div className="tc38-media-cover" data-kind={kind}>
              <UiIcon
                name={kind === 'video' ? 'play' : kind === 'course' ? 'book' : 'grid'}
                size={31}
              />
              <span>
                {kind === 'video'
                  ? 'VIDEO'
                  : kind === 'course'
                    ? 'KHÓA HỌC'
                    : kind === 'image'
                      ? 'ẢNH HỌC LIỆU'
                      : 'BÀI KIỂM TRA'}
              </span>
            </div>
          )}
          <div className="tc38-media-draft">
            <Pill tone={visibility === 'enrolled' ? 'amber' : 'green'}>
              {visibility === 'enrolled' ? 'Dành cho lớp' : 'Công khai'}
            </Pill>
            <h4>{title.trim() || 'Tiêu đề học liệu'}</h4>
            <p>{desc.trim() || 'Mô tả học liệu sẽ hiện ở đây.'}</p>
          </div>
          <div className="tc38-evidence-privacy">
            <UiIcon name="shield" size={18} />
            <p>
              Chỉ công bố sau khi quản trị viên duyệt. Liên kết thật không được tải trong khung xem
              trước.
            </p>
          </div>
        </aside>
      </div>
      <div className="mt-4">
        {!remote.data ? (
          <Load error={remote.error} reload={remote.reload} />
        ) : remote.data.length ? (
          <ul className="grid gap-3">
            {remote.data.map((m) => {
              const [l, tone] = mediaTone[m.status as 'pending'];
              return (
                <li
                  key={m.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-bold break-words">{m.title}</p>
                    <p className="text-xs text-slate-500">
                      {m.kind === 'course'
                        ? m.lessons.length + ' bài học'
                        : m.kind === 'assessment'
                          ? 'Bài kiểm tra'
                          : m.kind === 'image'
                            ? 'Ảnh học liệu'
                            : 'Video'}{' '}
                      · {m.visibility === 'enrolled' ? 'Dành cho lớp đã đăng ký' : 'Miễn phí'}
                      {m.subjectName ? ' · ' + m.subjectName : ''}
                    </p>
                    <p className="mt-1">
                      <Pill tone={tone}>{l}</Pill>
                    </p>
                    {m.adminNote && (
                      <p className="mt-1 text-xs text-rose-800">Quản trị viên: {m.adminNote}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button className={outline} disabled={action.busy} onClick={() => edit(m)}>
                      Sửa
                    </button>
                    <button
                      className={danger}
                      disabled={action.busy}
                      onClick={() => {
                        if (window.confirm('Xóa nội dung này?'))
                          void action.run(
                            () => api('/tutor/media/' + m.id, json('DELETE')),
                            'Đã xóa.',
                          );
                      }}
                    >
                      Xóa
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Place>
            Chưa đăng nội dung nào. Bắt đầu bằng ảnh, video, khóa học hoặc bài kiểm tra.
          </Place>
        )}
      </div>
    </Pane>
  );
}
export function TutorTrust({ user }: { user: User }) {
  const v = useRemote<Verification>('/tutor/verification'),
    action = useAction(v.reload);
  const st = v.data?.status;
  return (
    <>
      <PageHead
        eyebrow="XÁC MINH & UY TÍN"
        title="Hồ sơ xác minh và nội dung học thử"
        desc="Hoàn thiện minh chứng để quản trị viên duyệt chính xác. Hồ sơ được duyệt mới hiển thị công khai cho phụ huynh và học sinh."
        side={
          st && (
            <Pill tone={st === 'approved' ? 'green' : st === 'rejected' ? 'red' : 'amber'}>
              {st === 'approved' ? 'Đã duyệt' : st === 'rejected' ? 'Cần bổ sung' : 'Chờ duyệt'}
            </Pill>
          )
        }
      />
      {!v.data ? (
        <Load error={v.error} reload={v.reload} />
      ) : (
        <Pane
          title="Danh sách kiểm tra hồ sơ"
          aside={
            <Link className={sublink} to={'/' + user.role + '/profile'}>
              Chỉnh sửa hồ sơ →
            </Link>
          }
        >
          {v.data.note && (
            <div className="mb-3">
              <Notice
                error={st === 'rejected'}
                message={'Phản hồi từ quản trị viên: ' + v.data.note}
              />
            </div>
          )}
          <ul className="tc38-vet-check grid gap-2 sm:grid-cols-2">
            {v.data.items.map((i) => (
              <li
                key={i.key}
                className={
                  'flex items-start gap-2 rounded-md border p-3 text-sm ' +
                  (i.ok
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : i.required
                      ? 'border-rose-200 bg-rose-50/60'
                      : 'border-slate-200')
                }
              >
                <span aria-hidden="true" className="mt-0.5 font-black">
                  {i.ok ? '✓' : i.required ? '✗' : '○'}
                </span>
                <div>
                  <p className="font-semibold">
                    {i.label}
                    {!i.required && (
                      <span className="font-normal text-slate-500"> · khuyến nghị</span>
                    )}
                  </p>
                  {i.verified !== undefined && i.ok && (
                    <p className="text-xs">
                      {i.verified ? 'Đã được quản trị viên xác minh' : 'Chờ quản trị viên xác minh'}
                    </p>
                  )}
                  {!i.ok && i.hint && <p className="text-xs text-slate-600">{i.hint}</p>}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              className={button}
              disabled={!v.data.readyToSubmit || action.busy}
              onClick={() =>
                void action.run(
                  () => api('/tutor/submit-review', json('POST', {})),
                  'Đã gửi hồ sơ cho quản trị viên.',
                )
              }
            >
              {v.data.submittedAt ? 'Gửi duyệt lại' : 'Gửi duyệt hồ sơ'}
            </button>
            {v.data.submittedAt && (
              <span className="text-xs text-slate-500">
                Gửi lần cuối {vnDate(v.data.submittedAt)}
              </span>
            )}
            {!v.data.readyToSubmit && (
              <span className="text-xs text-rose-700">
                Hoàn thành các mục bắt buộc (✗) để gửi duyệt.
              </span>
            )}
            {action.result && <Notice {...action.result} />}
          </div>
        </Pane>
      )}
      <Documents onChange={v.reload} />
      <Link className={button} to="/tutor/learning">
        Mở quản lý học liệu và bài kiểm tra
      </Link>
    </>
  );
}
