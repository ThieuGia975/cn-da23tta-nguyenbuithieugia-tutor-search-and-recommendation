import { startTransition, type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText, HttpError, json, type User } from './api';
import { SocialLogin } from './SocialLogin';
import { RecoveryForm } from './AccountSettings';
import { trustDate } from './Trust';
import './ui-auth.css';
import './ui-design-discovery.css';

const safeReturn = (x: unknown) =>
  typeof x === 'string' &&
  (/^\/tutors\/\d+(?:\?[^#]*)?(?:#(?:dat-lich|goi-hoc))?$/.test(x) ||
    /^\/courses\/[1-9]\d*$/.test(x))
    ? x
    : null;
type Discipline = {
  reportId: number;
  reason: string;
  until: string | null;
  appealStatus: 'pending' | 'accepted' | 'rejected' | null;
  appealResolution: string | null;
};
function asDiscipline(e: unknown): Discipline | null {
  if (
    !(e instanceof HttpError) ||
    e.status !== 423 ||
    !e.data ||
    typeof e.data !== 'object' ||
    !('discipline' in e.data)
  )
    return null;
  const d = e.data.discipline as Partial<Discipline> | null;
  return d && Number.isInteger(d.reportId) && Number(d.reportId) > 0 && typeof d.reason === 'string'
    ? {
        reportId: Number(d.reportId),
        reason: d.reason,
        until: typeof d.until === 'string' ? d.until : null,
        appealStatus:
          d.appealStatus === 'pending' ||
          d.appealStatus === 'accepted' ||
          d.appealStatus === 'rejected'
            ? d.appealStatus
            : null,
        appealResolution: typeof d.appealResolution === 'string' ? d.appealResolution : null,
      }
    : null;
}
const appealStates = {
  pending: 'Đang chờ xem xét',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
};
const icons = {
  book: (
    <>
      <path d="M12 7a6 6 0 0 0-5-2H3v14h4a6 6 0 0 1 5 2 6 6 0 0 1 5-2h4V5h-4a6 6 0 0 0-5 2Z" />
      <path d="M12 7v14" />
    </>
  ),
  screen: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8m-4-4v4M8 11l3 2 5-4" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  off: (
    <>
      <path d="m3 3 18 18M10 6.2A10 10 0 0 1 12 6c6.4 0 10 6 10 6a16 16 0 0 1-3.3 3.5M6 7.5A17 17 0 0 0 2 12s3.6 6 10 6a10 10 0 0 0 3-.45" />
    </>
  ),
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  tick: <path d="m5 12 4 4 9-9" />,
  sparkle: (
    <>
      <path d="M12 2.5 14.2 9.8 21.5 12 14.2 14.2 12 21.5 9.8 14.2 2.5 12 9.8 9.8 12 2.5ZM19 2v5m-2.5-2.5h5" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
    </>
  ),
};
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}
function AuthArt({ register, admin = false }: { register: boolean; admin?: boolean }) {
  return (
    <aside
      className={'tc-auth-art ' + (register ? 'is-signup' : 'is-login')}
      aria-label="Giới thiệu về LearnBridge"
    >
      <div className="tc-auth-art-copy">
        <span className="tc-auth-eyebrow">
          {admin
            ? 'LearnBridge · Quản trị'
            : register
              ? 'Bắt đầu cùng LearnBridge'
              : 'Góc học riêng của bạn'}
        </span>
        <h2>
          {admin
            ? 'Một môi trường học tập đáng tin cậy.'
            : register
              ? 'Tìm đúng người. Học theo cách của bạn.'
              : 'Mỗi buổi học, một bước tiến.'}
        </h2>
        <p>
          {admin
            ? 'Khu vực riêng dành cho quản trị viên được cấp quyền.'
            : register
              ? 'Chọn vai trò phù hợp để khám phá gia sư hoặc bắt đầu hành trình giảng dạy.'
              : 'Trở lại với gia sư, cuộc trò chuyện và những buổi học bạn đã lên lịch.'}
        </p>
      </div>
      <figure className="tc-auth-illustration tc38-auth-picture" aria-hidden="true">
        <img
          src={admin ? '/photos/workspace.jpg' : '/photos/study.jpg'}
          alt=""
          width={480}
          height={290}
          onError={(e) => {
            if (!e.currentTarget.src.endsWith('/photos/classroom.jpg'))
              e.currentTarget.src = '/photos/classroom.jpg';
          }}
        />
      </figure>
    </aside>
  );
}
const portalNames = {
  student: 'Học sinh / Phụ huynh',
  tutor: 'Gia sư',
  admin: 'Quản trị viên',
} as const;
type PortalRole = keyof typeof portalNames;
const portalText = {
  student: 'Tìm gia sư, học và quản lý lịch.',
  tutor: 'Quản lý hồ sơ, khóa học và lịch dạy.',
  admin: 'Vận hành và kiểm duyệt hệ thống.',
};
export function LoginChooser() {
  const location = useLocation();
  return (
    <main className="tc-auth-page tc-design-auth" id="main">
      <div className="tc-auth-layout is-login">
        <AuthArt register={false} />
        <section className="tc-auth-surface" aria-labelledby="tc-auth-title">
          <div className="tc-auth-heading">
            <p className="tc-auth-eyebrow">LearnBridge</p>
            <h1 id="tc-auth-title">Chọn cổng đăng nhập</h1>
            <p>Chọn đúng vai trò của tài khoản bạn đang dùng.</p>
          </div>
          <nav className="tc-auth-portal-list" aria-label="Cổng đăng nhập">
            {(['student', 'tutor'] as PortalRole[]).map((role) => (
              <Link
                key={role}
                className="tc-btn tc-btn-outline"
                to={'/login/' + role}
                state={role === 'student' ? location.state : undefined}
              >
                <Icon name={role === 'tutor' ? 'screen' : 'book'} />
                <span>
                  {portalNames[role]}
                  <small>{portalText[role]}</small>
                </span>
              </Link>
            ))}
          </nav>
          <p className="tc-auth-switch">
            Chưa có tài khoản?{' '}
            <Link to="/register" state={location.state}>
              Đăng ký ngay
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
export default function Auth({
  register,
  onAuth,
  portal = 'student',
}: {
  register: boolean;
  onAuth: (u: User) => void;
  portal?: PortalRole;
}) {
  const navigate = useNavigate(),
    location = useLocation(),
    [params] = useSearchParams();
  const loginForm = useRef<HTMLFormElement>(null);
  const [signupRole, setSignupRole] = useState<'student' | 'tutor'>(
    params.get('role') === 'tutor' ? 'tutor' : 'student',
  );
  useEffect(() => setSignupRole(params.get('role') === 'tutor' ? 'tutor' : 'student'), [params]);
  const [discipline, setDiscipline] = useState<Discipline | null>(null),
    [appealOpen, setAppealOpen] = useState(false),
    [appealText, setAppealText] = useState(''),
    [appealBusy, setAppealBusy] = useState(false),
    [appealError, setAppealError] = useState('');
  const [mfaPrompt, setMfaPrompt] = useState(false),
    [recover, setRecover] = useState(false),
    [mailEnabled, setMailEnabled] = useState(false);
  useEffect(() => {
    if (!register) {
      api<{ pending: boolean; role: string }>('/auth/mfa/pending')
        .then((d) => {
          if (d.pending && d.role === portal) setMfaPrompt(true);
        })
        .catch(() => {});
      if (portal !== 'admin')
        api<{ enabled: boolean }>('/auth/password/status')
          .then((d) => setMailEnabled(d.enabled))
          .catch(() => {});
    }
  }, [portal, register]);
  const [pending, setPending] = useState(false),
    [failure, setFailure] = useState(''),
    [reveal, setReveal] = useState(false),
    errorBox = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (failure) errorBox.current?.focus();
  }, [failure]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || appealBusy) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    setFailure('');
    setDiscipline(null);
    setAppealOpen(false);
    setAppealError('');
    try {
      const result = await api<User | { mfaRequired: true }>(
        register ? '/register' : '/login/' + portal,
        json('POST', Object.fromEntries(f)),
      );
      if ('mfaRequired' in result) {
        setMfaPrompt(true);
        loginForm.current?.reset();
      } else complete(result);
    } catch (e) {
      const d = !register ? asDiscipline(e) : null;
      if (d) {
        setDiscipline(d);
        setAppealText('');
        setReveal(false);
      }
      setFailure(errorText(e));
    } finally {
      setPending(false);
    }
  }
  function complete(user: User) {
    const back = user.role === 'student' ? safeReturn(location.state?.returnTo) : null;
    startTransition(() => {
      navigate(back || '/' + user.role, {
        replace: true,
        state: back ? { market: location.state?.market } : undefined,
      });
      onAuth(user);
    });
  }
  async function verifyMfa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFailure('');
    try {
      complete(
        await api<User>(
          '/auth/mfa/verify',
          json('POST', Object.fromEntries(new FormData(e.currentTarget))),
        ),
      );
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setPending(false);
    }
  }
  async function cancelMfa() {
    await api('/auth/mfa/cancel', json('POST', {}));
    setFailure('');
    setMfaPrompt(false);
  }
  async function appeal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (
      !discipline ||
      discipline.appealStatus ||
      !loginForm.current ||
      appealBusy ||
      appealText.trim().length < 10
    )
      return;
    const f = new FormData(loginForm.current);
    setAppealBusy(true);
    setAppealError('');
    try {
      await api(
        '/trust/appeals',
        json('POST', {
          email: f.get('email'),
          password: f.get('password'),
          reportId: discipline.reportId,
          text: appealText.trim(),
        }),
      );
      setDiscipline({ ...discipline, appealStatus: 'pending' });
      setAppealOpen(false);
      setAppealText('');
      const password = loginForm.current?.querySelector<HTMLInputElement>('input[name=password]');
      if (password) password.value = '';
    } catch (e) {
      setAppealError(errorText(e));
    } finally {
      setAppealBusy(false);
    }
  }
  return (
    <main className="tc-auth-page tc-design-auth" id="main">
      <div className={'tc-auth-layout ' + (register ? 'is-signup' : 'is-login')}>
        <AuthArt register={register} admin={portal === 'admin'} />
        <section className="tc-auth-surface" aria-labelledby="tc-auth-title">
          <div className="tc-auth-heading">
            <p className="tc-auth-eyebrow">
              {portal === 'admin'
                ? 'LearnBridge · Cổng quản trị'
                : register
                  ? 'TÀI KHOẢN MỚI'
                  : 'CHÀO MỪNG TRỞ LẠI'}
            </p>
            <h1 id="tc-auth-title">{register ? 'Tạo tài khoản' : portalNames[portal]}</h1>
            <p>
              {register
                ? 'Chọn vai trò và điền thông tin để bắt đầu.'
                : portal === 'admin'
                  ? 'Đăng nhập bằng tài khoản quản trị đã được cấp.'
                  : 'Nhập email và mật khẩu của bạn để tiếp tục.'}
            </p>
          </div>
          {mfaPrompt ? (
            <form className="tc-auth-form" onSubmit={verifyMfa}>
              <fieldset disabled={pending} className="tc-auth-fields">
                <h2 className="font-bold">Xác thực hai bước</h2>
                <p>
                  Mở ứng dụng Authenticator và nhập mã OTP 6 số, hoặc dùng mã khôi phục một lần.
                </p>
                <label className="tc-auth-label">
                  Mã xác thực
                  <input
                    required
                    autoComplete="one-time-code"
                    name="code"
                    className="tc-auth-input"
                    maxLength={32}
                  />
                </label>
                {failure && (
                  <p role="alert" className="tc-auth-error">
                    {failure}
                  </p>
                )}
                <button className="tc-auth-submit">Xác minh và đăng nhập</button>
                <button
                  type="button"
                  className="tc-btn tc-btn-outline"
                  onClick={() => void cancelMfa()}
                >
                  Quay lại
                </button>
              </fieldset>
            </form>
          ) : recover && portal !== 'admin' ? (
            <RecoveryForm role={portal} close={() => setRecover(false)} />
          ) : (
            <>
              <form
                ref={loginForm}
                className="tc-auth-form"
                onSubmit={submit}
                onInput={() => {
                  if (discipline) {
                    setDiscipline(null);
                    setAppealOpen(false);
                    setAppealText('');
                    setFailure('');
                  }
                }}
                aria-busy={pending || appealBusy}
              >
                <fieldset disabled={pending || appealBusy} className="tc-auth-fields">
                  {register && (
                    <label className="tc-auth-label">
                      Họ và tên
                      <input
                        name="name"
                        autoComplete="name"
                        className="tc-auth-input"
                        placeholder="Nguyễn Văn A"
                        minLength={2}
                        maxLength={100}
                        required
                      />
                    </label>
                  )}
                  <label className="tc-auth-label">
                    Email
                    <input
                      type="email"
                      name="email"
                      readOnly={pending || appealBusy}
                      autoComplete="email"
                      maxLength={150}
                      className="tc-auth-input"
                      placeholder="vidu@email.com"
                      required
                    />
                  </label>
                  <div className="tc-auth-password-field">
                    <label className="tc-auth-label" htmlFor="tc-auth-password">
                      Mật khẩu
                    </label>
                    <div className="tc-auth-password">
                      <input
                        id="tc-auth-password"
                        type={reveal ? 'text' : 'password'}
                        name="password"
                        readOnly={pending || appealBusy}
                        autoComplete={register ? 'new-password' : 'current-password'}
                        minLength={register ? 8 : undefined}
                        maxLength={72}
                        className="tc-auth-input"
                        aria-describedby={register ? 'tc-auth-password-tip' : undefined}
                        required
                      />
                      <button
                        className="tc-auth-eye"
                        type="button"
                        aria-label={reveal ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        onClick={() => setReveal(!reveal)}
                      >
                        <Icon name={reveal ? 'off' : 'eye'} />
                      </button>
                    </div>
                    {register && <small id="tc-auth-password-tip">Tối thiểu 8 ký tự.</small>}
                  </div>
                  {register && (
                    <fieldset className="tc-auth-role">
                      <legend>Vai trò</legend>
                      {(
                        [
                          ['student', 'Học sinh / Phụ huynh', 'Tìm và đặt lịch với gia sư', 'book'],
                          ['tutor', 'Gia sư', 'Quản lý hồ sơ và lịch dạy', 'screen'],
                        ] as const
                      ).map(([role, label, description, icon]) => (
                        <label key={role}>
                          <input
                            type="radio"
                            name="role"
                            value={role}
                            checked={role === signupRole}
                            onChange={() => setSignupRole(role)}
                            required
                          />
                          <span>
                            <Icon name={icon} />
                            <span>
                              <strong>{label}</strong>
                              <small>{description}</small>
                            </span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                </fieldset>
                {failure && (
                  <p ref={errorBox} className="tc-auth-error" role="alert" tabIndex={-1}>
                    {failure}
                  </p>
                )}
                <button type="submit" className="tc-auth-submit" disabled={pending || appealBusy}>
                  {pending ? (
                    <>
                      <span className="tc-auth-spinner" aria-hidden="true" />
                      Đang xử lý…
                    </>
                  ) : register ? (
                    'Tạo tài khoản'
                  ) : (
                    'Đăng nhập'
                  )}
                </button>
              </form>
              {!register && portal !== 'admin' && mailEnabled && (
                <button
                  className="tc-btn tc-btn-outline"
                  type="button"
                  onClick={() => setRecover(true)}
                >
                  Quên mật khẩu?
                </button>
              )}
              {discipline && (
                <section className="tc-auth-discipline" aria-labelledby="tc-discipline-heading">
                  <h2 id="tc-discipline-heading">Tài khoản đang bị giới hạn</h2>
                  <p>
                    <strong>Lý do:</strong> {discipline.reason}
                  </p>
                  <p>
                    <strong>Thời hạn:</strong>{' '}
                    {discipline.until ? trustDate(discipline.until) : 'Không xác định thời hạn'}
                  </p>
                  <p className="tc-auth-case">Mã vụ việc #{discipline.reportId}</p>
                  {discipline.appealStatus ? (
                    <div aria-live="polite">
                      <p>
                        <strong>Khiếu nại:</strong> {appealStates[discipline.appealStatus]}
                      </p>
                      {discipline.appealResolution && (
                        <p>
                          <strong>Phản hồi:</strong> {discipline.appealResolution}
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                      <p>
                        Bạn có thể gửi một khiếu nại trong 30 ngày kể từ quyết định, nếu biện pháp
                        còn hiệu lực.
                      </p>
                      {!appealOpen ? (
                        <button
                          type="button"
                          className="tc-btn tc-btn-outline"
                          onClick={() => setAppealOpen(true)}
                        >
                          Viết khiếu nại
                        </button>
                      ) : (
                        <form onSubmit={appeal} aria-busy={appealBusy}>
                          <label className="tc-auth-label">
                            Nội dung khiếu nại
                            <textarea
                              className="tc-auth-input"
                              rows={4}
                              autoFocus
                              required
                              minLength={10}
                              maxLength={1000}
                              value={appealText}
                              disabled={appealBusy}
                              onChange={(e) => setAppealText(e.target.value)}
                            />
                          </label>
                          {appealError && (
                            <p className="tc-auth-error" role="alert">
                              {appealError}
                            </p>
                          )}
                          <div>
                            <button
                              type="submit"
                              className="tc-btn tc-btn-brand"
                              disabled={appealBusy || appealText.trim().length < 10}
                            >
                              {appealBusy ? 'Đang gửi…' : 'Gửi khiếu nại'}
                            </button>
                            <button
                              type="button"
                              className="tc-btn tc-btn-outline"
                              disabled={appealBusy}
                              onClick={() => {
                                setAppealOpen(false);
                                setAppealError('');
                              }}
                            >
                              Quay lại
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  )}
                </section>
              )}
              {portal !== 'admin' && (
                <SocialLogin
                  key={register ? signupRole : portal}
                  role={register ? signupRole : portal}
                  register={register}
                  returnTo={safeReturn(location.state?.returnTo)}
                />
              )}
              {!register && portal !== 'admin' && (
                <nav className="tc-auth-choice-links" aria-label="Đổi cổng đăng nhập">
                  <Link to="/login" state={location.state}>
                    Chọn cổng đăng nhập khác
                  </Link>
                </nav>
              )}
              {portal !== 'admin' && (
                <p className="tc-auth-switch">
                  {register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
                  <Link
                    state={location.state}
                    to={register ? '/login/' + signupRole : '/register?role=' + portal}
                  >
                    {register ? 'Đăng nhập' : 'Đăng ký ngay'}
                  </Link>
                </p>
              )}
            </>
          )}
          {portal === 'admin' && (
            <p className="tc-auth-switch">
              Phiên quản trị tách riêng khỏi phiên học viên / gia sư.
            </p>
          )}
          <p className="tc-auth-legal">
            {register ? 'Trước khi đăng ký, vui lòng đọc ' : 'Đọc thêm: '}
            <Link to="/terms">Điều khoản sử dụng</Link> và{' '}
            <Link to="/privacy">Chính sách quyền riêng tư</Link>.
          </p>
        </section>
      </div>
    </main>
  );
}
