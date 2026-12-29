import { useId } from 'react';
import { Link } from 'react-router-dom';
import { UiIcon, type IconName } from './UiIcon';
import './ui-overview-v35.css';

type Role = 'student' | 'tutor';
type Month = { label: string; count: number };
const statuses = [
  ['pending', 'Chờ phản hồi', 'var(--color-muted)'],
  ['accepted', 'Đã xác nhận', 'var(--color-cyan)'],
  ['completed', 'Đã hoàn thành', 'var(--color-mint)'],
  ['cancelled', 'Đã hủy', 'var(--color-rule)'],
  ['rejected', 'Đã từ chối', 'var(--color-footer)'],
] as const;
const number = new Intl.NumberFormat('vi-VN');
const labelNumber = (value: number) => number.format(value);
const count = (n: number | undefined) => Math.max(0, Number(n) || 0);

export function OverviewMetrics({ role, counts }: { role: Role; counts: Record<string, number> }) {
  const isStudent = role === 'student';
  const cards: { title: string; count: number; desc: string; icon: IconName; to: string }[] = [
    {
      title: 'Chờ phản hồi',
      count: count(counts.pending),
      desc: isStudent ? 'Đang chờ gia sư trả lời' : 'Yêu cầu cần bạn xem',
      icon: 'clock',
      to: '/' + role + '/bookings',
    },
    {
      title: 'Đã xác nhận',
      count: count(counts.accepted),
      desc: 'Trạng thái hiện tại của yêu cầu',
      icon: 'calendar',
      to: '/' + role + '/bookings',
    },
    {
      title: 'Đã hoàn thành',
      count: count(counts.completed),
      desc: 'Yêu cầu có trạng thái hoàn thành',
      icon: 'book',
      to: '/' + role + '/journal',
    },
    isStudent
      ? {
          title: 'Gia sư đã lưu',
          count: count(counts.favorites),
          desc: 'Danh sách yêu thích của bạn',
          icon: 'heart',
          to: '/student/favorites',
        }
      : {
          title: 'Lượt đánh giá',
          count: count(counts.reviews),
          desc: 'Số đánh giá trên hồ sơ',
          icon: 'star',
          to: '/tutor/profile',
        },
  ];
  return (
    <section className="ov35-metrics" aria-label="Chỉ số tổng quan">
      {cards.map((card) => (
        <Link key={card.title} to={card.to} className="ov35-metric">
          <div className="ov35-metric-top">
            <span className="ov35-icon">
              <UiIcon name={card.icon} />
            </span>
            <UiIcon name="chevron" size={15} />
          </div>
          <p>{card.title}</p>
          <strong>{labelNumber(card.count)}</strong>
          <small>{card.desc}</small>
        </Link>
      ))}
    </section>
  );
}

function VolumeChart({ months }: { months: Month[] }) {
  const id = useId(),
    max = Math.max(0, ...months.map((m) => count(m.count))),
    total = months.reduce((n, m) => n + count(m.count), 0);
  return (
    <section aria-labelledby={id} className="ov35-panel">
      <div className="ov35-card-title">
        <div>
          <span>HOẠT ĐỘNG</span>
          <h2 id={id}>Yêu cầu học theo tháng</h2>
        </div>
        <strong>{labelNumber(total)}</strong>
      </div>
      <p className="ov35-description">
        Số yêu cầu theo tháng tạo, gồm tháng hiện tại và 5 tháng trước.
      </p>
      {!months.length || max === 0 ? (
        <p className="ov35-empty">Chưa có yêu cầu học trong giai đoạn này.</p>
      ) : (
        <ol className="ov35-bars">
          {months.map((m) => (
            <li
              key={m.label}
              aria-label={m.label + ': ' + labelNumber(count(m.count)) + ' yêu cầu'}
            >
              <b aria-hidden="true">{labelNumber(count(m.count))}</b>
              <div className="ov35-bar-track" aria-hidden="true">
                <i style={{ height: (count(m.count) / max) * 100 + '%' }} />
              </div>
              <span aria-hidden="true">{m.label}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function StatusChart({ counts }: { counts: Record<string, number> }) {
  const id = useId(),
    slices = statuses.map(([k, title, color]) => ({ title, color, value: count(counts[k]) }));
  const total = slices.reduce((n, s) => n + s.value, 0);
  let start = 0;
  const gradient = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const end = start + (s.value / total) * 100;
      const arc = s.color + ' ' + start + '% ' + end + '%';
      start = end;
      return arc;
    })
    .join(', ');
  return (
    <section className="ov35-panel" aria-labelledby={id}>
      <div className="ov35-card-title">
        <div>
          <span>PHÂN BỐ</span>
          <h2 id={id}>Trạng thái yêu cầu</h2>
        </div>
      </div>
      <p className="ov35-description">Trạng thái hiện tại của toàn bộ yêu cầu trên tài khoản.</p>
      {!total ? (
        <p className="ov35-empty">Chưa có yêu cầu để phân loại.</p>
      ) : (
        <div className="ov35-distribution">
          <div
            className="ov35-donut"
            aria-hidden="true"
            style={{ background: 'conic-gradient(' + gradient + ')' }}
          >
            <div>
              <strong>{labelNumber(total)}</strong>
              <small>Yêu cầu</small>
            </div>
          </div>
          <ul className="ov35-legend" aria-label={'Tổng ' + labelNumber(total) + ' yêu cầu'}>
            {slices.map((s) => (
              <li key={s.title}>
                <i style={{ background: s.color }} aria-hidden="true" />
                <span>{s.title}</span>
                <b>{labelNumber(s.value)}</b>
                <small>({labelNumber(Math.round((100 * s.value) / total))}%)</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function OverviewCharts({
  counts,
  months,
}: {
  counts: Record<string, number>;
  months: Month[];
}) {
  return (
    <div className="ov35-chart-grid">
      <VolumeChart months={months} />
      <StatusChart counts={counts} />
    </div>
  );
}
