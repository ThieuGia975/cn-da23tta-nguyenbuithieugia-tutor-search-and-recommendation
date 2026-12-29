import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, errorText, json, type User } from './api';
import { Feedback, useLoad } from './components';
import './ui-design-discovery.css';

export interface FamilyChild {
  id: number;
  nickname: string;
  grade: string;
  withdrawnAt: string | null;
}
type Policy = { version: string; evidenceDays: number };
type Access = 'super' | 'vetting' | 'safety' | 'finance' | 'privacy';
type RequestRow = {
  id: number;
  userId?: number;
  kind: 'account' | 'child' | 'evidence';
  childId?: number;
  status: string;
  openedAt: string;
  acknowledgedAt: string | null;
  note: string | null;
};
const kindNames = {
  account: 'Dữ liệu tài khoản',
  child: 'Hồ sơ con và nhật ký',
  evidence: 'Ảnh minh chứng gia sư',
};
const statusNames: Record<string, string> = {
  open: 'Đã gửi',
  reviewing: 'Đang xác minh',
  completed: 'Đã xử lý',
  partially_completed: 'Đã xử lý một phần',
  rejected: 'Không chấp nhận',
};
function shortDate(s: string | null) {
  return s ? s.slice(0, 10).split('-').reverse().join('/') : 'Chưa phản hồi';
}
export function useFamily(user: User | null | undefined) {
  return useLoad(
    (s) =>
      user?.role === 'student'
        ? api<FamilyChild[]>('/family/children', { signal: s })
        : Promise.resolve([]),
    String(user?.id || 0),
  );
}
export function ChildSelect({
  user,
  field = 'childId',
}: {
  user: User | null | undefined;
  field?: string;
}) {
  const c = useFamily(user);
  const active = (c.value || []).filter((x) => !x.withdrawnAt);
  if (user?.role !== 'student') return null;
  if (c.failure) return <Feedback error={c.failure} retry={c.retry} />;
  if (c.pending)
    return (
      <p className="text-xs text-muted" role="status">
        Đang tải danh sách người học…
      </p>
    );
  return active.length ? (
    <label className="tc-field">
      Người học
      <select className="tc-input" name={field}>
        <option value="">Tài khoản chính</option>
        {active.map((x) => (
          <option value={x.id} key={x.id}>
            {x.nickname} · {x.grade}
          </option>
        ))}
      </select>
    </label>
  ) : (
    <p className="text-xs text-muted">
      Đặt lịch cho con?{' '}
      <Link className="underline" to="/student/family">
        Thêm hồ sơ người học
      </Link>
      .
    </p>
  );
}
export default function Privacy({ user }: { user?: User | null }) {
  const { pathname } = useLocation(),
    terms = pathname.startsWith('/terms');
  const policy = useLoad((s) => api<Policy>('/privacy/policy', { signal: s }), 'policy');
  return (
    <main id="main" className="site-container tc-design-policy">
      <article className="tc-design-policy-body">
        <p className="tc-eyebrow">LEARNBRIDGE / {terms ? 'ĐIỀU KHOẢN' : 'QUYỀN RIÊNG TƯ'}</p>
        <h1 className="tc-heading text-3xl md:text-4xl">
          {terms ? 'Điều khoản sử dụng' : 'Chính sách bảo vệ dữ liệu cá nhân'}
        </h1>
        <p className="text-sm text-muted">
          Phiên bản {policy.value?.version || '2026-12-15'} · Không tải giấy tờ thật hoặc dữ liệu
          trẻ em khi sử dụng môi trường kiểm thử.
        </p>
        {terms ? (
          <>
            <h2 className="tc-heading text-xl">Quy tắc sử dụng</h2>
            <p>
              Phụ huynh hoặc người đại diện theo pháp luật quản lý hồ sơ con. Không đăng thông tin
              riêng tư, nội dung trái phép hoặc mời giao dịch ngoài nền tảng. Không dùng kết quả
              tiền kiểm tra thay cho quyết định của quản trị viên.
            </p>
            <h2 className="tc-heading text-xl">Lịch học, hủy và tranh chấp</h2>
            <p>
              Yêu cầu đặt lịch chỉ thành lịch học khi được gia sư xác nhận. Nếu hủy sát giờ hoặc có
              tình trạng vắng mặt, hai bên có thể gửi sự việc để quản trị xem xét. Không nhập giấy
              tờ hoặc thông tin thanh toán trong phần mô tả.
            </p>
            <h2 className="tc-heading text-xl">Thanh toán thử nghiệm</h2>
            <p>
              Kênh thanh toán nội bộ không thu, giữ hay chuyển tiền thật. Học phí, hoa hồng, hoàn
              tiền và đối soát ở trang doanh thu là số liệu mô phỏng.
            </p>
          </>
        ) : (
          <>
            <h2 className="tc-heading text-xl">Dữ liệu nào được dùng và vì sao?</h2>
            <p>
              Hệ thống dùng thông tin tài khoản để xác thực, dữ liệu lịch và nhật ký để tổ chức buổi
              học, ảnh minh chứng để kiểm tra hồ sơ gia sư, và thông tin giao dịch và báo cáo để xử
              lý vấn đề phát sinh. Phản hồi và đo lường gợi ý được bật riêng theo lựa chọn của người
              dùng.
            </p>
            <p>
              Cá nhân hóa từ hồ sơ đã lưu và đã xem mặc định tắt. Khi bật, ứng dụng lưu mã gia sư và
              ngày xem (tối đa 30 ngày lịch sử dùng để gợi ý), không lưu nội dung trò chuyện làm dữ
              liệu hành vi. Bạn có thể tắt hoặc xóa lượt xem trong{' '}
              <Link className="underline" to="/recommend?source=interests#ca-nhan-hoa">
                Gợi ý → Sở thích và hồ sơ tương tự
              </Link>
              ; danh sách yêu thích vẫn được giữ.
            </p>
            <p>
              Lọc cộng tác là tùy chọn riêng, mặc định tắt. Sau khi bật, hệ thống có thể tổng hợp
              gia sư đã lưu trong 90 ngày gần nhất và hồ sơ xem vào nhiều ngày trong cửa sổ 30 ngày,
              chỉ lấy tương tác phát sinh sau khi bật. Gợi ý không cung cấp danh tính, danh sách xem
              hoặc lượt lưu riêng của người học khác. Tắt tùy chọn sẽ loại phần đóng góp khỏi các
              lần tính tiếp theo nhưng không xóa danh sách yêu thích. Không dùng nội dung tin nhắn
              hoặc dữ liệu hồ sơ con để tính điểm này.
            </p>
            <h2 className="tc-heading text-xl">Hồ sơ trẻ em không công khai</h2>
            <p>
              Chỉ nhập tên gợi nhớ và nhóm cấp học. Người đại diện xác nhận chủ động và có thể rút
              đồng ý. Gia sư có lịch đã liên kết chỉ được xem và ghi nhật ký, kết quả đánh giá của
              buổi mình dạy; không có danh bạ công khai về trẻ. Mục tiêu học tập riêng của từng hồ
              sơ chỉ người đại diện xem và cập nhật; không gửi điểm hoặc nội dung nhận xét tới các
              dịch vụ gợi ý. Các buổi gắn hồ sơ con không được gửi đến các API Google theo luồng đặt
              lịch của hệ thống.
            </p>
            <h2 className="tc-heading text-xl">Ai xem được ảnh và ảnh lưu bao lâu?</h2>
            <p>
              Ảnh minh chứng không nằm trong hồ sơ công khai. Chủ hồ sơ và quản trị viên được cấp
              quyền mới được xem. Hệ thống gỡ ảnh sau {policy.value?.evidenceDays ?? 30} ngày tính
              từ lúc tải lên hoặc từ quyết định duyệt ảnh gần nhất. Đây là thời hạn của đồ án, không
              phải thời hạn chung do luật quy định. Sau khi gỡ ảnh, hệ thống có thể giữ kết quả xác
              minh không kèm ảnh.
            </p>
            <h2 className="tc-heading text-xl">Yêu cầu truy cập, chỉnh sửa hoặc xóa</h2>
            <p>
              Vào mục Quyền riêng tư trong tài khoản để rút đồng ý với hồ sơ con hoặc gửi yêu cầu
              xóa. Hệ thống hiển thị thời điểm tiếp nhận, phản hồi và phần đã xử lý. Việc xóa có thể
              làm mất quyền truy cập vào nhật ký. Nếu không thể xóa toàn bộ vì lý do hợp pháp, người
              xử lý cần giải thích rõ phần giữ lại.
            </p>
            <p className="text-sm text-muted">
              Đối chiếu:{' '}
              <a
                className="underline"
                href="https://vanban.chinhphu.vn/?docid=214590&pageid=27160&typegroupid=3"
              >
                Luật 91/2025/QH15
              </a>{' '}
              và{' '}
              <a className="underline" href="https://vanban.chinhphu.vn/?docid=216387&pageid=27160">
                Nghị định 356/2025/NĐ-CP
              </a>
              . Trước khi vận hành thật cần xác định đơn vị chịu trách nhiệm, đầu mối liên hệ và quy
              trình xử lý quyền của chủ thể dữ liệu.
            </p>
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Link to={terms ? '/privacy' : '/terms'} className="tc-btn tc-btn-outline">
            {terms ? 'Chính sách bảo mật' : 'Điều khoản sử dụng'}
          </Link>
          {user && user.role !== 'admin' && (
            <Link to={'/' + user.role + '/privacy'} className="tc-btn tc-btn-brand">
              Quản lý quyền riêng tư
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
export function FamilyWorkspace({ user }: { user: User }) {
  const child = useFamily(user);
  const policy = useLoad((s) => api<Policy>('/privacy/policy', { signal: s }), 'policy');
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [failure, setFailure] = useState('');
  async function change(run: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    setFailure('');
    try {
      await run();
      child.retry();
      setMessage(success);
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (!policy.value) return;
    void change(async () => {
      await api(
        '/family/children',
        json('POST', {
          nickname: f.get('nickname'),
          grade: f.get('grade'),
          agree: f.get('agree') === 'on',
          version: policy.value!.version,
        }),
      );
      form.reset();
    }, 'Đã thêm hồ sơ và lưu xác nhận.');
  }
  return (
    <section className="space-y-4">
      <div>
        <p className="tc-eyebrow">KHÔNG GIAN PHỤ HUYNH</p>
        <h1 className="tc-heading text-2xl">Hồ sơ người học</h1>
        <p className="text-muted">
          Một tài khoản quản lý nhiều con, mỗi hồ sơ có nhật ký riêng. Không dùng tên đầy đủ, ngày
          sinh hay số giấy tờ.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="tc-panel">
          <h2 className="tc-heading mb-3 text-lg">Danh sách hồ sơ</h2>
          <Feedback pending={child.pending} error={child.failure} retry={child.retry}>
            {child.value?.length ? (
              <ul className="divide-y divide-line">
                {child.value.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div>
                      <p className="font-semibold">{x.nickname}</p>
                      <p className="text-sm text-muted">
                        {x.withdrawnAt ? 'Đã rút đồng ý' : x.grade}
                      </p>
                    </div>
                    {!x.withdrawnAt && (
                      <>
                        <Link
                          to={'/student/journal?child=' + x.id}
                          className="text-sm font-semibold underline"
                        >
                          Xem nhật ký
                        </Link>
                        <button
                          className="tc-btn tc-btn-outline"
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                'Rút đồng ý sẽ khóa việc đặt lịch mới và xem nhật ký của hồ sơ này. Tiếp tục?',
                              )
                            )
                              void change(
                                () =>
                                  api('/family/children/' + x.id + '/withdraw', json('POST', {})),
                                'Đã rút đồng ý cho hồ sơ này.',
                              );
                          }}
                        >
                          Rút đồng ý
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                Chưa có hồ sơ nào. Bạn vẫn dùng được lịch của tài khoản chính.
              </p>
            )}
          </Feedback>
        </section>
        <form className="tc-panel grid content-start gap-3" onSubmit={submit}>
          <h2 className="tc-heading text-lg">Thêm hồ sơ con</h2>
          <label className="tc-field">
            Tên gợi nhớ
            <input
              className="tc-input"
              name="nickname"
              required
              minLength={2}
              maxLength={40}
              placeholder="Ví dụ: Bé A"
            />
          </label>
          <label className="tc-field">
            Nhóm cấp học
            <select className="tc-input" name="grade">
              {['Tiểu học', 'THCS', 'THPT', 'Khác'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="agree" required className="mt-1" />
            Tôi là người đại diện theo pháp luật và đồng ý lưu dữ liệu tối thiểu của hồ sơ này để
            đặt lịch và quản lý nhật ký riêng.
          </label>
          <Link className="text-sm underline" to="/privacy">
            Đọc chính sách bảo mật
          </Link>
          <Feedback error={policy.failure} retry={policy.retry} />
          <button
            className="tc-btn tc-btn-brand justify-self-start"
            disabled={busy || !policy.value}
          >
            {busy ? 'Đang lưu…' : 'Thêm hồ sơ'}
          </button>
        </form>
      </div>
      {failure && (
        <p className="tc-danger" role="alert">
          {failure}
        </p>
      )}
      {message && (
        <p className="text-emerald-800" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
export function PrivacyWorkspace({ user }: { user: User }) {
  const list = useLoad(
    (s) => api<RequestRow[]>('/privacy/requests', { signal: s }),
    String(user.id),
  );
  const child = useFamily(user);
  const [kind, setKind] = useState<RequestRow['kind']>('account'),
    [status, setStatus] = useState(''),
    [failure, setFailure] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setFailure('');
    setStatus('');
    try {
      await api(
        '/privacy/requests',
        json('POST', {
          kind,
          childId: kind === 'child' ? Number(f.get('childId')) : undefined,
          acknowledge: f.get('ack') === 'on',
        }),
      );
      list.retry();
      setStatus('Đã gửi. Bạn có thể theo dõi phản hồi ở bên dưới.');
    } catch (x) {
      setFailure(errorText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <div>
        <p className="tc-eyebrow">TÀI KHOẢN</p>
        <h1 className="tc-heading text-2xl">Quyền riêng tư</h1>
        <Link className="underline text-sm" to="/privacy">
          Chính sách bảo mật
        </Link>
        {user.role === 'student' && (
          <Link className="ml-4 underline text-sm" to="/student/family">
            Hồ sơ con và rút đồng ý
          </Link>
        )}
      </div>
      <form className="tc-panel grid max-w-2xl gap-3" onSubmit={submit}>
        <h2 className="tc-heading text-lg">Yêu cầu xóa dữ liệu</h2>
        <label className="tc-field">
          Phạm vi cần xóa
          <select
            className="tc-input"
            value={kind}
            onChange={(e) => setKind(e.target.value as RequestRow['kind'])}
          >
            <option value="account">Dữ liệu tài khoản</option>
            {user.role === 'tutor' ? (
              <option value="evidence">Ảnh minh chứng</option>
            ) : (
              <option value="child">Một hồ sơ con</option>
            )}
          </select>
        </label>
        {kind === 'child' && (
          <label className="tc-field">
            Hồ sơ
            <select required defaultValue="" name="childId" className="tc-input">
              <option value="" disabled>
                Chọn hồ sơ
              </option>
              {child.value
                ?.filter((x) => x.grade)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nickname}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="ack" required className="mt-1" />
          Tôi đã đọc và chấp nhận rằng việc xóa có thể làm mất quyền truy cập vào dữ liệu, chẳng hạn
          nhật ký tương ứng.
        </label>
        <button className="tc-btn tc-btn-brand justify-self-start" disabled={busy}>
          {busy ? 'Đang gửi…' : 'Gửi yêu cầu'}
        </button>
        {failure && (
          <p role="alert" className="tc-danger">
            {failure}
          </p>
        )}
        {status && (
          <p role="status" className="text-emerald-800">
            {status}
          </p>
        )}
      </form>
      <section className="tc-panel">
        <h2 className="tc-heading mb-3 text-lg">Tiến độ xử lý</h2>
        <Feedback pending={list.pending} error={list.failure} retry={list.retry}>
          <ul className="divide-y divide-line">
            {list.value?.map((x) => (
              <li key={x.id} className="py-3">
                <p className="font-semibold">
                  #{x.id} · {kindNames[x.kind]} · {statusNames[x.status]}
                </p>
                <p className="text-sm text-muted">
                  Gửi {shortDate(x.openedAt)} · Phản hồi: {shortDate(x.acknowledgedAt)}
                </p>
                {x.note && <p className="text-sm">{x.note}</p>}
              </li>
            ))}
          </ul>
          {!list.value?.length && <p className="text-sm text-muted">Bạn chưa gửi yêu cầu nào.</p>}
        </Feedback>
      </section>
    </section>
  );
}
export function PrivacyAdmin() {
  const remote = useLoad(
    (s) => api<RequestRow[]>('/privacy/admin/requests', { signal: s }),
    'admin-privacy',
  );
  const access = useLoad(
    (s) => api<{ scope: Access }>('/privacy/admin/access', { signal: s }),
    'admin-access',
  );
  const [failed, setFailed] = useState(''),
    [saved, setSaved] = useState(''),
    [busy, setBusy] = useState(false);
  async function run(path: string, method: string, body: unknown) {
    setBusy(true);
    setFailed('');
    setSaved('');
    try {
      await api(path, json(method, body));
      remote.retry();
      setSaved('Đã cập nhật.');
    } catch (e) {
      setFailed(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <div>
        <p className="tc-eyebrow">QUẢN TRỊ / QUYỀN RIÊNG TƯ</p>
        <h1 className="tc-heading text-2xl">Yêu cầu xóa dữ liệu</h1>
        <p className="text-muted text-sm">
          Đối chiếu Nghị định 356/2025/NĐ-CP: phản hồi trong 2 ngày làm việc. Yêu cầu xóa hợp lệ: 20
          ngày, hoặc 30 ngày nếu phải phối hợp bên xử lý/bên thứ ba; có thể gia hạn một lần tối đa
          20 ngày khi có căn cứ và đã thông báo.
        </p>
      </div>
      {failed && (
        <p className="tc-danger" role="alert">
          {failed}
        </p>
      )}
      {saved && (
        <p className="text-emerald-800" role="status">
          {saved}
        </p>
      )}
      <Feedback pending={remote.pending} error={remote.failure} retry={remote.retry}>
        {remote.value?.length ? (
          <ul className="grid gap-3">
            {remote.value.map((x) => (
              <li key={x.id} className="tc-panel">
                <p className="font-semibold">
                  #{x.id} · {kindNames[x.kind]} · {statusNames[x.status]}
                </p>
                <p className="text-sm text-muted">
                  Tài khoản #{x.userId} · Mở {shortDate(x.openedAt)} · Phản hồi{' '}
                  {shortDate(x.acknowledgedAt)}
                </p>
                {x.note && <p className="text-sm">{x.note}</p>}
                {['open', 'reviewing'].includes(x.status) && (
                  <form
                    className="mt-3 grid gap-2 md:grid-cols-[1fr_auto_auto]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget),
                        action = String(f.get('action'));
                      if (
                        action === 'execute' &&
                        !confirm('Xóa dữ liệu trong phạm vi này? Không thể khôi phục từ ứng dụng.')
                      )
                        return;
                      void run('/privacy/admin/requests/' + x.id, 'PATCH', {
                        action,
                        note: String(f.get('note') || ''),
                      });
                    }}
                  >
                    <input
                      aria-label="Ghi chú xử lý"
                      placeholder="Ghi chú không chứa thông tin cá nhân"
                      className="tc-input"
                      maxLength={500}
                      name="note"
                    />
                    <select className="tc-input" name="action" aria-label="Thao tác">
                      <option value="acknowledge">Tiếp nhận</option>
                      {x.kind !== 'account' && <option value="execute">Thực hiện xóa</option>}
                      <option value="record_manual">Ghi nhận phần đã xử lý</option>
                      <option value="reject">Từ chối có lý do</option>
                    </select>
                    <button className="tc-btn tc-btn-outline" disabled={busy}>
                      Cập nhật
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="tc-panel text-muted">Chưa có yêu cầu xóa nào.</p>
        )}
      </Feedback>
      {access.value?.scope === 'super' && (
        <p>
          <Link to="/admin/roles" className="tc-btn tc-btn-outline">
            Mở quản lý phân quyền
          </Link>
        </p>
      )}
    </section>
  );
}
