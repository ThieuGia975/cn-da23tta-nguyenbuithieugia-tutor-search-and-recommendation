import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorText, json, safeExternalUrl } from './api';
import { useLoad } from './components';
import './ui-role-auth.css';

type Role = 'student' | 'tutor';
type Provider = 'google' | 'facebook';
type Providers = Record<Provider, boolean>;
const names: Record<Provider, string> = { google: 'Google', facebook: 'Facebook' };
function providerUrl(raw: string, provider: Provider) {
  const url = safeExternalUrl(raw);
  if (
    !url ||
    new URL(url).origin !==
      (provider === 'google' ? 'https://accounts.google.com' : 'https://www.facebook.com')
  )
    throw new Error('Địa chỉ đăng nhập không hợp lệ.');
  return url;
}
const providers: Provider[] = ['google', 'facebook'];
const errors: Record<string, string> = {
  failed: 'Không hoàn tất được xác minh. Vui lòng thử lại hoặc dùng email và mật khẩu.',
  cancelled: 'Bạn đã hủy xác minh.',
  collision:
    'Email đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi liên kết phương thức này trong Hồ sơ.',
  'no-account':
    'Phương thức này chưa được liên kết. Nếu đã có tài khoản, đăng nhập bằng mật khẩu để liên kết trong Hồ sơ.',
  role: 'Tài khoản không thuộc cổng đăng nhập đã chọn.',
  disabled: 'Phương thức này chưa bật trên hệ thống.',
  'no-email':
    'Nhà cung cấp không trả về địa chỉ email đáp ứng yêu cầu. Bạn có thể dùng email và mật khẩu.',
  locked: 'Tài khoản đang bị giới hạn. Hãy thử đăng nhập bằng mật khẩu để xem thông tin xử lý.',
  'email-mismatch': 'Email của tài khoản mạng xã hội phải trùng với email LearnBridge.',
  'already-linked':
    'Phương thức này đã được liên kết. Bạn có thể thử đăng nhập bằng phương thức đó.',
  linked: 'Đã liên kết phương thức đăng nhập.',
};
function useSocialStatus() {
  const [params] = useSearchParams();
  const value = params.get('social') || '';
  return Object.prototype.hasOwnProperty.call(errors, value)
    ? { value, message: errors[value] }
    : null;
}
export function SocialLogin({
  role,
  register,
  returnTo,
}: {
  role: Role;
  register: boolean;
  returnTo?: string | null;
}) {
  const available = useLoad(
    (s) => api<Providers>('/auth/social/providers', { signal: s }),
    'social-providers',
  );
  const [busy, setBusy] = useState<Provider | null>(null),
    [failure, setFailure] = useState(''),
    [agreed, setAgreed] = useState(false);
  const status = useSocialStatus();
  async function start(provider: Provider) {
    setBusy(provider);
    setFailure('');
    try {
      const result = await api<{ url: string }>(
        '/auth/social/start',
        json('POST', {
          provider,
          role,
          intent: register ? 'register' : 'login',
          ...(returnTo && role === 'student' ? { returnTo } : {}),
        }),
      );
      window.location.assign(providerUrl(result.url, provider));
    } catch (e) {
      setBusy(null);
      setFailure(errorText(e));
    }
  }
  return (
    <section className="tc-social-entry" aria-label="Phương thức đăng nhập khác">
      <h2>{register ? 'Hoặc đăng ký bằng' : 'Hoặc đăng nhập bằng'}</h2>
      {status && (
        <p className="tc-auth-error" role="alert">
          {status.message}
        </p>
      )}
      {failure && (
        <p className="tc-auth-error" role="alert">
          {failure}
        </p>
      )}
      {register && available.value && providers.some((p) => available.value?.[p]) && (
        <label className="tc-social-terms">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            Tôi đã đọc và đồng ý với <Link to="/terms">điều khoản</Link> và{' '}
            <Link to="/privacy">chính sách quyền riêng tư</Link>.
          </span>
        </label>
      )}
      <div className="tc-social-buttons">
        {providers.map((p) => (
          <button
            className="tc-btn tc-btn-outline"
            key={p}
            type="button"
            disabled={!!busy || !available.value?.[p] || (register && !agreed)}
            onClick={() => void start(p)}
          >
            {busy === p ? 'Đang chuyển…' : names[p]}
            {available.value && !available.value[p] && <small>Chưa bật</small>}
          </button>
        ))}
      </div>
      {available.pending && <p role="status">Đang kiểm tra phương thức…</p>}
      {available.failure && (
        <p>Chưa tải được phương thức khác. Vẫn có thể dùng email và mật khẩu.</p>
      )}
    </section>
  );
}

export function SocialConnections({ role }: { role: Role }) {
  const avail = useLoad(
    (s) => api<Providers>('/auth/social/providers', { signal: s }),
    'social-availability',
  );
  const active = !!(avail.value?.google || avail.value?.facebook);
  const connections = useLoad(
    (s) =>
      active ? api<Providers>('/auth/social/connections', { signal: s }) : Promise.resolve(null),
    'social-connections-' + active,
  );
  const [pick, setPick] = useState<Provider | null>(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  const status = useSocialStatus();
  useEffect(() => {
    setPick(null);
    setFailure('');
  }, [role]);
  async function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pick || busy) return;
    const password = new FormData(e.currentTarget).get('password');
    setBusy(true);
    setFailure('');
    try {
      const result = await api<{ url: string }>(
        '/auth/social/start',
        json('POST', { provider: pick, role, intent: 'link', password }),
      );
      window.location.assign(providerUrl(result.url, pick));
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
    }
  }
  if (!active && !status) return null;
  return (
    <section className="tc-panel tc-social-profile" aria-labelledby="tc-social-link-title">
      <h2 id="tc-social-link-title">Phương thức đăng nhập</h2>
      <p>
        Liên kết Google hoặc Facebook với tài khoản LearnBridge đang dùng. Hệ thống không gộp tài
        khoản theo email.
      </p>
      {status && <p role={status.value === 'linked' ? 'status' : 'alert'}>{status.message}</p>}
      {connections.failure && (
        <p role="alert">
          Chưa tải được kết nối.{' '}
          <button className="underline" onClick={connections.retry}>
            Thử lại
          </button>
        </p>
      )}
      <div className="tc-social-buttons">
        {providers
          .filter((p) => avail.value?.[p])
          .map((p) =>
            connections.value?.[p] ? (
              <span className="tc-chip" key={p}>
                {names[p]} · Đã liên kết
              </span>
            ) : (
              <button
                className="tc-btn tc-btn-outline"
                type="button"
                key={p}
                disabled={busy || connections.pending || !!connections.failure}
                onClick={() => {
                  setPick(p);
                  setFailure('');
                }}
              >
                Liên kết {names[p]}
              </button>
            ),
          )}
      </div>
      {pick && (
        <form
          className="tc-social-link-form"
          onSubmit={link}
          aria-label={'Liên kết ' + names[pick]}
        >
          <label>
            Mật khẩu LearnBridge hiện tại
            <input
              className="tc-input"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              maxLength={128}
              disabled={busy}
            />
          </label>
          {failure && (
            <p className="tc-auth-error" role="alert">
              {failure}
            </p>
          )}
          <div className="tc-social-buttons">
            <button className="tc-btn tc-btn-brand" disabled={busy}>
              {busy ? 'Đang chuyển…' : 'Xác minh và tiếp tục'}
            </button>
            <button
              className="tc-btn tc-btn-outline"
              type="button"
              disabled={busy}
              onClick={() => setPick(null)}
            >
              Hủy
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
