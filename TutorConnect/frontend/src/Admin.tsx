import ThemeToggle from './ThemeToggle';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, json, type User } from './api';
import { Load, Notice, useAction, useRemote, vnDate } from './kit';
import { MediaCard, type Media } from './MediaCard';
import { docKinds } from './Vetting';
import { TRUST_UPDATED } from './Trust';
import './ui-admin.css';
import './ui-admin-dashboard.css';

// Các chức năng quản trị hiện có dùng cùng bộ thẻ, nút và bảng của giao diện quản trị.
const card = 'tc32-admin-card min-w-0';
const cardHead = 'tc32-admin-card-head';
const btn = 'tc32-console-button tc32-console-button--primary';
const btnLine = 'tc32-console-button';
const btnRed = 'tc32-console-button tc32-console-button--danger';
const inp =
  'w-full min-w-0 rounded-md border border-[var(--color-rule)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--color-ink)] focus:ring-2 focus:ring-[var(--color-cyan)]';
const tone = {
  green: 'bg-[var(--color-mint)]',
  red: 'bg-[var(--color-footer)] text-white',
  amber: 'bg-[var(--color-soft)] border-[var(--color-muted)]',
  blue: 'bg-[var(--color-cyan)]',
  gray: 'bg-[var(--color-muted-surface)]',
  violet: 'bg-[var(--color-muted-surface)]',
};
export function Badge({ t = 'gray', children }: { t?: keyof typeof tone; children: ReactNode }) {
  return (
    <span
      className={
        'inline-flex items-center rounded-[4px] border border-transparent px-2 py-0.5 text-[13px] font-bold ' +
        tone[t]
      }
    >
      {children}
    </span>
  );
}
const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n)) + ' đ';

type Analytics = {
  months: string[];
  bookings: number[];
  completed: number[];
  newStudents: number[];
  newTutors: number[];
  revenue: number[];
  status: { status: string; n: number }[];
  subjects: { name: string; n: number }[];
  topTutors: { id: number; name: string; rating: number; reviews: number; completed: number }[];
  ratings: { rating: number; n: number }[];
  queues: { tutorsPending: number; docsPending: number; mediaPending: number; reportsOpen: number };
  funnel: { label: string; n: number }[];
  totals: {
    students: number;
    tutors: number;
    revenue: number;
    avgRating: number;
    hiddenReviews: number;
  };
  recent: {
    id: number;
    action: string;
    targetType: string;
    targetId: number;
    detail: string;
    createdAt: string;
    admin: string;
  }[];
  paymentNote: string;
};

const glyphs: Record<string, ReactNode> = {
  home: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.4" />
      <rect x="14" y="3" width="7" height="7" rx="1.4" />
      <rect x="3" y="14" width="7" height="7" rx="1.4" />
      <rect x="14" y="14" width="7" height="7" rx="1.4" />
    </>
  ),
  analytics: <path d="M4 4v16h16M8 15v-4m4 4V7m4 8V5m4 10v-4" />,
  recommend: <path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h3m4 0h9M10 4v4m4 2v4m-7 2v4" />,
  shield: <path d="M12 22s7-3 7-9V5l-7-3-7 3v8c0 6 7 9 7 9Zm-3-10 2 2 4-4" />,
  media: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m10 8 6 4-6 4Z" />
    </>
  ),
  star: <path d="m12 3 3 5.8 6.5 1-4.7 4.5 1.1 6.4-5.9-3-5.9 3 1.1-6.4-4.7-4.5 6.5-1Z" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4m8-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  ledger: <path d="M5 4h14v16H5zM9 4v16m3-11h4m-4 3h4m-4 3h4" />,
  dispute: (
    <path d="M21 13a3 3 0 0 1-3 3h-6l-4 3v-3a4 4 0 0 1-4-4V7a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3Zm-9-6v3m0 2h.01" />
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-15a3 3 0 0 1 0 6m4 9v-2a4 4 0 0 0-3-4" />
    </>
  ),
  trust: <path d="M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3" />
    </>
  ),
  book: (
    <path d="M4 4h5a3 3 0 0 1 3 3v14a4 4 0 0 0-4-4H4Zm16 0h-5a3 3 0 0 0-3 3v14a4 4 0 0 1 4-4h4Z" />
  ),
  grade: <path d="m2 9 10-5 10 5-10 5-10-5Zm4 3v5c4 3 8 3 12 0v-5m4-3v8" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m7-11-3 3 3 3" />
    </>
  ),
  exit: <path d="M10 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5m1 8h10m-4-4 4 4-4 4" />,
  public: <path d="M14 4h6v6m0-6-9 9m6 0v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h5" />,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />,
  refresh: <path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6" />,
  docs: <path d="M6 3h8l4 4v14H6zM14 3v5h4m-9 5h6m-6 4h6" />,
};
function ConsoleIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {glyphs[name] || glyphs.home}
    </svg>
  );
}
const menu: {
  title: string;
  items: [string, string, string, keyof Analytics['queues'] | null][];
}[] = [
  {
    title: 'Tổng quan',
    items: [
      ['', 'home', 'Bảng điều khiển', null],
      ['analytics', 'analytics', 'Báo cáo thống kê', null],
      ['recommend-metrics', 'recommend', 'Hiệu quả gợi ý', null],
    ],
  },
  {
    title: 'Duyệt nội dung',
    items: [
      ['tutors', 'shield', 'Hồ sơ gia sư', 'tutorsPending'],
      ['media', 'media', 'Học liệu & khóa học thử', 'mediaPending'],
      ['courses', 'book', 'Duyệt khóa học', null],
      ['reviews', 'star', 'Đánh giá & báo cáo', 'reportsOpen'],
    ],
  },
  {
    title: 'Vận hành',
    items: [
      ['bookings', 'calendar', 'Yêu cầu học', null],
      ['payments', 'card', 'Giao dịch thử', null],
      ['earnings', 'ledger', 'Đối soát thu nhập', null],
      ['disputes', 'dispute', 'Tranh chấp', null],
    ],
  },
  {
    title: 'Tài khoản & an toàn',
    items: [
      ['settings', 'lock', 'Cài đặt tài khoản', null],
      ['users', 'users', 'Người dùng', null],
      ['roles', 'lock', 'Phân quyền quản trị', null],
      ['trust', 'trust', 'Báo cáo vi phạm', null],
      ['study-groups', 'users', 'Báo cáo nhóm học', null],
      ['privacy', 'lock', 'Yêu cầu riêng tư', null],
    ],
  },
  {
    title: 'Danh mục',
    items: [
      ['subjects', 'book', 'Môn học', null],
      ['grades', 'grade', 'Cấp lớp', null],
    ],
  },
];
type AdminScope = 'super' | 'vetting' | 'safety' | 'finance' | 'privacy';
const navByScope: Record<Exclude<AdminScope, 'super'>, string[]> = {
  vetting: ['settings', 'tutors', 'media', 'courses'],
  safety: ['settings', 'reviews', 'disputes', 'trust', 'study-groups'],
  finance: ['settings', 'earnings'],
  privacy: ['settings', 'privacy'],
};
const scopeNames: Record<AdminScope, string> = {
  super: 'Quản trị viên',
  vetting: 'Duyệt nội dung',
  safety: 'An toàn',
  finance: 'Đối soát',
  privacy: 'Quyền riêng tư',
};
const AnalyticsContext = createContext<ReturnType<typeof useRemote<Analytics>> | null>(null);
const ADMIN_RAIL_KEY = 'tutorconnect.admin.rail.v1';
function readAdminRail() {
  try {
    return window.localStorage.getItem(ADMIN_RAIL_KEY) !== 'expanded';
  } catch {
    return true;
  }
}
export function AdminShell({
  user,
  logout,
  children,
}: {
  user: User;
  logout: () => void;
  children: ReactNode;
}) {
  const access = useRemote<{ scope: AdminScope }>('/privacy/admin/access');
  const q = useRemote<Analytics>(access.data?.scope === 'super' ? '/admin/analytics' : '');
  const counters = useRemote<{ open: number; appeals: number }>(
    access.data?.scope === 'super' || access.data?.scope === 'safety' ? '/admin/trust/summary' : '',
  );
  useEffect(() => {
    const refresh = () => counters.reload();
    window.addEventListener(TRUST_UPDATED, refresh);
    return () => window.removeEventListener(TRUST_UPDATED, refresh);
  }, [counters.reload]);
  const [open, setOpen] = useState(false),
    [collapsed, setCollapsed] = useState(readAdminRail),
    [desktop, setDesktop] = useState(
      () => typeof window !== 'undefined' && window.matchMedia('(min-width: 64rem)').matches,
    );
  const toggle = useRef<HTMLButtonElement>(null),
    main = useRef<HTMLElement>(null),
    sidebar = useRef<HTMLElement>(null);
  const { pathname } = useLocation(),
    slug = (pathname.split('/').filter(Boolean)[1] || '')
      .replace(/\.php$/, '')
      .replace(/^index$/, '')
      .replace(/^requests$/, 'bookings');
  const activeGroup = menu.find((g) => g.items.some(([key]) => slug === key));
  const title = activeGroup?.items.find(([key]) => slug === key)?.[2] || 'Quản trị';
  const scope = access.data?.scope;
  const nav = scope
    ? menu
        .map((g) => ({
          ...g,
          items:
            scope === 'super'
              ? g.items
              : g.items.filter(([key]) => navByScope[scope]?.includes(key)),
        }))
        .filter((g) => g.items.length)
    : [];
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 64rem)');
    const change = (e: MediaQueryListEvent) => {
      setDesktop(e.matches);
      setOpen(false);
    };
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open || desktop) return;
    const frame = requestAnimationFrame(() =>
      sidebar.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true }),
    );
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        toggle.current?.focus();
        return;
      }
      if (e.key !== 'Tab') return;
      const links = Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)') ?? [],
      ).filter((el) => el.getClientRects().length);
      const focusable = toggle.current ? [toggle.current, ...links] : links;
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      if (!focusable.length) return;
      e.preventDefault();
      const target =
        index < 0
          ? e.shiftKey
            ? focusable.length - 1
            : 0
          : (index + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      focusable[target].focus();
    };
    window.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', escape);
    };
  }, [open, desktop]);
  function closeNav() {
    if (open) {
      setOpen(false);
      requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    }
  }
  function dismiss() {
    setOpen(false);
    toggle.current?.focus();
  }
  function toggleRail() {
    if (!desktop) {
      if (open) dismiss();
      else setOpen(true);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(ADMIN_RAIL_KEY, next ? 'collapsed' : 'expanded');
    } catch {
      /* the live toggle still works */
    }
  }
  const expanded = desktop ? !collapsed : open;
  const toggleLabel = desktop
    ? collapsed
      ? 'Mở rộng thanh bên'
      : 'Thu gọn thanh bên'
    : open
      ? 'Đóng menu quản trị'
      : 'Mở menu quản trị';
  let body = children;
  if (!scope) body = <Load error={access.error} reload={access.reload} />;
  else if (scope !== 'super' && !navByScope[scope]?.includes(slug))
    body = (
      <section className={card + ' p-4 sm:p-6'}>
        <h1 className="text-xl font-bold">
          {slug ? 'Không có quyền mở mục này' : 'Công việc quản trị được phân quyền'}
        </h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          Chọn một mục trong phạm vi đã được cấp cho tài khoản của bạn.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {nav
            .flatMap((g) => g.items)
            .map(([key, , label]) => (
              <li key={key}>
                <Link className={btnLine} to={'/admin/' + key}>
                  {label}
                </Link>
              </li>
            ))}
        </ul>
      </section>
    );
  return (
    <div className="tc-admin-shell tc32-admin-shell tc38-admin-shell" data-collapsed={collapsed}>
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2"
      >
        Đến nội dung quản trị
      </a>
      <header className="tc-admin-toolbar tc32-admin-toolbar">
        <button
          ref={toggle}
          type="button"
          className="tc32-nav-toggle"
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-controls="tc-admin-nav"
          aria-expanded={expanded}
          onClick={toggleRail}
        >
          <ConsoleIcon name={desktop ? 'panel' : 'menu'} />
        </button>
        <div className="tc32-console-crumb" aria-label="Vị trí hiện tại">
          <span>Quản trị</span>
          <span aria-hidden="true">/</span>
          <span className="tc32-active-group">
            {activeGroup?.title || 'Không gian vận hành'}
            <span aria-hidden="true"> / </span>
          </span>
          <strong aria-current="page" title={title}>
            {title}
          </strong>
        </div>
        <div className="tc32-console-account">
          <ThemeToggle />
          <span className="tc32-account-badge" aria-hidden="true">
            {user.name.trim().slice(0, 1).toUpperCase() || 'A'}
          </span>
          <span className="tc32-account-label">
            <strong>{user.name}</strong>
            <small>{scope ? scopeNames[scope] : 'Quản trị'}</small>
          </span>
          <button
            type="button"
            className="tc32-nav-toggle"
            title="Đăng xuất"
            aria-label="Đăng xuất"
            onClick={logout}
          >
            <ConsoleIcon name="exit" />
          </button>
        </div>
      </header>
      {open && !desktop && (
        <button
          type="button"
          aria-label="Đóng điều hướng"
          tabIndex={-1}
          onClick={dismiss}
          className="tc32-admin-overlay"
        />
      )}
      <aside
        ref={sidebar}
        inert={!desktop && !open}
        id="tc-admin-nav"
        data-open={open}
        className="tc-admin-sidebar tc32-admin-sidebar"
        aria-label="Điều hướng quản trị"
      >
        <Link
          to="/admin"
          onClick={closeNav}
          className="tc32-console-brand"
          aria-label="LearnBridge – Quản trị"
          title="LearnBridge"
        >
          <span aria-hidden="true">
            <img
              className="lb-brand-icon"
              src="/learnbridge-mark.svg"
              width="32"
              height="32"
              alt=""
            />
          </span>
          <span className="tc32-brand-label">
            LearnBridge<small>ĐIỀU HÀNH HỆ THỐNG</small>
          </span>
        </Link>
        <nav className="tc32-console-nav" aria-label="Menu quản trị">
          {!scope && (!desktop || !collapsed) && (
            <p className="px-2 py-2 text-xs" role={access.error ? 'alert' : 'status'}>
              {access.error ? 'Chưa tải được quyền quản trị.' : 'Đang tải quyền quản trị…'}
            </p>
          )}
          {nav.map((g) => (
            <section key={g.title} className="tc32-nav-group">
              <h2>{g.title}</h2>
              {g.items.map(([key, icon, label, qk]) => {
                const n =
                  key === 'trust'
                    ? (counters.data?.open ?? 0) + (counters.data?.appeals ?? 0)
                    : qk && q.data
                      ? q.data.queues[qk]
                      : 0;
                return (
                  <Link
                    key={key}
                    to={key ? '/admin/' + key : '/admin'}
                    aria-current={slug === key ? 'page' : undefined}
                    onClick={closeNav}
                    title={label}
                    aria-label={label + (n ? ', ' + n + ' mục chờ xử lý' : '')}
                  >
                    <ConsoleIcon name={icon} />
                    <span className="tc32-nav-label">{label}</span>
                    {!!n && (
                      <span className="tc32-nav-count" aria-hidden="true">
                        {n > 99 ? '99+' : n}
                      </span>
                    )}
                  </Link>
                );
              })}
            </section>
          ))}
        </nav>
        <Link
          to="/"
          className="tc32-public-link"
          title="Xem website"
          aria-label="Xem website"
          onClick={closeNav}
        >
          <ConsoleIcon name="public" />
          <span className="tc32-nav-label">Xem website</span>
        </Link>
      </aside>
      <main
        ref={main}
        id="workspace-main"
        tabIndex={-1}
        inert={open && !desktop}
        className="tc-admin-main tc32-admin-main space-y-4"
      >
        <AnalyticsContext.Provider value={q}>{body}</AnalyticsContext.Provider>
      </main>
    </div>
  );
}
function AdminTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p className="tc-admin-table-note" aria-hidden="true">
        Vuốt ngang để xem các cột còn lại.
      </p>
      <div
        className="tc-admin-table"
        role="region"
        aria-label={label + ' — cuộn ngang'}
        tabIndex={0}
      >
        {children}
      </div>
    </>
  );
}
export function PageHeader({
  pre,
  title,
  actions,
}: {
  pre: string;
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-bold tracking-[.12em] text-[var(--color-muted)] uppercase">
          {pre}
        </p>
        <h1 className="break-words text-[clamp(1.42rem,3vw,2rem)] leading-tight font-bold tracking-normal">
          {title}
        </h1>
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="p-8 text-center text-sm text-[var(--color-muted)]">{children}</p>;
}
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    let s = String(v);
    if (typeof v === 'string' && (/^[\t\r\n]/.test(s) || /^\s*[=+\-@]/.test(s))) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const url = URL.createObjectURL(
    new Blob(['\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// ===== Tổng quan: biểu đồ SVG tích hợp, không tải thư viện bên ngoài =====
type InsightWeek = {
  start: string;
  end: string;
  requests: number;
  completed: number;
  newStudents: number;
  newTutors: number;
  paidVnd?: number;
};
type DashboardInsights = {
  weeks: InsightWeek[];
  regions?: { city: string; count: number }[];
  totalRatings?: number;
};
type TrendRow = { id: string; short: string; label: string; requests: number; completed: number };
type Breakdown = { label: string; value: number; color: string };
const nd = (n: number) => Number(n || 0).toLocaleString('vi-VN');
const sum = (v: number[]) => v.reduce((x, y) => x + Number(y || 0), 0);
const moneyNumber = (n: number) => Number(n || 0);
const dayMonth = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7);
const monthYear = (m: string) => m.slice(5, 7) + '/' + m.slice(0, 4);

function DashSpark({
  values,
  color = 'var(--color-ink)',
  bars = false,
}: {
  values: number[];
  color?: string;
  bars?: boolean;
}) {
  const w = 200,
    h = 35,
    max = Math.max(1, ...values),
    step = w / Math.max(1, values.length),
    points = values.map((v, i) => [
      Math.round((i * w) / Math.max(1, values.length - 1)),
      h - 3 - (Math.max(0, v) / max) * (h - 9),
    ]);
  if (!values.length) return null;
  return (
    <svg
      viewBox={'0 0 ' + w + ' ' + h}
      preserveAspectRatio="none"
      className="tc35-ad-spark"
      aria-hidden="true"
    >
      {bars ? (
        values.map((v, i) => (
          <rect
            key={i}
            x={i * step + step * 0.18}
            y={h - 3 - (v / max) * (h - 5)}
            width={Math.max(2, step * 0.54)}
            height={v ? Math.max(2, (v / max) * (h - 5)) : 1}
            rx="1.25"
            fill={color}
            opacity={v ? '.85' : '.27'}
          />
        ))
      ) : (
        <>
          <polygon
            fill={color}
            opacity=".08"
            points={
              '0,' +
              (h - 2) +
              ' ' +
              points.map((p) => p.join(',')).join(' ') +
              ' ' +
              w +
              ',' +
              (h - 2)
            }
          />
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
            points={points.map((p) => p.join(',')).join(' ')}
          />
        </>
      )}
    </svg>
  );
}
function DashGauge({ count, total }: { count: number; total: number }) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  const arc = 'M24 90 A61 61 0 1 1 136 90';
  return (
    <svg
      className="tc35-ad-gauge"
      viewBox="0 0 160 106"
      role="img"
      aria-label={
        total ? 'Tỷ lệ yêu cầu hoàn thành ' + pct + ' phần trăm' : 'Chưa có yêu cầu để tính tỷ lệ'
      }
    >
      <path
        d={arc}
        fill="none"
        stroke="var(--color-rule)"
        strokeWidth="9"
        strokeLinecap="round"
        pathLength="100"
      />
      {pct > 0 && (
        <path
          d={arc}
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="9"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray={Math.min(100, pct) + ' 100'}
        />
      )}
      <text x="80" y="72" textAnchor="middle" className="tc35-ad-gauge-value">
        {total ? pct + '%' : '—'}
      </text>
      <text x="80" y="91" textAnchor="middle" className="tc35-ad-gauge-caption">
        ĐÃ HOÀN THÀNH
      </text>
    </svg>
  );
}
function DashMetric({
  label,
  value,
  note,
  values,
  bars = false,
  color = 'var(--color-ink)',
}: {
  label: string;
  value: string;
  note: string;
  values?: number[];
  bars?: boolean;
  color?: string;
}) {
  return (
    <article className="tc35-ad-card tc35-ad-metric">
      <h2>{label}</h2>
      <strong>{value}</strong>
      <p>{note}</p>
      {values && <DashSpark values={values} bars={bars} color={color} />}
    </article>
  );
}
function TrendChart({ data }: { data: TrendRow[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const active = data.find((r) => r.id === selected);
  const highest = Math.max(1, ...data.flatMap((r) => [r.requests, r.completed]));
  const step = Math.ceil(highest / 4),
    max = step * 4;
  const w = 560,
    h = 236,
    left = 39,
    right = 15,
    top = 15,
    bottom = 34,
    drawW = w - left - right,
    drawH = h - top - bottom,
    cell = drawW / Math.max(1, data.length);
  const y = (v: number) => h - bottom - (v / max) * drawH;
  const x = (i: number) => left + (i + 0.5) * cell;
  const barWidth = Math.min(18, cell * 0.28);
  const columnsEmpty = !data.some((d) => d.requests || d.completed);
  return (
    <figure className="tc35-ad-trend">
      {columnsEmpty && (
        <p className="tc35-ad-chart-empty">
          Chưa ghi nhận yêu cầu mới hoặc buổi hoàn thành trong khoảng này.
        </p>
      )}
      <div className="tc35-ad-plot">
        <svg className="tc35-ad-main-plot" viewBox={'0 0 ' + w + ' ' + h} aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => i * step).map((v) => (
            <g key={v}>
              <line x1={left} y1={y(v)} x2={w - right} y2={y(v)} className="tc35-ad-gridline" />
              <text x={left - 7} y={y(v) + 4} textAnchor="end">
                {nd(v)}
              </text>
            </g>
          ))}
          {data.map((d, i) => (
            <g key={d.id}>
              {active?.id === d.id && (
                <rect
                  x={left + i * cell + 1}
                  y={top}
                  width={cell - 2}
                  height={drawH}
                  rx="3"
                  fill="var(--color-soft)"
                />
              )}
              {d.requests > 0 && (
                <rect
                  x={x(i) - barWidth - 2}
                  y={y(d.requests)}
                  width={barWidth}
                  height={(d.requests / max) * drawH}
                  rx="2"
                  fill="var(--color-ink)"
                />
              )}
              {d.completed > 0 && (
                <rect
                  x={x(i) + 2}
                  y={y(d.completed)}
                  width={barWidth}
                  height={(d.completed / max) * drawH}
                  rx="2"
                  fill="var(--color-mint)"
                />
              )}
              <text x={x(i)} y={h - 10} textAnchor="middle">
                {d.short}
              </text>
            </g>
          ))}
        </svg>
        {data.length > 0 && (
          <div
            className="tc35-ad-chart-targets"
            style={{ gridTemplateColumns: 'repeat(' + data.length + ', minmax(0,1fr))' }}
          >
            {data.map((d) => (
              <button
                key={d.id}
                type="button"
                aria-label={
                  d.label +
                  ': ' +
                  nd(d.requests) +
                  ' yêu cầu mới, ' +
                  nd(d.completed) +
                  ' buổi hoàn thành'
                }
                aria-pressed={active?.id === d.id}
                onFocus={() => setSelected(d.id)}
                onMouseEnter={() => setSelected(d.id)}
                onClick={() => setSelected(d.id)}
              />
            ))}
          </div>
        )}
      </div>
      <figcaption>
        <span>
          <i style={{ background: 'var(--color-ink)' }} /> Yêu cầu mới
        </span>
        <span>
          <i style={{ background: 'var(--color-mint)' }} /> Buổi hoàn thành
        </span>
      </figcaption>
      <p className="tc35-ad-chart-summary" role="status">
        {active ? (
          <>
            <strong>{active.label}</strong> · {nd(active.requests)} yêu cầu mới ·{' '}
            {nd(active.completed)} buổi hoàn thành
          </>
        ) : (
          'Chọn một cột để xem số liệu của đúng kỳ.'
        )}
      </p>
      <details className="tc35-ad-chart-details">
        <summary>Xem dữ liệu biểu đồ</summary>
        <AdminTable label="Dữ liệu hoạt động đặt lịch">
          <table className="tc32-data-table min-w-[340px]">
            <thead>
              <tr>
                <th scope="col">Kỳ thống kê</th>
                <th scope="col">Yêu cầu mới</th>
                <th scope="col">Hoàn thành</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  <th scope="row">{d.label}</th>
                  <td>{nd(d.requests)}</td>
                  <td>{nd(d.completed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      </details>
    </figure>
  );
}
function StatusRing({ parts }: { parts: Breakdown[] }) {
  const total = sum(parts.map((x) => x.value));
  let offset = 0;
  return (
    <div className="tc35-ad-status">
      <svg viewBox="0 0 150 150" role="img" aria-label={'Tổng ' + nd(total) + ' yêu cầu'}>
        <circle cx="75" cy="75" r="56" fill="none" stroke="var(--color-rule)" strokeWidth="13" />
        {total > 0 &&
          parts
            .filter((x) => x.value > 0)
            .map((x) => {
              const pct = (x.value / total) * 100,
                start = offset;
              offset += pct;
              return (
                <circle
                  key={x.label}
                  cx="75"
                  cy="75"
                  r="56"
                  fill="none"
                  stroke={x.color}
                  strokeWidth="13"
                  pathLength="100"
                  strokeDasharray={pct + ' 100'}
                  strokeDashoffset={-start}
                  transform="rotate(-90 75 75)"
                >
                  <title>
                    {x.label}: {nd(x.value)}
                  </title>
                </circle>
              );
            })}
        <text x="75" y="76" textAnchor="middle" className="tc35-ad-ring-total">
          {nd(total)}
        </text>
        <text x="75" y="95" textAnchor="middle" className="tc35-ad-gauge-caption">
          YÊU CẦU
        </text>
      </svg>
      <ul>
        {parts.map((x) => (
          <li key={x.label}>
            <i style={{ background: x.color }} aria-hidden="true" />
            <span>{x.label}</span>
            <strong>{nd(x.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
function DashBars({ items, fmt = nd }: { items: Breakdown[]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="tc35-ad-empty">Chưa có dữ liệu để hiển thị.</p>;
  return (
    <ul className="tc35-ad-quant-list">
      {items.map((x, i) => (
        <li key={x.label + '-' + i}>
          <span>{x.label}</span>
          <strong>{fmt(x.value)}</strong>
          <span className="tc35-ad-rail" aria-hidden="true">
            <i style={{ width: (x.value / max) * 100 + '%', background: x.color }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
const statusMeta: Record<string, [string, string]> = {
  pending: ['Chờ phản hồi', 'var(--color-muted)'],
  accepted: ['Đã xác nhận', 'var(--color-ink)'],
  completed: ['Đã hoàn thành', 'var(--color-mint)'],
  cancelled: ['Đã hủy', 'var(--color-rule)'],
  rejected: ['Bị từ chối', 'var(--color-footer)'],
};
function DashPanel({
  title,
  description,
  side,
  children,
}: {
  title: string;
  description?: string;
  side?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="tc35-ad-card">
      <div className="tc35-ad-panel-head">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

export function AdminDashboard({ full = false }: { full?: boolean }) {
  const shared = useContext(AnalyticsContext),
    fallback = useRemote<Analytics>(shared ? '' : '/admin/analytics'),
    r = shared || fallback,
    a = r.data;
  const insight = useRemote<DashboardInsights>('/admin/dashboard-insights');
  const [range, setRange] = useState<'8w' | '3m' | '6m'>('8w');
  const title = full ? 'Báo cáo thống kê' : 'Bảng điều khiển';
  if (!a)
    return (
      <div className="tc35-ad tc38-overview">
        <PageHeader pre="Tổng quan" title={title} />
        <Load error={r.error} reload={r.reload} />
      </div>
    );
  const weeks = insight.data?.weeks || [],
    weekly = weeks.length > 0 && range === '8w',
    months = range === '3m' ? 3 : 6,
    period = weekly ? '8 tuần' : months + ' tháng',
    q = a.queues;
  const available = weeks.length ? range : range === '8w' ? '6m' : range;
  const data: TrendRow[] = weekly
    ? weeks.map((x) => ({
        id: x.start,
        short: dayMonth(x.start),
        label: dayMonth(x.start) + '–' + dayMonth(x.end),
        requests: x.requests,
        completed: x.completed,
      }))
    : a.months
        .map((m, i) => ({
          id: m,
          short: m.slice(5, 7) + '/' + m.slice(2, 4),
          label: monthYear(m),
          requests: a.bookings[i],
          completed: a.completed[i],
        }))
        .slice(-months);
  const chartRequests = data.map((x) => x.requests),
    chartDone = data.map((x) => x.completed);
  const newTutors = weekly ? weeks.map((x) => x.newTutors) : a.newTutors.slice(-months);
  const newStudents = weekly ? weeks.map((x) => x.newStudents) : a.newStudents.slice(-months);
  const canShowWeeklyPaid = weekly && weeks.every((x) => typeof x.paidVnd === 'number');
  const paid = canShowWeeklyPaid
    ? weeks.map((x) => moneyNumber(x.paidVnd || 0))
    : a.revenue.slice(-months);
  const status = a.status.map((x) => ({
    label: statusMeta[x.status]?.[0] || x.status,
    value: x.n,
    color: statusMeta[x.status]?.[1] || 'var(--color-rule)',
  }));
  const totalReq = sum(status.map((x) => x.value)),
    comp = a.status.find((x) => x.status === 'completed')?.n || 0;
  const activeRatings = insight.data?.totalRatings ?? sum(a.ratings.map((x) => x.n));
  const regions = insight.data?.regions || [];
  const subjects = a.subjects.map((x) => ({
    label: x.name,
    value: x.n,
    color: 'var(--color-ink)',
  }));
  const tasks = [
    { to: '/admin/tutors', label: 'Hồ sơ gia sư', icon: 'shield', n: q.tutorsPending },
    { to: '/admin/tutors', label: 'Ảnh minh chứng', icon: 'docs', n: q.docsPending },
    { to: '/admin/media', label: 'Học liệu và khóa học', icon: 'media', n: q.mediaPending },
    { to: '/admin/reviews', label: 'Báo cáo đánh giá', icon: 'star', n: q.reportsOpen },
  ];
  const exportCsv = () =>
    downloadCsv(
      'bao-cao-learnbridge.csv',
      weekly
        ? [
            [
              'Tuần bắt đầu',
              'Tuần kết thúc',
              'Yêu cầu mới',
              'Buổi hoàn thành',
              'Học sinh mới',
              'Gia sư mới',
              ...(canShowWeeklyPaid ? ['Doanh thu thử nghiệm (đ)'] : []),
            ],
            ...weeks.map((x) => [
              x.start,
              x.end,
              x.requests,
              x.completed,
              x.newStudents,
              x.newTutors,
              ...(canShowWeeklyPaid ? [x.paidVnd || 0] : []),
            ]),
          ]
        : [
            [
              'Tháng',
              'Yêu cầu mới',
              'Buổi hoàn thành',
              'Học sinh mới',
              'Gia sư mới',
              'Doanh thu thử nghiệm (đ)',
            ],
            ...a.months
              .map((m, i) => [
                m,
                a.bookings[i],
                a.completed[i],
                a.newStudents[i],
                a.newTutors[i],
                a.revenue[i],
              ])
              .slice(-months),
          ],
    );
  return (
    <div className="tc35-ad tc38-overview">
      <header className="tc35-ad-header">
        <div>
          <p>TRUNG TÂM ĐIỀU HÀNH</p>
          <h1>{title}</h1>
          <span>Theo dõi hoạt động gia sư và quản lý hệ thống</span>
        </div>
        <div>
          <button
            type="button"
            className={btnLine}
            onClick={() => {
              r.reload();
              insight.reload();
            }}
          >
            <ConsoleIcon name="refresh" size={16} /> Làm mới
          </button>
          <button type="button" className={btn} onClick={exportCsv}>
            <ConsoleIcon name="download" size={16} /> Xuất CSV
          </button>
        </div>
      </header>
      <div className="tc35-ad-lead">
        <section className="tc35-ad-card tc35-ad-welcome">
          <div>
            <p>TỔNG QUAN LEARNBRIDGE</p>
            <h2>Chào mừng bạn trở lại</h2>
            <p>Kiểm tra hồ sơ chờ duyệt, theo dõi yêu cầu học và xem tình hình giảng dạy.</p>
            <div className="tc35-ad-welcome-links">
              <Link to="/admin/tutors">
                <strong>{nd(q.tutorsPending)}</strong>
                <span>Hồ sơ chờ duyệt</span>
              </Link>
              <Link to="/admin/media">
                <strong>{nd(q.mediaPending)}</strong>
                <span>Học liệu chờ duyệt</span>
              </Link>
            </div>
          </div>
        </section>
        <section className="tc35-ad-card tc35-ad-hero-number">
          <h2>Học sinh / phụ huynh</h2>
          <strong>{nd(a.totals.students)}</strong>
          <p>
            +{nd(sum(newStudents))} đăng ký trong {period}
          </p>
          <DashSpark values={newStudents} />
        </section>
        <section className="tc35-ad-card tc35-ad-hero-number tc35-ad-completion">
          <h2>Tỷ lệ yêu cầu hoàn thành</h2>
          <div>
            <DashGauge count={comp} total={totalReq} />
          </div>
          <p>
            {nd(comp)} / {nd(totalReq)} yêu cầu từ trước đến nay
          </p>
        </section>
      </div>
      <section className="tc35-ad-metrics" aria-label="Chỉ số vận hành">
        <DashMetric
          label="Buổi hoàn thành"
          value={nd(sum(chartDone))}
          note={period + ' gần đây'}
          values={chartDone}
          color="var(--color-ink)"
        />
        <DashMetric
          label="Doanh thu thử nghiệm"
          value={vnd(sum(paid))}
          note={
            (weekly && !canShowWeeklyPaid ? months + ' tháng' : period) + ' · Không thu tiền thật'
          }
          values={paid}
          color="var(--color-ink)"
        />
        <DashMetric
          label="Gia sư đăng ký mới"
          value={nd(sum(newTutors))}
          note={period + ' · ' + nd(a.totals.tutors) + ' gia sư đã duyệt'}
          values={newTutors}
          color="var(--color-ink)"
        />
        <DashMetric
          label="Điểm đánh giá trung bình"
          value={
            activeRatings
              ? Number(a.totals.avgRating).toLocaleString('vi-VN', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 2,
                }) + ' / 5'
              : '—'
          }
          note={nd(activeRatings) + ' đánh giá đang hiển thị'}
          values={a.ratings
            .slice()
            .reverse()
            .map((x) => x.n)}
          bars
          color="var(--color-ink)"
        />
      </section>
      <section className="tc35-ad-queues" aria-label="Hàng chờ xử lý">
        {tasks.map((t) => (
          <Link key={t.label} to={t.to} className="tc35-ad-card">
            <span className="tc35-ad-queue-icon">
              <ConsoleIcon name={t.icon} size={18} />
            </span>
            <span>
              <strong>
                {nd(t.n)} {t.label.toLocaleLowerCase('vi')}
              </strong>
              <small>{t.n ? 'Đang chờ xử lý' : 'Không có mục đang chờ'}</small>
            </span>
            <ConsoleIcon name="arrow" size={15} />
          </Link>
        ))}
      </section>
      <div className="tc35-ad-reports">
        <DashPanel
          title="Hoạt động đặt lịch"
          description={
            weekly
              ? 'Yêu cầu theo ngày tạo; buổi hoàn thành theo ngày học. Tuần hiện tại chưa kết thúc.'
              : 'Yêu cầu theo ngày tạo; buổi hoàn thành theo ngày học.'
          }
          side={
            <label className="tc35-ad-range">
              <span className="sr-only">Khoảng thời gian biểu đồ</span>
              <select value={available} onChange={(e) => setRange(e.target.value as typeof range)}>
                {weeks.length > 0 && <option value="8w">8 tuần</option>}
                <option value="3m">3 tháng</option>
                <option value="6m">6 tháng</option>
              </select>
            </label>
          }
        >
          {insight.error && !weeks.length && (
            <div className="tc35-ad-range-notice" role="status">
              Chưa tải được dữ liệu theo tuần. Đang hiển thị theo tháng.{' '}
              <button type="button" onClick={insight.reload}>
                Thử lại
              </button>
            </div>
          )}
          <TrendChart key={available} data={data} />
        </DashPanel>
        <DashPanel title="Trạng thái yêu cầu" description="Phân bổ của các yêu cầu hiện có">
          <StatusRing parts={status} />
        </DashPanel>
      </div>
      <div className="tc35-ad-secondary">
        <DashPanel
          title={regions.length ? 'Khu vực gia sư' : 'Môn học được yêu cầu nhiều'}
          description={
            regions.length
              ? 'Gia sư đã duyệt và còn hoạt động, theo khu vực khai báo.'
              : 'Tổng hợp yêu cầu theo môn học.'
          }
        >
          <DashBars
            items={
              regions.length
                ? regions.map((x) => ({ label: x.city, value: x.count, color: 'var(--color-ink)' }))
                : subjects
            }
          />
        </DashPanel>
        <DashPanel
          title="Tổng hợp xử lý yêu cầu"
          description="Số liệu hiện tại, không phải tỷ lệ chuyển đổi theo thời gian. Nhóm đã nhận gồm lịch xác nhận hoặc đã hoàn thành."
        >
          <DashBars
            items={a.funnel.map((x) => ({
              label: x.label === 'Được nhận dạy' ? 'Đã xác nhận / hoàn thành' : x.label,
              value: x.n,
              color: 'var(--color-cyan)',
            }))}
          />
        </DashPanel>
      </div>
      {full && (
        <div className="tc35-ad-secondary">
          <DashPanel title="Doanh thu thử nghiệm theo tháng" description={a.paymentNote}>
            <DashBars
              items={a.months.map((m, i) => ({
                label: monthYear(m),
                value: a.revenue[i],
                color: 'var(--color-ink)',
              }))}
              fmt={vnd}
            />
          </DashPanel>
          <DashPanel
            title="Phân bố điểm đánh giá"
            description="Chỉ tính các đánh giá đang hiển thị."
          >
            <DashBars
              items={a.ratings.map((x) => ({
                label: x.rating + ' sao',
                value: x.n,
                color: 'var(--color-ink)',
              }))}
            />
          </DashPanel>
        </div>
      )}
      <DashPanel title="Gia sư nổi bật" description="Tổng hợp theo số buổi hoàn thành và đánh giá.">
        {a.topTutors.length ? (
          <AdminTable label="Gia sư nổi bật">
            <table className="tc32-data-table min-w-[360px]">
              <thead>
                <tr>
                  <th scope="col">Gia sư</th>
                  <th scope="col">Buổi hoàn thành</th>
                  <th scope="col">Điểm</th>
                </tr>
              </thead>
              <tbody>
                {a.topTutors.map((t) => (
                  <tr key={t.id}>
                    <th scope="row">
                      <Link className="hover:underline" to={'/admin/tutors/' + t.id}>
                        {t.name}
                      </Link>
                    </th>
                    <td className="tabular-nums">{nd(t.completed)}</td>
                    <td>
                      {t.rating
                        ? '★ ' +
                          Number(t.rating).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) +
                          ' (' +
                          nd(t.reviews) +
                          ')'
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        ) : (
          <p className="tc35-ad-empty">Chưa có dữ liệu gia sư.</p>
        )}
      </DashPanel>
      <DashPanel
        title="Nhật ký quản trị"
        description="Thay đổi gần đây được ghi nhận trong hệ thống."
      >
        {a.recent.length ? (
          <AdminTable label="Nhật ký quản trị">
            <table className="tc32-data-table min-w-[535px]">
              <thead>
                <tr>
                  <th scope="col">Quản trị viên</th>
                  <th scope="col">Hành động</th>
                  <th scope="col">Đối tượng</th>
                  <th scope="col">Ngày</th>
                </tr>
              </thead>
              <tbody>
                {a.recent.map((x) => (
                  <tr key={x.id}>
                    <th scope="row">{x.admin}</th>
                    <td>
                      <code>{x.action}</code>
                      {x.detail && <small>{x.detail}</small>}
                    </td>
                    <td>
                      {x.targetType} #{x.targetId}
                    </td>
                    <td>{vnDate(x.createdAt) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        ) : (
          <p className="tc35-ad-empty">Chưa có thao tác nào được ghi lại.</p>
        )}
      </DashPanel>
    </div>
  );
}
// ===== Duyệt hồ sơ gia sư =====
type TRow = {
  id: number;
  name: string;
  email: string;
  headline: string | null;
  education: string | null;
  city: string | null;
  price: number;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string | null;
  docs: number;
  docsPending: number;
  mediaPending: number;
  rating: number;
  reviews: number;
  hasAvatar: number;
};
const stTone = {
  pending: ['Chờ duyệt', 'amber'],
  approved: ['Đã duyệt', 'green'],
  rejected: ['Cần bổ sung', 'red'],
} as const;
export function AdminTutors() {
  const r = useRemote<TRow[]>('/admin/tutors'),
    [tab, setTab] = useState('pending'),
    [term, setTerm] = useState('');
  const rows = useMemo(
    () =>
      (r.data || []).filter(
        (t) =>
          (tab === 'all' || t.status === tab) &&
          (!term || (t.name + t.email).toLowerCase().includes(term.toLowerCase())),
      ),
    [r.data, tab, term],
  );
  const count = (s: string) => (r.data || []).filter((t) => s === 'all' || t.status === s).length;
  return (
    <>
      <PageHeader
        pre="Duyệt nội dung"
        title="Hồ sơ gia sư"
        actions={
          <button
            className={btnLine}
            onClick={() =>
              downloadCsv('gia-su.csv', [
                ['ID', 'Tên', 'Email', 'Trạng thái', 'Minh chứng', 'Học phí'],
                ...(r.data || []).map((t) => [t.id, t.name, t.email, t.status, t.docs, t.price]),
              ])
            }
          >
            ⬇ Xuất CSV
          </button>
        }
      />
      <section className={card}>
        <div className={cardHead}>
          <nav className="flex flex-wrap gap-1" aria-label="Lọc trạng thái">
            {[
              ['pending', 'Chờ duyệt'],
              ['rejected', 'Cần bổ sung'],
              ['approved', 'Đã duyệt'],
              ['all', 'Tất cả'],
            ].map(([k, l]) => (
              <button
                key={k}
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className={
                  'rounded px-3 py-1.5 text-sm font-semibold ' +
                  (tab === k
                    ? 'bg-[var(--color-cyan)] text-[var(--color-ink)]'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-soft)]')
                }
              >
                {l} <span className="opacity-70">{count(k)}</span>
              </button>
            ))}
          </nav>
          <input
            className={inp + ' max-w-64'}
            type="search"
            aria-label="Tìm gia sư"
            placeholder="Tìm tên hoặc email…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        {!r.data ? (
          <div className="p-4">
            <Load error={r.error} reload={r.reload} />
          </div>
        ) : rows.length ? (
          <AdminTable label="Danh sách hồ sơ gia sư">
            <table className="tc32-data-table min-w-[760px]">
              <thead className="bg-[var(--color-soft)] text-xs text-[var(--color-muted)] uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2">
                    Gia sư
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Học vấn
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Minh chứng
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Nội dung chờ
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e7e9]">
                {rows.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--color-soft)]">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{t.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">{t.email}</p>
                    </td>
                    <td className="max-w-56 px-4 py-3 text-xs">
                      <p className="line-clamp-2">{t.education || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      {t.docs ? (
                        <>
                          {t.docs} ảnh
                          {t.docsPending > 0 && <Badge t="amber">{t.docsPending} chờ</Badge>}
                        </>
                      ) : (
                        <Badge t="red">Chưa có</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {t.mediaPending ? <Badge t="violet">{t.mediaPending} học liệu</Badge> : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge t={stTone[t.status][1]}>{stTone[t.status][0]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link className={btnLine} to={'/admin/tutors/' + t.id}>
                        Xem xét
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        ) : (
          <Empty>Không có hồ sơ nào trong mục này.</Empty>
        )}
      </section>
    </>
  );
}
type Review = {
  id: number;
  name: string;
  email: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  submittedAt: string | null;
  accountCreatedAt: string | null;
  profile: {
    headline: string;
    bio: string;
    education: string;
    occupation: string;
    experienceYears: number;
    price: number;
    city: string;
    district: string;
    mode: string;
    gender: string;
    birthYear: number | null;
    achievements: string;
    teachingMethod: string;
    avatar: string | null;
    subjects: string[];
    grades: string[];
    availability: { day: number; slot: string }[];
  };
  documents: {
    id: number;
    kind: string;
    title: string;
    issuer: string;
    year: number | null;
    bytes?: number;
    purgedAt?: string | null;
    purgeAt?: string | null;
    status: 'pending' | 'verified' | 'rejected';
    adminNote: string | null;
  }[];
  media: (Media & { lessons: number | Media['lessons'] })[];
  checklist: {
    items: { key: string; label: string; required: boolean; ok: boolean; verified?: boolean }[];
    readyToApprove: boolean;
  };
  flags: string[];
  activity: { requests: number; completed: number };
};
const slotWord: Record<string, string> = { morning: 'sáng', afternoon: 'chiều', evening: 'tối' };
const row = (k: string, v: ReactNode) => (
  <div className="grid grid-cols-[9rem_1fr] gap-2 border-b border-[var(--color-rule)] py-2 text-sm last:border-0">
    <dt className="text-[var(--color-muted)]">{k}</dt>
    <dd className="min-w-0 break-words whitespace-pre-wrap">{v || '—'}</dd>
  </div>
);
function DocRow({ d, reload }: { d: Review['documents'][number]; reload: () => void }) {
  const [note, setNote] = useState(''),
    action = useAction(reload),
    t = (
      {
        pending: ['Chờ xác minh', 'amber'],
        verified: ['Đã xác minh', 'green'],
        rejected: ['Bị từ chối', 'red'],
      } as const
    )[d.status];
  const decide = (status: string) =>
    void action.run(
      () => api('/admin/documents/' + d.id, json('PATCH', { status, note: note || undefined })),
      'Đã cập nhật minh chứng.',
    );
  return (
    <li className="grid gap-3 p-3 sm:grid-cols-[9rem_1fr]">
      {d.purgedAt || !d.bytes ? (
        <span className="text-xs text-slate-500">Đã gỡ ảnh</span>
      ) : (
        <a
          href={'/admin-api/documents/' + d.id + '/file'}
          target="_blank"
          rel="noreferrer"
          title="Mở ảnh gốc"
        >
          <img
            className="aspect-[4/3] w-full rounded border border-[var(--color-rule)] object-cover"
            src={'/admin-api/documents/' + d.id + '/file'}
            alt={'Ảnh minh chứng: ' + d.title}
            loading="lazy"
          />
        </a>
      )}
      <div className="min-w-0 text-sm">
        <p className="font-semibold">
          {d.title} <Badge t={t[1]}>{t[0]}</Badge>
        </p>
        <p className="text-xs text-[var(--color-muted)]">
          {docKinds[d.kind]}
          {d.issuer ? ' · ' + d.issuer : ''}
          {d.year ? ' · ' + d.year : ''}
        </p>
        {d.adminNote && <p className="text-xs text-[var(--color-ink)]">Ghi chú: {d.adminNote}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            className={inp + ' max-w-64'}
            aria-label="Lý do (bắt buộc khi từ chối)"
            placeholder="Lý do nếu từ chối: ảnh mờ, tên không khớp…"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button
            className={btn}
            disabled={action.busy || d.status === 'verified'}
            onClick={() => decide('verified')}
          >
            ✓ Xác minh
          </button>
          <button
            className={btnRed}
            disabled={action.busy || note.trim().length < 5}
            onClick={() => decide('rejected')}
          >
            Từ chối
          </button>
        </div>
        {action.result?.error && (
          <p role="alert" className="mt-1 text-xs text-[var(--color-ink)]">
            {action.result.message}
          </p>
        )}
      </div>
    </li>
  );
}
export function TutorReview({ id, user }: { id: number; user: User }) {
  void user;
  const r = useRemote<Review>('/admin/tutors/' + id + '/review'),
    nav = useNavigate(),
    [note, setNote] = useState(''),
    [override, setOverride] = useState(false),
    action = useAction(r.reload);
  const d = r.data;
  if (!d)
    return (
      <>
        <PageHeader pre="Duyệt hồ sơ" title="Đang tải hồ sơ" />
        <Load error={r.error} reload={r.reload} />
      </>
    );
  const p = d.profile,
    st = stTone[d.status];
  const decide = (status: 'approved' | 'rejected' | 'pending') =>
    void action.run(
      () =>
        api(
          '/admin/tutors/' + id,
          json('PATCH', { status, note: note || undefined, override: override || undefined }),
        ),
      status === 'approved'
        ? 'Đã duyệt hồ sơ.'
        : status === 'rejected'
          ? 'Đã yêu cầu gia sư bổ sung.'
          : 'Đã chuyển về chờ duyệt.',
    );
  const submit = (e: FormEvent) => e.preventDefault();
  return (
    <>
      <PageHeader
        pre="Duyệt hồ sơ gia sư"
        title={d.name}
        actions={
          <>
            <Badge t={st[1]}>{st[0]}</Badge>
            <button className={btnLine} onClick={() => nav('/admin/tutors')}>
              ← Danh sách
            </button>
          </>
        }
      />
      {!!d.flags.length && (
        <div
          className="rounded border border-[var(--color-rule)] bg-[var(--color-soft)] p-4 text-sm text-[var(--color-muted)]"
          role="alert"
        >
          <p className="font-bold">⚠ Điểm cần kiểm tra ({d.flags.length})</p>
          <ul className="mt-1 list-disc pl-5">
            {d.flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <div className="space-y-4">
          <section className={card}>
            <div className={cardHead}>
              <h2 className="font-bold">Thông tin hồ sơ</h2>
              <span className="text-xs text-[var(--color-muted)]">
                Tài khoản tạo {vnDate(d.accountCreatedAt)}
              </span>
            </div>
            <div className="grid gap-4 p-4 md:grid-cols-[8rem_1fr]">
              {p.avatar ? (
                <img
                  className="size-32 rounded border border-[var(--color-rule)] object-cover"
                  src={p.avatar.replace('?admin=1', '')}
                  alt={'Ảnh đại diện ' + d.name}
                />
              ) : (
                <div className="grid size-32 place-items-center rounded border border-dashed border-[var(--color-rule)] text-xs text-[var(--color-muted)]">
                  Chưa có ảnh đại diện
                </div>
              )}
              <dl>
                {row('Email / SĐT', d.email + (d.phone ? ' · ' + d.phone : ''))}
                {row('Tiêu đề', p.headline)}
                {row('Học vấn', p.education)}
                {row('Nghề nghiệp', p.occupation)}
                {row('Kinh nghiệm', p.experienceYears ? p.experienceYears + ' năm' : '')}
                {row('Năm sinh / giới tính', [p.birthYear, p.gender].filter(Boolean).join(' · '))}
                {row('Học phí', vnd(p.price) + ' / buổi')}
                {row(
                  'Khu vực / hình thức',
                  [p.district, p.city, p.mode].filter(Boolean).join(' · '),
                )}
              </dl>
            </div>
            <div className="border-t border-[var(--color-rule)] p-4">
              <dl>
                {row('Môn dạy', p.subjects.join(', '))}
                {row('Cấp lớp', p.grades.join(', '))}
                {row(
                  'Lịch rảnh',
                  p.availability
                    .map((a) => slotWord[a.slot] + ' ' + (a.day === 8 ? 'CN' : 'T' + a.day))
                    .join(', '),
                )}
                {row('Giới thiệu', p.bio)}
                {row('Phương pháp', p.teachingMethod)}
                {row('Thành tích', p.achievements)}
                {row(
                  'Hoạt động',
                  d.activity.requests + ' yêu cầu · ' + d.activity.completed + ' buổi hoàn thành',
                )}
              </dl>
            </div>
          </section>
          <section className={card}>
            <div className={cardHead}>
              <h2 className="font-bold">Ảnh minh chứng ({d.documents.length})</h2>
            </div>
            {d.documents.length ? (
              <ul className="divide-y divide-[#e6e7e9]">
                {d.documents.map((x) => (
                  <DocRow key={x.id} d={x} reload={r.reload} />
                ))}
              </ul>
            ) : (
              <Empty>Gia sư chưa tải minh chứng nào.</Empty>
            )}
          </section>
          <section className={card}>
            <div className={cardHead}>
              <h2 className="font-bold">Học liệu & khóa học thử ({d.media.length})</h2>
              <Link
                className="text-sm font-semibold text-[var(--color-ink)] hover:underline"
                to="/admin/media"
              >
                Mở hàng chờ duyệt →
              </Link>
            </div>
            {d.media.length ? (
              <ul className="divide-y divide-[#e6e7e9] text-sm">
                {d.media.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <span>
                      {m.kind === 'course' ? '📚' : '▶'} {m.title}
                    </span>
                    <Badge
                      t={
                        m.status === 'approved'
                          ? 'green'
                          : m.status === 'rejected'
                            ? 'red'
                            : 'amber'
                      }
                    >
                      {m.status === 'approved'
                        ? 'Đã duyệt'
                        : m.status === 'rejected'
                          ? 'Từ chối'
                          : 'Chờ duyệt'}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Chưa đăng nội dung nào.</Empty>
            )}
          </section>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20">
          <section className={card}>
            <div className={cardHead}>
              <h2 className="font-bold">Danh sách kiểm tra</h2>
            </div>
            <ul className="divide-y divide-[#eef1f5] text-sm">
              {d.checklist.items.map((i) => (
                <li key={i.key} className="flex items-start gap-2 px-4 py-2">
                  <span
                    aria-hidden="true"
                    className={
                      'font-black ' +
                      (i.ok
                        ? i.verified === false
                          ? 'text-[var(--color-ink)]'
                          : 'text-[var(--color-ink)]'
                        : i.required
                          ? 'text-[var(--color-ink)]'
                          : 'text-[var(--color-muted)]')
                    }
                  >
                    {i.ok ? (i.verified === false ? '◐' : '✓') : i.required ? '✗' : '○'}
                  </span>
                  <span>
                    {i.label}
                    {i.verified === false && i.ok && (
                      <em className="block text-xs text-[var(--color-muted)]">Chưa xác minh</em>
                    )}
                    {!i.required && (
                      <em className="block text-xs text-[var(--color-muted)]">Khuyến nghị</em>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <form className={card} onSubmit={submit}>
            <div className={cardHead}>
              <h2 className="font-bold">Quyết định</h2>
            </div>
            <div className="grid gap-3 p-4 text-sm">
              {d.reviewNote && (
                <p className="rounded bg-[var(--color-soft)] p-2 text-xs text-[var(--color-muted)]">
                  Phản hồi gần nhất: {d.reviewNote}
                </p>
              )}
              <label className="grid gap-1 font-semibold">
                Ghi chú / lý do
                <textarea
                  className={inp}
                  rows={4}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Bắt buộc khi từ chối hoặc duyệt ngoại lệ. Gia sư sẽ nhận được nội dung này."
                />
              </label>
              {!d.checklist.readyToApprove && (
                <label className="flex items-start gap-2 rounded bg-[var(--color-soft)] p-2 text-xs text-[var(--color-muted)]">
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(e) => setOverride(e.target.checked)}
                  />
                  Hồ sơ chưa đủ căn cứ. Tôi muốn duyệt ngoại lệ (cần ghi lý do ≥ 10 ký tự).
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn}
                  disabled={
                    action.busy ||
                    d.status === 'approved' ||
                    (!d.checklist.readyToApprove && (!override || note.trim().length < 10))
                  }
                  onClick={() => decide('approved')}
                >
                  ✓ Duyệt hồ sơ
                </button>
                <button
                  type="button"
                  className={btnRed}
                  disabled={action.busy || note.trim().length < 10}
                  onClick={() => decide('rejected')}
                >
                  Yêu cầu bổ sung
                </button>
                <button
                  type="button"
                  className={btnLine}
                  disabled={action.busy || d.status === 'pending'}
                  onClick={() => decide('pending')}
                >
                  Về chờ duyệt
                </button>
              </div>
              {action.result && <Notice {...action.result} />}
            </div>
          </form>
        </aside>
      </div>
    </>
  );
}
// ===== Video / khóa học =====
export function AdminMedia() {
  const [st, setSt] = useState('pending'),
    r = useRemote<(Media & { status: string; adminNote: string | null; tutorName: string })[]>(
      '/admin/media?status=' + st,
    ),
    action = useAction(r.reload),
    [notes, setNotes] = useState<Record<number, string>>({});
  const decide = (id: number, status: string) =>
    void action.run(
      () => api('/admin/media/' + id, json('PATCH', { status, note: notes[id] || undefined })),
      status === 'approved' ? 'Đã duyệt nội dung.' : 'Đã từ chối nội dung.',
    );
  return (
    <>
      <PageHeader pre="Duyệt nội dung" title="Học liệu & khóa học thử miễn phí" />
      <nav className="flex gap-1" aria-label="Trạng thái">
        {[
          ['pending', 'Chờ duyệt'],
          ['approved', 'Đã duyệt'],
          ['rejected', 'Từ chối'],
        ].map(([k, l]) => (
          <button
            key={k}
            aria-pressed={st === k}
            className={
              'rounded px-3 py-1.5 text-sm font-semibold ' +
              (st === k
                ? 'bg-[var(--color-cyan)] text-[var(--color-ink)]'
                : 'bg-white text-[var(--color-muted)] hover:bg-[var(--color-soft)]')
            }
            onClick={() => setSt(k)}
          >
            {l}
          </button>
        ))}
      </nav>
      {action.result && <Notice {...action.result} />}
      {!r.data ? (
        <Load error={r.error} reload={r.reload} />
      ) : r.data.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {r.data.map((m) => (
            <div key={m.id} className={card + ' flex flex-col'}>
              <div className="p-3">
                <MediaCard m={m} review />
              </div>
              <div className="mt-auto grid gap-2 border-t border-[var(--color-rule)] p-3 text-sm">
                <p className="text-xs text-[var(--color-muted)]">
                  Gia sư:{' '}
                  <Link
                    className="font-semibold text-[var(--color-ink)]"
                    to={'/admin/tutors/' + m.tutorId}
                  >
                    {m.tutorName}
                  </Link>
                  . Kiểm tra đúng môn, phạm vi người xem và trang đích. Không duyệt liên kết yêu cầu
                  học sinh cung cấp dữ liệu không cần thiết.
                </p>
                {m.adminNote && (
                  <p className="text-xs text-[var(--color-ink)]">Ghi chú: {m.adminNote}</p>
                )}
                <input
                  className={inp}
                  aria-label="Lý do"
                  maxLength={500}
                  placeholder="Lý do (bắt buộc khi từ chối)"
                  value={notes[m.id] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [m.id]: e.target.value }))}
                />
                <div className="flex gap-2">
                  <button
                    className={btn}
                    disabled={action.busy || m.status === 'approved'}
                    onClick={() => decide(m.id, 'approved')}
                  >
                    ✓ Duyệt
                  </button>
                  <button
                    className={btnRed}
                    disabled={action.busy || (notes[m.id] || '').trim().length < 10}
                    onClick={() => decide(m.id, 'rejected')}
                  >
                    Từ chối
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={card}>
          <Empty>Không có nội dung ở trạng thái này.</Empty>
        </div>
      )}
    </>
  );
}
// ===== Đánh giá & báo cáo =====
type Rep = {
  id: number;
  reason: string;
  detail: string;
  status: 'open' | 'actioned' | 'dismissed';
  adminNote: string | null;
  createdAt: string;
  reporterName: string;
  reporterRole: string;
  reviewId: number;
  rating: number;
  comment: string;
  visible: number;
  studentName: string;
  tutorName: string;
};
type Rv = {
  id: number;
  name: string;
  tutorName: string;
  rating: number;
  comment: string;
  visible: boolean | number;
  hiddenReason: string | null;
  openReports: number;
  createdAt: string;
};
const reasonText: Record<string, string> = {
  offensive: 'Ngôn từ xúc phạm',
  fake: 'Nghi đánh giá giả',
  spam: 'Spam / quảng cáo',
  privacy: 'Lộ thông tin cá nhân',
  other: 'Lý do khác',
};
export function AdminReviews() {
  const [tab, setTab] = useState<'reports' | 'all'>('reports'),
    rep = useRemote<Rep[]>('/admin/reports'),
    all = useRemote<Rv[]>('/admin/reviews');
  const reload = () => {
      rep.reload();
      all.reload();
    },
    action = useAction(reload),
    [reasons, setReasons] = useState<Record<number, string>>({});
  const hide = (id: number) =>
    void action.run(
      () => api('/admin/reviews/' + id, json('PATCH', { visible: false, reason: reasons[id] })),
      'Đã ẩn đánh giá và thông báo cho học sinh.',
    );
  const show = (id: number) =>
    void action.run(
      () => api('/admin/reviews/' + id, json('PATCH', { visible: true })),
      'Đã hiện lại đánh giá.',
    );
  const open = (rep.data || []).filter((x) => x.status === 'open').length;
  const reasonInput = (id: number) => (
    <input
      className={inp}
      aria-label="Lý do ẩn (bắt buộc)"
      maxLength={300}
      placeholder="Lý do ẩn (≥ 10 ký tự, học sinh sẽ nhận được)"
      value={reasons[id] || ''}
      onChange={(e) => setReasons((x) => ({ ...x, [id]: e.target.value }))}
    />
  );
  return (
    <>
      <PageHeader pre="Duyệt nội dung" title="Đánh giá & báo cáo" />
      <p className="rounded border border-[var(--color-rule)] bg-[var(--color-soft)] p-3 text-sm text-[var(--color-muted)]">
        Mỗi buổi học đã hoàn thành chỉ có một đánh giá. Quản trị viên chỉ ẩn đánh giá khi có lý do
        và mọi thao tác được ghi vào nhật ký quản trị.
      </p>
      <nav className="flex gap-1" aria-label="Loại danh sách">
        {(
          [
            ['reports', 'Báo cáo (' + open + ' chờ)'],
            ['all', 'Tất cả đánh giá'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            aria-pressed={tab === k}
            className={
              'rounded px-3 py-1.5 text-sm font-semibold ' +
              (tab === k
                ? 'bg-[var(--color-cyan)] text-[var(--color-ink)]'
                : 'bg-white text-[var(--color-muted)] hover:bg-[var(--color-soft)]')
            }
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </nav>
      {action.result && <Notice {...action.result} />}
      {tab === 'reports' ? (
        !rep.data ? (
          <Load error={rep.error} reload={rep.reload} />
        ) : rep.data.length ? (
          <div className="grid gap-3">
            {rep.data.map((x) => (
              <article key={x.id} className={card + ' p-4'}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm">
                    <Badge
                      t={x.status === 'open' ? 'amber' : x.status === 'actioned' ? 'red' : 'gray'}
                    >
                      {x.status === 'open'
                        ? 'Chờ xử lý'
                        : x.status === 'actioned'
                          ? 'Đã ẩn'
                          : 'Đã bỏ qua'}
                    </Badge>{' '}
                    <strong>{reasonText[x.reason]}</strong> · bởi {x.reporterName} (
                    {x.reporterRole === 'tutor' ? 'gia sư' : 'học sinh'}) · {vnDate(x.createdAt)}
                  </p>
                  <span className="text-xs text-[var(--color-muted)]">
                    Đánh giá #{x.reviewId} · {x.studentName} → {x.tutorName}
                  </span>
                </div>
                {x.detail && (
                  <p className="mt-1 text-sm text-[var(--color-muted)]">Mô tả: {x.detail}</p>
                )}
                <blockquote className="mt-2 rounded border-l-4 border-[var(--color-rule)] bg-[var(--color-soft)] p-3 text-sm">
                  <strong>★ {x.rating}</strong> — {x.comment || <em>Không có nhận xét</em>}
                  {!x.visible && (
                    <span className="ml-2 text-xs text-[var(--color-ink)]">(đang ẩn)</span>
                  )}
                </blockquote>
                {x.status === 'open' ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                    {reasonInput(x.reviewId)}
                    <button
                      className={btnRed}
                      disabled={action.busy || (reasons[x.reviewId] || '').trim().length < 10}
                      onClick={() => hide(x.reviewId)}
                    >
                      Ẩn đánh giá
                    </button>
                    <button
                      className={btnLine}
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(
                          () =>
                            api(
                              '/admin/reports/' + x.id,
                              json('PATCH', {
                                status: 'dismissed',
                                note: reasons[x.reviewId] || undefined,
                              }),
                            ),
                          'Đã bỏ qua báo cáo.',
                        )
                      }
                    >
                      Không vi phạm
                    </button>
                  </div>
                ) : (
                  x.adminNote && (
                    <p className="mt-2 text-xs text-[var(--color-muted)]">Xử lý: {x.adminNote}</p>
                  )
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className={card}>
            <Empty>Chưa có báo cáo nào.</Empty>
          </div>
        )
      ) : !all.data ? (
        <Load error={all.error} reload={all.reload} />
      ) : (
        <section className={card}>
          <AdminTable label="Danh sách đánh giá">
            <table className="tc32-data-table min-w-[760px]">
              <thead className="bg-[var(--color-soft)] text-xs text-[var(--color-muted)] uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2">
                    Học sinh → Gia sư
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Điểm
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Nhận xét
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-4 py-2 w-80">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e7e9]">
                {all.data.map((x) => (
                  <tr key={x.id}>
                    <td className="px-4 py-3">
                      {x.name} → <strong>{x.tutorName}</strong>
                    </td>
                    <td className="px-4 py-3">★ {x.rating}</td>
                    <td className="max-w-72 px-4 py-3 text-xs break-words">
                      {x.comment || '—'}
                      {!!x.openReports && <Badge t="amber">{x.openReports} báo cáo</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      {x.visible ? (
                        <Badge t="green">Hiển thị</Badge>
                      ) : (
                        <>
                          <Badge t="red">Đã ẩn</Badge>
                          <p className="mt-1 text-xs text-[var(--color-muted)]">{x.hiddenReason}</p>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {x.visible ? (
                        <div className="grid gap-1">
                          {reasonInput(x.id)}
                          <button
                            className={btnRed}
                            disabled={action.busy || (reasons[x.id] || '').trim().length < 10}
                            onClick={() => hide(x.id)}
                          >
                            Ẩn đánh giá
                          </button>
                        </div>
                      ) : (
                        <button
                          className={btnLine}
                          disabled={action.busy}
                          onClick={() => show(x.id)}
                        >
                          Hiện lại
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        </section>
      )}
    </>
  );
}
// ===== Người dùng =====
type U = {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean | number;
  moderationReportId?: number | null;
};
export function AdminUsers({ user }: { user: User }) {
  const r = useRemote<U[]>('/admin/users'),
    action = useAction(r.reload),
    [term, setTerm] = useState(''),
    [role, setRole] = useState('');
  const rows = (r.data || []).filter(
    (u) =>
      (!role || u.role === role) &&
      (!term || (u.name + u.email).toLowerCase().includes(term.toLowerCase())),
  );
  return (
    <>
      <PageHeader
        pre="Vận hành"
        title="Người dùng"
        actions={
          <button
            className={btnLine}
            onClick={() =>
              downloadCsv('nguoi-dung.csv', [
                ['ID', 'Tên', 'Email', 'Vai trò', 'Hoạt động'],
                ...rows.map((u) => [u.id, u.name, u.email, u.role, u.active ? 'có' : 'khóa']),
              ])
            }
          >
            ⬇ Xuất CSV
          </button>
        }
      />
      <section className={card}>
        <div className={cardHead}>
          <div className="flex gap-2">
            <select
              className={inp}
              aria-label="Lọc vai trò"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="">Mọi vai trò</option>
              <option value="student">Học sinh / phụ huynh</option>
              <option value="tutor">Gia sư</option>
              <option value="admin">Quản trị</option>
            </select>
          </div>
          <input
            className={inp + ' max-w-64'}
            type="search"
            aria-label="Tìm người dùng"
            placeholder="Tìm tên hoặc email…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        {action.result && (
          <div className="p-3">
            <Notice {...action.result} />
          </div>
        )}
        {!r.data ? (
          <div className="p-4">
            <Load error={r.error} reload={r.reload} />
          </div>
        ) : (
          <AdminTable label="Danh sách người dùng">
            <table className="tc32-data-table min-w-[640px]">
              <thead className="bg-[var(--color-soft)] text-xs text-[var(--color-muted)] uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2">
                    Người dùng
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Vai trò
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e7e9]">
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{u.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        t={u.role === 'admin' ? 'violet' : u.role === 'tutor' ? 'blue' : 'gray'}
                      >
                        {u.role === 'admin'
                          ? 'Quản trị'
                          : u.role === 'tutor'
                            ? 'Gia sư'
                            : 'Học sinh'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {u.active ? (
                        <Badge t="green">Hoạt động</Badge>
                      ) : (
                        <Badge t="red">
                          {u.moderationReportId ? 'Khóa do vi phạm' : 'Đã khóa'}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.moderationReportId ? (
                        <Link
                          to={'/admin/trust?report=' + u.moderationReportId}
                          className={btnLine}
                        >
                          Xem hồ sơ xử lý
                        </Link>
                      ) : (
                        u.role !== 'admin' &&
                        u.id !== user.id && (
                          <button
                            className={u.active ? btnRed : btnLine}
                            disabled={action.busy}
                            onClick={() => {
                              if (!u.active || window.confirm('Khóa tài khoản ' + u.name + '?'))
                                void action.run(
                                  () =>
                                    api(
                                      '/admin/users/' + u.id,
                                      json('PATCH', { active: !u.active }),
                                    ),
                                  u.active ? 'Đã khóa tài khoản.' : 'Đã mở khóa.',
                                );
                            }}
                          >
                            {u.active ? 'Khóa' : 'Mở khóa'}
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        )}
      </section>
    </>
  );
}
