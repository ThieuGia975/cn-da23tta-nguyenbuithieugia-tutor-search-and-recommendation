import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { api, json, type User, type Role, errorText, adminLocation } from './api';
import { Footer, Feedback } from './components';
import Home from './Home';
import Header from './PublicNav';

const Compare = lazy(() => import('./Compare'));
const Search = lazy(() => import('./Explore').then((m) => ({ default: m.Search })));
const Assistant = lazy(() => import('./Explore').then((m) => ({ default: m.Assistant })));
const Recommend = lazy(() => import('./Recommend'));
const Library = lazy(() => import('./Library'));
const CourseCatalog = lazy(() => import('./Courses').then((m) => ({ default: m.CourseCatalog })));
const ChatWidget = lazy(() => import('./Chat').then((m) => ({ default: m.ChatWidget })));
const Detail = lazy(() => import('./Detail'));
const Auth = lazy(() => import('./Auth'));
const LoginChooser = lazy(() => import('./Auth').then((m) => ({ default: m.LoginChooser })));
const Portal = lazy(() => import('./Portal'));
const Privacy = lazy(() => import('./Privacy'));

function LegacyTutor() {
  const [q] = useSearchParams();
  return (
    <Navigate replace to={/^\d+$/.test(q.get('id') || '') ? '/tutors/' + q.get('id') : '/tutors'} />
  );
}
function LegacySearch() {
  const [q] = useSearchParams();
  const result = new URLSearchParams();
  for (const [old, key] of [
    ['keyword', 'q'],
    ['subject', 'subjectId'],
    ['grade', 'gradeId'],
    ['city', 'city'],
    ['mode', 'mode'],
    ['sort', 'sort'],
  ]) {
    const v = q.get(old);
    if (v) result.set(key, v);
  }
  return <Navigate replace to={{ pathname: '/tutors', search: result.toString() }} />;
}

function RouteLoading() {
  return (
    <main id="main" className="site-container py-10" aria-busy="true">
      <div className="tc-panel tc-route-loading" role="status">
        <p>Đang mở trang…</p>
        <div aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </main>
  );
}

// A stale browser tab can encounter a removed JS chunk after a deployment.
class RouteBoundary extends Component<
  { children: ReactNode; quiet?: boolean },
  { broken: boolean }
> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <main className="site-container py-10" id="main">
        <section className="tc-panel" role="alert">
          <h1 className="tc-heading text-xl">Không thể mở trang</h1>
          <p className="my-2 text-muted">Tải lại trang để nhận phiên bản mới nhất.</p>
          <button
            className="tc-btn tc-btn-brand"
            type="button"
            onClick={() => window.location.reload()}
          >
            Tải lại trang
          </button>
        </section>
      </main>
    );
  }
}

function RouteScroll({ children }: { children: ReactNode }) {
  const { pathname, hash, search } = useLocation();
  const anchoredSearch = hash ? search : '';
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      /* giữ nguyên nếu mã URL sai */
    }
    let done = false,
      watcher: MutationObserver | undefined;
    const jump = () => {
      const node = document.getElementById(id);
      if (!node || done) return;
      done = true;
      watcher?.disconnect();
      node.scrollIntoView({ block: 'start' });
      if (id === 'ket-qua') node.focus({ preventScroll: true });
    };
    const frame = requestAnimationFrame(() => {
      jump();
      if (done) return;
      watcher = new MutationObserver(jump);
      watcher.observe(document.getElementById('root') || document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['id', 'hidden'],
      });
    });
    const timeout = window.setTimeout(() => watcher?.disconnect(), 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      watcher?.disconnect();
    };
  }, [pathname, hash, anchoredSearch]);
  return children;
}
function FloatingHelp({ user }: { user: User | null }) {
  return (
    <RouteBoundary quiet>
      <Suspense fallback={null}>
        <ChatWidget user={user} />
      </Suspense>
    </RouteBoundary>
  );
}

export default function App() {
  const location = useLocation();
  // Remount on crossing the portal boundary, so another account's in-memory state never leaks into this view.
  return <SessionApp key={adminLocation(location.pathname) ? 'admin' : 'user'} />;
}
function SessionApp() {
  const [user, setUser] = useState<User | null>(null),
    [pending, setPending] = useState(true),
    [failure, setFailure] = useState(''),
    [attempt, setAttempt] = useState(0);
  const location = useLocation();
  useEffect(() => {
    const c = new AbortController();
    setPending(true);
    setFailure('');
    api<User | null>('/me', { signal: c.signal })
      .then((u) => {
        if (!c.signal.aborted) setUser(u);
      })
      .catch((e) => {
        if (!c.signal.aborted) setFailure(errorText(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setPending(false);
      });
    return () => c.abort();
  }, [attempt]);
  useEffect(() => {
    const refresh = () => {
      void api<User | null>('/me')
        .then(setUser)
        .catch(() => {});
    };
    window.addEventListener('tc-account-updated', refresh);
    return () => window.removeEventListener('tc-account-updated', refresh);
  }, []);
  useEffect(() => {
    const clear = () => setUser(null);
    window.addEventListener('tc-session-invalidated', clear);
    return () => window.removeEventListener('tc-session-invalidated', clear);
  }, []);
  async function logout() {
    const admin = adminLocation(location.pathname);
    await api('/logout', json('POST', {}));
    window.location.replace(admin ? '/admin/login' : '/login');
  }
  const routeRole = (location.pathname.split('/')[1] || '').toLowerCase() as Role;
  const isWorkspace = (['student', 'tutor', 'admin'] as Role[]).includes(routeRole);
  const adminLogin = /^\/admin\/login\/?$/i.test(location.pathname);
  if (/^\/login\/admin\/?$/i.test(location.pathname)) return <Navigate to="/admin/login" replace />;
  if (adminLogin) {
    if (pending || failure)
      return (
        <main id="main" className="site-container py-10">
          <Feedback pending={pending} error={failure} retry={() => setAttempt((n) => n + 1)} />
        </main>
      );
    if (user?.role === 'admin') return <Navigate replace to="/admin" />;
    return (
      <div className="tc-admin-login-shell">
        <RouteBoundary>
          <Suspense fallback={<RouteLoading />}>
            <Auth portal="admin" register={false} onAuth={setUser} />
          </Suspense>
        </RouteBoundary>
      </div>
    );
  }

  if (isWorkspace) {
    if (location.pathname.replace(/\/$/, '') === '/' + routeRole + '/login')
      return <Navigate replace to={'/login/' + routeRole} />;
    if (pending || failure)
      return (
        <main className="site-container py-10" id="main">
          <Feedback pending={pending} error={failure} retry={() => setAttempt((n) => n + 1)} />
          <Link className="mt-3 inline-flex text-brand underline" to="/">
            Về trang chủ
          </Link>
        </main>
      );
    if (!user)
      return (
        <Navigate replace to={routeRole === 'admin' ? '/admin/login' : '/login/' + routeRole} />
      );
    if (user.role !== routeRole) return <Navigate replace to={'/' + user.role} />;
    return (
      <>
        <RouteBoundary key={routeRole}>
          <Suspense fallback={<RouteLoading />}>
            <RouteScroll>
              <Portal
                user={user}
                logout={() => {
                  void logout().catch((e) => setFailure(errorText(e)));
                }}
              />
            </RouteScroll>
          </Suspense>
        </RouteBoundary>
        {routeRole !== 'admin' && <FloatingHelp user={user} />}
      </>
    );
  }
  return (
    <div
      className="flex min-h-screen flex-col tc-store-public-page"
      data-store-route={location.pathname}
    >
      <a className="sr-only focus:not-sr-only focus:mx-auto focus:px-3 focus:py-2" href="#main">
        Bỏ qua điều hướng
      </a>
      <Header user={user} logout={logout} />
      <RouteBoundary key={location.pathname}>
        <Suspense fallback={<RouteLoading />}>
          <RouteScroll>
            <Routes>
              <Route path="/" element={<Home user={user} />} />
              <Route path="/tutors" element={<Search user={user} />} />
              <Route path="/tutors/:id" element={<Detail user={user} />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="/library" element={<Library />} />
              <Route path="/courses" element={<CourseCatalog user={user} />} />
              <Route path="/courses/:id" element={<CourseCatalog user={user} />} />
              <Route path="/recommend" element={<Recommend user={user} />} />
              <Route path="/assistant" element={<Assistant user={user} />} />
              <Route path="/privacy" element={<Privacy user={user} />} />
              <Route path="/terms" element={<Privacy user={user} />} />
              <Route
                path="/login"
                element={
                  pending ? (
                    <RouteLoading />
                  ) : user ? (
                    <Navigate replace to={'/' + user.role} />
                  ) : (
                    <LoginChooser />
                  )
                }
              />
              {(['student', 'tutor'] as const).map((role) => (
                <Route
                  key={role}
                  path={'/login/' + role}
                  element={
                    user ? (
                      <Navigate replace to={'/' + user.role} />
                    ) : (
                      <Auth key={role} portal={role} register={false} onAuth={setUser} />
                    )
                  }
                />
              ))}
              <Route
                path="/register"
                element={
                  user ? (
                    <Navigate replace to={'/' + user.role} />
                  ) : (
                    <Auth key="register" register onAuth={setUser} />
                  )
                }
              />
              <Route path="/tutors.php" element={<LegacySearch />} />
              <Route path="/tutor-detail.php" element={<LegacyTutor />} />
              <Route path="/recommend.php" element={<Navigate replace to="/recommend" />} />
              <Route path="/login.php" element={<Navigate replace to="/login" />} />
              <Route path="/register.php" element={<Navigate replace to="/register" />} />
              <Route path="/index.php" element={<Navigate replace to="/" />} />
              <Route
                path="*"
                element={
                  <main id="main" className="site-container py-16">
                    <div className="tc-state">
                      <h1 className="tc-heading text-2xl">Không tìm thấy trang</h1>
                      <Link to="/" className="tc-btn tc-btn-brand mt-3">
                        Về trang chủ
                      </Link>
                    </div>
                  </main>
                }
              />
            </Routes>
          </RouteScroll>
        </Suspense>
      </RouteBoundary>
      <Footer />
      <FloatingHelp user={user} />
    </div>
  );
}
