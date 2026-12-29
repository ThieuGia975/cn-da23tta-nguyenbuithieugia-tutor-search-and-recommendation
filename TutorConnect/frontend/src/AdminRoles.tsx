import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, json, type User } from './api';
import {
  useAction,
  useRemote,
  Label,
  Load,
  Notice,
  Pane,
  PageHead,
  Place,
  button,
  outline,
  field,
} from './kit';

const jobs = {
  super: ['Quản trị cấp cao', 'Toàn bộ khu quản trị, bao gồm cấp quyền cho người khác.'],
  vetting: ['Duyệt hồ sơ và học liệu', 'Hồ sơ gia sư, minh chứng, video và khóa học thử.'],
  safety: ['Báo cáo và tranh chấp', 'Đánh giá, báo cáo vi phạm, khiếu nại và tranh chấp buổi học.'],
  finance: [
    'Đối soát mô phỏng',
    'Đối soát thu nhập và sổ giao dịch mô phỏng trong phạm vi được cấp.',
  ],
  privacy: ['Quyền riêng tư', 'Tiếp nhận và xử lý yêu cầu về dữ liệu cá nhân.'],
} as const;
type Scope = keyof typeof jobs;
type Admin = { id: number; name: string; email: string; scope: Scope; active: boolean };
type Audit = {
  id: number;
  action: string;
  actor: string | null;
  target: string | null;
  targetId: number;
  detail: string;
  createdAt: string;
};
type Edit = { admin: Admin; mode: 'scope' | 'status' };
const scopes = Object.keys(jobs) as Scope[];
const path = '/privacy/admin/roles';
const auditNames: Record<string, string> = {
  'privacy.scoped_admin.created': 'Tạo tài khoản',
  'privacy.scope.updated': 'Đổi phạm vi',
  'privacy.scope.suspended': 'Tạm ngưng',
  'privacy.scope.restored': 'Khôi phục',
};
function Scopes({
  value,
  onChange,
}: {
  value: Exclude<Scope, 'super'>;
  onChange: (v: Exclude<Scope, 'super'>) => void;
}) {
  return (
    <select
      className={field}
      name="scope"
      value={value}
      onChange={(e) => onChange(e.target.value as Exclude<Scope, 'super'>)}
    >
      {scopes
        .filter((x) => x !== 'super')
        .map((x) => (
          <option key={x} value={x}>
            {jobs[x][0]}
          </option>
        ))}
    </select>
  );
}
export default function AdminRoles({ user }: { user: User }) {
  const list = useRemote<Admin[]>(path),
    log = useRemote<Audit[]>(path + '/audit');
  const [search, setSearch] = useState(''),
    [scopeFilter, setScopeFilter] = useState(''),
    [stateFilter, setStateFilter] = useState('');
  const [creating, setCreating] = useState(false),
    [newScope, setNewScope] = useState<Exclude<Scope, 'super'>>('vetting');
  const [edit, setEdit] = useState<Edit | null>(null),
    [scope, setScope] = useState<Exclude<Scope, 'super'>>('vetting');
  const [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const editSummary = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (edit) {
      editSummary.current?.scrollIntoView({ block: 'start' });
      editSummary.current?.focus({ preventScroll: true });
    }
  }, [edit]);
  const refresh = () => {
    list.reload();
    log.reload();
  };
  const create = useAction(refresh),
    action = useAction(refresh);
  function choose(a: Admin, mode: Edit['mode']) {
    if (a.scope === 'super' || a.id === user.id) return;
    setEdit({ admin: a, mode });
    setScope(a.scope);
    setReason('');
    setConfirmed(false);
  }
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (
      await create.run(
        () =>
          api(
            path,
            json('POST', {
              name: f.get('name'),
              email: f.get('email'),
              password: f.get('password'),
              scope: newScope,
            }),
          ),
        'Đã tạo quản trị viên theo phạm vi đã chọn.',
      )
    ) {
      form.reset();
      setCreating(false);
      setNewScope('vetting');
    }
  }
  async function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit || !confirmed || reason.trim().length < 5) return;
    const a = edit.admin;
    const req =
      edit.mode === 'scope'
        ? () =>
            api(
              path + '/' + a.id,
              json('PUT', { scope, expectedScope: a.scope, reason, confirm: true }),
            )
        : () =>
            api(
              path + '/' + a.id + '/status',
              json('PATCH', { active: !a.active, expectedActive: a.active, reason, confirm: true }),
            );
    if (await action.run(req, 'Đã lưu thay đổi phân quyền.')) setEdit(null);
  }
  const admins = (list.data || []).filter(
    (a) =>
      (!scopeFilter || a.scope === scopeFilter) &&
      (!stateFilter || a.active === (stateFilter === 'active')) &&
      (!search.trim() ||
        (a.name + ' ' + a.email)
          .toLocaleLowerCase('vi')
          .includes(search.trim().toLocaleLowerCase('vi'))),
  );
  return (
    <>
      <PageHead
        eyebrow="QUẢN TRỊ / TÀI KHOẢN & AN TOÀN"
        title="Phân quyền quản trị"
        desc="Cấp quyền theo công việc, thay đổi phạm vi và theo dõi lịch sử quản trị."
        side={
          <button
            className={button}
            type="button"
            onClick={() => setCreating((x) => !x)}
            aria-expanded={creating}
            aria-controls="admin-role-create"
          >
            {creating ? 'Đóng biểu mẫu' : 'Thêm quản trị viên'}
          </button>
        }
      />
      {create.result && <Notice {...create.result} />}
      {action.result && !edit && <Notice {...action.result} />}
      {creating && (
        <Pane id="admin-role-create" title="Thêm quản trị viên">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={add}>
            <Label title="Tên hiển thị">
              <input
                className={field}
                name="name"
                required
                minLength={2}
                maxLength={100}
                autoComplete="off"
              />
            </Label>
            <Label title="Email đăng nhập">
              <input
                className={field}
                name="email"
                type="email"
                required
                maxLength={150}
                autoComplete="off"
              />
            </Label>
            <Label title="Mật khẩu ban đầu">
              <input
                className={field}
                name="password"
                type="password"
                required
                minLength={12}
                maxLength={72}
                autoComplete="new-password"
              />
            </Label>
            <Label title="Phạm vi" help={jobs[newScope][1]}>
              <Scopes value={newScope} onChange={setNewScope} />
            </Label>
            <div>
              <button className={button} disabled={create.busy}>
                Tạo tài khoản quản trị
              </button>
            </div>
          </form>
        </Pane>
      )}
      {edit && (
        <Pane
          title={
            edit.mode === 'scope'
              ? 'Đổi phạm vi'
              : edit.admin.active
                ? 'Tạm ngưng quản trị viên'
                : 'Khôi phục quản trị viên'
          }
        >
          <p ref={editSummary} tabIndex={-1} className="mb-3 break-words text-sm">
            <strong>{edit.admin.name}</strong> · {edit.admin.email} · {jobs[edit.admin.scope][0]}
          </p>
          <form className="grid gap-3" onSubmit={apply}>
            {edit.mode === 'scope' && (
              <Label title="Phạm vi mới" help={jobs[scope][1]}>
                <Scopes value={scope} onChange={setScope} />
              </Label>
            )}
            <Label
              title="Lý do thay đổi"
              help="Lý do sẽ xuất hiện trong nhật ký. Không nhập dữ liệu cá nhân."
            >
              <textarea
                className={field}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                minLength={5}
                maxLength={240}
              />
            </Label>
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{' '}
              Tôi xác nhận áp dụng thay đổi cho tài khoản này.
            </label>
            <p className="text-sm text-muted">
              {edit.mode === 'status' && edit.admin.active
                ? 'Tài khoản sẽ không đăng nhập được cho đến khi được khôi phục.'
                : 'Tài khoản cần đăng nhập lại để sử dụng quyền hiện tại.'}
            </p>
            {action.result?.error && <Notice {...action.result} />}
            <div className="flex flex-wrap gap-2">
              <button
                className={button}
                disabled={
                  action.busy ||
                  !confirmed ||
                  reason.trim().length < 5 ||
                  (edit.mode === 'scope' && scope === edit.admin.scope)
                }
              >
                Lưu thay đổi
              </button>
              <button
                type="button"
                className={outline}
                disabled={action.busy}
                onClick={() => setEdit(null)}
              >
                Hủy
              </button>
            </div>
          </form>
        </Pane>
      )}
      <Pane
        title="Danh sách quản trị viên"
        aside={
          <button className={outline} type="button" onClick={refresh}>
            Làm mới
          </button>
        }
      >
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Label title="Tìm theo tên hoặc email">
            <input
              type="search"
              className={field}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Label>
          <Label title="Lọc theo phạm vi">
            <select
              className={field}
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
            >
              <option value="">Tất cả phạm vi</option>
              {scopes.map((x) => (
                <option key={x} value={x}>
                  {jobs[x][0]}
                </option>
              ))}
            </select>
          </Label>
          <Label title="Lọc theo trạng thái">
            <select
              className={field}
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="paused">Tạm ngưng</option>
            </select>
          </Label>
        </div>
        {!list.data ? (
          <Load error={list.error} reload={list.reload} />
        ) : !admins.length ? (
          <Place>Không có quản trị viên phù hợp bộ lọc.</Place>
        ) : (
          <ul className="divide-y divide-line">
            {admins.map((a) => (
              <li key={a.id} className="grid min-w-0 gap-2 py-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <strong className="break-words">{a.name}</strong>
                  {a.id === user.id && (
                    <span className="ml-2 text-xs text-muted">Tài khoản của bạn</span>
                  )}
                  <p className="break-all text-sm text-muted">{a.email}</p>
                  <p className="mt-1 flex flex-wrap gap-2">
                    <span className="tc-chip">{jobs[a.scope][0]}</span>
                    <span className="tc-chip">{a.active ? 'Đang hoạt động' : 'Tạm ngưng'}</span>
                  </p>
                </div>
                {a.scope === 'super' || a.id === user.id ? (
                  <p className="self-center text-sm text-muted">Tài khoản cấp cao được bảo vệ</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {a.active && (
                      <button
                        type="button"
                        className={outline}
                        disabled={!!edit}
                        onClick={() => choose(a, 'scope')}
                      >
                        Đổi quyền
                      </button>
                    )}
                    <button
                      type="button"
                      className={outline}
                      disabled={!!edit}
                      onClick={() => choose(a, 'status')}
                    >
                      {a.active ? 'Tạm ngưng' : 'Khôi phục'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Pane>
      <Pane title="Các phạm vi quyền">
        <dl className="grid gap-4 sm:grid-cols-2">
          {scopes.map((x) => (
            <div key={x}>
              <dt className="font-bold">{jobs[x][0]}</dt>
              <dd className="text-sm text-muted">{jobs[x][1]}</dd>
            </div>
          ))}
        </dl>
      </Pane>
      <Pane title="Lịch sử phân quyền (100 thay đổi gần nhất)">
        {!log.data ? (
          <Load error={log.error} reload={log.reload} />
        ) : log.data.length ? (
          <ol className="divide-y divide-line">
            {log.data.map((a) => (
              <li className="min-w-0 break-words py-3 text-sm" key={a.id}>
                <p>
                  <strong>{auditNames[a.action]}</strong> · {a.target || '#' + a.targetId}
                </p>
                <p className="text-muted">
                  {a.actor || 'Tài khoản không còn tồn tại'} · {a.createdAt}
                </p>
                <p className="text-muted">
                  {a.detail
                    .replace(
                      /^(super|vetting|safety|finance|privacy)(?= →|$)/,
                      (x) => jobs[x as Scope][0],
                    )
                    .replace(
                      / → (super|vetting|safety|finance|privacy)(?= ·)/,
                      (_m, x) => ' → ' + jobs[x as Scope][0],
                    )}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <Place>Chưa có thay đổi phân quyền.</Place>
        )}
      </Pane>
    </>
  );
}
