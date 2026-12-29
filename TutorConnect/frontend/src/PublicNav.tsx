import ThemeToggle from './ThemeToggle';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api, errorText, type Catalog, type Taxon, type User } from './api';
import { Brand, useLoad } from './components';
import { recommendationFromSearch } from './market';
import { UiIcon, type IconName } from './UiIcon';
import './ui-navigation.css';
import { SubjectIcon, buildSubjectMarks } from './SubjectIcon';

type Field = 'subjectId' | 'gradeId' | 'city';
type Panel = Field | 'search' | 'menu';
const fields = ['subjectId', 'gradeId', 'city'] as const;
const labels: Record<Field, string> = {
  subjectId: 'Môn học',
  gradeId: 'Cấp lớp',
  city: 'Địa điểm',
};
const icons: Record<Panel, IconName> = {
  subjectId: 'book',
  gradeId: 'brand',
  city: 'map',
  search: 'search',
  menu: 'bars',
};
const heading: Record<Panel, string> = {
  subjectId: 'Khám phá theo môn',
  gradeId: 'Chọn cấp lớp',
  city: 'Tìm theo địa điểm',
  search: 'Tìm đúng gia sư',
  menu: 'Khám phá LearnBridge',
};
const mobileLinks = [
  ['/tutors', 'Tất cả gia sư'],
  ['/recommend', 'Gợi ý phù hợp'],
  ['/compare', 'So sánh gia sư'],
  ['/library', 'Học liệu miễn phí'],
  ['/courses', 'Khóa học'],
  ['/assistant', 'Trợ lý tìm gia sư'],
  ['/#how-it-works', 'Cách hoạt động'],
  ['/#faq', 'Câu hỏi thường gặp'],
];
const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
function groups(options: Taxon[]) {
  const entries = new Map<string, Taxon[]>();
  for (const x of options) {
    const k = x.group || 'Khác';
    entries.set(k, [...(entries.get(k) || []), x]);
  }
  return [...entries];
}

export default function Header({
  user,
  logout,
}: {
  user: User | null;
  logout: () => Promise<void>;
}) {
  const location = useLocation(),
    navigate = useNavigate(),
    id = useId();
  const [active, setActive] = useState<Panel | null>(null),
    [armed, setArmed] = useState(false);
  const [selection, setSelection] = useState({ subjectId: '', gradeId: '', city: '' }),
    [optionFilter, setOptionFilter] = useState(''),
    [failure, setFailure] = useState('');
  const header = useRef<HTMLElement>(null),
    panel = useRef<HTMLDivElement>(null),
    lastTrigger = useRef<HTMLButtonElement | null>(null);
  const hoverIn = useRef<number | undefined>(undefined),
    hoverOut = useRef<number | undefined>(undefined),
    persistent = useRef(false),
    moveFocus = useRef(false);
  const base = new URLSearchParams(location.pathname === '/tutors' ? location.search : '');
  const meta = useLoad(
    (signal) => (armed ? api<Catalog>('/meta', { signal }) : Promise.resolve(null)),
    armed ? 'nav-catalog' : 'idle',
  );
  const data = meta.value;
  const subjectMarks = buildSubjectMarks(data?.subjects || []);
  function cancelTimers() {
    clearTimeout(hoverIn.current);
    clearTimeout(hoverOut.current);
  }
  useEffect(() => {
    cancelTimers();
    persistent.current = false;
    moveFocus.current = false;
    setActive(null);
    setFailure('');
    const q = new URLSearchParams(location.pathname === '/tutors' ? location.search : '');
    setSelection({
      subjectId: q.get('subjectId') || '',
      gradeId: q.get('gradeId') || '',
      city: q.get('city') || '',
    });
    return cancelTimers;
  }, [location.pathname, location.search, location.hash, location.key]);
  useEffect(() => {
    if (active && moveFocus.current) {
      moveFocus.current = false;
      panel.current?.focus({ preventScroll: true });
    }
  }, [active]);
  useEffect(() => {
    if (!active) return;
    const escape = (e: globalThis.KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        (!header.current?.contains(document.activeElement) && persistent.current)
      )
        return;
      e.preventDefault();
      persistent.current = false;
      setActive(null);
      cancelTimers();
      lastTrigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [active]);
  function change(key: Panel) {
    setActive(key);
    setOptionFilter('');
    if (key !== 'menu') setArmed(true);
  }
  function close(restore = false) {
    cancelTimers();
    persistent.current = false;
    setActive(null);
    if (restore) lastTrigger.current?.focus({ preventScroll: true });
  }
  function click(key: Panel, el: HTMLButtonElement, keyboard = false, force = false) {
    cancelTimers();
    if (active === key && persistent.current && !force) {
      close();
      return;
    }
    lastTrigger.current = el;
    persistent.current = true;
    if (keyboard && active === key) panel.current?.focus({ preventScroll: true });
    else moveFocus.current = keyboard;
    change(key);
  }
  function listen(e: KeyboardEvent<HTMLButtonElement>, key: Panel) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      click(key, e.currentTarget, true, true);
    }
  }
  function onLeave() {
    cancelTimers();
    if (persistent.current || panel.current?.contains(document.activeElement)) return;
    hoverOut.current = window.setTimeout(() => close(), 160);
  }
  function onBlur(e: FocusEvent<HTMLElement>) {
    if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) close();
  }
  function destination(override?: Partial<typeof selection>, q?: string) {
    const params = new URLSearchParams(base);
    params.delete('page');
    const values = { ...selection, ...override };
    for (const key of fields) {
      if (values[key]) params.set(key, values[key]);
      else params.delete(key);
    }
    if (q !== undefined) {
      const term = q.trim();
      if (term) params.set('q', term);
      else params.delete('q');
    }
    return params;
  }
  function url(over: Partial<typeof selection>) {
    const query = destination(over).toString();
    return '/tutors' + (query ? '?' + query : '');
  }
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const term = new FormData(e.currentTarget).get('q');
    const query = destination(undefined, typeof term === 'string' ? term : undefined).toString();
    close(true);
    navigate('/tutors' + (query ? '?' + query : '') + '#ket-qua');
  }
  const opts =
    active === 'subjectId'
      ? (data?.subjects || []).map((x) => ({ value: String(x.id), label: x.name }))
      : active === 'gradeId'
        ? (data?.grades || []).map((x) => ({ value: String(x.id), label: x.name }))
        : active === 'city'
          ? (data?.cities || []).map((x) => ({ value: x, label: x }))
          : [];
  const visible = opts.filter((x) => fold(x.label).includes(fold(optionFilter.trim())));
  const signout = () => void logout().catch((e) => setFailure(errorText(e)));
  return (
    <header
      ref={header}
      className="rd-header tc39-global-header"
      data-open={!!active}
      onBlur={onBlur}
      onPointerLeave={onLeave}
    >
      <div className="site-container tc39-nav-row">
        <Brand />
        <nav className="tc39-nav-primary" aria-label="Điều hướng chính">
          {fields.map((key) => (
            <button
              key={key}
              type="button"
              aria-expanded={active === key}
              aria-controls={id}
              onKeyDown={(e) => listen(e, key)}
              onClick={(e) => click(key, e.currentTarget, e.detail === 0)}
              onPointerEnter={(e) => {
                if (
                  e.pointerType !== 'mouse' ||
                  persistent.current ||
                  panel.current?.contains(document.activeElement)
                )
                  return;
                cancelTimers();
                const el = e.currentTarget;
                hoverIn.current = window.setTimeout(() => {
                  lastTrigger.current = el;
                  if (active !== key) change(key);
                }, 150);
              }}
            >
              {labels[key]} <UiIcon name="chevron" size={13} />
            </button>
          ))}
          <NavLink to="/recommend">Gợi ý</NavLink>
          <NavLink to="/compare">So sánh</NavLink>
          <NavLink to="/library">Học liệu</NavLink>
          <NavLink to="/courses">Khóa học</NavLink>
        </nav>
        <div className="tc39-nav-actions">
          <ThemeToggle />
          <button
            className="tc39-nav-search"
            type="button"
            aria-controls={id}
            aria-expanded={active === 'search'}
            onKeyDown={(e) => listen(e, 'search')}
            onClick={(e) => click('search', e.currentTarget, e.detail === 0)}
            aria-label="Tìm gia sư nhanh"
          >
            <UiIcon name="search" size={19} />
            <span>Tìm gia sư</span>
          </button>
          <div className="tc39-nav-account">
            {user ? (
              <>
                <Link to={'/' + user.role} aria-label="Vào khu vực của tôi" title={user.name}>
                  <UiIcon name="user" size={17} />
                  <span>Khu vực của tôi</span>
                </Link>
                <button type="button" onClick={signout}>
                  Đăng xuất
                </button>
              </>
            ) : (
              <>
                <Link to="/login">Đăng nhập</Link>
                <Link to="/register" className="tc39-nav-register">
                  Đăng ký
                </Link>
              </>
            )}
          </div>
          <button
            className="tc39-nav-menu"
            type="button"
            aria-controls={id}
            aria-expanded={active === 'menu'}
            onKeyDown={(e) => listen(e, 'menu')}
            onClick={(e) => click('menu', e.currentTarget, e.detail === 0)}
            aria-label="Menu chính"
          >
            <UiIcon name={active === 'menu' ? 'close' : 'bars'} size={22} />
          </button>
        </div>
      </div>
      <div
        className="tc39-dimmer"
        aria-hidden="true"
        hidden={!active}
        onPointerEnter={onLeave}
        onPointerDown={(e) => {
          e.preventDefault();
          close(true);
        }}
      />
      <div
        className="tc39-nav-pop"
        id={id}
        ref={panel}
        tabIndex={-1}
        hidden={!active}
        onPointerEnter={cancelTimers}
        aria-label={active ? heading[active] : undefined}
      >
        {active && (
          <div className="site-container tc39-nav-content">
            <button
              type="button"
              className="tc39-nav-close"
              onClick={() => close(true)}
              aria-label="Đóng danh mục"
            >
              <UiIcon name="close" size={20} />
            </button>
            {active === 'menu' ? (
              <div className="tc39-menu-mobile">
                <h2>{heading.menu}</h2>
                <div className="tc39-nav-cats">
                  {fields.map((key) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => {
                        cancelTimers();
                        persistent.current = true;
                        moveFocus.current = true;
                        change(key);
                      }}
                    >
                      <UiIcon name={icons[key]} />
                      {labels[key]}
                      <UiIcon name="arrow" size={15} />
                    </button>
                  ))}
                </div>
                <nav aria-label="Điều hướng trên điện thoại">
                  {mobileLinks.map(([to, label]) => (
                    <Link to={to} key={to} onClick={() => close()}>
                      {label}
                      <UiIcon name="arrow" size={15} />
                    </Link>
                  ))}
                </nav>
                <div className="tc39-nav-foot">
                  {user ? (
                    <>
                      <Link
                        to={'/' + user.role}
                        className="tc-btn tc-btn-brand"
                        onClick={() => close()}
                      >
                        Khu vực của tôi
                      </Link>
                      <button type="button" className="tc-btn tc-btn-outline" onClick={signout}>
                        Đăng xuất
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="tc-btn tc-btn-outline" onClick={() => close()}>
                        Đăng nhập
                      </Link>
                      <Link to="/register" className="tc-btn tc-btn-brand" onClick={() => close()}>
                        Đăng ký
                      </Link>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="tc39-nav-grid">
                <section className="tc39-nav-feature" key={active}>
                  <p className="tc39-nav-kicker">
                    {active === 'search' ? 'BỘ LỌC NHANH' : labels[active]}
                  </p>
                  <h2>{heading[active]}</h2>
                  {active === 'search' ? (
                    <>
                      <p>Chọn đồng thời môn, lớp và địa điểm để thu hẹp danh sách.</p>
                      <Link className="tc39-nav-standalone" to="/tutors" onClick={() => close()}>
                        Xem tất cả gia sư <UiIcon name="arrow" size={16} />
                      </Link>
                    </>
                  ) : (
                    <>
                      <label className="tc39-option-filter">
                        <UiIcon name="search" size={16} />
                        <input
                          value={optionFilter}
                          onChange={(e) => setOptionFilter(e.target.value)}
                          aria-label={'Lọc danh sách ' + labels[active].toLowerCase()}
                          placeholder={'Lọc ' + labels[active].toLowerCase() + '…'}
                          type="search"
                        />
                      </label>
                      {meta.pending && !data ? (
                        <p role="status">Đang tải danh mục…</p>
                      ) : visible.length ? (
                        <ul className="tc39-feature-list" aria-label={labels[active]}>
                          {visible.map((x) => (
                            <li key={x.value}>
                              <Link
                                className={selection[active] === x.value ? 'is-chosen' : undefined}
                                aria-current={selection[active] === x.value ? 'true' : undefined}
                                to={url({ [active]: x.value }) + '#ket-qua'}
                                onClick={() => close()}
                              >
                                <span className="tc-subject-nav-label">
                                  {active === 'subjectId' && (
                                    <SubjectIcon small mark={subjectMarks.get(Number(x.value))} />
                                  )}
                                  <span>{x.label}</span>
                                </span>
                                <UiIcon name="arrow" size={16} />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        !meta.failure && <p>Không có mục nào khớp.</p>
                      )}
                    </>
                  )}
                </section>
                <form className="tc39-nav-form" onSubmit={apply} aria-label="Bộ lọc nhanh gia sư">
                  <h3>Kết hợp tiêu chí</h3>
                  <label>
                    <span>Từ khóa</span>
                    <input
                      name="q"
                      defaultValue={base.get('q') || ''}
                      placeholder="Tên gia sư hoặc nhu cầu"
                      maxLength={100}
                    />
                  </label>
                  <label>
                    <span>Môn học</span>
                    <select
                      value={selection.subjectId}
                      onChange={(e) => setSelection({ ...selection, subjectId: e.target.value })}
                    >
                      <option value="">Mọi môn</option>
                      {!data?.subjects.some((x) => String(x.id) === selection.subjectId) &&
                        selection.subjectId && (
                          <option value={selection.subjectId}>Môn đã chọn</option>
                        )}
                      {data?.subjects.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Cấp lớp</span>
                    <select
                      value={selection.gradeId}
                      onChange={(e) => setSelection({ ...selection, gradeId: e.target.value })}
                    >
                      <option value="">Mọi cấp lớp</option>
                      {!data?.grades.some((x) => String(x.id) === selection.gradeId) &&
                        selection.gradeId && <option value={selection.gradeId}>Lớp đã chọn</option>}
                      {groups(data?.grades || []).map(([g, xs]) => (
                        <optgroup key={g} label={g}>
                          {xs.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Địa điểm</span>
                    <select
                      value={selection.city}
                      onChange={(e) => setSelection({ ...selection, city: e.target.value })}
                    >
                      <option value="">Mọi địa điểm</option>
                      {!data?.cities?.includes(selection.city) && selection.city && (
                        <option value={selection.city}>{selection.city}</option>
                      )}
                      {data?.cities?.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  {meta.failure && (
                    <p className="tc39-catalog-error" role="alert">
                      Không tải được danh mục.{' '}
                      <button type="button" onClick={meta.retry}>
                        Thử lại
                      </button>
                    </p>
                  )}
                  <button className="tc-btn tc-btn-brand" type="submit">
                    Tìm gia sư
                  </button>
                </form>
                <aside className="tc39-nav-quick">
                  <h3>Lối tắt</h3>
                  <Link to={recommendationFromSearch(destination())} onClick={() => close()}>
                    <UiIcon name="spark" /> Gợi ý theo tiêu chí
                  </Link>
                  <Link to="/compare" onClick={() => close()}>
                    <UiIcon name="scale" /> So sánh gia sư
                  </Link>
                  <Link to="/assistant" onClick={() => close()}>
                    <UiIcon name="help" /> Hỏi trợ lý
                  </Link>
                  <Link to="/library" onClick={() => close()}>
                    <UiIcon name="book" /> Học liệu miễn phí
                  </Link>
                  <div className="tc39-nav-note">
                    <UiIcon name="shield" size={20} />
                    <p>Kiểm tra môn dạy, học phí và lịch trống ngay trong hồ sơ gia sư.</p>
                  </div>
                </aside>
              </div>
            )}
          </div>
        )}
      </div>
      {failure && (
        <p className="site-container tc-danger" role="alert">
          {failure}
        </p>
      )}
    </header>
  );
}
