import { useState, type FormEvent, type ReactNode } from 'react';
import { api, errorText, json, type User } from './api';
import {
  button,
  outline,
  field,
  Label,
  Load,
  Notice,
  Pane,
  PageHead,
  useRemote,
  useAction,
  imageToDataUrl,
} from './kit';

type State = {
  name: string;
  email: string;
  phone: string;
  role: User['role'];
  mfaEnabled: boolean;
  mfaRequired: boolean;
  passwordChanged: boolean;
  emailVerified: boolean;
  mailEnabled: boolean;
  recoveryLeft: number;
  events: { event: string; created_at: string }[];
  avatar?: string | null;
};
const names: Record<string, string> = {
  password_login: 'Đăng nhập bằng mật khẩu',
  recovery_regenerated: 'Tạo lại mã khôi phục',
  mfa_login: 'Đăng nhập bằng xác thực hai bước',
  mfa_enabled: 'Bật xác thực hai bước',
  mfa_disabled: 'Tắt xác thực hai bước',
  password_changed: 'Đổi mật khẩu',
  password_reset: 'Khôi phục mật khẩu',
  sessions_revoked: 'Thu hồi phiên đăng nhập',
  email_verified: 'Xác minh email',
};
function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
function Proof({ mfa }: { mfa: boolean }) {
  return (
    <>
      <Label title="Mật khẩu hiện tại">
        <input
          type="password"
          name="password"
          className={field}
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </Label>
      {mfa && (
        <Label title="Mã OTP hoặc mã khôi phục">
          <input
            name="code"
            className={field}
            autoComplete="one-time-code"
            required
            maxLength={32}
          />
        </Label>
      )}
    </>
  );
}
function FormCard({
  children,
  submit,
  busy,
}: {
  children: ReactNode;
  submit: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
}) {
  return (
    <form className="grid max-w-xl gap-4" onSubmit={submit}>
      <fieldset disabled={busy} className="grid gap-4">
        {children}
      </fieldset>
    </form>
  );
}
function ActionNotice({ action }: { action: ReturnType<typeof useAction> }) {
  return action.result ? <Notice {...action.result} /> : null;
}
export default function AccountSettings({ user }: { user: User }) {
  const remote = useRemote<State>('/account/security');
  if (!remote.data) return <Load error={remote.error} reload={remote.reload} />;
  return <AccountForm user={user} state={remote.data} reload={remote.reload} />;
}
function AccountForm({ user, state, reload }: { user: User; state: State; reload: () => void }) {
  const profile = useAction(reload),
    password = useAction(reload),
    mfa = useAction(reload),
    sessions = useAction(reload),
    email = useAction(reload),
    avatar = useAction(reload);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null),
    [recovery, setRecovery] = useState<string[]>([]),
    [mailSent, setMailSent] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false),
    [regenerate, setRegenerate] = useState(false);
  const doPassword = (e: FormEvent<HTMLFormElement>) => {
    const el = e.currentTarget,
      f = values(e);
    void password.run(async () => {
      if (f.newPassword !== f.confirmPassword) throw new Error('Mật khẩu xác nhận không khớp.');
      await api(
        '/account/password',
        json('POST', { password: f.password, code: f.code, newPassword: f.newPassword }),
      );
      el.reset();
    }, 'Đã đổi mật khẩu. Các phiên cũ đã hết hiệu lực.');
  };
  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="TÀI KHOẢN"
        title="Cài đặt tài khoản và bảo mật"
        desc="Quản lý thông tin liên hệ, mật khẩu, xác thực và phiên đăng nhập."
      />
      <nav className="flex flex-wrap gap-2" aria-label="Cài đặt tài khoản">
        <a className={outline} href="#account-info">
          Thông tin cá nhân
        </a>
        <a className={outline} href="#account-password">
          Mật khẩu
        </a>
        <a className={outline} href="#account-mfa">
          Xác thực hai bước
        </a>
        <a className={outline} href="#account-sessions">
          Phiên đăng nhập
        </a>
      </nav>
      <Pane title="Thông tin cá nhân" id="account-info">
        {user.role !== 'admin' && (
          <a className={outline} href={'/' + user.role + '/profile'}>
            Hồ sơ học tập / giảng dạy và ảnh đại diện
          </a>
        )}
        {user.role === 'admin' && (
          <div className="my-4 flex flex-wrap items-center gap-3">
            {state.avatar ? (
              <img
                className="h-20 w-20 rounded-lg object-cover"
                src={state.avatar}
                alt="Ảnh đại diện"
              />
            ) : (
              <span className="grid size-20 place-items-center rounded-lg bg-[var(--color-soft)] text-2xl font-bold">
                {state.name.slice(0, 1)}
              </span>
            )}
            <Label title="Đổi ảnh đại diện">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={avatar.busy}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file)
                    void avatar.run(
                      async () =>
                        api(
                          '/account/avatar',
                          json('POST', { dataUrl: await imageToDataUrl(file, 512 * 1024) }),
                        ),
                      'Đã cập nhật ảnh.',
                    );
                }}
              />
            </Label>
            {state.avatar && (
              <button
                className={outline}
                onClick={() =>
                  void avatar.run(() => api('/account/avatar', json('DELETE')), 'Đã xóa ảnh.')
                }
              >
                Xóa ảnh
              </button>
            )}
            <ActionNotice action={avatar} />
          </div>
        )}
        <FormCard
          busy={profile.busy}
          submit={(e) => {
            const f = values(e);
            void profile.run(async () => {
              await api('/account/profile', json('PATCH', f));
              window.dispatchEvent(new Event('tc-account-updated'));
            }, 'Đã lưu thông tin cá nhân.');
          }}
        >
          <Label title="Họ và tên">
            <input
              className={field}
              name="name"
              defaultValue={state.name}
              required
              minLength={2}
              maxLength={100}
            />
          </Label>
          <Label title="Số điện thoại">
            <input
              className={field}
              name="phone"
              type="tel"
              defaultValue={state.phone}
              maxLength={20}
            />
          </Label>
          <button className={button}>Lưu thông tin</button>
          <ActionNotice action={profile} />
        </FormCard>
        <div className="mt-5 border-t border-[var(--color-rule)] pt-4">
          <p className="font-semibold">Email đăng nhập</p>
          <p className="break-all">{state.email}</p>
          <p className="text-sm">{state.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}</p>
          {state.mailEnabled ? (
            <button
              className={outline + ' mt-3'}
              onClick={() => {
                setEditingEmail(!editingEmail);
                setMailSent(false);
              }}
            >
              Xác minh hoặc đổi email
            </button>
          ) : (
            <p className="mt-2 text-sm text-[var(--color-muted)]">
              Xác minh và đổi email khả dụng khi dịch vụ gửi thư được cấu hình.
            </p>
          )}
          {editingEmail && state.mailEnabled && (
            <div className="mt-4 space-y-3">
              <FormCard
                busy={email.busy}
                submit={(e) => {
                  const f = values(e);
                  void email.run(async () => {
                    await api('/account/email/request', json('POST', f));
                    setMailSent(true);
                  }, 'Đã yêu cầu gửi mã xác minh đến email mới.');
                }}
              >
                <Label title="Địa chỉ email cần xác minh">
                  <input
                    name="email"
                    type="email"
                    className={field}
                    defaultValue={state.email}
                    required
                  />
                </Label>
                <Proof mfa={state.mfaEnabled} />
                <button className={button}>Gửi mã xác minh</button>
              </FormCard>
              {mailSent && (
                <FormCard
                  busy={email.busy}
                  submit={(e) => {
                    const f = values(e);
                    void email.run(async () => {
                      await api('/account/email/confirm', json('POST', f));
                      setEditingEmail(false);
                      setMailSent(false);
                      window.dispatchEvent(new Event('tc-account-updated'));
                    }, 'Email đã được xác minh. Các phiên cũ đã hết hiệu lực.');
                  }}
                >
                  <Label title="Mã từ email">
                    <input
                      name="token"
                      className={field}
                      required
                      autoComplete="one-time-code"
                      maxLength={43}
                    />
                  </Label>
                  <button className={button}>Xác nhận email</button>
                </FormCard>
              )}
              <ActionNotice action={email} />
            </div>
          )}
        </div>
      </Pane>
      <Pane title="Đổi mật khẩu" id="account-password">
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          Sử dụng tối thiểu 12 ký tự. Khi đổi mật khẩu, tất cả phiên đăng nhập cũ sẽ hết hiệu lực.
        </p>
        <FormCard busy={password.busy} submit={doPassword}>
          <Proof mfa={state.mfaEnabled} />
          <Label title="Mật khẩu mới">
            <input
              type="password"
              name="newPassword"
              className={field}
              minLength={12}
              maxLength={128}
              required
              autoComplete="new-password"
            />
          </Label>
          <Label title="Xác nhận mật khẩu mới">
            <input
              type="password"
              name="confirmPassword"
              className={field}
              minLength={12}
              maxLength={128}
              required
              autoComplete="new-password"
            />
          </Label>
          <button className={button}>Đổi mật khẩu</button>
          <ActionNotice action={password} />
        </FormCard>
      </Pane>
      <Pane
        title="Xác thực hai bước"
        id="account-mfa"
        aside={
          <span className="font-semibold text-sm">
            {state.mfaEnabled ? 'Đang bật' : 'Chưa bật'}
          </span>
        }
      >
        <p className="mb-3 text-sm">
          Dùng Google Authenticator hoặc Microsoft Authenticator để tạo mã xác thực theo thời gian.
          Không cần email hoặc số điện thoại thật.
        </p>
        {state.mfaRequired && !state.mfaEnabled && (
          <Notice
            error
            message="Quản trị viên phải hoàn tất xác thực hai bước trước khi vận hành công khai."
          />
        )}
        {!state.mfaEnabled && !setup && (
          <FormCard
            busy={mfa.busy}
            submit={(e) => {
              const f = values(e);
              void mfa.run(
                async () => setSetup(await api('/account/mfa/setup', json('POST', f))),
                'Đã tạo mã QR.',
              );
            }}
          >
            <Proof mfa={false} />
            <button className={button}>Thiết lập xác thực hai bước</button>
          </FormCard>
        )}
        {!state.mfaEnabled && setup && (
          <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
            <div>
              <img src={setup.qr} alt="QR thiết lập Authenticator" width={260} height={260} />
              <p className="mt-2 break-all text-sm">
                Khóa nhập thủ công: <strong>{setup.secret}</strong>
              </p>
            </div>
            <FormCard
              busy={mfa.busy}
              submit={(e) => {
                const f = values(e);
                void mfa.run(async () => {
                  const data = await api<{ recoveryCodes: string[] }>(
                    '/account/mfa/enable',
                    json('POST', f),
                  );
                  setRecovery(data.recoveryCodes);
                  setSetup(null);
                }, 'Đã bật xác thực hai bước.');
              }}
            >
              <p>Quét QR, nhập mật khẩu và mã 6 số đang hiển thị. Thiết lập hết hạn sau 10 phút.</p>
              <Proof mfa={false} />
              <Label title="Mã OTP 6 số">
                <input
                  name="activationCode"
                  className={field}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </Label>
              <button className={button}>Kích hoạt</button>
              <button type="button" className={outline} onClick={() => setSetup(null)}>
                Hủy thiết lập
              </button>
            </FormCard>
          </div>
        )}
        {state.mfaEnabled && (
          <div className="space-y-3">
            <p>
              Số mã khôi phục chưa sử dụng: <strong>{state.recoveryLeft}</strong>.
            </p>
            <button type="button" className={outline} onClick={() => setRegenerate(!regenerate)}>
              Tạo lại mã khôi phục
            </button>
            {regenerate && (
              <FormCard
                busy={mfa.busy}
                submit={(e) => {
                  const f = values(e);
                  void mfa.run(async () => {
                    const data = await api<{ recoveryCodes: string[] }>(
                      '/account/mfa/recovery',
                      json('POST', f),
                    );
                    setRecovery(data.recoveryCodes);
                    setRegenerate(false);
                  }, 'Đã tạo mã mới. Mã cũ không còn hiệu lực.');
                }}
              >
                <Proof mfa />
                <button className={button}>Xác nhận tạo mã mới</button>
              </FormCard>
            )}
            {!state.mfaRequired ? (
              <FormCard
                busy={mfa.busy}
                submit={(e) => {
                  const f = values(e);
                  if (!confirm('Tắt xác thực hai bước cho tài khoản này?')) return;
                  void mfa.run(async () => {
                    await api('/account/mfa/disable', json('POST', f));
                    setRecovery([]);
                  }, 'Đã tắt xác thực hai bước.');
                }}
              >
                <Proof mfa />
                <button className={outline}>Tắt xác thực hai bước</button>
              </FormCard>
            ) : (
              <p>Quản trị viên không thể tắt xác thực hai bước khi chế độ công khai được bật.</p>
            )}
          </div>
        )}
        {recovery.length > 0 && (
          <section className="mt-4 rounded-lg border border-[var(--color-rule)] p-4 space-y-3">
            <h3 className="font-bold">Mã khôi phục chỉ hiển thị một lần</h3>
            <p className="text-sm">
              Lưu riêng ở nơi an toàn. Mỗi mã chỉ dùng được một lần, không gửi cho người khác.
            </p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {recovery.map((c) => (
                <li className="break-all font-mono text-sm" key={c}>
                  {c}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={outline}
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([recovery.join('\n')], { type: 'text/plain' }),
                );
                const a = document.createElement('a');
                a.href = url;
                a.download = 'learnbridge-recovery.txt';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              Tải mã khôi phục
            </button>
            <button type="button" className={button} onClick={() => setRecovery([])}>
              Tôi đã lưu mã
            </button>
          </section>
        )}
        <ActionNotice action={mfa} />
      </Pane>
      <Pane title="Phiên đăng nhập" id="account-sessions">
        <p className="mb-3 text-sm">
          Nếu nghi ngờ có người sử dụng tài khoản của bạn, thu hồi mọi phiên đăng nhập cũ. Thiết bị
          hiện tại vẫn được duy trì.
        </p>
        <FormCard
          busy={sessions.busy}
          submit={(e) => {
            const f = values(e);
            void sessions.run(
              () => api('/account/sessions/revoke', json('POST', f)),
              'Đã thu hồi các phiên đăng nhập khác.',
            );
          }}
        >
          <Proof mfa={state.mfaEnabled} />
          <button className={button}>Đăng xuất khỏi các thiết bị khác</button>
          <ActionNotice action={sessions} />
        </FormCard>
      </Pane>
      <Pane title="Hoạt động bảo mật">
        {state.events.length ? (
          <ul className="divide-y divide-[var(--color-rule)]">
            {state.events.map((v, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span>{names[v.event] || v.event}</span>
                <time>{v.created_at}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa có hoạt động bảo mật gần đây.</p>
        )}
      </Pane>
    </div>
  );
}

export function RecoveryForm({ role, close }: { role: 'student' | 'tutor'; close: () => void }) {
  const [stage, setStage] = useState<'request' | 'reset' | 'complete'>('request'),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [failure, setFailure] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = values(e);
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      if (stage === 'request') {
        await api('/auth/password/request', json('POST', { email: f.email, role }));
        setStage('reset');
        setMessage('Nếu địa chỉ đã được xác minh, hệ thống sẽ gửi mã khôi phục.');
      } else {
        if (f.newPassword !== f.confirm) throw new Error('Mật khẩu xác nhận không khớp.');
        await api(
          '/auth/password/reset',
          json('POST', {
            token: f.token,
            newPassword: f.newPassword,
            code: f.code || undefined,
            role,
          }),
        );
        setStage('complete');
        setMessage('Đã đổi mật khẩu. Hãy đăng nhập lại.');
      }
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <h2 className="font-bold">Khôi phục mật khẩu</h2>
      {message && <Notice message={message} />} {failure && <Notice error message={failure} />}
      {stage !== 'complete' && (
        <form onSubmit={submit} className="tc-auth-form">
          <fieldset disabled={busy} className="tc-auth-fields">
            {stage === 'request' ? (
              <Label title="Email đã xác minh">
                <input className="tc-auth-input" name="email" type="email" required />
              </Label>
            ) : (
              <>
                <Label title="Mã từ email">
                  <input
                    className="tc-auth-input"
                    name="token"
                    required
                    autoComplete="one-time-code"
                  />
                </Label>
                <Label title="Mật khẩu mới">
                  <input
                    className="tc-auth-input"
                    type="password"
                    name="newPassword"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </Label>
                <Label title="Xác nhận mật khẩu">
                  <input
                    className="tc-auth-input"
                    type="password"
                    name="confirm"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </Label>
                <Label title="OTP hoặc mã khôi phục (nếu đã bật 2FA)">
                  <input className="tc-auth-input" name="code" maxLength={32} />
                </Label>
              </>
            )}
            <button className="tc-auth-submit">
              {stage === 'request' ? 'Gửi mã khôi phục' : 'Đổi mật khẩu'}
            </button>
          </fieldset>
        </form>
      )}
      <button className={outline} type="button" onClick={close}>
        Quay lại đăng nhập
      </button>
    </div>
  );
}
