import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, json, safeExternalUrl, type User } from './api';
import {
  button,
  outline,
  field,
  PageHead,
  Pane,
  Label,
  Place,
  Load,
  Notice,
  useAction,
  useRemote,
  vnDate,
} from './kit';
import './ui-study-groups.css';
import { RecallMessage, recalledText } from './RecallMessage';
type Group = {
  id: number;
  title: string;
  description: string;
  owner: string;
  ownerId: number;
  subject: string;
  subjectId: number;
  courseId: number | null;
  memberState: 'invited' | 'accepted' | null;
};
type Kind = 'chat' | 'material' | 'assignment';
type Entry = {
  id: number;
  kind: Kind;
  title: string;
  body: string | null;
  recalled?: boolean | number;
  link?: string | null;
  due?: string | null;
  createdAt: string;
  author: string;
  authorId: number | null;
};
type Member = { id: number; name: string; state: 'invited' | 'accepted' | 'declined' };
type GroupState = { group: Group; entries: Entry[]; members: Member[] };
type Options = {
  courses: { id: number; title: string }[];
  subjects: { id: number; name: string }[];
};
const root = '/study-groups',
  reports = '/admin/study-groups/reports';
const kinds = { chat: 'Tin nhắn', material: 'Tài liệu', assignment: 'Yêu cầu / bài tập' };
const reasons = {
  harassment: 'Quấy rối hoặc xúc phạm',
  spam: 'Nội dung rác',
  off_platform: 'Giao dịch ngoài hệ thống',
  privacy: 'Thông tin cá nhân không phù hợp',
  other: 'Vi phạm khác',
};
const memberLabel = {
  invited: 'Chờ học viên trả lời',
  accepted: 'Thành viên',
  declined: 'Đã từ chối',
};
const dateTime = (s: string) => vnDate(s) + ' ' + s.slice(11, 16);
function Submit({ children, busy }: { children: string; busy: boolean }) {
  return (
    <button type="submit" className={button} disabled={busy}>
      {children}
    </button>
  );
}
function Result({ value }: { value?: { message: string; error?: boolean } }) {
  return value ? <Notice {...value} /> : null;
}
function ReportEntry({ path, item }: { path: string; item: Entry }) {
  const a = useAction(),
    [open, setOpen] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (
      await a.run(
        () =>
          api(
            path + '/entries/' + item.id + '/report',
            json('POST', { reason: f.get('reason'), description: f.get('description') }),
          ),
        'Đã gửi báo cáo đến bộ phận An toàn.',
      )
    )
      setOpen(false);
  }
  return (
    <div className="study-report">
      {open ? (
        <form
          aria-label={'Báo cáo ' + kinds[item.kind].toLowerCase()}
          onSubmit={send}
          className="space-y-2"
        >
          <Label title="Lý do báo cáo">
            <select name="reason" className={field}>
              {Object.entries(reasons).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Label>
          <Label title="Mô tả vi phạm">
            <textarea name="description" className={field} required minLength={6} maxLength={600} />
          </Label>
          <small>Quản trị An toàn chỉ thấy mục bị báo cáo và mô tả kèm theo.</small>
          <div className="flex flex-wrap gap-2">
            <Submit busy={a.busy}>Gửi báo cáo</Submit>
            <button type="button" className={outline} onClick={() => setOpen(false)}>
              Hủy
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="study-link" onClick={() => setOpen(true)}>
          Báo cáo {kinds[item.kind].toLowerCase()}
        </button>
      )}
      <Result value={a.result} />
    </div>
  );
}
function Create({ done }: { done: (id: number) => void }) {
  const o = useRemote<Options>(root + '/options'),
    a = useAction(),
    [type, setType] = useState<'subject' | 'course'>('subject');
  async function make(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await a.run(async () => {
      const g = await api<{ id: number }>(
        root,
        json('POST', {
          title: f.get('title'),
          description: f.get('description'),
          [type + 'Id']: Number(f.get('scopeId')),
        }),
      );
      done(g.id);
    });
  }
  return (
    <Pane title="Tạo nhóm học">
      {!o.data ? (
        <Load error={o.error} reload={o.reload} />
      ) : (
        <form className="study-grid" onSubmit={make}>
          <Label title="Tên nhóm">
            <input name="title" className={field} required minLength={2} maxLength={120} />
          </Label>
          <Label title="Loại nhóm">
            <select
              className={field}
              value={type}
              onChange={(e) => setType(e.target.value as 'subject' | 'course')}
            >
              <option value="subject">Theo môn học</option>
              <option value="course">Theo khóa học đã mở</option>
            </select>
          </Label>
          <Label title={type === 'subject' ? 'Môn của gia sư' : 'Khóa học của gia sư'}>
            <select key={type} className={field} name="scopeId" defaultValue="" required>
              <option value="" disabled>
                {type === 'subject' ? 'Chọn môn học' : 'Chọn khóa học'}
              </option>
              {type === 'subject'
                ? o.data.subjects.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))
                : o.data.courses.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
            </select>
          </Label>
          <Label title="Mô tả">
            <textarea className={field} name="description" maxLength={600} rows={2} />
          </Label>
          <div>
            <Submit busy={a.busy}>Tạo nhóm</Submit>
          </div>
        </form>
      )}
      <Result value={a.result} />
    </Pane>
  );
}
function InviteCard({ g, done }: { g: Group; done: (accept: boolean) => void }) {
  const a = useAction();
  const answer = (accepted: boolean) =>
    void a.run(async () => {
      await api(root + '/' + g.id + '/invitation', json('POST', { accepted }));
      done(accepted);
    });
  return (
    <Pane title="Lời mời vào nhóm">
      <p className="break-words">
        {g.owner} mời bạn tham gia <strong>{g.title}</strong> · {g.subject}.
      </p>
      <p className="study-muted mt-2 text-sm">
        Chỉ người đã chấp nhận mới có thể đọc tin và học liệu. Quản trị An toàn có thể xử lý mục bị
        báo cáo.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={button} disabled={a.busy} onClick={() => answer(true)}>
          Chấp nhận
        </button>
        <button className={outline} disabled={a.busy} onClick={() => answer(false)}>
          Từ chối
        </button>
      </div>
      <Result value={a.result} />
    </Pane>
  );
}
function Members({
  path,
  g,
  members,
  owner,
  reload,
}: {
  path: string;
  g: Group;
  members: Member[];
  owner: boolean;
  reload: () => void;
}) {
  const a = useAction(reload),
    [remove, setRemove] = useState<number | null>(null);
  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (
      await a.run(
        () => api(path + '/invite', json('POST', { email: f.get('email') })),
        'Đã xử lý lời mời.',
      )
    )
      form.reset();
  }
  return (
    <Pane title="Thành viên">
      <p>
        <strong>{g.owner}</strong> <span className="study-muted">· Gia sư phụ trách</span>
      </p>
      {owner && (
        <form aria-label="Mời học viên" onSubmit={invite} className="mt-3 space-y-2">
          <Label title="Email chính xác của học viên">
            <input className={field} name="email" type="email" maxLength={255} required />
          </Label>
          {g.courseId && (
            <p className="study-muted text-sm">Chỉ mời được học viên đã đăng ký khóa này.</p>
          )}
          <Submit busy={a.busy}>Gửi lời mời</Submit>
        </form>
      )}
      <ul className="study-members">
        {members.map((m) => (
          <li key={m.id}>
            <span className="break-words">
              {m.name} <small>{memberLabel[m.state]}</small>
            </span>
            {owner &&
              m.state !== 'declined' &&
              (remove === m.id ? (
                <span className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={outline}
                    disabled={a.busy}
                    onClick={() =>
                      void a.run(async () => {
                        await api(path + '/members/' + m.id, json('DELETE'));
                        setRemove(null);
                      }, 'Đã gỡ quyền truy cập nhóm.')
                    }
                  >
                    Xác nhận gỡ
                  </button>
                  <button type="button" className={outline} onClick={() => setRemove(null)}>
                    Giữ lại
                  </button>
                </span>
              ) : (
                <button type="button" className="study-link" onClick={() => setRemove(m.id)}>
                  {m.state === 'invited' ? 'Rút lời mời' : 'Gỡ khỏi nhóm'}
                </button>
              ))}
          </li>
        ))}
      </ul>
      {!members.length && (
        <p className="study-muted mt-3 text-sm">Chưa có học viên trong danh sách.</p>
      )}
      <Result value={a.result} />
    </Pane>
  );
}
function Room({ id, user }: { id: number; user: User }) {
  const path = root + '/' + id;
  const r = useRemote<GroupState>(path),
    send = useAction(r.reload),
    post = useAction(r.reload);
  const [status, setStatus] = useState<'connecting' | 'live' | 'retry'>('connecting'),
    [chatMode, setChatMode] = useState(true);
  const [kind, setKind] = useState<'material' | 'assignment'>('material');
  const log = useRef<HTMLOListElement>(null),
    stick = useRef(true);
  const loaded = !!r.data;
  useEffect(() => {
    if (!loaded) return;
    const e = new EventSource('/api' + path + '/live');
    e.onopen = () => setStatus('live');
    e.onerror = () => {
      setStatus('retry');
      r.reload();
    };
    e.addEventListener('refresh', r.reload);
    return () => e.close();
  }, [path, r.reload, loaded]);
  const tail = r.data?.entries.filter((x) => x.kind === 'chat').at(-1)?.id;
  useEffect(() => {
    if (log.current && stick.current) log.current.scrollTop = log.current.scrollHeight;
  }, [tail, chatMode]);
  if (!r.data) return <Load error={r.error} reload={r.reload} />;
  const { group: g, members, entries } = r.data,
    owner = user.id === g.ownerId;
  const chat = entries.filter((x) => x.kind === 'chat'),
    work = entries.filter((x) => x.kind !== 'chat');
  async function talk(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (
      await send.run(() =>
        api(path + '/entries', json('POST', { kind: 'chat', body: f.get('body') })),
      )
    ) {
      form.reset();
      stick.current = true;
    }
  }
  async function share(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (
      await post.run(
        () =>
          api(
            path + '/entries',
            json('POST', {
              kind,
              title: f.get('title'),
              body: f.get('body'),
              link: f.get('link') || undefined,
              ...(kind === 'assignment' && f.get('due') ? { due: f.get('due') } : {}),
            }),
          ),
        'Đã đăng nội dung.',
      )
    )
      form.reset();
  }
  return (
    <div className="study-page">
      <section className="tc-work-heading p-4 sm:p-6">
        <h2 className="text-2xl font-bold break-words">{g.title}</h2>
        <p className="study-muted">
          {g.subject} · {g.courseId ? 'Nhóm khóa học' : 'Nhóm môn học'}
        </p>
        {g.description && <p className="mt-2 break-words">{g.description}</p>}
      </section>
      <div className="study-room-grid">
        <div className="min-w-0">
          <Pane
            title="Không gian nhóm"
            aside={
              <span
                className={'study-status ' + (status === 'live' ? 'study-status-live' : '')}
                role="status"
              >
                {status === 'live'
                  ? 'Đang kết nối trực tiếp'
                  : status === 'retry'
                    ? 'Đang kết nối lại'
                    : 'Đang mở kết nối…'}
              </span>
            }
          >
            <div className="study-tabs" aria-label="Nội dung nhóm">
              <button
                type="button"
                className={outline}
                aria-pressed={chatMode}
                onClick={() => setChatMode(true)}
              >
                Trao đổi
              </button>
              <button
                type="button"
                className={outline}
                aria-pressed={!chatMode}
                onClick={() => setChatMode(false)}
              >
                Tài liệu và bài tập
              </button>
            </div>
            {chatMode ? (
              <>
                <ol
                  className="study-chat"
                  role="log"
                  aria-label="Tin nhắn nhóm"
                  ref={log}
                  onScroll={(e) => {
                    const o = e.currentTarget;
                    stick.current = o.scrollHeight - o.scrollTop - o.clientHeight < 80;
                  }}
                >
                  {!chat.length && (
                    <li>
                      <Place>Chưa có tin nhắn. Hãy bắt đầu trao đổi về bài học.</Place>
                    </li>
                  )}
                  {chat.map((x) => (
                    <li key={x.id} className={x.authorId === user.id ? 'is-own' : ''}>
                      <article>
                        <header>
                          <strong>{x.author}</strong>
                          <small>{dateTime(x.createdAt)}</small>
                        </header>
                        <p className={x.recalled ? 'study-body tc-recall-muted' : 'study-body'}>
                          {x.recalled ? recalledText : x.body}
                        </p>
                        {!x.recalled &&
                          (x.authorId === user.id ? (
                            <RecallMessage
                              url={path + '/entries/' + x.id + '/recall'}
                              refresh={r.reload}
                            />
                          ) : (
                            <ReportEntry item={x} path={path} />
                          ))}
                      </article>
                    </li>
                  ))}
                </ol>
                <form onSubmit={talk} className="study-compose">
                  <Label title="Tin nhắn">
                    <textarea
                      name="body"
                      className={field}
                      rows={2}
                      maxLength={2000}
                      required
                      placeholder="Nhập nội dung chia sẻ với nhóm…"
                    />
                  </Label>
                  <Submit busy={send.busy}>Gửi tin nhắn</Submit>
                </form>
                <Result value={send.result?.error ? send.result : undefined} />
              </>
            ) : (
              <div className="space-y-3">
                {owner && (
                  <details className="study-post">
                    <summary>Đăng tài liệu hoặc bài tập</summary>
                    <form onSubmit={share} className="study-grid mt-3">
                      <Label title="Loại nội dung">
                        <select
                          className={field}
                          value={kind}
                          onChange={(e) => setKind(e.target.value as 'material' | 'assignment')}
                        >
                          <option value="material">Tài liệu</option>
                          <option value="assignment">Yêu cầu / bài tập</option>
                        </select>
                      </Label>
                      <Label title="Tiêu đề">
                        <input
                          className={field}
                          name="title"
                          minLength={2}
                          maxLength={120}
                          required
                        />
                      </Label>
                      <Label title="Đường dẫn HTTPS">
                        <input
                          className={field}
                          name="link"
                          type="url"
                          placeholder="https://…"
                          maxLength={1200}
                          required={kind === 'material'}
                        />
                      </Label>
                      {kind === 'assignment' && (
                        <Label title="Hạn nộp">
                          <input className={field} name="due" type="date" />
                        </Label>
                      )}
                      <Label title="Nội dung yêu cầu">
                        <textarea
                          className={field}
                          name="body"
                          required={kind === 'assignment'}
                          rows={3}
                          maxLength={2000}
                        />
                      </Label>
                      <div>
                        <Submit busy={post.busy}>Đăng nội dung</Submit>
                      </div>
                    </form>
                    <Result value={post.result} />
                  </details>
                )}
                {!work.length && <Place>Chưa đăng tài liệu hoặc bài tập.</Place>}
                {work.map((x) => (
                  <article className="study-resource" key={x.id}>
                    <div className="study-kicker">{kinds[x.kind]}</div>
                    <h3 className="break-words font-bold">{x.title}</h3>
                    <p className="study-muted text-sm">
                      {x.author} · {dateTime(x.createdAt)}
                      {x.due ? ' · Hạn nộp ' + vnDate(x.due) : ''}
                    </p>
                    {x.body && <p className="study-body mt-1">{x.body}</p>}
                    {safeExternalUrl(x.link) && (
                      <a
                        className="study-link mt-2 block"
                        href={safeExternalUrl(x.link)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        Mở tài liệu ngoài LearnBridge
                      </a>
                    )}
                    {x.authorId !== user.id && <ReportEntry item={x} path={path} />}
                  </article>
                ))}
              </div>
            )}
            <p className="study-muted mt-3 text-sm">
              Chỉ thành viên được xem nội dung. Quản trị An toàn chỉ xem mục được báo cáo, không đọc
              lịch sử nhóm.
            </p>
          </Pane>
        </div>
        <Members path={path} g={g} members={members} owner={owner} reload={r.reload} />
      </div>
    </div>
  );
}
export function StudyGroups({ user }: { user: User }) {
  const [p, setP] = useSearchParams(),
    selected = Number(p.get('group') || 0),
    list = useRemote<Group[]>(root);
  const g = list.data?.find((x) => x.id === selected),
    [form, setForm] = useState(false),
    owner = user.role === 'tutor';
  const select = (id: number) => setP(id ? { group: String(id) } : {});
  return (
    <div className="study-page">
      <PageHead
        eyebrow={owner ? 'GIA SƯ' : 'HỌC VIÊN / PHỤ HUYNH'}
        title="Nhóm học"
        desc="Trao đổi, nhận tài liệu và theo dõi yêu cầu của từng môn hoặc khóa học."
        side={
          owner && (
            <button
              className={button}
              type="button"
              onClick={() => setForm(!form)}
              aria-expanded={form}
            >
              {form ? 'Đóng biểu mẫu' : 'Tạo nhóm học'}
            </button>
          )
        }
      />
      {form && owner && (
        <Create
          done={(id) => {
            select(id);
            list.reload();
            setForm(false);
          }}
        />
      )}
      <Pane
        title="Nhóm của tôi"
        aside={
          <button type="button" className={outline} onClick={list.reload}>
            Tải lại danh sách
          </button>
        }
      >
        {!list.data ? (
          <Load error={list.error} reload={list.reload} />
        ) : list.data.length === 0 ? (
          <Place>
            {owner
              ? 'Chưa có nhóm. Tạo một nhóm cho môn hoặc khóa học của bạn.'
              : 'Chưa có nhóm hoặc lời mời tham gia.'}
          </Place>
        ) : (
          <ul className="study-list">
            {list.data.map((x) => (
              <li key={x.id}>
                <button
                  className="study-choice"
                  type="button"
                  aria-pressed={selected === x.id}
                  onClick={() => select(x.id)}
                >
                  <strong>{x.title}</strong>
                  <small>
                    {x.subject} · {x.courseId ? 'Khóa học' : 'Môn học'}
                    {x.memberState === 'invited' ? ' · Lời mời mới' : ''}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Pane>
      {g?.memberState === 'invited' ? (
        <InviteCard
          key={g.id}
          g={g}
          done={(accept) => {
            if (!accept) select(0);
            list.reload();
          }}
        />
      ) : g ? (
        <Room key={g.id} id={g.id} user={user} />
      ) : (
        selected > 0 &&
        list.data && <Place>Không có nhóm này trong danh sách tài khoản của bạn.</Place>
      )}
    </div>
  );
}
export default StudyGroups;
type Report = {
  id: number;
  entryId: number;
  reason: keyof typeof reasons;
  description: string;
  status: 'open' | 'resolved' | 'dismissed';
  decisionNote: string;
  createdAt: string;
  closedAt: string | null;
  kind: Kind;
  title: string;
  body: string;
  link: string | null;
  due: string | null;
  hidden: number;
  groupTitle: string;
  author: string;
  reporter: string | null;
};
const decisions = { open: 'Chờ xử lý', resolved: 'Đã ẩn nội dung', dismissed: 'Bác báo cáo' };
function Case({ r, reload }: { r: Report; reload: () => void }) {
  const a = useAction(reload);
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const p = new FormData(e.currentTarget);
    await a.run(
      () =>
        api(
          reports + '/' + r.id,
          json('PATCH', {
            decision: p.get('decision'),
            note: p.get('note'),
            confirm: p.get('confirm') === 'on',
          }),
        ),
      'Đã lưu quyết định.',
    );
  }
  return (
    <Pane title={'Báo cáo #' + r.id + ' · ' + decisions[r.status]}>
      <p className="text-sm break-words">
        <strong>{r.groupTitle}</strong> · {kinds[r.kind]} #{r.entryId} · {dateTime(r.createdAt)}
      </p>
      <p className="mt-1 text-sm study-muted">
        Người gửi báo cáo: {r.reporter || 'Tài khoản không còn hoạt động'} · {reasons[r.reason]}
      </p>
      <p className="study-body mt-1">{r.description}</p>
      <details className="study-post mt-3">
        <summary>Bằng chứng · chỉ mục được báo cáo</summary>
        <p className="mt-2 text-sm study-muted">
          Tác giả: {r.author}
          {r.hidden ? ' · Đã bị ẩn trong nhóm' : ''}
        </p>
        {r.title && <h3 className="font-bold break-words">{r.title}</h3>}
        {r.body && <p className="study-body mt-1">{r.body}</p>}
        {r.link && <p className="mt-2 break-all text-sm">Liên kết trong báo cáo: {r.link}</p>}
        {r.due && <p className="text-sm">Hạn nộp: {vnDate(r.due)}</p>}
      </details>
      {r.status === 'open' ? (
        <form onSubmit={decide} className="mt-3 space-y-2">
          <Label title="Quyết định">
            <select className={field} name="decision">
              <option value="hide">Ẩn nội dung vi phạm</option>
              <option value="dismiss">Bác báo cáo</option>
            </select>
          </Label>
          <Label title="Lý do xử lý">
            <textarea className={field} name="note" required minLength={6} maxLength={400} />
          </Label>
          <label className="flex gap-2 items-start text-sm">
            <input type="checkbox" className="mt-1" name="confirm" required />
            Tôi xác nhận chỉ xử lý nội dung được báo cáo.
          </label>
          <Submit busy={a.busy}>Lưu quyết định</Submit>
          <Result value={a.result} />
        </form>
      ) : (
        <p className="study-body mt-1 text-sm">
          {r.closedAt && dateTime(r.closedAt) + ' · '}
          {r.decisionNote}
        </p>
      )}
    </Pane>
  );
}
export function AdminStudyGroups() {
  const r = useRemote<Report[]>(reports),
    [all, setAll] = useState(false),
    visible = (r.data || []).filter((x) => all || x.status === 'open');
  return (
    <div className="study-page">
      <PageHead
        eyebrow="QUẢN TRỊ / AN TOÀN"
        title="Báo cáo nhóm học"
        desc="Xem từng nội dung được báo cáo; không đọc toàn bộ lịch sử nhóm."
        side={
          <button className={outline} onClick={r.reload}>
            Làm mới
          </button>
        }
      />
      <div className="study-tabs">
        <button className={outline} aria-pressed={!all} onClick={() => setAll(false)}>
          Chờ xử lý
        </button>
        <button className={outline} aria-pressed={all} onClick={() => setAll(true)}>
          Tất cả
        </button>
      </div>
      {!r.data ? (
        <Load error={r.error} reload={r.reload} />
      ) : !visible.length ? (
        <Place>Không có báo cáo phù hợp.</Place>
      ) : (
        visible.map((x) => <Case key={x.id} r={x} reload={r.reload} />)
      )}
    </div>
  );
}
