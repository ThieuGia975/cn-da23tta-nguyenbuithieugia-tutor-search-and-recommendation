import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, errorText, json, type User } from './api';
import {
  Label,
  Load,
  Notice,
  Place,
  button,
  field,
  outline,
  useAction,
  useRemote,
  fileToBase64,
  vnDate,
} from './kit';
import { ReportButton, type ReportScope } from './Trust';
import './ui-messages.css';
import { RecallMessage, recalledText, recalledImage } from './RecallMessage';
import {
  AssistantChip,
  AssistantReply,
  assistantExamples,
  assistantGreeting,
  useAssistant,
} from './AssistantChat';

export function ChatWidget({ user }: { user: User | null }) {
  const loc = useLocation();
  if (loc.pathname === '/assistant' || /\/(student|tutor)\/messages(?:\/|$)/.test(loc.pathname))
    return null;
  return <ChatWidgetSession key={user?.id ?? 'guest'} />;
}
function ChatWidgetSession() {
  const [open, setOpen] = useState(false),
    chat = useAssistant();
  const transcript = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    launcher = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    launcher.current?.focus();
  }
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    const e = transcript.current,
      last = e?.querySelector('[data-latest-turn]');
    if (e && open)
      e.scrollTop = last
        ? e.scrollTop + last.getBoundingClientRect().top - e.getBoundingClientRect().top - 10
        : 0;
  }, [open, chat.turns.length, chat.pending]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void chat.send(chat.draft);
  };
  return (
    <div className="tc-chat-widget fixed right-3 bottom-3 z-50 sm:right-5 sm:bottom-5">
      {open && (
        <section
          role="dialog"
          aria-label="Chatbot LearnBridge"
          className="mb-3 flex h-[min(560px,calc(100dvh-110px))] w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        >
          <header className="tc38-chat-assist-head">
            <div>
              <span aria-hidden="true">
                <ChatIcon name="chat" size={19} />
              </span>
              <div>
                <p className="text-sm font-extrabold">Trợ lý LearnBridge</p>
                <p className="text-[11px]">Gợi ý theo dữ liệu LearnBridge</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                className="rounded px-2 py-1 text-xs hover:bg-white/20"
                type="button"
                onClick={() => {
                  chat.reset();
                  input.current?.focus();
                }}
                aria-label="Xóa cuộc trò chuyện"
              >
                Xóa
              </button>
              <button
                type="button"
                className="rounded px-2 py-1 text-lg hover:bg-white/20"
                aria-label="Đóng chatbot"
                onClick={close}
              >
                ×
              </button>
            </div>
          </header>
          <div
            ref={transcript}
            role="log"
            aria-live="polite"
            aria-label="Cuộc trò chuyện với trợ lý"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3 text-sm"
          >
            {!chat.turns.length && (
              <div className="space-y-2">
                <p>{assistantGreeting}</p>
                <div className="flex flex-wrap gap-1.5">
                  {assistantExamples.map((s) => (
                    <AssistantChip key={s} text={s} onClick={() => void chat.send(s)} />
                  ))}
                </div>
              </div>
            )}
            {chat.turns.map((turn, i) => (
              <div
                className="space-y-2"
                key={i}
                data-latest-turn={i === chat.turns.length - 1 ? true : undefined}
              >
                <p className="ml-auto w-fit max-w-[90%] break-words whitespace-pre-wrap rounded-md bg-brand px-3 py-2 text-white">
                  {turn.message}
                </p>
                {turn.result && (
                  <AssistantReply
                    result={turn.result}
                    pending={chat.pending}
                    send={chat.send}
                    onNavigate={close}
                  />
                )}
              </div>
            ))}
            {chat.pending && (
              <p className="text-xs text-slate-600" role="status">
                Đang trả lời…
              </p>
            )}
            {chat.error && (
              <p className="text-xs text-red-800" role="alert">
                {chat.error}
              </p>
            )}
          </div>
          <form
            onSubmit={submit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
          >
            <input
              ref={input}
              aria-label="Nhập câu hỏi"
              className={field + ' min-w-0'}
              maxLength={500}
              value={chat.draft}
              onChange={(e) => chat.setDraft(e.target.value)}
              placeholder="Ví dụ: Toán ở Trà Vinh"
            />
            <button className={button} disabled={chat.pending || !chat.draft.trim()}>
              Gửi
            </button>
          </form>
          <p className="px-3 pb-2 text-[11px] text-slate-600">
            Không nhập mật khẩu hoặc thông tin cá nhân.{' '}
            <Link to="/assistant" onClick={close} className="font-semibold text-blue-800 underline">
              Mở trợ lý toàn màn hình
            </Link>
          </p>
        </section>
      )}
      <button
        ref={launcher}
        type="button"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="ml-auto flex items-center gap-2 rounded-full bg-[#bd5000] px-4 py-3 text-sm font-extrabold text-white shadow-lg hover:bg-[#963e00] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        <ChatIcon name="chat" size={19} />
        <span className="hidden sm:inline">Hỏi trợ lý</span>
        <span className="sm:hidden sr-only">Mở chatbot</span>
      </button>
    </div>
  );
}
type Conv = {
  id: number;
  otherName: string;
  otherTutorId: number | null;
  lastText: string | null;
  lastAt: string | null;
  unread: number;
};
type Msg = {
  id: number;
  senderId: number;
  senderName: string;
  text: string | null;
  recalled?: boolean | number;
  createdAt: string;
};
type Attachment = {
  id: number;
  senderId: number;
  name: string | null;
  mime: string | null;
  bytes: number | null;
  recalled?: boolean | number;
  createdAt: string;
};
type Booking = {
  id: number;
  tutorName: string;
  studentName: string;
  subjectName: string;
  status: string;
  message?: string;
  date?: string;
  time?: string;
  createdAt?: string;
};
type State = { online: boolean; seenId: number };
type Connection = 'connecting' | 'ws' | 'sse' | 'poll';
const connections: Record<Connection, string> = {
  connecting: 'Đang kết nối…',
  ws: 'Trực tiếp',
  sse: 'Trực tiếp (dự phòng)',
  poll: 'Cập nhật định kỳ',
};
const chatMoment = (s: string) => {
  const x = String(s);
  return vnDate(x) + (x.length >= 16 ? ' · ' + x.slice(11, 16) : '');
};
function useLive(scope: ReportScope, id: number, path: string, onChange: (type: string) => void) {
  const [link, setLink] = useState<Connection>('connecting'),
    handler = useRef(onChange);
  handler.current = onChange;
  useEffect(() => {
    let ws: WebSocket | undefined,
      sse: EventSource | undefined,
      closed = false,
      timer: number | undefined,
      connected = false;
    setLink('connecting');
    const got = (event: string) => {
      try {
        const arg = JSON.parse(event);
        if (typeof arg.type === 'string') handler.current(arg.type);
      } catch {
        /* invalid event */
      }
    };
    const fallback = () => {
      if (closed || sse) return;
      window.clearTimeout(timer);
      if (!window.EventSource) {
        setLink('poll');
        return;
      }
      sse = new EventSource('/api' + path + '/live');
      sse.onopen = () => {
        if (!closed) {
          setLink('sse');
          handler.current('connected');
        }
      };
      sse.onmessage = (e) => got(e.data);
      sse.onerror = () => {
        if (!closed) setLink('poll');
      };
    };
    try {
      ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/chat/ws',
      );
      timer = window.setTimeout(() => {
        if (!connected) {
          ws?.close();
          fallback();
        }
      }, 3500);
      ws.onopen = () => ws?.send(JSON.stringify({ type: 'subscribe', scope, threadId: id }));
      ws.onmessage = (e) => {
        try {
          const x = JSON.parse(String(e.data));
          if (x.type === 'connected') {
            connected = true;
            window.clearTimeout(timer);
            if (!closed) setLink('ws');
          }
          if (x.type === 'error') {
            ws?.close();
            fallback();
            return;
          }
          got(String(e.data));
        } catch {
          /* invalid event */
        }
      };
      ws.onerror = fallback;
      ws.onclose = fallback;
    } catch {
      fallback();
    }
    return () => {
      closed = true;
      window.clearTimeout(timer);
      sse?.close();
      ws?.close();
    };
  }, [scope, id, path]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') handler.current('connected');
    };
    const interval = window.setInterval(refresh, link === 'ws' || link === 'sse' ? 30_000 : 7_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [link]);
  return link;
}
const chatIcons = {
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.4-3.3a8.5 8.5 0 1 1 14.6-5.2Z" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4 4" />
    </>
  ),
  back: <path d="m14 5-7 7 7 7" />,
  send: (
    <>
      <path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" />
    </>
  ),
  clip: <path d="m20 13-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 1 1-3-3l8.5-8.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  photo: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m3 16 6-5 3 3 3-3 6 6" />
      <circle cx="15.5" cy="8" r="1" />
    </>
  ),
  arrow: <path d="M5 12h13m-5-5 5 5-5 5" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  check: <path d="m5 12 4 4 10-10" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
};
function ChatIcon({ name, size = 18 }: { name: keyof typeof chatIcons; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {chatIcons[name]}
    </svg>
  );
}
const statusText: Record<string, string> = {
  pending: 'Chờ xác nhận',
  accepted: 'Đã xác nhận',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
  rejected: 'Đã từ chối',
};
const warm = ['#e3edff', '#dcf0eb', '#f0e9fb', '#f8eddf'];
function ChatAvatar({ name, online = false }: { name: string; online?: boolean }) {
  const key = Array.from(name.trim()).reduce((n, c) => n + c.charCodeAt(0), 0) % warm.length;
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((i) => i[0]?.toUpperCase())
      .join('') || 'TC';
  return (
    <span className="tc-msg-avatar" style={{ backgroundColor: warm[key] }} aria-hidden="true">
      {initials}
      {online && <i />}
    </span>
  );
}
function LocalAttachment({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    setSrc('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSrc(reader.result);
    };
    reader.readAsDataURL(file);
    return () => {
      reader.onload = null;
      if (reader.readyState === 1) reader.abort();
    };
  }, [file]);
  return src ? (
    <img className="tc38-msg-preview" src={src} alt="Xem trước ảnh đính kèm" />
  ) : (
    <ChatIcon name="photo" />
  );
}
function useNarrowMessages() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return mobile;
}
const toThread = (role: string, scope: ReportScope, id?: number) =>
  '/' +
  role +
  '/messages' +
  (scope === 'direct' ? '?tab=direct' + (id ? '&chat=' + id : '') : id ? '?booking=' + id : '');
type Snapshot = { id: number; online?: boolean; lastText?: string; lastAt?: string };
function Thread({
  user,
  scope,
  id,
  name,
  tutorId,
  reload,
  canSend = true,
  onSnapshot,
}: {
  user: User;
  scope: ReportScope;
  id: number;
  name: string;
  tutorId?: number | null;
  reload: () => void;
  canSend?: boolean;
  onSnapshot: (s: Snapshot) => void;
}) {
  const path = (scope === 'direct' ? '/conversations/' : '/bookings/') + id;
  const direct = useRemote<{ items: Msg[] }>(scope === 'direct' ? path : '');
  const booking = useRemote<Msg[]>(scope === 'booking' ? path + '/messages' : '');
  const status = useRemote<State>(path + '/chat-status'),
    files = useRemote<Attachment[]>(path + '/attachments');
  const remote = scope === 'direct' ? direct : booking,
    items = scope === 'direct' ? direct.data?.items : booking.data;
  const action = useAction(),
    [draft, setDraft] = useState(''),
    [file, setFile] = useState<File>(),
    [warning, setWarning] = useState('');
  const list = useRef<HTMLDivElement>(null),
    autoScroll = useRef(true),
    input = useRef<HTMLInputElement>(null),
    eventTimer = useRef<number | undefined>(undefined);
  const refresh = () => {
    remote.reload();
    files.reload();
    status.reload();
    reload();
  };
  const link = useLive(scope, id, path, (type) => {
    if (type === 'presence' || type === 'seen') {
      status.reload();
      return;
    }
    if (document.visibilityState !== 'visible') return;
    window.clearTimeout(eventTimer.current);
    eventTimer.current = window.setTimeout(refresh, 120);
  });
  useEffect(() => () => window.clearTimeout(eventTimer.current), []);
  const entries = [
    ...(items || []).map((v) => ({ type: 'msg' as const, v })),
    ...(files.data || []).map((v) => ({ type: 'file' as const, v })),
  ].sort((a, b) => a.v.createdAt.localeCompare(b.v.createdAt) || a.v.id - b.v.id);
  const latest = entries.at(-1),
    preview =
      latest?.type === 'msg'
        ? latest.v.recalled
          ? recalledText
          : (latest.v.text ?? undefined)
        : latest
          ? latest.v.recalled
            ? recalledImage
            : 'Ảnh đính kèm'
          : undefined,
    latestAt = latest?.v.createdAt,
    online = status.data?.online;
  useEffect(() => {
    onSnapshot({ id, online, lastText: preview, lastAt: latestAt });
  }, [id, online, preview, latestAt, onSnapshot]);
  useEffect(() => {
    if (autoScroll.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [entries.length]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    setWarning('');
    if (await action.run(() => api(path + '/messages', json('POST', { text: t })), 'Đã gửi.')) {
      autoScroll.current = true;
      setDraft('');
      refresh();
    }
  };
  async function upload() {
    if (!file) return;
    setWarning('');
    if (
      await action.run(
        async () =>
          api(
            path + '/attachments',
            json('POST', { name: file.name, mime: file.type, data: await fileToBase64(file) }),
          ),
        'Đã gửi ảnh.',
      )
    ) {
      autoScroll.current = true;
      dropFile();
      refresh();
    }
  }
  function dropFile() {
    setFile(undefined);
    if (input.current) input.current.value = '';
  }
  return (
    <section className="tc-msg-thread" aria-label={'Cuộc trò chuyện với ' + name}>
      <header className="tc-msg-thread-head">
        <Link
          to={toThread(user.role, scope)}
          className="tc-msg-back"
          aria-label="Quay lại danh sách hội thoại"
        >
          <ChatIcon name="back" />
        </Link>
        <ChatAvatar name={name} online={online} />
        <div className="tc-msg-peer">
          <h2>{name}</h2>
          <p aria-live="polite" title={connections[link]}>
            {online
              ? 'Đang xem cuộc trò chuyện'
              : online === false
                ? 'Không xem cuộc trò chuyện lúc này'
                : connections[link]}
          </p>
        </div>
        <div className="tc-msg-thread-links">
          {tutorId ? (
            <Link className="tc-msg-profile" to={'/tutors/' + tutorId}>
              Hồ sơ <ChatIcon name="arrow" size={13} />
            </Link>
          ) : null}
          <details className="tc-msg-more">
            <summary aria-label="Tùy chọn cuộc trò chuyện">•••</summary>
            <div>
              <ReportButton scope={scope} threadId={id} />
            </div>
          </details>
        </div>
      </header>
      <div
        ref={list}
        tabIndex={0}
        role="log"
        aria-live="polite"
        onScroll={(e) => {
          const l = e.currentTarget;
          autoScroll.current = l.scrollHeight - l.scrollTop - l.clientHeight < 75;
        }}
        aria-label="Lịch sử tin nhắn"
        className="tc-msg-history"
      >
        {!items ? (
          <Load error={remote.error} reload={remote.reload} />
        ) : entries.length ? (
          entries.map((e, i) => {
            const own = e.v.senderId === user.id,
              day = e.v.createdAt.slice(0, 10),
              sameDay = i > 0 && entries[i - 1].v.createdAt.slice(0, 10) === day,
              prev =
                e.v.createdAt === entries[i - 1]?.v.createdAt &&
                e.v.senderId === entries[i - 1]?.v.senderId;
            return (
              <div key={e.type + '-' + e.v.id} className="tc-msg-entry">
                {!sameDay && (
                  <div className="tc-msg-day">
                    <ChatIcon name="clock" size={12} /> {vnDate(day)}
                  </div>
                )}
                <div className={'tc-msg-row ' + (own ? 'is-own' : 'is-other')}>
                  {!own && (
                    <span className={'tc-msg-bubble-avatar ' + (prev ? 'is-hidden' : '')}>
                      <ChatAvatar name={name} />
                    </span>
                  )}
                  <article className="tc-msg-bubble">
                    {e.v.recalled ? (
                      <p className="tc-recall-muted">
                        {e.type === 'msg' ? recalledText : recalledImage}
                      </p>
                    ) : e.type === 'msg' ? (
                      <p>{e.v.text}</p>
                    ) : (
                      <a
                        className="tc-msg-file"
                        href={'/api' + path + '/attachments/' + e.v.id}
                        download
                      >
                        <img
                          className="tc38-msg-thumb"
                          src={'/api' + path + '/attachments/' + e.v.id}
                          alt=""
                          loading="lazy"
                        />
                        <span>
                          <strong>{e.v.name}</strong>
                          <small>Tải ảnh · {Math.ceil(Number(e.v.bytes) / 1024)} KB</small>
                        </span>
                      </a>
                    )}
                    <div className="tc-msg-bubble-meta">
                      <time>{e.v.createdAt.slice(11, 16) || chatMoment(e.v.createdAt)}</time>
                      {!e.v.recalled && own && e.type === 'msg' && (
                        <span>
                          <ChatIcon name="check" size={11} />
                          {(status.data?.seenId || 0) >= e.v.id ? 'Đã xem' : 'Đã gửi'}
                        </span>
                      )}
                      {!e.v.recalled && !own && e.type === 'msg' && (
                        <ReportButton
                          scope={scope}
                          threadId={id}
                          messageId={e.v.id}
                          className="tc-trust-message"
                        />
                      )}
                    </div>
                    {!e.v.recalled && own && (
                      <RecallMessage
                        url={
                          path +
                          (e.type === 'msg' ? '/messages/' : '/attachments/') +
                          e.v.id +
                          '/recall'
                        }
                        refresh={refresh}
                        image={e.type === 'file'}
                      />
                    )}
                  </article>
                </div>
              </div>
            );
          })
        ) : (
          <div className="tc-msg-empty">
            <span>
              <ChatIcon name="chat" />
            </span>
            <strong>Hãy gửi lời chào đầu tiên</strong>
            <p>Tin nhắn và ảnh chỉ hiển thị với hai người trong cuộc trò chuyện.</p>
          </div>
        )}
      </div>
      {!canSend ? (
        <div className="tc-msg-composer">
          <Place>
            Cuộc trò chuyện đã đóng. Bạn vẫn có thể đọc lại tin nhắn và báo cáo nếu cần.
          </Place>
        </div>
      ) : (
        <div className="tc-msg-composer">
          {files.error && <Load error={files.error} reload={files.reload} />}
          {warning && <Notice message={warning} error />}
          {action.result?.error && <Notice {...action.result} />}
          {file && (
            <div className="tc-msg-file-draft">
              <LocalAttachment file={file} />
              <span>{file.name}</span>
              <button
                className="tc-msg-mini-send"
                type="button"
                disabled={action.busy}
                onClick={() => void upload()}
              >
                Gửi ảnh
              </button>
              <button
                className="tc-msg-icon-button"
                type="button"
                aria-label="Bỏ ảnh"
                disabled={action.busy}
                onClick={dropFile}
              >
                <ChatIcon name="x" size={15} />
              </button>
            </div>
          )}
          <form className="tc-msg-compose-form" onSubmit={submit}>
            <input
              className="sr-only"
              tabIndex={-1}
              ref={input}
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setWarning('');
                if (
                  f &&
                  (!['image/png', 'image/jpeg'].includes(f.type) || f.size > 2 * 1024 * 1024)
                ) {
                  dropFile();
                  setWarning('Chỉ nhận ảnh PNG hoặc JPG tối đa 2 MB.');
                  return;
                }
                setFile(f);
              }}
            />
            <button
              type="button"
              className="tc-msg-icon-button"
              aria-label="Đính kèm ảnh"
              title="Đính kèm ảnh (PNG/JPG, tối đa 2 MB)"
              disabled={action.busy}
              onClick={() => input.current?.click()}
            >
              <ChatIcon name="clip" size={19} />
            </button>
            <textarea
              aria-label="Tin nhắn mới"
              rows={2}
              maxLength={2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Nhập tin nhắn…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!action.busy && draft.trim()) e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              className="tc-msg-send"
              type="submit"
              aria-label="Gửi tin nhắn"
              title="Gửi tin nhắn"
              disabled={action.busy || !draft.trim()}
            >
              <ChatIcon name="send" size={19} />
            </button>
          </form>
          <p className="tc-msg-safety">
            <ChatIcon name="lock" size={12} /> Không gửi số điện thoại hoặc liên kết chuyển tiền.
          </p>
        </div>
      )}
    </section>
  );
}
type Row = {
  id: number;
  name: string;
  preview: string;
  time?: string | null;
  unread?: number;
  status?: string;
  online?: boolean;
};
function Roster({
  user,
  scope,
  rows,
  selected,
}: {
  user: User;
  scope: ReportScope;
  rows: Row[];
  selected?: number;
}) {
  const [search, setSearch] = useState('');
  const found = rows.filter((r) =>
    [r.name, r.preview].some((text) =>
      text.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
    ),
  );
  return (
    <aside className="tc-msg-roster" aria-label="Danh sách hội thoại">
      <div className="tc-msg-roster-head">
        <h2>{scope === 'direct' ? 'Hội thoại' : 'Yêu cầu học'}</h2>
        <p>{rows.length} cuộc trò chuyện</p>
        <label className="tc-msg-search">
          <ChatIcon name="search" size={16} />
          <input
            type="search"
            aria-label="Tìm cuộc trò chuyện"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm cuộc trò chuyện"
          />
        </label>
      </div>
      <div className="tc-msg-roster-list">
        {found.length ? (
          found.map((row) => (
            <Link
              className="tc-msg-roster-row"
              aria-current={row.id === selected ? 'page' : undefined}
              to={toThread(user.role, scope, row.id)}
              key={row.id}
            >
              <ChatAvatar name={row.name} online={row.online} />
              <div className="tc-msg-row-copy">
                <span className="tc-msg-row-title">{row.name}</span>
                <p>{row.preview}</p>
                {row.status && (
                  <small className={'tc-msg-tag is-' + row.status}>
                    {statusText[row.status] || row.status}
                  </small>
                )}
              </div>
              <div className="tc-msg-row-tail">
                {row.time && (
                  <time title={chatMoment(row.time)}>
                    {row.time.length >= 16 ? row.time.slice(11, 16) : vnDate(row.time)}
                  </time>
                )}
                {!!row.unread && (
                  <span className="tc-msg-unread" aria-label={row.unread + ' tin chưa đọc'}>
                    {row.unread > 99 ? '99+' : row.unread}
                  </span>
                )}
              </div>
            </Link>
          ))
        ) : (
          <p className="tc-msg-roster-empty">Không tìm thấy cuộc trò chuyện.</p>
        )}
      </div>
    </aside>
  );
}
function PaneLayout({
  roster,
  picked,
  children,
}: {
  roster: ReactNode;
  picked: boolean;
  children: ReactNode;
}) {
  return (
    <div className={'tc-msg-pane ' + (picked ? 'has-thread' : 'shows-list')}>
      {roster}
      {children || (
        <div className="tc-msg-thread tc-msg-idle">
          <div className="tc-msg-empty">
            <span>
              <ChatIcon name="chat" />
            </span>
            <strong>Chọn một cuộc trò chuyện</strong>
            <p>Lịch sử tin nhắn sẽ hiển thị ở đây.</p>
          </div>
        </div>
      )}
    </div>
  );
}
export function DirectInbox({ user }: { user: User }) {
  const loc = useLocation(),
    want = Number(new URLSearchParams(loc.search).get('chat') || 0),
    remote = useRemote<Conv[]>('/conversations'),
    mobile = useNarrowMessages();
  const [snap, setSnap] = useState<Snapshot>(),
    selected = remote.data?.find((c) => c.id === want) || (!mobile ? remote.data?.[0] : undefined);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') remote.reload();
    }, 12000);
    return () => window.clearInterval(t);
  }, [remote.reload]);
  if (!remote.data) return <Load error={remote.error} reload={remote.reload} />;
  if (!remote.data.length)
    return (
      <Place>
        Chưa có cuộc trò chuyện nào.{' '}
        {user.role === 'student' ? (
          <>
            Mở hồ sơ gia sư và bấm «Nhắn tin».{' '}
            <Link className="font-bold text-blue-700 underline" to="/tutors">
              Tìm gia sư
            </Link>
          </>
        ) : (
          'Học sinh có thể nhắn bạn từ hồ sơ công khai.'
        )}
      </Place>
    );
  const rows = remote.data.map((c) => ({
    id: c.id,
    name: c.otherName,
    preview: (snap?.id === c.id ? snap.lastText : null) || c.lastText || 'Chưa có tin nhắn',
    time: (snap?.id === c.id ? snap.lastAt : null) || c.lastAt,
    unread: c.unread,
    online: snap?.id === c.id ? snap.online : undefined,
  }));
  return (
    <PaneLayout
      picked={!!selected}
      roster={<Roster user={user} scope="direct" rows={rows} selected={selected?.id} />}
    >
      {selected && (
        <Thread
          key={selected.id}
          user={user}
          scope="direct"
          id={selected.id}
          name={selected.otherName}
          tutorId={selected.otherTutorId}
          reload={remote.reload}
          onSnapshot={setSnap}
        />
      )}
    </PaneLayout>
  );
}
export function BookingInbox({ user }: { user: User }) {
  const loc = useLocation(),
    want = Number(new URLSearchParams(loc.search).get('booking') || 0),
    remote = useRemote<Booking[]>('/bookings'),
    mobile = useNarrowMessages();
  const [snap, setSnap] = useState<Snapshot>(),
    selected = remote.data?.find((c) => c.id === want) || (!mobile ? remote.data?.[0] : undefined);
  if (!remote.data) return <Load error={remote.error} reload={remote.reload} />;
  if (!remote.data.length) return <Place>Chưa có hội thoại theo yêu cầu học.</Place>;
  const peer = (b: Booking) => (user.role === 'student' ? b.tutorName : b.studentName);
  const rows = remote.data.map((b) => ({
    id: b.id,
    name: peer(b),
    preview:
      (snap?.id === b.id ? snap.lastText : null) ||
      (b.message ? 'Yêu cầu: ' + b.message : b.subjectName + ' · #' + b.id),
    time: (snap?.id === b.id ? snap.lastAt : null) || b.createdAt || b.date,
    status: b.status,
    online: snap?.id === b.id ? snap.online : undefined,
  }));
  return (
    <PaneLayout
      picked={!!selected}
      roster={<Roster user={user} scope="booking" rows={rows} selected={selected?.id} />}
    >
      {selected && (
        <Thread
          key={selected.id}
          user={user}
          scope="booking"
          id={selected.id}
          name={peer(selected)}
          reload={remote.reload}
          onSnapshot={setSnap}
          canSend={['pending', 'accepted', 'completed'].includes(selected.status)}
        />
      )}
    </PaneLayout>
  );
}
export function MessagesHub({ user }: { user: User; requests?: ReactNode }) {
  const loc = useLocation(),
    params = new URLSearchParams(loc.search),
    tab = params.get('tab') === 'direct' || params.get('chat') ? 'direct' : 'booking';
  const tabs = [
    ['booking', 'Theo yêu cầu học'],
    ['direct', 'Trao đổi trước khi đặt'],
  ] as const;
  return (
    <div
      className={
        'tc-msg-shell ' + (params.get('chat') || params.get('booking') ? 'has-deep-thread' : '')
      }
    >
      <div className="tc-msg-top">
        <div>
          <span>
            <ChatIcon name="chat" size={15} /> HỘP THƯ LEARNBRIDGE
          </span>
          <h1>Tin nhắn</h1>
          <p>Trao đổi riêng với học viên hoặc gia sư.</p>
        </div>
        <nav aria-label="Loại tin nhắn">
          {tabs.map(([k, l]) => (
            <Link key={k} to={toThread(user.role, k)} aria-current={tab === k ? 'page' : undefined}>
              {l}
            </Link>
          ))}
        </nav>
      </div>
      {tab === 'direct' ? <DirectInbox user={user} /> : <BookingInbox user={user} />}
    </div>
  );
}
export function StartChat({
  tutorId,
  user,
  className = outline,
}: {
  tutorId: number;
  user: User | null;
  className?: string;
}) {
  const nav = useNavigate(),
    action = useAction(),
    loc = useLocation();
  if (user && user.role !== 'student') return null;
  const go = async () => {
    if (!user) {
      nav('/login', { state: { returnTo: loc.pathname } });
      return;
    }
    let id = 0;
    if (
      await action.run(async () => {
        id = (await api<{ id: number }>('/conversations', json('POST', { tutorId }))).id;
      }, 'Đã mở hội thoại.')
    )
      nav('/student/messages?tab=direct&chat=' + id);
  };
  return (
    <div>
      <button type="button" className={className} disabled={action.busy} onClick={() => void go()}>
        <ChatIcon name="chat" size={16} /> Nhắn tin cho gia sư
      </button>
      {action.result?.error && (
        <p role="alert" className="mt-1 text-xs text-rose-700">
          {action.result.message}
        </p>
      )}
    </div>
  );
}
export { Label };
