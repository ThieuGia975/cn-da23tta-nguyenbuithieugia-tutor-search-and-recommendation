import { api } from './api';
import { Feedback, useLoad } from './components';
type Cohort = {
  from: string;
  through: string;
  impressions: number;
  requested: number;
  completed: number;
};
type Summary = {
  mature: Cohort;
  recent: Cohort;
  timezone: string;
  attributionDays: number;
  retentionDays: number;
};
const formatDate = (s: string) => s.split('-').reverse().join('/');
function Measure({
  title,
  description,
  value,
}: {
  title: string;
  description: string;
  value: Cohort;
}) {
  const n = (i: number) => new Intl.NumberFormat('vi-VN').format(i);
  return (
    <section className="rounded-xl border border-line bg-white p-4">
      <h3 className="font-bold text-ink">{title}</h3>
      <p className="mb-2 text-xs text-muted">
        {formatDate(value.from)} – {formatDate(value.through)} (UTC) · {description}
      </p>
      <ol className="grid gap-2 sm:grid-cols-3" aria-label="Ba bước sau hiển thị">
        {(
          [
            ['Lượt hiển thị hợp lệ', value.impressions],
            ['Có yêu cầu từ thẻ gợi ý', value.requested],
            ['Đã hoàn thành', value.completed],
          ] as const
        ).map(([label, count], i) => (
          <li key={label} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-muted">
              {i + 1}. {label}
            </p>
            <p className="mt-1 text-xl font-extrabold text-ink">{n(count)}</p>
          </li>
        ))}
      </ol>
      {!value.impressions && (
        <p className="mt-3 text-xs text-muted">
          Chưa có dữ liệu của tài khoản đồng ý chia sẻ trong nhóm ngày này.
        </p>
      )}
    </section>
  );
}
export default function FitMetrics() {
  const data = useLoad((s) => api<Summary>('/admin/fit-metrics', { signal: s }), 'fit-admin');
  return (
    <section className="tc-panel space-y-3" aria-label="Kết quả sử dụng gợi ý">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="tc-eyebrow text-brand">ĐO HIỆU QUẢ LUỒNG</p>
          <h1 className="tc-heading text-2xl">Từ gợi ý đến buổi học</h1>
        </div>
        <button
          type="button"
          className="tc-btn tc-btn-outline text-xs"
          disabled={data.pending}
          onClick={data.retry}
        >
          Làm mới số liệu
        </button>
      </div>
      <Feedback pending={data.pending} error={data.failure} retry={data.retry}>
        {data.value && (
          <>
            <Measure
              title="Nhóm đã qua cửa sổ gửi yêu cầu"
              description="30 ngày hiển thị, kết thúc ít nhất 7 ngày trước"
              value={data.value.mature}
            />
            <Measure
              title="Nhóm gần đây"
              description="Chưa qua hết cửa sổ gửi yêu cầu; không so sánh trực tiếp với nhóm trên"
              value={data.value.recent}
            />
            <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-muted">
              Chỉ đo tài khoản chủ động đồng ý, mỗi cặp tài khoản–gia sư tối đa một lượt mỗi ngày
              UTC. Yêu cầu phải đi từ thẻ gợi ý tương ứng trong vòng {data.value.attributionDays}{' '}
              ngày. Hoàn thành tính theo trạng thái hiện tại, có thể cập nhật về sau trong thời gian
              lưu {data.value.retentionDays} ngày. Đây là số đo luồng sử dụng, không phải độ chính
              xác thuật toán hoặc bằng chứng gợi ý gây ra kết quả.
            </p>
          </>
        )}
      </Feedback>
    </section>
  );
}
