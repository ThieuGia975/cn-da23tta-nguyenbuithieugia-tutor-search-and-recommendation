import AccountSettings from './AccountSettings';
import { SocialConnections } from './SocialLogin';
import ThemeToggle from './ThemeToggle';
import { SubjectIcon, buildSubjectMarks } from './SubjectIcon';
import SeriesWorkspace, { HoldWindow } from './BookingHolds';
import { ClassLearning, TutorLearning } from './ClassLearning';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api, json, safeExternalUrl, type User } from './api';
import { Reschedule } from './Reschedule';
import './ui-workspace.css';
import './ui-workspace-v38.css';
import { OverviewCharts, OverviewMetrics } from './RoleOverview';
import PersonalCalendar from './PersonalCalendar';
import PaymentCard from './PaymentCard';
import PaymentHistory from './PaymentHistory';
import { JournalInline, JournalPage, JournalStrip } from './Journal';
import { HomeworkPage } from './Homework';
import { LearningProgress } from './LearningProgress';
import { MessagesHub } from './Chat';
import { TutorTrust } from './Vetting';
import { GoogleBookingTools, Integrations } from './Google';
import { PrivacyAdmin, PrivacyWorkspace, FamilyWorkspace } from './Privacy';
import { AdminLessonDisputes, BookingIssuePanel, TutorTrialSettings } from './LessonsPlus';
import { TrustModeration, ReportButton as AccountReportButton } from './Trust';
const Earnings = lazy(() => import('./Earnings'));
const FitMetrics = lazy(() => import('./FitMetrics'));
const AdminRoles = lazy(() => import('./AdminRoles'));
const TutorCourses = lazy(() => import('./Courses').then((m) => ({ default: m.TutorCourses })));
const StudentCourses = lazy(() => import('./Courses').then((m) => ({ default: m.StudentCourses })));
const AdminCourses = lazy(() => import('./Courses').then((m) => ({ default: m.AdminCourses })));
const StudyGroups = lazy(() => import('./StudyGroups').then((m) => ({ default: m.StudyGroups })));
const AdminStudyGroups = lazy(() =>
  import('./StudyGroups').then((m) => ({ default: m.AdminStudyGroups })),
);
import {
  AdminDashboard,
  AdminMedia,
  AdminReviews,
  AdminShell,
  AdminTutors,
  AdminUsers,
  TutorReview,
} from './Admin';
import './ui-design-workspace.css';

type Presence = 'student' | 'tutor' | 'admin';
type Item = { id: number; name: string; icon?: string };
type Slot = { day: number; slot: 'morning' | 'afternoon' | 'evening' };
type Status = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'rejected';
const panel = 'ws-panel ws-design-panel';
const button = 'ws-btn is-primary ws-design-action';
const outline = 'ws-btn ws-design-action';
const field = 'ws-design-field';
const sublink = 'ws-design-link';
const roleNames = {
  student: 'Không gian học tập',
  tutor: 'Không gian giảng dạy',
  admin: 'Quản trị hệ thống',
};
const menu: Record<Presence, [string, string, string][]> = {
  student: [
    ['', '◫', 'Tổng quan'],
    ['calendar', '▦', 'Lịch học'],
    ['bookings', '◇', 'Yêu cầu học'],
    ['series', '▦', 'Gói học'],
    ['favorites', '♡', 'Gia sư đã lưu'],
    ['journal', '✎', 'Nhật ký học tập'],
    ['homework', '▤', 'Bài tập của tôi'],
    ['progress', '▥', 'Tiến độ & kết quả'],
    ['learning', '▤', 'Học liệu & bài kiểm tra'],
    ['courses', '▤', 'Khóa học'],
    ['study-groups', '▱', 'Nhóm học'],
    ['family', '▤', 'Hồ sơ con'],
    ['privacy', '◇', 'Quyền riêng tư'],
    ['payments', '₫', 'Thanh toán'],
    ['messages', '▱', 'Tin nhắn'],
    ['integrations', 'G', 'Tích hợp Google'],
    ['notifications', '●', 'Thông báo'],
    ['profile', '▤', 'Hồ sơ & nhu cầu'],
    ['settings', '◇', 'Cài đặt tài khoản'],
  ],
  tutor: [
    ['', '◫', 'Tổng quan'],
    ['calendar', '▦', 'Lịch dạy'],
    ['bookings', '◇', 'Yêu cầu học'],
    ['series', '▦', 'Gói học'],
    ['journal', '✎', 'Nhật ký buổi học'],
    ['homework', '▤', 'Quản lý bài tập'],
    ['progress', '▥', 'Tiến độ & kết quả'],
    ['learning', '▤', 'Học liệu & bài kiểm tra'],
    ['courses', '▤', 'Khóa học'],
    ['study-groups', '▱', 'Nhóm học'],
    ['payments', '₫', 'Học phí'],
    ['earnings', '₫', 'Doanh thu'],
    ['privacy', '◇', 'Quyền riêng tư'],
    ['messages', '▱', 'Tin nhắn'],
    ['verification', '✓', 'Xác minh & học thử'],
    ['integrations', 'G', 'Tích hợp Google'],
    ['notifications', '●', 'Thông báo'],
    ['profile', '▤', 'Hồ sơ & lịch rảnh'],
    ['settings', '◇', 'Cài đặt tài khoản'],
  ],
  admin: [
    ['', '◫', 'Tổng quan'],
    ['tutors', '♙', 'Gia sư'],
    ['users', '♧', 'Người dùng'],
    ['subjects', '▤', 'Môn học'],
    ['grades', '▦', 'Cấp lớp'],
    ['bookings', '◇', 'Yêu cầu học'],
    ['reviews', '☆', 'Đánh giá'],
    ['payments', '₫', 'Giao dịch thử'],
  ],
};
const statusText: Record<string, string> = {
  expired: 'Hết hạn giữ chỗ',
  pending: 'Chờ phản hồi',
  accepted: 'Đã xác nhận',
  completed: 'Đã hoàn thành',
  rejected: 'Đã từ chối',
  cancelled: 'Đã hủy',
  approved: 'Đã duyệt',
  hidden: 'Đã ẩn',
  active: 'Đang hoạt động',
  inactive: 'Đã khóa',
  visible: 'Đang hiển thị',
};
const statusTone: Record<string, string> = {
  expired: 'neutral',
  pending: 'pending',
  accepted: 'selected',
  completed: 'success',
  rejected: 'neutral',
  cancelled: 'neutral',
  approved: 'success',
  active: 'success',
  hidden: 'neutral',
  inactive: 'neutral',
};
const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];
const money = (n: number | string | undefined) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));
function fmtDate(raw: string | null | undefined, time = false) {
  if (!raw) return 'Chưa hẹn giờ';
  const dt = new Date(
    raw.includes('T') || raw.length <= 10 ? raw : raw.replace(' ', 'T') + '+07:00',
  );
  if (Number.isNaN(dt.getTime())) return raw;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    ...(time ? { timeStyle: 'short' } : {}),
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(dt);
}
function Badge({ status }: { status: string }) {
  return (
    <span className="ws-design-status" data-tone={statusTone[status] || 'neutral'}>
      {statusText[status] || status}
    </span>
  );
}
function Heading({
  eyebrow,
  title,
  desc,
  side,
}: {
  eyebrow: string;
  title: string;
  desc?: string;
  side?: ReactNode;
}) {
  return (
    <header className="ws-page-title ws-design-page-heading">
      <div className="min-w-0">
        <p className="mb-2 text-[11px] font-bold tracking-[0.16em] text-[var(--color-muted)]">
          {eyebrow}
        </p>
        <h1 className="m-0 break-words text-2xl font-bold tracking-normal sm:text-4xl">{title}</h1>
        {desc && <p className="mt-2 text-sm leading-relaxed text-[var(--color-muted)]">{desc}</p>}
      </div>
      {side}
    </header>
  );
}
function Pane({
  title,
  children,
  aside,
  id,
  styleClass,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
  id?: string;
  styleClass?: string;
}) {
  return (
    <section id={id} className={styleClass || panel}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-lg font-bold text-[var(--color-ink)]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
function Place({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-[4px] border border-dashed border-[var(--color-rule)] bg-[var(--color-soft)] p-5 text-center text-sm leading-relaxed text-[var(--color-muted)]">
      {children}
    </p>
  );
}
function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        'rounded-[4px] p-3 text-sm ' +
        (error
          ? 'bg-[var(--color-soft)] text-[var(--color-ink)]'
          : 'bg-[var(--color-soft)] text-[var(--color-ink)]')
      }
    >
      {message}
    </p>
  );
}
function Load({ error, reload }: { error?: string; reload: () => void }) {
  return error ? (
    <div className="space-y-2">
      <Notice message={error} error />
      <button className={outline} onClick={reload}>
        Thử lại
      </button>
    </div>
  ) : (
    <p role="status" className="rounded-[4px] bg-white p-5 text-sm text-[var(--color-muted)]">
      Đang tải dữ liệu…
    </p>
  );
}
function Label({ title, children, help }: { title: string; children: ReactNode; help?: string }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-[var(--color-ink)]">
      <span>{title}</span>
      {children}
      {help && <small className="text-[var(--color-muted)]">{help}</small>}
    </label>
  );
}
function messageOf(e: unknown) {
  return e instanceof Error ? e.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.';
}
function useRemote<T>(path: string) {
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  useEffect(() => {
    let current = true;
    if (!path) return;
    api<T>(path)
      .then((data) => {
        if (current) setState({ path, data });
      })
      .catch((e) => {
        if (current) setState({ path, error: messageOf(e) });
      });
    return () => {
      current = false;
    };
  }, [path, revision]);
  return { ...(state.path === path ? state : { path }), reload };
}
function useAction(reload?: () => void) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  const run = async (fn: () => Promise<unknown>, done = 'Đã lưu thay đổi.') => {
    if (busy) return false;
    setBusy(true);
    setResult(undefined);
    try {
      await fn();
      setResult({ message: done });
      reload?.();
      return true;
    } catch (e) {
      setResult({ message: messageOf(e), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, result, run };
}
function Stats({ values }: { values: { label: string; value: string | number }[] }) {
  const tint = [
    'bg-white',
    'bg-[var(--color-soft)]',
    'bg-[var(--color-soft)]',
    'bg-[var(--color-soft)]',
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {values.map((v, i) => (
        <div
          key={v.label}
          className={'rounded-[4px] border border-[var(--color-rule)] p-4 sm:p-5 ' + tint[i % 4]}
        >
          <strong className="block text-2xl font-bold text-[var(--color-ink)] sm:text-3xl">
            {v.value}
          </strong>
          <span className="mt-1 block text-sm leading-snug text-[var(--color-muted)]">
            {v.label}
          </span>
        </div>
      ))}
    </div>
  );
}
function signLetter(name: string) {
  return name.trim().split(/\s+/).at(-1)?.charAt(0)?.toUpperCase() || 'T';
}
const iconPaths: Record<string, ReactNode> = {
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2" />
    </>
  ),
  bookings: (
    <>
      <path d="M8 5H5v16h14V5h-3M9 10h6m-6 4h6m-6 4h4" />
      <rect x="8" y="3" width="8" height="4" rx="1" />
    </>
  ),
  courses: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="1" />
      <path d="m10 8 5 3-5 3Zm-2 13h8m-4-4v4" />
    </>
  ),
  'study-groups': (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-16a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" />
    </>
  ),
  series: <path d="M20 8h-6m6 0-3-3m3 3-3 3M4 16h6m-6 0 3-3m-3 3 3 3M4 8h6m10 8h-6" />,
  learning: <path d="M3 17h18M5 7l7-4 7 4-7 4-7-4Zm2 3v4c3 2 7 2 10 0v-4m2-3v4M6 20h12" />,
  family: (
    <>
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.25" />
      <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-6h1a4 4 0 0 1 4 4v2" />
    </>
  ),
  verification: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm-3-10 2 2 4-4" />,
  integrations: (
    <>
      <path d="M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1m2 3a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" />
    </>
  ),
  privacy: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4m8-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2m4 0h2" />
    </>
  ),
  favorites: (
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z" />
  ),
  messages: <path d="M21 11.5a8 8 0 0 1-8 8H5l-3 2 1.5-5A8 8 0 1 1 21 11.5Z" />,
  bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  payments: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  logout: (
    <>
      <path d="M10 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5m1 8h10m-4-4 4 4-4 4" />
    </>
  ),
  check: <path d="m5 12 4 4 10-10" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  book: (
    <>
      <path d="M4 4h6a2 2 0 0 1 2 2v14a4 4 0 0 0-4-3H4Zm16 0h-6a2 2 0 0 0-2 2v14a4 4 0 0 1 4-3h4Z" />
    </>
  ),
  chart: <path d="M4 3v17h17M8 16v-5m5 5V7m5 9v-7" />,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5" />,
  star: <path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" />,
  sparkle: (
    <>
      <path d="M12 2c0 6.4 3.6 10 10 10-6.4 0-10 3.6-10 10 0-6.4-3.6-10-10-10 6.4 0 10-3.6 10-10Z" />
    </>
  ),
};
function LineIcon({ name, size = 17 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {iconPaths[name] || iconPaths.dashboard}
    </svg>
  );
}
function WorkspaceIcon({ slug, fallback }: { slug: string; fallback: string }) {
  const name = !slug
    ? 'dashboard'
    : slug === 'notifications'
      ? 'bell'
      : slug === 'reviews'
        ? 'star'
        : slug === 'tutors' || slug === 'users'
          ? 'profile'
          : slug === 'subjects' || slug === 'grades' || slug === 'journal' || slug === 'homework'
            ? 'book'
            : slug === 'earnings' || slug === 'progress'
              ? 'chart'
              : slug;
  return iconPaths[name] ? <LineIcon name={name} /> : <span aria-hidden="true">{fallback}</span>;
}
const workspaceGroups: Record<Presence, [string, string[]][]> = {
  student: [
    [
      'Học tập',
      [
        '',
        'calendar',
        'bookings',
        'series',
        'courses',
        'study-groups',
        'progress',
        'journal',
        'homework',
        'learning',
      ],
    ],
    ['Kết nối', ['favorites', 'messages', 'notifications']],
    ['Tài khoản', ['family', 'profile', 'settings', 'payments', 'integrations', 'privacy']],
  ],
  tutor: [
    [
      'Giảng dạy',
      [
        '',
        'calendar',
        'bookings',
        'series',
        'courses',
        'study-groups',
        'progress',
        'journal',
        'homework',
        'learning',
      ],
    ],
    ['Quản lý', ['messages', 'notifications', 'payments', 'earnings']],
    ['Tài khoản', ['profile', 'settings', 'verification', 'integrations', 'privacy']],
  ],
  admin: [['Quản trị', menu.admin.map(([key]) => key)]],
};
function Workspace({
  user,
  logout,
  children,
  unread,
  notifications,
  noticeError,
  refreshNotices,
}: {
  user: User;
  logout: () => void;
  children: ReactNode;
  unread: number;
  notifications?: NotificationRow[];
  noticeError?: string;
  refreshNotices: () => void;
}) {
  const base = '/' + user.role,
    navigate = useNavigate(),
    location = useLocation(),
    student = user.role === 'student';
  const [search, setSearch] = useState(''),
    [expanded, setExpanded] = useState(false);
  const [railWide, setRailWide] = useState(() => {
    try {
      return localStorage.getItem('tc38-workspace-rail') === 'wide';
    } catch {
      return false;
    }
  });
  const sidebar = useRef<HTMLElement>(null),
    workspaceMain = useRef<HTMLElement>(null);
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
  );
  function toggleRail() {
    const next = !railWide;
    setRailWide(next);
    try {
      localStorage.setItem('tc38-workspace-rail', next ? 'wide' : 'slim');
    } catch {
      /* optional preference */
    }
  }
  const own = useRemote<ProfileData>(user.role === 'admin' ? '' : '/profile');
  const mobileToggle = useRef<HTMLButtonElement>(null),
    drawerClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    own.reload();
    setExpanded(false);
  }, [location.pathname, own.reload]);
  useEffect(() => {
    if (!expanded || desktop) return;
    drawerClose.current?.focus();
    const listener = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setExpanded(false);
        requestAnimationFrame(() => mobileToggle.current?.focus());
        return;
      }
      if (e.key === 'Tab') {
        const focusable = Array.from(
          sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [],
        ).filter((el) => el.getClientRects().length);
        const first = focusable[0],
          last = focusable.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [expanded, desktop]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnResize = (event: MediaQueryListEvent) => {
      setDesktop(event.matches);
      setExpanded(false);
    };
    desktop.addEventListener('change', closeOnResize);
    return () => desktop.removeEventListener('change', closeOnResize);
  }, []);
  function pickNav() {
    if (!expanded) return;
    setExpanded(false);
    requestAnimationFrame(() => workspaceMain.current?.focus({ preventScroll: true }));
  }
  function dismissNav() {
    setExpanded(false);
    requestAnimationFrame(() => mobileToggle.current?.focus());
  }
  function navItem(slug: string, mobile = false) {
    const found = menu[user.role].find(([key]) => key === slug);
    if (!found) return null;
    const [, icon, label] = found;
    return (
      <NavLink
        key={slug}
        aria-label={
          label + (slug === 'notifications' && unread > 0 ? ' (' + unread + ' chưa đọc)' : '')
        }
        title={label}
        end={!slug}
        to={slug ? base + '/' + slug : base}
        onClick={pickNav}
        className={({ isActive }) =>
          (mobile ? 'ws-mobile-item' : 'ws-navlink') + (isActive ? ' is-active' : '')
        }
      >
        <WorkspaceIcon slug={slug} fallback={icon} />
        <span className="ws-navlabel">{mobile && slug === 'bookings' ? 'Yêu cầu' : label}</span>
        {slug === 'notifications' && unread > 0 && (
          <span className="ws-unread">{unread > 99 ? '99+' : unread}</span>
        )}
      </NavLink>
    );
  }
  const current =
    menu[user.role].find(([key]) => key === (location.pathname.split('/')[2] || ''))?.[2] ||
    'Tổng quan';
  return (
    <div className={'ws-shell ws-modern' + (railWide ? ' ws-rail-wide' : '')}>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3"
        href="#workspace-main"
      >
        Chuyển đến nội dung
      </a>
      <aside
        ref={sidebar}
        inert={!desktop && !expanded}
        className={'ws-sidebar ' + (expanded ? 'is-open' : '')}
        id="workspace-navigation"
      >
        <div className="ws-sidebar-head">
          <Link
            to="/"
            className="ws-brand"
            aria-label="LearnBridge · Trang chủ"
            title="LearnBridge · Trang chủ"
          >
            <span className="ws-brand-mark">
              <img
                className="lb-brand-icon"
                src="/learnbridge-mark.svg"
                width="32"
                height="32"
                alt=""
              />
            </span>
            <span className="ws-brand-text">
              <b>LearnBridge</b>
              <small>{student ? 'HỌC SINH & PHỤ HUYNH' : 'GIA SƯ'}</small>
            </span>
          </Link>
          <button
            type="button"
            ref={drawerClose}
            className="ws-icon-btn ws-mobile-toggle"
            aria-label="Đóng điều hướng tài khoản"
            onClick={dismissNav}
          >
            <LineIcon name="close" size={18} />
          </button>
        </div>
        <nav aria-label="Điều hướng tài khoản" className="ws-nav">
          {workspaceGroups[user.role].map(([title, items]) => (
            <div key={title} className="ws-navgroup">
              <p>{title}</p>
              {items.map((slug) => navItem(slug))}
            </div>
          ))}
        </nav>
        <footer className="ws-sidebar-footer">
          <Link
            to="/tutors"
            title="Tìm gia sư"
            aria-label="Tìm gia sư"
            onClick={() => setExpanded(false)}
            className="ws-navlink"
          >
            <LineIcon name="search" />
            <span className="ws-navlabel">Tìm gia sư</span>
          </Link>
          {user.role !== 'tutor' && (
            <button
              className="ws-navlink"
              type="button"
              title="Đăng xuất"
              aria-label="Đăng xuất"
              onClick={logout}
            >
              <LineIcon name="logout" />
              <span className="ws-navlabel">Đăng xuất</span>
            </button>
          )}
        </footer>
      </aside>
      {expanded && (
        <button
          type="button"
          tabIndex={-1}
          className="ws-backdrop"
          aria-label="Đóng menu"
          onClick={dismissNav}
        />
      )}
      <main
        ref={workspaceMain}
        id="workspace-main"
        className="ws-work"
        tabIndex={-1}
        inert={!desktop && expanded}
      >
        <header className="ws-topbar">
          <div className="ws-context">
            <button
              type="button"
              className="ws-icon-btn ws-desktop-rail"
              aria-controls="workspace-navigation"
              aria-expanded={railWide}
              aria-label={railWide ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
              title={railWide ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
              onClick={toggleRail}
            >
              <LineIcon name="menu" size={19} />
            </button>
            <button
              type="button"
              className="ws-icon-btn ws-mobile-toggle"
              ref={mobileToggle}
              aria-expanded={expanded}
              aria-controls="workspace-navigation"
              aria-label={expanded ? 'Đóng menu tài khoản' : 'Mở menu tài khoản'}
              onClick={() => setExpanded((o) => !o)}
            >
              <LineIcon name={expanded ? 'close' : 'menu'} size={20} />
            </button>
            <div className="min-w-0">
              <small>{roleNames[user.role]}</small>
              <strong>{current}</strong>
            </div>
          </div>
          {student && (
            <form
              className="ws-search"
              onSubmit={(e) => {
                e.preventDefault();
                navigate(
                  '/tutors' + (search.trim() ? '?q=' + encodeURIComponent(search.trim()) : ''),
                );
              }}
            >
              <LineIcon name="search" size={16} />
              <input
                aria-label="Tìm gia sư"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm gia sư…"
                type="search"
              />
              <button type="submit" className="sr-only">
                Tìm kiếm
              </button>
            </form>
          )}
          <div
            className={'ws-top-actions' + (user.role === 'tutor' ? ' ws-top-actions-tutor' : '')}
          >
            <ThemeToggle />
            {user.role !== 'admin' && (
              <>
                <Link to={base + '/messages'} aria-label="Tin nhắn" className="ws-icon-btn">
                  <LineIcon name="messages" size={18} />
                </Link>
                <NotificationBell
                  user={user}
                  items={notifications}
                  error={noticeError}
                  reload={refreshNotices}
                />
              </>
            )}
            <Link
              title={user.name}
              to={user.role === 'admin' ? base : base + '/profile'}
              aria-label={user.name + ' – hồ sơ tài khoản'}
              className="ws-user"
            >
              {own.data?.avatar ? (
                <img alt="" src={own.data.avatar} />
              ) : (
                <span aria-hidden="true" className="ws-avatar">
                  {signLetter(user.name)}
                </span>
              )}
              <span className="ws-user-name">{user.name}</span>
            </Link>
            {user.role === 'tutor' && (
              <button className="ws-tutor-logout" type="button" onClick={logout}>
                <LineIcon name="logout" size={16} />
                <span>Đăng xuất</span>
              </button>
            )}
          </div>
        </header>
        <div className="ws-content">{children}</div>
        <nav aria-label="Lối tắt trên điện thoại" className="ws-mobile-nav">
          {['', 'calendar', 'bookings', 'messages'].map((slug) => navItem(slug, true))}
        </nav>
      </main>
    </div>
  );
}

type Booking = {
  holdExpired?: boolean;
  holdExpiresAt?: string | null;
  holdExpiredAt?: string | null;
  lessonKind?: string | null;
  lessonPrice?: number | null;
  seriesId?: number | null;
  childLinked?: boolean;
  pendingProposer?: number | null;
  meetUrl?: string | null;
  hasLog?: boolean;
  id: number;
  tutorId: number;
  studentId: number;
  tutorName: string;
  studentName: string;
  subjectId: number;
  subjectName: string;
  gradeId?: number;
  status: Status;
  mode: string;
  date: string;
  time: string;
  message: string;
  createdAt: string;
  hasReview: boolean;
};
type DashboardData = {
  counts: Record<string, number>;
  bookings: Booking[];
  monthStats: { label: string; count: number }[];
  pendingTutors: number;
  bookingTotal?: number;
};
type Tutor = {
  id: number;
  name: string;
  headline?: string;
  city: string;
  mode: string;
  price: number;
  rating: number;
  reviews: number;
  subjects: string[];
  score?: number;
  reasons?: string[];
};
type ProfileData = {
  name: string;
  email: string;
  avatar?: string | null;
  phone: string;
  city: string;
  district: string;
  mode: string;
  subjectIds: number[];
  gradeIds: number[];
  gradeId: number | null;
  budget: number | null;
  goal: string;
  goals: string[];
  headline: string;
  bio: string;
  education: string;
  price: number;
  subjectRates?: { subjectId: number; rate: number; override: number | null }[];
  experience: number;
  availability: Slot[];
  status: string;
  occupation?: string;
  teachingMethod?: string;
  achievements?: string;
  reviewNote?: string;
};
type Meta = { subjects: Item[]; grades: Item[]; cities: string[] };
const modes: Record<string, string> = {
  online: 'Trực tuyến',
  offline: 'Trực tiếp',
  both: 'Cả hai',
};
const periods = [
  { key: 'morning', label: 'Sáng' },
  { key: 'afternoon', label: 'Chiều' },
  { key: 'evening', label: 'Tối' },
] as const;
function DateBooking({ b }: { b: Booking }) {
  const date = b.date?.slice(0, 10);
  return (
    <span>
      {date ? date.split('-').reverse().join('/') : 'Chưa chốt ngày'}
      {b.time && ' · ' + b.time.slice(0, 5)}
      {b.mode ? ' · ' + (modes[b.mode] || b.mode) : ''}
    </span>
  );
}
function TutorTiles({
  items,
  remove,
  busy,
}: {
  items: Tutor[];
  remove?: (id: number) => void;
  busy?: boolean;
}) {
  if (!items.length)
    return (
      <Place>
        Chưa có gia sư để hiển thị.{' '}
        <Link className={sublink} to="/tutors">
          Xem danh sách gia sư
        </Link>
      </Place>
    );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((t) => (
        <article
          className="grid min-w-0 gap-3 rounded-[4px] border border-[var(--color-rule)] bg-white p-4"
          key={t.id}
        >
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[4px] bg-[var(--color-muted-surface)] font-bold text-[var(--color-ink)]">
              {signLetter(t.name)}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                to={'/tutors/' + t.id}
                className="font-bold text-[var(--color-ink)] hover:underline"
              >
                {t.name}
              </Link>
              <p className="break-words text-xs text-[var(--color-muted)]">
                {t.headline || t.city || 'Gia sư LearnBridge'}
              </p>
            </div>
            {typeof t.score === 'number' && (
              <span className="rounded-full bg-[var(--color-soft)] px-2 py-1 text-xs font-bold whitespace-nowrap text-[var(--color-ink)]">
                {Math.round(t.score)}%
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {(t.subjects || []).slice(0, 5).map((s) => (
              <span
                className="rounded-full bg-[var(--color-muted-surface)] px-2 py-1 text-xs text-[var(--color-muted)]"
                key={s}
              >
                {s}
              </span>
            ))}
          </div>
          {t.reasons?.length ? (
            <p className="text-xs leading-relaxed text-[var(--color-muted)]">
              {t.reasons.join(' · ')}
            </p>
          ) : null}
          <div className="flex flex-wrap items-end justify-between gap-2 border-t border-[var(--color-rule)] pt-3">
            <div>
              <span className="block text-xs text-[var(--color-ink)]">
                {t.reviews > 0
                  ? '★ ' + Number(t.rating).toFixed(1) + ' (' + t.reviews + ')'
                  : 'Chưa có đánh giá'}
              </span>
              <span className="text-sm font-bold text-[var(--color-ink)]">
                {money(t.price)}/giờ
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link className={outline} to={'/tutors/' + t.id}>
                Xem hồ sơ
              </Link>
              {remove && (
                <button
                  className={outline}
                  type="button"
                  disabled={busy}
                  onClick={() => remove(t.id)}
                >
                  Bỏ lưu
                </button>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
function StudentRecs() {
  const pr = useRemote<ProfileData>('/profile');
  const [results, setResults] = useState<Tutor[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!pr.data) return;
    let active = true;
    api<{ items: Tutor[] }>('/recommend', json('POST', {}))
      .then((x) => {
        if (active) setResults(x.items);
      })
      .catch((e) => {
        if (active) setError(messageOf(e));
      });
    return () => {
      active = false;
    };
  }, [pr.data]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold tracking-widest text-[var(--color-muted)]">
            DÀNH CHO BẠN
          </p>
          <h2 className="text-xl font-bold">Gia sư được gợi ý</h2>
        </div>
        <Link className={sublink} to="/recommend">
          Chỉnh tiêu chí →
        </Link>
      </div>
      {pr.data && !pr.data.subjectIds?.length && (
        <div className="rounded-[4px] bg-[var(--color-soft)] p-3 text-sm text-[var(--color-ink)]">
          Bổ sung{' '}
          <Link to="/student/profile" className="font-bold underline">
            môn học và nhu cầu
          </Link>{' '}
          để hệ thống gợi ý chính xác hơn.
        </div>
      )}
      {error || pr.error ? (
        <Notice message={error || pr.error || ''} error />
      ) : results ? (
        <TutorTiles items={results.slice(0, 6)} />
      ) : (
        <p role="status" className="text-sm text-[var(--color-muted)]">
          Đang lấy gợi ý…
        </p>
      )}
    </div>
  );
}
function Recent({ items, role }: { items: Booking[]; role: Presence }) {
  if (!items.length) return <Place>Chưa có yêu cầu học nào.</Place>;
  return (
    <div className="space-y-3">
      {items.slice(0, 5).map((x) => (
        <article
          className="rounded-r-lg border-l-[3px] border-[var(--color-rule)] bg-[var(--color-soft)] p-3"
          key={x.id}
        >
          <p className="text-xs text-[var(--color-muted)]">
            <DateBooking b={x} />
          </p>
          <p className="mt-1 font-semibold">{x.subjectName}</p>
          <p className="mb-2 text-sm leading-relaxed">
            {role === 'student' ? (
              <Link className={sublink} to={'/tutors/' + x.tutorId}>
                {x.tutorName}
              </Link>
            ) : role === 'admin' ? (
              x.studentName + ' → ' + x.tutorName
            ) : (
              x.studentName
            )}
          </p>
          <Badge status={x.status} />
        </article>
      ))}
    </div>
  );
}
function WeekAvailability({ value, update }: { value: Slot[]; update?: (slots: Slot[]) => void }) {
  function toggle(day: number, slot: Slot['slot']) {
    const exists = value.some((v) => v.day === day && v.slot === slot);
    update?.(
      exists ? value.filter((v) => v.day !== day || v.slot !== slot) : [...value, { day, slot }],
    );
  }
  return (
    <div className="grid gap-1.5" aria-label="Lịch rảnh theo tuần">
      {days.map((label, i) => (
        <div
          className="grid grid-cols-[minmax(64px,1fr)_repeat(3,minmax(0,1fr))] items-center gap-1.5 text-xs sm:gap-2 sm:text-sm"
          key={label}
        >
          <span className="font-semibold text-[var(--color-ink)]">{label}</span>
          {periods.map((c) => {
            const selected = value.some((x) => x.day === i + 2 && x.slot === c.key);
            const cls =
              'min-w-0 rounded-lg px-1 py-2 text-center ' +
              (selected
                ? 'bg-[var(--color-muted-surface)] font-bold text-[var(--color-ink)]'
                : 'bg-[var(--color-muted-surface)] text-[var(--color-muted)]');
            return update ? (
              <button
                key={c.key}
                aria-label={label + ' ' + c.label}
                aria-pressed={selected}
                className={cls + ' hover:bg-[var(--color-soft)]'}
                type="button"
                onClick={() => toggle(i + 2, c.key)}
              >
                {c.label}
                {selected ? ' ✓' : ''}
              </button>
            ) : (
              <span key={c.key} title={selected ? 'Rảnh' : 'Không rảnh'} className={cls}>
                {c.label}
                {selected ? ' ✓' : ' —'}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
function TutorSummary() {
  const profile = useRemote<ProfileData>('/profile');
  if (!profile.data) return <Load error={profile.error} reload={profile.reload} />;
  const p = profile.data;
  const fields: [string, boolean][] = [
    ['Ảnh đại diện', !!p.avatar],
    ['Tiêu đề giới thiệu', !!p.headline],
    ['Giới thiệu bản thân', (p.bio || '').length >= 30],
    ['Trường / học vấn', !!p.education],
    ['Học phí mỗi giờ', Number(p.price) > 0],
    ['Khu vực dạy', !!p.city],
    ['Môn dạy', !!p.subjectIds?.length],
    ['Cấp lớp dạy', !!p.gradeIds?.length],
    ['Lịch rảnh trong tuần', !!p.availability?.length],
  ];
  const complete = Math.round((fields.filter((x) => x[1]).length / fields.length) * 100);
  return (
    <>
      <div className="rounded-[4px] bg-[var(--color-soft)] p-3 text-sm text-[var(--color-ink)]">
        Trạng thái hồ sơ: <Badge status={p.status || 'pending'} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Pane
          title="Lịch rảnh để nhận dạy"
          aside={
            <Link to="/tutor/profile" className={sublink}>
              Chỉnh lịch →
            </Link>
          }
        >
          <WeekAvailability value={p.availability || []} />
          <p className="mt-3 text-xs text-[var(--color-muted)]">
            Đây là các khung giờ bạn mở để nhận học, không phải lịch đã xác nhận.
          </p>
        </Pane>
        <Pane title={'Hoàn thiện hồ sơ: ' + complete + '%'}>
          <div
            className="h-2 rounded-full bg-[var(--color-muted-surface)]"
            role="progressbar"
            aria-label="Mức hoàn thiện hồ sơ"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={complete}
          >
            <div
              className="h-full rounded-full bg-[var(--color-cyan)]"
              style={{ width: complete + '%' }}
            />
          </div>
          <ul className="my-4 grid gap-2 text-sm">
            {fields.map(([n, ok]) => (
              <li key={n} className={ok ? 'text-[var(--color-ink)]' : 'text-[var(--color-muted)]'}>
                {ok ? '✓' : '○'} {n}
              </li>
            ))}
          </ul>
          <Link className={button} to="/tutor/profile">
            Chỉnh sửa hồ sơ
          </Link>
        </Pane>
      </div>
    </>
  );
}
const learningStatuses = ['pending', 'accepted', 'completed'];
const visibleUpcoming = (x: Booking) =>
  x.date && x.time && ['accepted', 'pending'].includes(x.status) && bookingTime(x) > Date.now();
const bookingTime = (x: Booking) =>
  x.date && x.time
    ? new Date(x.date.slice(0, 10) + 'T' + x.time.slice(0, 5) + ':00+07:00').getTime()
    : 0;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
function vnToday() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
function addDays(day: string, n: number) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return dateKey(d);
}
function monday(day: string) {
  const w = new Date(day + 'T12:00:00Z').getUTCDay();
  return addDays(day, -((w + 6) % 7));
}
function dateCaption(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('vi-VN', { ...options, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}
function DateStepper({ label, sign, go }: { label: string; sign: -1 | 1; go: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={go}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--color-rule)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-soft)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
    >
      <svg
        aria-hidden="true"
        className={sign === -1 ? 'rotate-180' : ''}
        fill="none"
        stroke="currentColor"
        width="15"
        height="15"
        viewBox="0 0 24 24"
      >
        <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    </button>
  );
}
function MiniMonth({
  items,
  active,
  select,
}: {
  items: Booking[];
  active: string;
  select: (d: string) => void;
}) {
  const [override, setOverride] = useState('');
  const display = override || active.slice(0, 7);
  const [y, m] = display.split('-').map(Number);
  const today = vnToday();
  const start = new Date(Date.UTC(y, m - 1, 1)),
    padding = (start.getUTCDay() + 6) % 7,
    length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) =>
    setOverride(dateKey(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7));
  useEffect(() => setOverride(''), [active]);
  return (
    <section
      className="min-w-0 rounded-[4px] border border-[var(--color-rule)] bg-white p-3.5 sm:p-4"
      aria-label="Lịch tháng tóm tắt"
    >
      <div className="mb-3 flex items-center justify-between gap-1">
        <DateStepper label="Tháng trước" sign={-1} go={() => shift(-1)} />
        <b className="text-xs text-[var(--color-ink)]">
          Tháng {m}/{y}
        </b>
        <DateStepper label="Tháng sau" sign={1} go={() => shift(1)} />
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] sm:text-[11px]">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
          <span key={d} className="mb-1 font-bold text-[var(--color-ink)]">
            {d}
          </span>
        ))}
        {Array.from({ length: padding }, (_, i) => (
          <span key={'before' + i} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = display + '-' + String(i + 1).padStart(2, '0');
          const has = items.some(
            (b) => b.date?.slice(0, 10) === date && learningStatuses.includes(b.status),
          );
          return (
            <button
              key={date}
              type="button"
              aria-label={date + (has ? ', có lịch học' : '')}
              aria-pressed={date === active}
              aria-current={date === today ? 'date' : undefined}
              onClick={() => select(date)}
              className={
                'relative grid aspect-square min-h-7 place-items-center rounded-lg font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--color-ink)] ' +
                (date === active
                  ? 'bg-[var(--color-cyan)] text-[var(--color-ink)]'
                  : has
                    ? 'bg-[var(--color-muted-surface)] text-[var(--color-ink)]'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-muted-surface)]')
              }
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </section>
  );
}
const courseTints = [
  { bg: 'bg-[var(--color-muted-surface)]', ink: 'text-[var(--color-ink)]', icon: 'book' },
  { bg: 'bg-[var(--color-muted-surface)]', ink: 'text-[var(--color-ink)]', icon: 'sparkle' },
  { bg: 'bg-[var(--color-muted-surface)]', ink: 'text-[var(--color-ink)]', icon: 'messages' },
  { bg: 'bg-[var(--color-muted-surface)]', ink: 'text-[var(--color-ink)]', icon: 'chart' },
];
function CourseList({ items }: { items: Booking[] }) {
  const courses = new Map<string, Booking[]>();
  for (const b of items.filter((x) => learningStatuses.includes(x.status))) {
    const key = b.subjectId + '-' + b.tutorId;
    courses.set(key, [...(courses.get(key) || []), b]);
  }
  const groups = Array.from(courses.values()).slice(0, 6);
  if (!groups.length)
    return (
      <Place>
        Chưa có buổi học.{' '}
        <Link to="/tutors" className={sublink}>
          Tìm gia sư và đặt buổi đầu tiên →
        </Link>
      </Place>
    );
  return (
    <div className="ws-course-list">
      {groups.map((sessions, i) => {
        const row = sessions[0],
          t = courseTints[i % courseTints.length],
          done = sessions.filter((b) => b.status === 'completed').length,
          progress = Math.round((done / sessions.length) * 100);
        const b =
          sessions.filter(visibleUpcoming).sort((a, b) => bookingTime(a) - bookingTime(b))[0] ||
          row;
        return (
          <article key={row.subjectId + '-' + row.tutorId} className="ws-course">
            <span className={'ws-tool-icon ' + t.bg + ' ' + t.ink}>
              <LineIcon name={t.icon} size={19} />
            </span>
            <div className="min-w-0">
              <Link to={'/student/bookings?booking=' + b.id} className="ws-course-title">
                {row.subjectName}
              </Link>
              <p className="text-xs text-[var(--color-muted)]">{row.tutorName}</p>
            </div>
            <div className="ws-course-progress">
              <div
                className="h-1.5 rounded-full bg-[var(--color-muted-surface)]"
                role="progressbar"
                aria-label={'Tiến độ ' + row.subjectName}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <div
                  className="h-full rounded-full bg-[var(--color-mint)]"
                  style={{ width: progress + '%' }}
                />
              </div>
              <p className="mt-1 text-[10px] font-semibold text-[var(--color-muted)]">
                {done}/{sessions.length} buổi hoàn thành
              </p>
            </div>
            <Link
              className="ws-btn ws-course-link"
              to={'/student/bookings?booking=' + b.id}
              aria-label={'Mở yêu cầu ' + row.subjectName}
            >
              <LineIcon name="arrow" size={15} />
            </Link>
          </article>
        );
      })}
    </div>
  );
}

function Agenda({
  items,
  role,
  active,
  filtered,
}: {
  items: Booking[];
  role: 'student' | 'tutor';
  active: string;
  filtered: boolean;
}) {
  let rows = items.filter((x) =>
    filtered
      ? x.date?.slice(0, 10) === active && learningStatuses.includes(x.status)
      : visibleUpcoming(x),
  );
  rows = rows.sort((a, b) => bookingTime(a) - bookingTime(b)).slice(0, 5);
  if (!rows.length)
    return <Place>{filtered ? 'Không có lịch vào ngày đã chọn.' : 'Chưa có lịch sắp tới.'}</Place>;
  return (
    <div className="grid gap-2.5">
      {rows.map((b, i) => {
        const t = courseTints[i % courseTints.length];
        return (
          <Link
            key={b.id}
            to={'/' + role + '/bookings?booking=' + b.id}
            className="flex min-w-0 items-center gap-2.5 rounded-[4px] border border-[var(--color-rule)] bg-white p-2.5 text-left hover:border-[var(--color-rule)] focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
          >
            <span
              className={
                'grid h-9 w-9 shrink-0 place-items-center rounded-[4px] ' + t.bg + ' ' + t.ink
              }
            >
              <LineIcon name={i % 2 ? 'clock' : 'book'} size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-xs">{b.subjectName}</strong>
              <span className="block text-xs text-[var(--color-muted)]">
                <DateBooking b={b} />
              </span>
            </span>
            <span className="hidden sm:inline">
              <Badge status={b.status} />
            </span>
            <span className="text-[var(--color-muted)]">
              <LineIcon name="arrow" size={14} />
            </span>
          </Link>
        );
      })}
    </div>
  );
}
function QuickActions({
  actions,
}: {
  actions: { to: string; icon: string; label: string; hint?: string }[];
}) {
  return (
    <div className="ws-quick-grid">
      {actions.map((a) => (
        <Link key={a.to} to={a.to} className="ws-quick">
          <span className="ws-tool-icon">
            <LineIcon name={a.icon} />
          </span>
          <span>
            <b>{a.label}</b>
            {a.hint && <small>{a.hint}</small>}
          </span>
          <LineIcon name="arrow" size={13} />
        </Link>
      ))}
    </div>
  );
}
function DashboardHeading({
  eyebrow,
  title,
  desc,
  side,
}: {
  eyebrow: string;
  title: string;
  desc: string;
  side?: ReactNode;
}) {
  return (
    <header className="ws-page-title">
      <div>
        <p className="ws-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {side}
    </header>
  );
}
function NextLesson({
  role,
  items,
  hero = false,
}: {
  role: 'student' | 'tutor';
  items: Booking[];
  hero?: boolean;
}) {
  const next = items
    .filter((x) => x.status === 'accepted' && visibleUpcoming(x))
    .sort((a, b) => bookingTime(a) - bookingTime(b))[0];
  const id = next?.date.slice(0, 10);
  return (
    <section
      className={hero ? 'ws-next ov35-hero' : 'ws-next'}
      aria-label={role === 'student' ? 'Buổi học tiếp theo' : 'Buổi dạy tiếp theo'}
    >
      <div className="ws-next-title">
        <span className="ws-tool-icon">
          <LineIcon name="calendar" size={18} />
        </span>
        <h2>{role === 'student' ? 'Buổi học tiếp theo' : 'Buổi dạy tiếp theo'}</h2>
        {next && <Badge status="accepted" />}
      </div>
      {next && id ? (
        <>
          <div className="ws-next-details">
            <div className="ws-dateblock">
              <strong>{Number(id.slice(-2))}</strong>
              <span>THÁNG {Number(id.slice(5, 7))}</span>
            </div>
            <div className="min-w-0">
              <h3>{next.subjectName}</h3>
              <p>{role === 'student' ? next.tutorName : next.studentName}</p>
              <p className="ws-next-time">
                <LineIcon name="clock" size={14} />
                {dateCaption(id, { weekday: 'long' })} · {next.time.slice(0, 5)} ·{' '}
                {modes[next.mode] || next.mode}
              </p>
            </div>
          </div>
          <footer>
            <Link to={'/' + role + '/bookings?booking=' + next.id} className="ws-btn is-primary">
              Chi tiết buổi học <LineIcon name="arrow" size={14} />
            </Link>
            <Link to={'/' + role + '/calendar?date=' + id} className="ws-btn">
              Mở lịch
            </Link>
          </footer>
        </>
      ) : (
        <div className="ws-next-empty">
          <h3>Chưa có buổi nào được xác nhận</h3>
          <p>
            {role === 'student'
              ? 'Khi gia sư nhận yêu cầu, buổi học sắp tới sẽ xuất hiện tại đây.'
              : 'Khi bạn xác nhận yêu cầu học, lịch sắp tới sẽ xuất hiện tại đây.'}
          </p>
          <Link
            to={role === 'student' ? '/tutors' : '/tutor/bookings'}
            className="ws-btn is-primary"
          >
            {role === 'student' ? 'Tìm gia sư' : 'Xem yêu cầu học'}{' '}
            <LineIcon name="arrow" size={14} />
          </Link>
        </div>
      )}
    </section>
  );
}
function StudentDashboard({ user, data }: { user: User; data: DashboardData }) {
  const bookingList = useRemote<Booking[]>('/bookings');
  const items = bookingList.data || data.bookings;
  const today = vnToday();
  const [cal, setCal] = useState(today),
    [filtered, setFiltered] = useState(false);
  return (
    <div className="ws-dashboard">
      <DashboardHeading
        eyebrow="KHU VỰC HỌC TẬP"
        title={'Xin chào, ' + user.name + '!'}
        desc={
          'Hôm nay · ' +
          dateCaption(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        }
        side={
          <Link className="ws-btn" to="/student/family">
            <LineIcon name="profile" /> Hồ sơ người học
          </Link>
        }
      />
      <div className="ws-dashboard-first">
        <NextLesson role="student" items={items} hero />
        <section className="ws-panel">
          <h2 className="ws-section-title">Thao tác nhanh</h2>
          <QuickActions
            actions={[
              { to: '/tutors', icon: 'search', label: 'Tìm gia sư', hint: 'Môn học và học phí' },
              {
                to: '/student/calendar',
                icon: 'calendar',
                label: 'Lịch học',
                hint: 'Buổi học và ghi chú',
              },
              {
                to: '/student/profile',
                icon: 'profile',
                label: 'Nhu cầu học tập',
                hint: 'Mục tiêu và lịch rảnh',
              },
              {
                to: '/student/learning',
                icon: 'book',
                label: 'Học liệu & bài kiểm tra',
                hint: 'Theo gia sư và môn đã đăng ký',
              },
            ]}
          />
        </section>
      </div>
      <OverviewMetrics role="student" counts={data.counts} />
      <div className="ws-homegrid">
        <div className="ws-stack">
          <section className="ws-panel">
            <div className="ws-section-head">
              <h2 className="ws-section-title">Lớp học của tôi</h2>
              <Link className={sublink} to="/student/bookings">
                Tất cả yêu cầu
              </Link>
            </div>
            <Link className="ws-btn is-primary mb-3" to="/student/progress">
              Xem tiến độ & kết quả học tập
            </Link>
            <CourseList items={items} />
          </section>
          <section className="ws-panel">
            <StudentRecs />
          </section>
        </div>
        <aside className="ws-stack">
          <section className="ws-panel">
            <div className="ws-section-head">
              <h2 className="ws-section-title">Lịch học của tôi</h2>
              <Link className={sublink} to="/student/calendar">
                Xem lịch
              </Link>
            </div>
            <MiniMonth
              items={items}
              active={cal}
              select={(d) => {
                setCal(d);
                setFiltered(true);
              }}
            />
            <div className="mt-3 border-t border-[var(--color-rule)] pt-3">
              <div className="ws-section-head">
                <h3 className="text-sm font-bold">
                  {filtered
                    ? dateCaption(cal, { weekday: 'long', day: 'numeric', month: 'long' })
                    : 'Lịch sắp tới'}
                </h3>
                {filtered && (
                  <button
                    type="button"
                    className={sublink + ' text-xs'}
                    onClick={() => setFiltered(false)}
                  >
                    Đặt lại
                  </button>
                )}
              </div>
              <Agenda role="student" items={items} active={cal} filtered={filtered} />
            </div>
          </section>
        </aside>
      </div>
      <OverviewCharts counts={data.counts} months={data.monthStats} />
    </div>
  );
}
function TutorWeek({
  week,
  daysInWeek,
  items,
  selected,
  select,
}: {
  week: string;
  daysInWeek: string[];
  items: Booking[];
  selected: string;
  select: (d: string) => void;
}) {
  const hours = Array.from({ length: 13 }, (_, i) => i + 8);
  return (
    <div
      className="min-w-0 overflow-x-auto rounded-[4px] border border-[var(--color-rule)] bg-white focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
      tabIndex={0}
      aria-label={'Lưới lịch tuần bắt đầu ' + week}
    >
      <div className="min-w-[640px]">
        <div className="grid grid-cols-[49px_repeat(7,minmax(0,1fr))] items-stretch border-b border-[var(--color-rule)]">
          <div className="grid place-items-center text-[8px] font-bold text-[var(--color-muted)]">
            GMT+7
          </div>
          {daysInWeek.map((d, i) => (
            <button
              type="button"
              aria-pressed={selected === d}
              onClick={() => select(d)}
              key={d}
              className={
                'grid gap-0.5 rounded-lg px-1 py-2.5 text-center focus-visible:outline-2 focus-visible:outline-[var(--color-ink)] ' +
                (selected === d
                  ? 'bg-[var(--color-muted-surface)] text-[var(--color-ink)]'
                  : 'hover:bg-[var(--color-soft)]')
              }
            >
              <span className="text-[9px] font-bold text-[var(--color-muted)]">
                {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i]}
              </span>
              <span className="text-sm font-bold">{Number(d.slice(-2))}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[49px_repeat(7,minmax(0,1fr))] grid-rows-[repeat(13,minmax(42px,auto))]">
          {hours.flatMap((h, index) => [
            <div
              key={'h' + h}
              style={{ gridRow: index + 1, gridColumn: 1 }}
              className="flex items-start justify-center border-b border-[var(--color-rule)] pt-1.5 text-[9px] font-semibold text-[var(--color-muted)]"
            >
              {String(h).padStart(2, '0')}:00
            </div>,
            ...daysInWeek.map((d, i) => {
              const matching = items.filter(
                (b) => b.date?.slice(0, 10) === d && Number(b.time?.slice(0, 2)) === h,
              );
              return (
                <div
                  key={d + h}
                  style={{ gridRow: index + 1, gridColumn: i + 2 }}
                  className={
                    'min-w-0 space-y-1 border-b border-l border-[var(--color-rule)] p-[3px] ' +
                    (selected === d ? 'bg-[var(--color-soft)]' : '')
                  }
                >
                  {matching.map((b) => (
                    <Link
                      to={'/tutor/bookings?booking=' + b.id}
                      title={b.subjectName + ' – ' + b.studentName}
                      key={b.id}
                      className={
                        'block rounded-lg border px-1.5 py-1 text-[9px] leading-[1.15] font-bold hover:underline focus-visible:outline-2 focus-visible:outline-[var(--color-ink)] ' +
                        (b.status === 'pending'
                          ? 'border-[var(--color-rule)] bg-[var(--color-soft)] text-[var(--color-ink)]'
                          : b.status === 'completed'
                            ? 'border-[var(--color-rule)] bg-[var(--color-soft)] text-[var(--color-ink)]'
                            : 'border-[var(--color-rule)] bg-[var(--color-soft)] text-[var(--color-ink)]')
                      }
                    >
                      <span className="block truncate">{b.subjectName}</span>
                      <span className="block truncate font-normal">{b.studentName}</span>
                      <span className="block truncate font-semibold">{b.time?.slice(0, 5)}</span>
                    </Link>
                  ))}
                </div>
              );
            }),
          ])}
        </div>
      </div>
    </div>
  );
}
function TutorDashboard({ user, data }: { user: User; data: DashboardData }) {
  const bookingList = useRemote<Booking[]>('/bookings'),
    items = bookingList.data || data.bookings;
  const today = vnToday(),
    [selected, setSelected] = useState(today);
  const week = monday(selected),
    weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const inWeek = items.filter(
    (x) => weekDays.includes(x.date?.slice(0, 10)) && learningStatuses.includes(x.status),
  );
  return (
    <div className="ws-dashboard">
      <DashboardHeading
        eyebrow="KHU VỰC GIẢNG DẠY"
        title="Lịch giảng dạy"
        desc={'Xin chào, ' + user.name + '. Xem và quản lý các yêu cầu học trong tuần.'}
        side={
          <Link className="ws-btn is-primary" to={'/tutor/calendar?date=' + selected}>
            <LineIcon name="calendar" /> Lịch cá nhân
          </Link>
        }
      />
      <div className="ws-dashboard-first">
        <NextLesson role="tutor" items={items} hero />
        <section className="ws-panel">
          <h2 className="ws-section-title">Thao tác gia sư</h2>
          <QuickActions
            actions={[
              {
                to: '/tutor/bookings',
                icon: 'clock',
                label: 'Xem yêu cầu học',
                hint: 'Xử lý yêu cầu chờ',
              },
              { to: '/tutor/profile', icon: 'calendar', label: 'Cập nhật lịch rảnh' },
              { to: '/tutor/learning', icon: 'book', label: 'Học liệu & bài kiểm tra' },
              { to: '/tutor/earnings', icon: 'chart', label: 'Doanh thu thử' },
            ]}
          />
        </section>
      </div>
      <OverviewMetrics role="tutor" counts={data.counts} />
      <div className="ws-teaching-full">
        <section className="ws-panel ws-weekpanel">
          <header className="ws-weekbar">
            <div>
              <p className="ws-eyebrow">LỊCH TUẦN · GMT+7</p>
              <h2>
                {dateCaption(week, { day: 'numeric', month: 'numeric' })} –{' '}
                {dateCaption(weekDays[6], { day: 'numeric', month: 'numeric', year: 'numeric' })}
              </h2>
            </div>
            <div className="ws-week-controls">
              <button className="ws-btn" type="button" onClick={() => setSelected(today)}>
                Hôm nay
              </button>
              <DateStepper
                label="Tuần trước"
                sign={-1}
                go={() => setSelected(addDays(selected, -7))}
              />
              <DateStepper
                label="Tuần tiếp theo"
                sign={1}
                go={() => setSelected(addDays(selected, 7))}
              />
            </div>
          </header>
          <div className="ws-week-desktop">
            <TutorWeek
              week={week}
              daysInWeek={weekDays}
              items={inWeek}
              selected={selected}
              select={setSelected}
            />
          </div>
          <div className="ws-week-mobile">
            <div aria-label="Ngày trong tuần" className="ws-week-strip">
              {weekDays.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  aria-label={dateCaption(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                  aria-pressed={selected === d}
                  onClick={() => setSelected(d)}
                >
                  <small>{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i]}</small>
                  <b>{Number(d.slice(-2))}</b>
                  <span aria-hidden="true">
                    {inWeek.some((b) => b.date?.slice(0, 10) === d) ? '•' : ' '}
                  </span>
                </button>
              ))}
            </div>
            <h3 className="my-3 text-sm font-bold capitalize">
              {dateCaption(selected, { weekday: 'long', day: 'numeric', month: 'long' })}
            </h3>
            <Agenda items={inWeek} role="tutor" active={selected} filtered />
          </div>
          <div className="ws-week-footer">
            <span>
              <i className="is-confirmed" /> Đã xác nhận
            </span>
            <span>
              <i className="is-pending" /> Chờ phản hồi
            </span>
            <span>
              <i className="is-complete" /> Đã hoàn thành
            </span>
            <Link className={sublink} to="/tutor/bookings">
              Xem yêu cầu →
            </Link>
          </div>
        </section>
      </div>
      <OverviewCharts counts={data.counts} months={data.monthStats} />
      <TutorSummary />
    </div>
  );
}
function Dashboard({ user }: { user: User }) {
  const remote = useRemote<DashboardData>('/dashboard'),
    d = remote.data;
  const admin = user.role === 'admin';
  if (!d)
    return (
      <>
        <Heading
          eyebrow={
            admin
              ? 'BẢNG ĐIỀU KHIỂN'
              : user.role === 'student'
                ? 'GÓC HỌC TẬP'
                : 'KHÔNG GIAN GIA SƯ'
          }
          title={admin ? 'Tổng quan hệ thống' : 'Xin chào, ' + user.name}
        />
        <Load error={remote.error} reload={remote.reload} />
      </>
    );
  if (user.role === 'student')
    return (
      <>
        <StudentDashboard user={user} data={d} />
        <JournalStrip user={user} />
      </>
    );
  if (user.role === 'tutor') return <TutorDashboard user={user} data={d} />;
  const c = d.counts;
  const stats = [
    ['Gia sư đã duyệt', c.approved],
    ['Hồ sơ chờ duyệt', d.pendingTutors],
    ['Học viên', c.students],
    ['Yêu cầu học', d.bookingTotal ?? d.bookings.length],
    ['Hoàn thành', c.completed],
    ['Đánh giá', c.reviews],
  ];
  return (
    <>
      <Heading
        eyebrow="BẢNG ĐIỀU KHIỂN"
        title="Tổng quan hệ thống"
        desc="Theo dõi hoạt động và quản lý dữ liệu LearnBridge."
        side={
          <Link className={button} to="/admin/tutors">
            Duyệt hồ sơ →
          </Link>
        }
      />
      <Stats values={stats.map(([k, v]) => ({ label: String(k), value: Number(v || 0) }))} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Pane title="Yêu cầu học theo tháng">
          <p className="mb-4 text-sm text-[var(--color-muted)]">
            Số yêu cầu trong 6 tháng gần nhất.
          </p>
          <Chart data={d.monthStats} />
        </Pane>
        <Pane title="Hồ sơ gia sư chờ duyệt">
          <p className="mb-4 text-sm text-[var(--color-muted)]">
            Có <strong>{d.pendingTutors}</strong> hồ sơ đang chờ duyệt.
          </p>
          <Link className={outline} to="/admin/tutors">
            Kiểm tra hồ sơ
          </Link>
        </Pane>
        <div className="xl:col-span-2">
          <Pane title="Yêu cầu gần đây">
            <Recent items={d.bookings} role="admin" />
          </Pane>
        </div>
      </div>
    </>
  );
}
function Chart({ data }: { data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  if (!data.length) return <Place>Chưa có thống kê.</Place>;
  return (
    <div className="flex items-end gap-1 overflow-auto sm:gap-3">
      {data.map((d) => (
        <div
          className="grid min-w-0 flex-1 grid-rows-[1.5rem_120px_auto] justify-items-center text-xs"
          key={d.label}
        >
          <span className="font-bold">{d.count}</span>
          <div className="flex h-full w-full items-end justify-center">
            <div
              className="w-5 rounded-t-md bg-gradient-to-t from-blue-700 to-sky-400 sm:w-9"
              style={{ height: Math.max(4, Math.round((d.count / max) * 100)) + '%' }}
            />
          </div>
          <span className="mt-1 whitespace-nowrap text-[10px] text-[var(--color-muted)] sm:text-xs">
            {d.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function Profile({ user }: { user: User }) {
  const r = useRemote<ProfileData>('/profile'),
    m = useRemote<Meta>('/meta');
  return (
    <>
      <DashboardHeading
        eyebrow={user.role === 'student' ? 'TÀI KHOẢN HỌC TẬP' : 'TÀI KHOẢN GIẢNG DẠY'}
        title={user.role === 'student' ? 'Hồ sơ & nhu cầu học' : 'Hồ sơ & lịch rảnh'}
        desc={
          user.role === 'student'
            ? 'Thiết lập nhu cầu của tài khoản để cải thiện gợi ý, hoặc mở hồ sơ người học riêng.'
            : 'Thông tin chuyên môn chỉ xuất hiện công khai sau khi được duyệt.'
        }
        side={
          user.role === 'student' ? (
            <div className="flex flex-wrap gap-2">
              <Link to="/student/family" className="ws-btn">
                <LineIcon name="profile" /> Hồ sơ người học
              </Link>
              <Link to="/recommend?source=interests#ca-nhan-hoa" className="ws-btn">
                Sở thích gợi ý
              </Link>
            </div>
          ) : undefined
        }
      />
      {!r.data ? (
        <Load error={r.error} reload={r.reload} />
      ) : !m.data ? (
        <Load error={m.error} reload={m.reload} />
      ) : (
        <ProfileForm user={user} value={r.data} meta={m.data} />
      )}
    </>
  );
}
function ProfileForm({ user, value, meta }: { user: User; value: ProfileData; meta: Meta }) {
  const [form, setForm] = useState<ProfileData>(value);
  const [rateDraft, setRateDraft] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      (value.subjectRates || []).map((x) => [
        x.subjectId,
        x.override === null ? '' : String(x.override),
      ]),
    ),
  );
  const action = useAction();
  const avatarAction = useAction();
  const [avatarRevision, setAvatarRevision] = useState(0);
  const student = user.role === 'student';
  const edit = <K extends keyof ProfileData>(key: K, next: ProfileData[K]) =>
    setForm((prev) => ({ ...prev, [key]: next }));
  const setId = (key: 'subjectIds' | 'gradeIds', id: number) => {
    const ids = form[key] || [];
    edit(key, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  };
  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    await avatarAction.run(async () => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
        throw new Error('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.');
      if (file.size > 512 * 1024)
        throw new Error('Ảnh tối đa 512 KB. Hãy giảm dung lượng rồi thử lại.');
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Không đọc được ảnh.'));
        reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
        reader.readAsDataURL(file);
      });
      const next = await api<{ avatar: string }>('/profile/avatar', json('POST', { dataUrl }));
      edit('avatar', next.avatar);
      setAvatarRevision((n) => n + 1);
    }, 'Đã cập nhật ảnh đại diện.');
  };
  const removeAvatar = async () => {
    await avatarAction.run(async () => {
      const next = await api<{ avatar: null }>('/profile/avatar', json('DELETE'));
      edit('avatar', next.avatar);
    }, 'Đã xóa ảnh đại diện.');
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const editable = {
      name: form.name,
      phone: form.phone,
      city: form.city,
      district: form.district,
      mode: form.mode || 'both',
      subjectIds: form.subjectIds || [],
      availability: form.availability || [],
    };
    const submission = student
      ? {
          ...editable,
          gradeId: form.gradeId || null,
          budget: form.budget || 0,
          goal: form.goal || '',
        }
      : {
          ...editable,
          gradeIds: form.gradeIds || [],
          headline: form.headline || '',
          bio: form.bio || '',
          education: form.education || '',
          occupation: form.occupation || '',
          teachingMethod: form.teachingMethod || '',
          achievements: form.achievements || '',
          price: form.price || 0,
          subjectRates: (form.subjectIds || []).map((subjectId) => ({
            subjectId,
            rate: rateDraft[subjectId] ? Number(rateDraft[subjectId]) : null,
          })),
          experience: form.experience || 0,
          goals: (form.goals || []).map((g) => g.trim()).filter(Boolean),
        };
    await action.run(async () => {
      const next = await api<ProfileData>('/profile', json('PATCH', submission));
      setForm(next);
      window.dispatchEvent(new Event('tc-account-updated'));
    }, 'Đã lưu hồ sơ và lịch rảnh.');
  };
  return (
    <form className="space-y-4" onSubmit={submit}>
      <nav aria-label="Các phần hồ sơ" className="flex flex-wrap gap-2">
        <a className="ws-btn" href="#thong-tin-tai-khoan">
          Thông tin tài khoản
        </a>
        <a className="ws-btn" href="#anh-dai-dien">
          Ảnh đại diện
        </a>
        <a className="ws-btn" href="#nhu-cau-hoc">
          {student ? 'Nhu cầu học tập' : 'Chuyên môn'}
        </a>
        <a className="ws-btn" href="#lich-ranh">
          Lịch rảnh
        </a>
      </nav>
      <div className="ws-profile-columns">
        <aside className="ws-profile-photo">
          <Pane title="Ảnh đại diện" styleClass="ws-panel" id="anh-dai-dien">
            <div className="ws-profile-avatar">
              {form.avatar ? (
                <img
                  alt="Ảnh đại diện hiện tại"
                  className="h-20 w-20 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-soft)] object-cover"
                  src={
                    form.avatar +
                    (avatarRevision
                      ? (form.avatar.includes('?') ? '&' : '?') + 'v=' + avatarRevision
                      : '')
                  }
                />
              ) : (
                <span
                  aria-label="Chưa có ảnh đại diện"
                  className="grid h-20 w-20 place-items-center rounded-[4px] bg-[var(--color-muted-surface)] text-3xl font-bold text-[var(--color-ink)]"
                >
                  {signLetter(form.name || user.name)}
                </span>
              )}
              <div className="min-w-0 space-y-2">
                <Label
                  title="Ảnh đại diện"
                  help="Chọn JPEG, PNG hoặc WebP, tối đa 512 KB. Ảnh được cập nhật ngay."
                >
                  <input
                    disabled={avatarAction.busy || action.busy}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="block max-w-full text-sm text-[var(--color-muted)] file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--color-muted-surface)] file:px-3 file:py-1.5 file:font-semibold file:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      void uploadAvatar(file);
                    }}
                  />
                </Label>
                {form.avatar && (
                  <button
                    className={outline}
                    disabled={avatarAction.busy || action.busy}
                    type="button"
                    onClick={() => void removeAvatar()}
                  >
                    Xóa ảnh
                  </button>
                )}
                {avatarAction.result && <Notice {...avatarAction.result} />}
              </div>
            </div>
          </Pane>
        </aside>
        <Pane
          id="thong-tin-tai-khoan"
          styleClass="ws-panel scroll-mt-4"
          title="Thông tin chung"
          aside={!student ? <Badge status={form.status || 'pending'} /> : null}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Label title="Họ và tên">
              <input
                required
                className={field}
                value={form.name || ''}
                maxLength={100}
                onChange={(e) => edit('name', e.target.value)}
              />
            </Label>
            <Label title="Email đăng nhập">
              <input
                className={field + ' bg-[var(--color-soft)]'}
                value={form.email || user.email}
                readOnly
              />
            </Label>
            <Label title="Điện thoại">
              <input
                className={field}
                type="tel"
                value={form.phone || ''}
                maxLength={20}
                onChange={(e) => edit('phone', e.target.value)}
              />
            </Label>
            <Label title="Tỉnh / thành phố">
              <select
                className={field}
                value={form.city || ''}
                onChange={(e) => edit('city', e.target.value)}
              >
                <option value="">Chọn khu vực</option>
                {form.city && !meta.cities.includes(form.city) && <option>{form.city}</option>}
                {meta.cities.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Label>
            <Label title="Quận / huyện">
              <input
                className={field}
                value={form.district || ''}
                maxLength={100}
                onChange={(e) => edit('district', e.target.value)}
              />
            </Label>
            <Label title={student ? 'Hình thức muốn học' : 'Hình thức giảng dạy'}>
              <select
                className={field}
                value={form.mode || ''}
                onChange={(e) => edit('mode', e.target.value)}
              >
                <option value="">Chọn hình thức</option>
                {Object.entries(modes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Label>
          </div>
        </Pane>
      </div>
      <Pane
        id="nhu-cau-hoc"
        styleClass="ws-panel scroll-mt-4"
        title={student ? 'Nhu cầu học tập' : 'Kinh nghiệm và chuyên môn'}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {student ? (
            <>
              <Label title="Lớp / cấp học">
                <select
                  className={field}
                  value={form.gradeId || ''}
                  onChange={(e) => edit('gradeId', e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Chọn lớp</option>
                  {meta.grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </Label>
              <Label title="Ngân sách mỗi giờ (đồng)">
                <input
                  className={field}
                  type="number"
                  min={0}
                  step={1000}
                  value={form.budget || ''}
                  onChange={(e) => edit('budget', e.target.value ? Number(e.target.value) : null)}
                />
              </Label>
              <div className="sm:col-span-2">
                <Label title="Mục tiêu học tập">
                  <textarea
                    className={field}
                    rows={3}
                    maxLength={500}
                    placeholder="Ví dụ: củng cố kiến thức Toán lớp 9, ưu tiên học tối thứ 2"
                    value={form.goal || ''}
                    onChange={(e) => edit('goal', e.target.value)}
                  />
                </Label>
              </div>
            </>
          ) : (
            <>
              <Label title="Tiêu đề hồ sơ">
                <input
                  className={field}
                  value={form.headline || ''}
                  maxLength={160}
                  onChange={(e) => edit('headline', e.target.value)}
                />
              </Label>
              <Label title="Trường / học vấn">
                <input
                  className={field}
                  value={form.education || ''}
                  maxLength={160}
                  onChange={(e) => edit('education', e.target.value)}
                />
              </Label>
              <Label title="Nghề nghiệp hiện tại">
                <input
                  className={field}
                  value={form.occupation || ''}
                  maxLength={120}
                  onChange={(e) => edit('occupation', e.target.value)}
                  placeholder="Ví dụ: Giáo viên THCS, sinh viên năm 4"
                />
              </Label>
              <Label title="Học phí mặc định / 60 phút (đồng)">
                <input
                  type="number"
                  className={field}
                  min={0}
                  step={1}
                  max={100000000}
                  value={form.price || ''}
                  onChange={(e) => edit('price', Number(e.target.value))}
                />
              </Label>
              <Label title="Số năm kinh nghiệm">
                <input
                  type="number"
                  className={field}
                  min={0}
                  max={70}
                  step={1}
                  value={form.experience ?? 0}
                  onChange={(e) => edit('experience', Number(e.target.value))}
                />
              </Label>
              <div className="sm:col-span-2">
                <Label title="Giới thiệu bản thân">
                  <textarea
                    className={field}
                    rows={4}
                    maxLength={2000}
                    value={form.bio || ''}
                    onChange={(e) => edit('bio', e.target.value)}
                  />
                </Label>
              </div>
              <div className="sm:col-span-2">
                <Label
                  title="Phương pháp giảng dạy"
                  help="Giúp quản trị viên và phụ huynh hiểu cách bạn dạy."
                >
                  <textarea
                    className={field}
                    rows={3}
                    maxLength={2000}
                    value={form.teachingMethod || ''}
                    onChange={(e) => edit('teachingMethod', e.target.value)}
                  />
                </Label>
              </div>
              <div className="sm:col-span-2">
                <Label
                  title="Thành tích & kinh nghiệm giảng dạy chi tiết"
                  help="Nơi từng dạy, số học sinh, kết quả đạt được, giải thưởng…"
                >
                  <textarea
                    className={field}
                    rows={3}
                    maxLength={2000}
                    value={form.achievements || ''}
                    onChange={(e) => edit('achievements', e.target.value)}
                  />
                </Label>
              </div>
              <div className="sm:col-span-2">
                <Label
                  title="Mục tiêu có thể hỗ trợ"
                  help="Ngăn cách bằng dấu phẩy, ví dụ: Ôn thi, mất gốc, giao tiếp."
                >
                  <input
                    className={field}
                    value={(form.goals || []).join(',')}
                    maxLength={300}
                    onChange={(e) => edit('goals', e.target.value.split(','))}
                  />
                </Label>
              </div>
            </>
          )}
          <div className="sm:col-span-2">
            <Checks
              title={student ? 'Môn muốn học' : 'Môn giảng dạy'}
              choices={meta.subjects}
              selected={form.subjectIds || []}
              toggle={(id) => setId('subjectIds', id)}
            />
          </div>
          {!student && (
            <section
              className="sm:col-span-2 rounded-lg border border-[var(--color-rule)] p-4"
              aria-label="Học phí theo từng môn"
            >
              <h3 className="mb-1 text-sm font-bold">Học phí theo từng môn</h3>
              <p className="mb-3 text-sm text-[var(--color-muted)]">
                Chọn môn giảng dạy ở trên. Để trống nếu dùng học phí mặc định. Phí mới chỉ áp dụng
                cho yêu cầu đặt sau khi bạn lưu.
              </p>
              {form.subjectIds?.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {meta.subjects
                    .filter((s) => form.subjectIds.includes(s.id))
                    .map((s) => (
                      <Label key={s.id} title={s.name + ' (đồng / 60 phút)'}>
                        <input
                          aria-label={'Học phí môn ' + s.name}
                          type="number"
                          min={1000}
                          max={100000000}
                          step={1}
                          className={field}
                          value={rateDraft[s.id] ?? ''}
                          placeholder={form.price ? String(form.price) : 'Dùng học phí mặc định'}
                          onChange={(e) =>
                            setRateDraft((old) => ({ ...old, [s.id]: e.target.value }))
                          }
                        />
                      </Label>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--color-muted)]">Chưa chọn môn giảng dạy.</p>
              )}
            </section>
          )}
          {!student && (
            <div className="sm:col-span-2">
              <Checks
                title="Các lớp có thể dạy"
                choices={meta.grades}
                selected={form.gradeIds || []}
                toggle={(id) => setId('gradeIds', id)}
              />
            </div>
          )}
        </div>
      </Pane>
      <Pane id="lich-ranh" styleClass="ws-panel scroll-mt-4" title="Lịch rảnh trong tuần">
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          Bấm vào từng ô để chọn hoặc bỏ giờ rảnh. Sáng 08:00–11:00, chiều 13:00–17:00, tối
          18:00–20:00. Mỗi giờ hiển thị là giờ bắt đầu một buổi học 60 phút.
        </p>
        <WeekAvailability
          value={form.availability || []}
          update={(slots) => edit('availability', slots)}
        />
      </Pane>
      {action.result && <Notice {...action.result} />}
      <button className={button} disabled={action.busy || avatarAction.busy}>
        {action.busy ? 'Đang lưu…' : 'Lưu hồ sơ'}
      </button>
    </form>
  );
}
function Checks({
  title,
  choices,
  selected,
  toggle,
}: {
  title: string;
  choices: Item[];
  selected: number[];
  toggle: (id: number) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((i) => (
          <label
            key={i.id}
            className={
              'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm ' +
              (selected.includes(i.id)
                ? 'border-[var(--color-rule)] bg-[var(--color-soft)] text-[var(--color-ink)]'
                : 'border-[var(--color-rule)] bg-white')
            }
          >
            <input
              type="checkbox"
              checked={selected.includes(i.id)}
              onChange={() => toggle(i.id)}
            />
            {i.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Favorites() {
  const remote = useRemote<Tutor[]>('/favorites');
  const action = useAction(remote.reload);
  return (
    <>
      <Heading
        eyebrow="DANH SÁCH CÁ NHÂN"
        title="Gia sư đã lưu"
        desc="Giữ lại những hồ sơ bạn muốn xem lại."
        side={
          <div className="flex flex-wrap gap-2">
            <Link to="/recommend?source=interests#ca-nhan-hoa" className={outline}>
              Xem hồ sơ tương tự
            </Link>
            <Link to="/tutors" className={button}>
              Tìm gia sư
            </Link>
          </div>
        }
      />
      {action.result && <Notice {...action.result} />}
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <TutorTiles
          items={remote.data}
          remove={(id) =>
            void action.run(() => api('/favorites/' + id, json('DELETE')), 'Đã bỏ lưu gia sư.')
          }
          busy={action.busy}
        />
      )}
    </>
  );
}
const transitions: Record<string, { action: string; label: string }[]> = {
  'tutor-pending': [
    { action: 'accept', label: 'Nhận dạy' },
    { action: 'reject', label: 'Từ chối' },
  ],
  'tutor-accepted': [
    { action: 'complete', label: 'Đánh dấu hoàn thành' },
    { action: 'cancel', label: 'Hủy lịch' },
  ],
  'student-pending': [{ action: 'cancel', label: 'Hủy yêu cầu' }],
  'student-accepted': [{ action: 'cancel', label: 'Hủy lịch' }],
};
function BookingActions({
  booking,
  user,
  refresh,
}: {
  booking: Booking;
  user: User;
  refresh: () => void;
}) {
  const action = useAction(refresh);
  const [confirm, setConfirm] = useState('');
  const [review, setReview] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const begins =
    booking.date && booking.time
      ? new Date(booking.date.slice(0, 10) + 'T' + booking.time.slice(0, 5) + ':00+07:00').getTime()
      : NaN;
  const now = Date.now();
  const actions = transitions[user.role + '-' + booking.status] || [];
  const available = actions.filter(
    (a) =>
      !Number.isFinite(begins) || (a.action !== 'accept' && a.action !== 'cancel') || now < begins,
  );
  const needsReview =
    user.role === 'student' && booking.status === 'completed' && !booking.hasReview;
  const canMessage =
    user.role !== 'admin' && ['pending', 'accepted', 'completed'].includes(booking.status);
  const choose = async (key: string) => {
    const success = await action.run(
      () => api('/bookings/' + booking.id, json('PATCH', { action: key })),
      'Đã cập nhật trạng thái.',
    );
    if (success) setConfirm('');
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await action.run(
      () => api('/bookings/' + booking.id + '/review', json('POST', { rating, comment })),
      'Cảm ơn bạn đã đánh giá.',
    );
    if (ok) setReview(false);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {available.map(({ action: key, label }) => (
          <button
            key={key}
            type="button"
            disabled={
              action.busy ||
              (key === 'complete' && Number.isFinite(begins) && now < begins + 3600000)
            }
            title={
              key === 'complete' && Number.isFinite(begins) && now < begins + 3600000
                ? 'Thao tác mở sau khi buổi học kết thúc'
                : undefined
            }
            className={key === 'accept' || key === 'complete' ? button : outline}
            onClick={() =>
              ['reject', 'cancel'].includes(key)
                ? setConfirm(confirm === key ? '' : key)
                : void choose(key)
            }
          >
            {label}
          </button>
        ))}
        {needsReview && (
          <button type="button" className={button} onClick={() => setReview(!review)}>
            {review ? 'Đóng biểu mẫu' : 'Gửi đánh giá'}
          </button>
        )}
        {canMessage && (
          <Link className={outline} to={'/' + user.role + '/messages?booking=' + booking.id}>
            Tin nhắn
          </Link>
        )}
      </div>
      {confirm && (
        <div className="flex flex-wrap items-center gap-2 rounded-[4px] bg-[var(--color-soft)] p-3 text-sm">
          <span>Xác nhận {confirm === 'reject' ? 'từ chối' : 'hủy'} lịch này?</span>
          <button
            disabled={action.busy}
            type="button"
            className={outline}
            onClick={() => setConfirm('')}
          >
            Quay lại
          </button>
          <button
            disabled={action.busy}
            type="button"
            className={button}
            onClick={() => void choose(confirm)}
          >
            Xác nhận
          </button>
        </div>
      )}
      {review && needsReview && (
        <form
          className="grid max-w-lg gap-2 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-soft)] p-3"
          onSubmit={submit}
        >
          <Label title="Điểm đánh giá">
            <select
              className={field}
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}/5 sao
                </option>
              ))}
            </select>
          </Label>
          <Label title="Nhận xét">
            <textarea
              className={field}
              maxLength={1000}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Chia sẻ trải nghiệm của bạn"
            />
          </Label>
          <button className={button + ' justify-self-start'} disabled={action.busy}>
            Gửi nhận xét
          </button>
        </form>
      )}
      {action.result && <Notice {...action.result} />}
    </div>
  );
}
function BookingCard({
  b,
  user,
  refresh,
  focus = false,
  openReschedule = false,
}: {
  b: Booking;
  user: User;
  refresh: () => void;
  focus?: boolean;
  openReschedule?: boolean;
}) {
  const mineToAnswer = !!b.pendingProposer && b.pendingProposer !== user.id;
  useEffect(() => {
    if (focus) document.getElementById('booking-' + b.id)?.scrollIntoView({ block: 'center' });
  }, [focus, b.id]);
  const counterpart =
    user.role === 'student'
      ? b.tutorName
      : user.role === 'tutor'
        ? b.studentName
        : b.studentName + ' → ' + b.tutorName;
  return (
    <article
      id={'booking-' + b.id}
      className={panel + ' space-y-3 ' + (focus ? 'ring-2 ring-[var(--color-cyan)]' : '')}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--color-muted)]">
            YÊU CẦU #{b.id}
            {b.seriesId && user.role !== 'admin' ? (
              <>
                {' '}
                ·{' '}
                <Link className={sublink} to={'/' + user.role + '/series?series=' + b.seriesId}>
                  Gói #{b.seriesId}
                </Link>
              </>
            ) : null}
          </p>
          <h2 className="text-lg font-bold">{b.subjectName}</h2>
          <p className="text-sm text-[var(--color-muted)]">
            {user.role === 'student' ? (
              <Link className={sublink} to={'/tutors/' + b.tutorId}>
                {counterpart}
              </Link>
            ) : (
              counterpart
            )}
          </p>
        </div>
        <Badge status={b.holdExpired ? 'expired' : b.status} />
      </div>
      <HoldWindow status={b.status} expired={b.holdExpired} expiresAt={b.holdExpiresAt} />
      <p className="text-sm font-semibold text-[var(--color-ink)]">
        <DateBooking b={b} />
      </p>
      {b.message && (
        <p className="whitespace-pre-wrap break-words rounded-lg bg-[var(--color-soft)] px-3 py-2 text-sm text-[var(--color-muted)]">
          {b.message}
        </p>
      )}
      {mineToAnswer && (
        <p
          role="status"
          className="rounded-lg border border-[var(--color-rule)] bg-[var(--color-soft)] p-2 text-sm font-semibold text-[var(--color-ink)]"
        >
          Bên kia đề xuất đổi lịch. Lịch hiện tại được giữ nguyên cho tới khi bạn đồng ý và giờ mới
          vẫn còn trống.
        </p>
      )}
      {!mineToAnswer && !!b.pendingProposer && (
        <p className="text-xs font-semibold text-[var(--color-muted)]">
          Bạn đã đề xuất đổi lịch, đang chờ bên kia phản hồi. Lịch cũ vẫn giữ nguyên.
        </p>
      )}
      {safeExternalUrl(b.meetUrl) && (
        <p className="text-sm">
          🎥 Phòng học:{' '}
          <a className={sublink} href={safeExternalUrl(b.meetUrl)} target="_blank" rel="noreferrer">
            {b.meetUrl}
          </a>
        </p>
      )}
      {b.hasReview && (
        <p className="text-xs font-semibold text-[var(--color-ink)]">Đã có đánh giá sau buổi học</p>
      )}
      {user.role !== 'admin' && (
        <>
          <BookingActions booking={b} user={user} refresh={refresh} />
          <Reschedule
            booking={b}
            user={user}
            refresh={refresh}
            autoOpen={openReschedule || (mineToAnswer && focus)}
          />
          {user.role === 'student' && ['accepted', 'completed'].includes(b.status) && (
            <Link className={outline} to={'/student/learning?booking=' + b.id}>
              Học liệu của lớp ↗
            </Link>
          )}
          {!b.lessonKind && Number(b.lessonPrice) > 0 && (
            <p className="text-sm font-semibold text-[var(--color-muted)]">
              Học phí đã chốt: {Number(b.lessonPrice).toLocaleString('vi-VN')} ₫ / buổi
            </p>
          )}
          <JournalInline
            bookingId={b.id}
            role={user.role as 'student' | 'tutor'}
            status={b.status}
          />
          {!b.childLinked && <GoogleBookingTools booking={b} user={user} />}
          <BookingIssuePanel booking={b} user={user} refresh={refresh} />
          <AccountReportButton scope="booking" threadId={b.id} />
          {b.lessonKind !== 'trial-free' && <PaymentCard booking={b} user={user} />}
        </>
      )}
    </article>
  );
}
function Bookings({ user }: { user: User }) {
  const location = useLocation();
  const q = new URLSearchParams(location.search),
    focus = Number(q.get('booking') || 0);
  const validFocus = Number.isInteger(focus) && focus > 0 && focus <= 2147483647;
  const remote = useRemote<Booking[]>(
    (user.role === 'admin' ? '/admin/bookings' : '/bookings') + (validFocus ? '?id=' + focus : ''),
  );
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') remote.reload();
    }, 15000);
    return () => clearInterval(timer);
  }, [remote.reload]);
  const [status, setStatus] = useState('');
  const selected = (remote.data || []).filter(
    (b) =>
      (!focus || b.id === focus) && (!status || (b.holdExpired ? 'expired' : b.status) === status),
  );
  return (
    <>
      <Heading
        eyebrow="QUẢN LÝ LỊCH"
        title="Yêu cầu học"
        desc="Theo dõi đầy đủ trạng thái từ gửi yêu cầu, xác nhận đến hoàn thành."
        side={
          user.role === 'student' ? (
            <Link className={button} to="/tutors">
              Đặt lịch với gia sư
            </Link>
          ) : undefined
        }
      />
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Label title="Lọc theo trạng thái">
              <select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Tất cả trạng thái</option>
                {['pending', 'accepted', 'completed', 'expired', 'cancelled', 'rejected'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {statusText[s]}
                    </option>
                  ),
                )}
              </select>
            </Label>
            {focus > 0 && (
              <Link className={outline} to={'/' + user.role + '/bookings'}>
                Xem tất cả yêu cầu
              </Link>
            )}
          </div>
          {!!selected.length ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {selected.map((b) => (
                <BookingCard
                  key={b.id}
                  b={b}
                  user={user}
                  refresh={remote.reload}
                  focus={b.id === focus}
                  openReschedule={
                    b.id === focus &&
                    new URLSearchParams(location.search).get('open') === 'reschedule'
                  }
                />
              ))}
            </div>
          ) : (
            <Place>Không có yêu cầu phù hợp.</Place>
          )}
        </>
      )}
    </>
  );
}
type MessageRow = {
  id: number;
  senderId: number;
  senderName: string;
  text: string;
  createdAt: string;
};
type NotificationRow = {
  id: number;
  text: string;
  bookingId?: number | null;
  kind?: string;
  ref?: number | null;
  read: boolean;
  createdAt: string;
};
// Chuông thông báo dẫn thẳng tới nơi cần xử lý: đề xuất đổi lịch, nhật ký, tin nhắn, hồ sơ…
function noteLink(role: string, n: NotificationRow) {
  const b = '/' + role;
  if (n.kind === 'hold_expired' && n.ref && (role === 'student' || role === 'tutor'))
    return b + '/series?series=' + n.ref;
  if (n.kind === 'reschedule' && n.bookingId)
    return b + '/bookings?booking=' + n.bookingId + '&open=reschedule';
  if (n.kind === 'course-payment')
    return role === 'tutor'
      ? b + '/payments#phieu-khoa-hoc'
      : n.ref
        ? '/courses/' + n.ref
        : b + '/courses';
  if (n.kind === 'payment' && n.bookingId)
    return role === 'tutor'
      ? b + '/payments'
      : b + '/bookings?booking=' + n.bookingId + '&payment=notice';
  if (n.kind === 'progress')
    return b + '/progress' + (n.bookingId ? '?booking=' + n.bookingId : '');
  if (n.kind === 'homework' && n.bookingId) return b + '/homework?booking=' + n.bookingId;
  if (n.kind === 'journal' && n.bookingId) return b + '/journal?booking=' + n.bookingId;
  if (n.kind === 'group_invite' && role === 'student')
    return b + '/study-groups' + (n.ref ? '?group=' + n.ref : '');
  if (n.kind === 'dm' && n.ref) return b + '/messages?tab=direct&chat=' + n.ref;
  if ((n.kind === 'profile' || n.kind === 'media') && role === 'tutor') return b + '/verification';
  if (n.bookingId) return b + '/bookings?booking=' + n.bookingId;
  return b + '/notifications';
}
function NotificationBell({
  user,
  items,
  error,
  reload,
}: {
  user: User;
  items?: NotificationRow[];
  error?: string;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const action = useAction(reload);
  const unread = (items || []).filter((x) => !x.read).length;
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const pointer = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', pointer);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', pointer);
    };
  }, [open]);
  const toNotifications = '/' + user.role + '/notifications';
  return (
    <div className="relative shrink-0" ref={root}>
      <span className="sr-only" role="status">
        {unread > 0 ? unread + ' thông báo chưa đọc' : 'Không có thông báo chưa đọc'}
      </span>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="tc-notification-popover"
        aria-label={unread ? 'Thông báo, ' + unread + ' chưa đọc' : 'Thông báo'}
        onClick={() => {
          if (!open) reload();
          setOpen(!open);
        }}
        className="ws-icon-btn"
      >
        <LineIcon name="bell" size={19} />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 grid min-h-[17px] min-w-[17px] place-items-center rounded-full bg-[var(--color-footer)] px-1 text-[9px] leading-none font-bold text-white ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id="tc-notification-popover"
          aria-label="Thông báo gần đây"
          className="absolute top-full right-[-40px] z-40 mt-3 w-[min(calc(100vw-24px),354px)] overflow-hidden rounded-[4px] border border-[var(--color-rule)] bg-white shadow-xl sm:right-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] px-4 py-3">
            <div>
              <h2 className="font-bold">Thông báo</h2>
              <p className="text-xs font-normal text-[var(--color-muted)]">
                {unread ? 'Có ' + unread + ' thông báo chưa đọc' : 'Không có thông báo chưa đọc'}
              </p>
            </div>
            {unread > 0 && (
              <button
                type="button"
                disabled={action.busy}
                className={sublink + ' shrink-0 text-xs disabled:opacity-50'}
                onClick={() =>
                  void action.run(
                    () => api('/notifications/read-all', json('PATCH', { read: true })),
                    'Đã đánh dấu tất cả là đã đọc.',
                  )
                }
              >
                Đọc tất cả
              </button>
            )}
          </div>
          {action.result?.error && (
            <div className="px-3 pt-2">
              <Notice {...action.result} />
            </div>
          )}
          <div className="max-h-[320px] overflow-y-auto">
            {error && !items ? (
              <p role="alert" className="p-4 text-xs text-[var(--color-muted)]">
                {error}{' '}
                <button className={sublink + ' text-xs'} type="button" onClick={reload}>
                  Thử lại
                </button>
              </p>
            ) : !items ? (
              <p role="status" className="p-4 text-sm text-[var(--color-muted)]">
                Đang tải thông báo…
              </p>
            ) : !items.length ? (
              <p className="p-5 text-center text-sm text-[var(--color-muted)]">
                Bạn chưa có thông báo nào.
              </p>
            ) : (
              items.slice(0, 6).map((note) => (
                <div
                  key={note.id}
                  className={
                    'flex items-center gap-2 border-b border-[var(--color-rule)] p-3 ' +
                    (!note.read ? 'bg-[var(--color-soft)]' : '')
                  }
                >
                  <Link
                    to={noteLink(user.role, note)}
                    onClick={() => {
                      if (!note.read)
                        void action.run(() =>
                          api('/notifications/' + note.id, json('PATCH', { read: true })),
                        );
                      setOpen(false);
                    }}
                    className="min-w-0 flex-1 rounded-lg p-1 hover:bg-white focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
                  >
                    <span
                      className={
                        'block break-words text-sm leading-snug ' +
                        (!note.read ? 'font-bold' : 'font-medium')
                      }
                    >
                      {note.text}
                    </span>
                    <span className="mt-1 block text-[11px] font-normal text-[var(--color-muted)]">
                      {fmtDate(note.createdAt, true)}
                    </span>
                  </Link>
                  {!note.read && (
                    <button
                      type="button"
                      aria-label={'Đánh dấu đã đọc: ' + note.text}
                      title="Đánh dấu đã đọc"
                      disabled={action.busy}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--color-muted)] hover:bg-[var(--color-muted-surface)] focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
                      onClick={() =>
                        void action.run(() =>
                          api('/notifications/' + note.id, json('PATCH', { read: true })),
                        )
                      }
                    >
                      <span
                        className="h-2 w-2 rounded-full bg-[var(--color-cyan)]"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
          <Link
            className="block px-3 py-3 text-center text-sm font-bold text-[var(--color-ink)] hover:bg-[var(--color-soft)] focus-visible:outline-2 focus-visible:outline-[var(--color-ink)]"
            to={toNotifications}
            onClick={() => setOpen(false)}
          >
            Xem tất cả thông báo →
          </Link>
        </section>
      )}
    </div>
  );
}
function Inbox({ user }: { user: User }) {
  const location = useLocation();
  const requested = Number(new URLSearchParams(location.search).get('booking') || 0);
  const remote = useRemote<Booking[]>('/bookings');
  const bookings = (remote.data || []).filter((b) =>
    ['pending', 'accepted', 'completed'].includes(b.status),
  );
  const picked = bookings.find((b) => b.id === requested) || bookings[0];
  return (
    <>
      <Heading
        eyebrow="TRAO ĐỔI TRONG HỆ THỐNG"
        title="Tin nhắn"
        desc="Trao đổi với bên còn lại theo từng yêu cầu học. Người ngoài cuộc không thể đọc nội dung."
      />
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : !picked ? (
        <Place>Chưa có hội thoại. Hãy bắt đầu từ một yêu cầu học.</Place>
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(220px,.55fr)_minmax(0,1fr)]">
          <Pane title="Cuộc trao đổi">
            <div className="grid gap-2">
              {bookings.map((b) => (
                <Link
                  aria-current={b.id === picked.id ? 'page' : undefined}
                  to={'/' + user.role + '/messages?booking=' + b.id}
                  key={b.id}
                  className={
                    'block rounded-lg border p-2 text-sm hover:border-[var(--color-rule)] ' +
                    (b.id === picked.id
                      ? 'border-[var(--color-rule)] bg-[var(--color-soft)] text-[var(--color-ink)]'
                      : 'border-[var(--color-rule)]')
                  }
                >
                  <strong className="block">
                    {user.role === 'student' ? b.tutorName : b.studentName}
                  </strong>
                  <span className="text-xs">
                    {b.subjectName} · #{b.id}
                  </span>
                </Link>
              ))}
            </div>
          </Pane>
          <Conversation user={user} booking={picked} key={picked.id} />
        </div>
      )}
    </>
  );
}
function Conversation({ user, booking }: { user: User; booking: Booking }) {
  const path = '/bookings/' + booking.id + '/messages';
  const remote = useRemote<MessageRow[]>(path);
  const action = useAction(remote.reload);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const timer = window.setInterval(remote.reload, 8000);
    return () => window.clearInterval(timer);
  }, [remote.reload]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    if (await action.run(() => api(path, json('POST', { text: draft.trim() })), 'Đã gửi tin nhắn.'))
      setDraft('');
  };
  return (
    <Pane
      title={user.role === 'student' ? booking.tutorName : booking.studentName}
      aside={
        <button className={outline} type="button" onClick={remote.reload}>
          Làm mới
        </button>
      }
    >
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : remote.data.length ? (
        <div
          aria-label="Lịch sử tin nhắn"
          tabIndex={0}
          className="mb-4 grid max-h-[430px] min-h-24 gap-2 overflow-auto rounded-[4px] bg-[var(--color-soft)] p-3"
        >
          {remote.data.map((m) => (
            <article
              key={m.id}
              className={
                'max-w-[88%] rounded-[4px] border p-2 text-sm ' +
                (m.senderId === user.id
                  ? 'justify-self-end border-[var(--color-rule)] bg-[var(--color-muted-surface)]'
                  : 'justify-self-start border-[var(--color-rule)] bg-white')
              }
            >
              <p className="break-words text-xs font-semibold text-[var(--color-muted)]">
                {m.senderName} · {fmtDate(m.createdAt, true)}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="mb-4">
          <Place>Chưa có tin nhắn nào trong yêu cầu này.</Place>
        </div>
      )}
      {remote.data && (
        <form className="grid gap-2" onSubmit={submit}>
          <Label title="Tin nhắn mới">
            <textarea
              className={field}
              required
              rows={3}
              maxLength={1000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Nội dung trao đổi về buổi học…"
            />
          </Label>
          <button
            className={button + ' justify-self-start'}
            disabled={action.busy || !draft.trim()}
          >
            Gửi tin nhắn
          </button>
        </form>
      )}
      {action.result && (
        <div className="mt-3">
          <Notice {...action.result} />
        </div>
      )}
    </Pane>
  );
}
const noticeKind = (kind?: string) => {
  if (kind === 'reminder' || kind === 'booking' || kind === 'hold_expired' || kind === 'reschedule')
    return { name: 'Lịch học', icon: 'calendar', key: 'schedule' };
  if (kind === 'group_invite')
    return { name: 'Lời mời nhóm học', icon: 'study-groups', key: 'activity' };
  if (kind === 'dm' || kind === 'message')
    return { name: 'Tin nhắn', icon: 'messages', key: 'message' };
  if (kind === 'progress') return { name: 'Kết quả học tập', icon: 'chart', key: 'activity' };
  if (kind === 'homework') return { name: 'Bài tập', icon: 'book', key: 'activity' };
  if (kind === 'journal') return { name: 'Nhật ký', icon: 'book', key: 'activity' };
  if (kind === 'moderation') return { name: 'An toàn tài khoản', icon: 'lock', key: 'activity' };
  if (kind === 'payment' || kind === 'course-payment')
    return { name: 'Thanh toán', icon: 'payments', key: 'activity' };
  return { name: 'Cập nhật', icon: 'bell', key: 'activity' };
};
function noticeMoment(raw: string) {
  const explicitZone = /T.*(?:Z|[+-]\d\d:\d\d)$/i.test(raw);
  const instant = new Date(
    explicitZone ? raw : raw.replace(' ', 'T') + (raw.length > 10 ? '+07:00' : 'T00:00:00+07:00'),
  );
  if (!Number.isFinite(instant.getTime())) return { day: '', stamp: 0 };
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
  return { day, stamp: instant.getTime() };
}
function Notifications({
  user,
  items,
  error,
  reload,
}: {
  user: User;
  items?: NotificationRow[];
  error?: string;
  reload: () => void;
}) {
  const action = useAction(reload);
  const [filter, setFilter] = useState<'all' | 'unread' | 'schedule' | 'message'>('all');
  const unread = (items || []).filter((x) => !x.read).length;
  const current = vnToday(),
    yesterday = addDays(current, -1),
    week = addDays(current, -6);
  const visible = (items || [])
    .filter(
      (n) =>
        filter === 'all' || (filter === 'unread' ? !n.read : noticeKind(n.kind).key === filter),
    )
    .sort(
      (a, b) => noticeMoment(b.createdAt).stamp - noticeMoment(a.createdAt).stamp || b.id - a.id,
    );
  const grouped = new Map<string, NotificationRow[]>();
  for (const n of visible) {
    const { day } = noticeMoment(n.createdAt);
    const g =
      day === current
        ? 'Hôm nay'
        : day === yesterday
          ? 'Hôm qua'
          : day >= week
            ? '7 ngày gần đây'
            : 'Trước đó';
    grouped.set(g, [...(grouped.get(g) || []), n]);
  }
  const read = (id: number) =>
    action.run(
      () => api('/notifications/' + id, json('PATCH', { read: true })),
      'Đã đánh dấu thông báo là đã đọc.',
    );
  return (
    <div className="ws-notify-wrap">
      <DashboardHeading
        eyebrow="TRUNG TÂM CẬP NHẬT"
        title="Thông báo"
        desc={
          unread
            ? unread + ' thông báo chưa đọc. Lịch, tin nhắn và cập nhật được nhóm theo thời gian.'
            : 'Theo dõi thay đổi lịch, tin nhắn và hoạt động trên LearnBridge.'
        }
        side={
          unread > 0 ? (
            <button
              className="ws-btn"
              type="button"
              disabled={action.busy}
              onClick={() =>
                void action.run(
                  () => api('/notifications/read-all', json('PATCH', { read: true })),
                  'Đã đánh dấu tất cả là đã đọc.',
                )
              }
            >
              <LineIcon name="check" size={15} /> Đọc tất cả
            </button>
          ) : undefined
        }
      />
      <div className="ws-notify-tabs" role="group" aria-label="Lọc thông báo">
        {(
          [
            ['all', 'Tất cả'],
            ['unread', 'Chưa đọc' + (unread ? ' · ' + unread : '')],
            ['schedule', 'Lịch học'],
            ['message', 'Tin nhắn'],
          ] as const
        ).map(([key, label]) => (
          <button
            type="button"
            key={key}
            className="ws-btn"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {action.result && <Notice {...action.result} />}
      {!items ? (
        <Load error={error} reload={reload} />
      ) : !visible.length ? (
        <Place>
          {items.length ? 'Không có thông báo nào theo bộ lọc này.' : 'Bạn chưa có thông báo nào.'}
        </Place>
      ) : (
        Array.from(grouped).map(([group, rows]) => (
          <section key={group} className="ws-panel ws-notify-section">
            <h2>{group}</h2>
            {rows.map((n) => {
              const kind = noticeKind(n.kind);
              return (
                <article
                  key={n.id}
                  className={'ws-notify-row ' + (!n.read ? 'is-new' : '')}
                  aria-label={n.read ? 'Đã đọc' : 'Chưa đọc'}
                >
                  <span className="ws-tool-icon">
                    <LineIcon name={kind.icon} size={16} />
                  </span>
                  <div className="min-w-0">
                    <p className="ws-note-title">{n.text}</p>
                    <p className="ws-note-meta">
                      {kind.name} · {fmtDate(n.createdAt, true)}
                    </p>
                    {n.kind !== 'moderation' && (
                      <Link
                        className="ws-note-link"
                        to={noteLink(user.role, n)}
                        onClick={() => {
                          if (!n.read) void read(n.id);
                        }}
                      >
                        {n.kind === 'reschedule'
                          ? 'Xử lý đề xuất đổi lịch'
                          : n.kind === 'journal'
                            ? 'Xem nhật ký'
                            : n.kind === 'dm'
                              ? 'Mở tin nhắn'
                              : 'Xem chi tiết'}{' '}
                        →
                      </Link>
                    )}
                  </div>
                  {!n.read && (
                    <button
                      className="ws-icon-btn"
                      type="button"
                      aria-label={'Đánh dấu đã đọc: ' + n.text}
                      title="Đánh dấu đã đọc"
                      disabled={action.busy}
                      onClick={() => void read(n.id)}
                    >
                      <LineIcon name="check" size={16} />
                    </button>
                  )}
                </article>
              );
            })}
          </section>
        ))
      )}
    </div>
  );
}
type AdminRecord = {
  id: number;
  name: string;
  email?: string;
  role?: Presence;
  active?: boolean;
  headline?: string;
  status?: string;
  bio?: string;
  education?: string;
  city?: string;
  price?: number;
  tutorName?: string;
  rating?: number;
  comment?: string;
  visible?: boolean;
  createdAt?: string;
};
const adminTitles = {
  users: 'Quản lý người dùng',
  tutors: 'Duyệt hồ sơ gia sư',
  reviews: 'Kiểm duyệt đánh giá',
};
type AdminListKind = keyof typeof adminTitles;
function AdminList({ kind, user }: { kind: AdminListKind; user: User }) {
  const path = '/admin/' + kind;
  const remote = useRemote<AdminRecord[]>(path);
  const action = useAction(remote.reload);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<number>();
  const rows = (remote.data || []).filter(
    (r) =>
      [r.name, r.email, r.tutorName]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(q.trim().toLocaleLowerCase('vi')) &&
      (!status || status === r.status),
  );
  const update = (id: number, body: unknown, notice = 'Đã lưu thay đổi.') =>
    action.run(() => api(path + '/' + id, json('PATCH', body)), notice);
  return (
    <>
      <Heading
        eyebrow="QUẢN TRỊ"
        title={adminTitles[kind]}
        desc={
          kind === 'tutors'
            ? 'Kiểm tra thông tin và kiểm soát hồ sơ được hiển thị khi tìm gia sư.'
            : kind === 'reviews'
              ? 'Xem phản hồi từ buổi học đã hoàn thành và kiểm soát phần hiển thị công khai.'
              : 'Theo dõi tài khoản theo vai trò và kiểm soát quyền truy cập.'
        }
      />
      {action.result && <Notice {...action.result} />}
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <>
          <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
            <Label title="Tìm kiếm">
              <input
                className={field}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tên hoặc email"
              />
            </Label>
            {kind === 'tutors' && (
              <Label title="Trạng thái hồ sơ">
                <select
                  className={field}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Tất cả</option>
                  <option value="pending">Chờ duyệt</option>
                  <option value="approved">Đã duyệt</option>
                  <option value="rejected">Đã từ chối</option>
                </select>
              </Label>
            )}
          </div>
          {!rows.length ? (
            <Place>Không tìm thấy bản ghi phù hợp.</Place>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {rows.map((r) => (
                <article className={panel + ' space-y-2'} key={r.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="break-words font-bold">{r.name}</h2>
                      {r.email && (
                        <p className="break-all text-sm text-[var(--color-muted)]">{r.email}</p>
                      )}
                    </div>
                    {kind === 'users' && <Badge status={r.active ? 'active' : 'inactive'} />}
                    {kind === 'tutors' && (
                      <Badge
                        status={r.status === 'pending' ? 'Chờ duyệt' : r.status || 'pending'}
                      />
                    )}
                    {kind === 'reviews' && <Badge status={r.visible ? 'visible' : 'hidden'} />}
                  </div>
                  {kind === 'users' && (
                    <>
                      <p className="text-sm">{r.role ? roleNames[r.role] : ''}</p>
                      {r.role === 'admin' ? (
                        <small className="text-[var(--color-muted)]">
                          {r.id === user.id
                            ? 'Tài khoản đang đăng nhập'
                            : 'Tài khoản quản trị được bảo vệ'}
                        </small>
                      ) : confirm === r.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm">Xác nhận khóa tài khoản?</span>
                          <button
                            className={outline}
                            type="button"
                            onClick={() => setConfirm(undefined)}
                          >
                            Hủy
                          </button>
                          <button
                            className={button}
                            type="button"
                            disabled={action.busy}
                            onClick={async () => {
                              if (await update(r.id, { active: false }, 'Đã khóa tài khoản.'))
                                setConfirm(undefined);
                            }}
                          >
                            Xác nhận
                          </button>
                        </div>
                      ) : (
                        <button
                          className={outline}
                          disabled={action.busy}
                          type="button"
                          onClick={() =>
                            r.active
                              ? setConfirm(r.id)
                              : void update(r.id, { active: true }, 'Đã mở khóa tài khoản.')
                          }
                        >
                          {r.active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                        </button>
                      )}
                    </>
                  )}
                  {kind === 'tutors' && (
                    <>
                      <p className="break-words text-sm">{r.headline || 'Chưa có tiêu đề hồ sơ'}</p>
                      {r.education && (
                        <p className="text-sm text-[var(--color-muted)]">{r.education}</p>
                      )}
                      {r.city && (
                        <p className="text-sm text-[var(--color-muted)]">
                          {r.city}
                          {r.price ? ' · ' + money(r.price) + '/giờ' : ''}
                        </p>
                      )}
                      {r.bio && (
                        <details className="text-sm">
                          <summary className="cursor-pointer font-semibold">Xem giới thiệu</summary>
                          <p className="mt-2 whitespace-pre-wrap break-words text-[var(--color-muted)]">
                            {r.bio}
                          </p>
                        </details>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {r.status !== 'approved' && (
                          <button
                            className={button}
                            disabled={action.busy}
                            type="button"
                            onClick={() =>
                              void update(r.id, { status: 'approved' }, 'Đã duyệt hồ sơ.')
                            }
                          >
                            Duyệt
                          </button>
                        )}
                        {r.status !== 'pending' && (
                          <button
                            className={outline}
                            disabled={action.busy}
                            type="button"
                            onClick={() =>
                              void update(
                                r.id,
                                { status: 'pending' },
                                'Đã đưa về trạng thái chờ duyệt.',
                              )
                            }
                          >
                            Đưa về chờ duyệt
                          </button>
                        )}
                        {r.status !== 'rejected' && (
                          <button
                            className={outline}
                            disabled={action.busy}
                            type="button"
                            onClick={() =>
                              void update(r.id, { status: 'rejected' }, 'Đã từ chối hồ sơ.')
                            }
                          >
                            Từ chối
                          </button>
                        )}
                        {r.status === 'approved' && (
                          <Link className={outline} to={'/tutors/' + r.id}>
                            Xem hồ sơ
                          </Link>
                        )}
                      </div>
                    </>
                  )}
                  {kind === 'reviews' && (
                    <>
                      <p className="text-sm font-semibold text-[var(--color-ink)]">
                        {r.rating}/5 sao · {r.tutorName}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm text-[var(--color-muted)]">
                        {r.comment || 'Không có nhận xét.'}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">{fmtDate(r.createdAt)}</p>
                      <button
                        className={outline}
                        disabled={action.busy}
                        type="button"
                        onClick={() => void update(r.id, { visible: !r.visible })}
                      >
                        {r.visible ? 'Ẩn đánh giá' : 'Hiện đánh giá'}
                      </button>
                    </>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
function Taxonomy({ kind }: { kind: 'subjects' | 'grades' }) {
  const label = kind === 'subjects' ? 'môn học' : 'cấp lớp';
  const path = '/admin/' + kind;
  const remote = useRemote<Item[]>(path);
  const action = useAction(remote.reload);
  const [selected, setSelected] = useState(0);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(0);
  const subjectMarks = buildSubjectMarks(kind === 'subjects' ? remote.data || [] : []);
  const rows = (remote.data || []).filter((r) =>
    r.name.toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi')),
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (
      await action.run(
        () =>
          api(
            selected ? path + '/' + selected : path,
            json(selected ? 'PATCH' : 'POST', { name: name.trim() }),
          ),
        selected ? 'Đã lưu tên mới.' : 'Đã thêm ' + label + '.',
      )
    ) {
      setSelected(0);
      setName('');
    }
  }
  return (
    <>
      <Heading
        eyebrow="DANH MỤC HỆ THỐNG"
        title={'Quản lý ' + label}
        desc="Danh mục này được sử dụng khi khai báo hồ sơ, tìm gia sư và đặt lịch."
      />
      {action.result && <Notice {...action.result} />}
      <Pane title={(selected ? 'Sửa ' : 'Thêm ') + label}>
        <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={submit}>
          <Label title={'Tên ' + label}>
            <input
              className={field}
              maxLength={100}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Label>
          <div className="flex gap-2">
            <button className={button} disabled={action.busy || !name.trim()}>
              {selected ? 'Lưu' : 'Thêm mới'}
            </button>
            {selected > 0 && (
              <button
                className={outline}
                type="button"
                onClick={() => {
                  setSelected(0);
                  setName('');
                }}
              >
                Hủy sửa
              </button>
            )}
          </div>
        </form>
      </Pane>
      {!remote.data ? (
        <Load error={remote.error} reload={remote.reload} />
      ) : (
        <Pane
          title="Danh sách"
          aside={
            <input
              className={field + ' max-w-xs'}
              type="search"
              aria-label="Tìm trong danh mục"
              placeholder="Tìm trong danh mục"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          }
        >
          {!rows.length ? (
            <Place>Không có dữ liệu phù hợp.</Place>
          ) : (
            <div className="divide-y divide-slate-100">
              {rows.map((r) => (
                <div className="flex flex-wrap items-center justify-between gap-2 py-3" key={r.id}>
                  <span className="flex min-w-0 items-center gap-2 font-semibold">
                    {kind === 'subjects' && <SubjectIcon small mark={subjectMarks.get(r.id)} />}
                    <span className="break-words">{r.name}</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={action.busy}
                      className={outline}
                      onClick={() => {
                        setSelected(r.id);
                        setName(r.name);
                        setConfirm(0);
                      }}
                    >
                      Sửa tên
                    </button>
                    {confirm === r.id ? (
                      <>
                        <button type="button" className={outline} onClick={() => setConfirm(0)}>
                          Giữ lại
                        </button>
                        <button
                          type="button"
                          className={button}
                          disabled={action.busy}
                          onClick={async () => {
                            if (
                              await action.run(
                                () => api(path + '/' + r.id, json('DELETE')),
                                'Đã xóa ' + label + '.',
                              )
                            ) {
                              setConfirm(0);
                              if (selected === r.id) {
                                setSelected(0);
                                setName('');
                              }
                            }
                          }}
                        >
                          Xác nhận xóa
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={outline}
                        disabled={action.busy}
                        onClick={() => setConfirm(r.id)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Pane>
      )}
    </>
  );
}
export default function Portal({ user, logout }: { user: User; logout: () => void }) {
  const location = useLocation();
  const parts = location.pathname.split('/').filter(Boolean);
  const access = parts[0] === user.role;
  const slug = (parts[1] || '')
    .replace(/\.php$/, '')
    .replace(/^requests$/, 'bookings')
    .replace(/^index$/, '');
  const adminPerm = useRemote<{ scope: string }>(
    user.role === 'admin' ? '/privacy/admin/access' : '',
  );
  const n = useRemote<NotificationRow[]>(user.role === 'admin' ? '' : '/notifications');
  const unread = (n.data || []).filter((x) => !x.read).length;
  useEffect(() => {
    if (user.role === 'admin') return;
    n.reload();
    const timer = window.setInterval(n.reload, 15000);
    return () => window.clearInterval(timer);
  }, [user.role, location.pathname, n.reload]);
  let content: ReactNode;
  if (!access) {
    content = (
      <>
        <Heading
          eyebrow="QUYỀN TRUY CẬP"
          title="Khu vực không khả dụng"
          desc="Tài khoản hiện tại không có quyền mở khu vực này."
        />
        <Link to={'/' + user.role} className={button}>
          Về khu vực của tôi
        </Link>
      </>
    );
  } else if (!slug)
    content =
      user.role === 'admin' ? (
        adminPerm.data?.scope === 'super' ? (
          <AdminDashboard />
        ) : (
          <Heading
            eyebrow="QUẢN TRỊ"
            title="Khu vực quản trị"
            desc="Chọn chức năng được cấp quyền trong thanh điều hướng."
          />
        )
      ) : (
        <Dashboard user={user} />
      );
  else if (slug === 'settings') content = <AccountSettings user={user} />;
  else if (slug === 'bookings') content = <Bookings user={user} />;
  else if (slug === 'payments') content = <PaymentHistory user={user} />;
  else if (user.role === 'admin') {
    if (slug === 'tutors')
      content =
        parts[2] && /^\d+$/.test(parts[2]) ? (
          <TutorReview key={parts[2]} id={Number(parts[2])} user={user} />
        ) : (
          <AdminTutors />
        );
    else if (slug === 'privacy') content = <PrivacyAdmin />;
    else if (slug === 'courses')
      content = (
        <Suspense fallback={<p role="status">Đang tải khóa học…</p>}>
          <AdminCourses />
        </Suspense>
      );
    else if (slug === 'study-groups')
      content = (
        <Suspense fallback={<p role="status">Đang tải báo cáo nhóm…</p>}>
          <AdminStudyGroups />
        </Suspense>
      );
    else if (slug === 'roles')
      content = (
        <Suspense fallback={<p role="status">Đang tải phân quyền…</p>}>
          <AdminRoles user={user} />
        </Suspense>
      );
    else if (slug === 'trust') content = <TrustModeration />;
    else if (slug === 'disputes') content = <AdminLessonDisputes />;
    else if (slug === 'earnings')
      content = (
        <Suspense fallback={<p role="status">Đang tải đối soát…</p>}>
          <Earnings user={user} />
        </Suspense>
      );
    else if (slug === 'recommend-metrics')
      content = (
        <Suspense fallback={<p role="status">Đang tải thống kê…</p>}>
          <FitMetrics />
        </Suspense>
      );
    else if (slug === 'media') content = <AdminMedia />;
    else if (slug === 'reviews') content = <AdminReviews />;
    else if (slug === 'users') content = <AdminUsers user={user} />;
    else if (slug === 'analytics') content = <AdminDashboard full />;
    else if (slug === 'subjects' || slug === 'grades')
      content = <Taxonomy key={slug} kind={slug} />;
  } else {
    if (slug === 'series') content = <SeriesWorkspace user={user} />;
    if (slug === 'courses')
      content = (
        <Suspense fallback={<p role="status">Đang tải khóa học…</p>}>
          {user.role === 'tutor' ? <TutorCourses /> : <StudentCourses />}
        </Suspense>
      );
    if (slug === 'study-groups')
      content = (
        <Suspense fallback={<p role="status">Đang tải nhóm học…</p>}>
          <StudyGroups user={user} />
        </Suspense>
      );
    if (slug === 'profile')
      content = (
        <>
          <Profile user={user} />
          <SocialConnections role={user.role} />
          {user.role === 'tutor' && <TutorTrialSettings />}
        </>
      );
    if (slug === 'privacy') content = <PrivacyWorkspace user={user} />;
    if (slug === 'family' && user.role === 'student') content = <FamilyWorkspace user={user} />;
    if (slug === 'earnings' && user.role === 'tutor')
      content = (
        <Suspense fallback={<p role="status">Đang tải doanh thu…</p>}>
          <Earnings user={user} />
        </Suspense>
      );
    if (slug === 'calendar') content = <PersonalCalendar user={user} />;
    if (slug === 'favorites' && user.role === 'student') content = <Favorites />;
    if (slug === 'messages') content = <MessagesHub user={user} requests={<Inbox user={user} />} />;
    if (slug === 'learning')
      content = user.role === 'student' ? <ClassLearning /> : <TutorLearning />;
    if (slug === 'journal') content = <JournalPage user={user} />;
    if (slug === 'homework') content = <HomeworkPage user={user} />;
    if (slug === 'progress') content = <LearningProgress key={location.search} user={user} />;
    if (slug === 'integrations') content = <Integrations user={user} />;
    if (slug === 'verification' && user.role === 'tutor') content = <TutorTrust user={user} />;
    if (slug === 'notifications')
      content = <Notifications user={user} items={n.data} error={n.error} reload={n.reload} />;
  }
  if (!content)
    content = (
      <>
        <Heading eyebrow="LEARNBRIDGE" title="Không tìm thấy trang" />
        <Link className={button} to={'/' + user.role}>
          Về tổng quan
        </Link>
      </>
    );
  if (user.role === 'admin' && access)
    return (
      <AdminShell user={user} logout={logout}>
        {content}
      </AdminShell>
    );
  return (
    <Workspace
      user={user}
      logout={logout}
      unread={unread}
      notifications={n.data}
      noticeError={n.error}
      refreshNotices={n.reload}
    >
      {content}
    </Workspace>
  );
}
