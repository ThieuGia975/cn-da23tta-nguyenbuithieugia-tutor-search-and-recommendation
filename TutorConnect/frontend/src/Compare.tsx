import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type Tutor } from './api';
import { Avatar, Feedback, useLoad, modeLabel, money, DAYS, SLOTS } from './components';
import './ui-discovery.css';
import './ui-design-discovery.css';

type CompareResult = { items: Tutor[]; missingIds: number[] };
type ResultPage = { items: Tutor[] };
type Spec = { label: string; key: (t: Tutor) => string; value: (t: Tutor) => ReactNode };
const selectedIds = (value: string | null) =>
  [
    ...new Set(
      (value || '')
        .split(',')
        .filter((x) => /^\d{1,10}$/.test(x))
        .map(Number)
        .filter((n) => n >= 1 && n <= 2147483647),
    ),
  ].slice(0, 3);
const text = (value: unknown) =>
  value === undefined || value === null || value === '' ? 'Chưa cập nhật' : String(value);
const slotKey = (v: { day: number; slot: string }) => v.day + '-' + v.slot;
function scheduleLabel(v: { day: number; slot: string }) {
  return (
    (DAYS.find(([id]) => id === v.day)?.[1] || '') +
    ' · ' +
    (SLOTS.find(([id]) => id === v.slot)?.[1] || v.slot)
  );
}
function values(items: string[]) {
  return items.length ? (
    <ul className="tc-spec-chips">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  ) : (
    'Chưa cập nhật'
  );
}
export function compareUrl(id: number) {
  return '/compare?ids=' + id;
}
export default function Compare() {
  const [params, setParams] = useSearchParams();
  const selected = selectedIds(params.get('ids'));
  const [query, setQuery] = useState(''),
    [draft, setDraft] = useState(''),
    [different, setDifferent] = useState(false),
    [picker, setPicker] = useState(selected.length < 2);
  const comparison = useLoad(
    (signal) =>
      selected.length
        ? api<CompareResult>('/compare?ids=' + selected.join(','), { signal })
        : Promise.resolve<CompareResult>({ items: [], missingIds: [] }),
    selected.join(','),
  );
  const list = useLoad(
    (signal) =>
      picker
        ? api<ResultPage>('/tutors?q=' + encodeURIComponent(query), { signal })
        : Promise.resolve({ items: [] }),
    String(picker) + '|' + query,
  );
  const shown = comparison.value?.items || [];
  const scrollBox = useRef<HTMLDivElement>(null);
  const [column, setColumn] = useState({
    active: 0,
    hasOverflow: false,
    atStart: true,
    atEnd: true,
  });
  function columns(box: HTMLDivElement) {
    const left =
      box.getBoundingClientRect().left +
      (box.querySelector('thead .tc-spec-fixed')?.getBoundingClientRect().width || 0);
    return [...box.querySelectorAll<HTMLElement>('thead .tc-spec-profile')].map(
      (th) => box.scrollLeft + th.getBoundingClientRect().left - left,
    );
  }
  function measure(box: HTMLDivElement) {
    const max = box.scrollWidth - box.clientWidth,
      offsets = columns(box);
    const hasOverflow = max > 4,
      atStart = box.scrollLeft < 4,
      atEnd = max - box.scrollLeft < 4;
    let active = 0;
    if (hasOverflow && atEnd) active = Math.max(0, offsets.length - 1);
    else
      for (let i = 1; i < offsets.length; i++)
        if (Math.abs(box.scrollLeft - offsets[i]) < Math.abs(box.scrollLeft - offsets[active]))
          active = i;
    setColumn((old) =>
      old.active === active &&
      old.hasOverflow === hasOverflow &&
      old.atStart === atStart &&
      old.atEnd === atEnd
        ? old
        : { active, hasOverflow, atStart, atEnd },
    );
  }
  function moveColumn(delta: number) {
    const box = scrollBox.current;
    if (!box) return;
    const offsets = columns(box),
      max = box.scrollWidth - box.clientWidth;
    const next = Math.min(offsets.length - 1, Math.max(0, column.active + delta));
    const left = next === offsets.length - 1 ? max : Math.min(max, Math.max(0, offsets[next] || 0));
    box.scrollTo({
      left,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }
  useEffect(() => {
    const box = scrollBox.current;
    if (!box) return;
    const sync = () => measure(box);
    sync();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }
    const observer = new ResizeObserver(sync);
    observer.observe(box);
    const table = box.querySelector('table');
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [shown.map((t) => t.id).join(','), different]);

  function select(ids: number[]) {
    const q = new URLSearchParams();
    if (ids.length) q.set('ids', ids.join(','));
    setParams(q);
    if (ids.length < 2) setPicker(true);
  }
  const add = (id: number) => {
    if (!selected.includes(id) && selected.length < 3) select([...selected, id]);
  };
  const priceMin = Math.min(...shown.map((t) => t.price).filter((n) => n > 0)),
    numKnown = shown.filter((t) => t.price > 0).length;
  const common =
    shown.length >= 2
      ? (shown[0].availability || []).filter((a) =>
          shown.every((t) => t.availability?.some((b) => slotKey(a) === slotKey(b))),
        )
      : [];
  const groups: { name: string; specs: Spec[] }[] = [
    {
      name: 'Chi phí và hình thức',
      specs: [
        {
          label: 'Học phí tham chiếu / buổi 60 phút',
          key: (t) => String(t.price),
          value: (t) =>
            t.price > 0 ? (
              <>
                <strong className="tc-spec-price">
                  {t.priceScope === 'minimum' ? 'Từ ' : ''}
                  {money(t.price)}
                </strong>
                {numKnown >= 2 && t.price === priceMin && shown.some((x) => x.price > priceMin) && (
                  <span className="tc-spec-tag">Mức khởi điểm thấp nhất</span>
                )}
              </>
            ) : (
              'Chưa cập nhật'
            ),
        },
        {
          label: 'Hình thức học',
          key: (t) => String(t.mode),
          value: (t) => modeLabel(t.mode) || 'Chưa cập nhật',
        },
        {
          label: 'Khu vực',
          key: (t) => [t.city, t.district].join('|'),
          value: (t) => [t.city, t.district].filter(Boolean).join(' · ') || 'Chưa cập nhật',
        },
      ],
    },
    {
      name: 'Nội dung và kinh nghiệm',
      specs: [
        {
          label: 'Môn dạy',
          key: (t) => [...t.subjects].sort().join('|'),
          value: (t) => values(t.subjects),
        },
        {
          label: 'Cấp lớp',
          key: (t) => [...t.grades].sort().join('|'),
          value: (t) => values(t.grades),
        },
        {
          label: 'Kinh nghiệm',
          key: (t) => String(t.experience),
          value: (t) => (t.experience === undefined ? 'Chưa cập nhật' : t.experience + ' năm'),
        },
        { label: 'Học vấn', key: (t) => text(t.education), value: (t) => text(t.education) },
        {
          label: 'Xác minh hồ sơ',
          key: (t) => String(!!t.verified),
          value: (t) =>
            t.verified ? (
              <span className="tc-spec-tag">Đã xác minh minh chứng</span>
            ) : (
              'Chưa có nhãn xác minh'
            ),
        },
        {
          label: 'Nội dung học thử',
          key: (t) => String(t.mediaCount || 0),
          value: (t) =>
            t.mediaCount ? (
              <Link to={'/tutors/' + t.id + '#hoc-thu'}>{t.mediaCount} nội dung miễn phí →</Link>
            ) : (
              'Chưa có nội dung công khai'
            ),
        },
        {
          label: 'Đánh giá',
          key: (t) => [t.rating, t.reviews].join('|'),
          value: (t) =>
            t.reviews ? (
              <>
                <strong>{Number(t.rating).toFixed(1)}/5</strong> · {t.reviews} đánh giá
              </>
            ) : (
              'Chưa có đánh giá'
            ),
        },
      ],
    },
    {
      name: 'Khả năng sắp lịch',
      specs: [
        {
          label: 'Lịch rảnh theo tuần',
          key: (t) => (t.availability || []).map(slotKey).sort().join('|'),
          value: (t) =>
            t.availability?.length ? (
              <ul className="tc-spec-schedule">
                {DAYS.map(([day, label]) => {
                  const slots = t.availability
                    .filter((a) => a.day === day)
                    .map((a) => SLOTS.find(([id]) => id === a.slot)?.[1] || a.slot);
                  return slots.length ? (
                    <li key={day}>
                      <strong>{label}:</strong> {slots.join(', ')}
                    </li>
                  ) : null;
                })}
              </ul>
            ) : (
              'Chưa khai báo'
            ),
        },
      ],
    },
  ];
  const rows = groups
    .map((g) => ({
      ...g,
      specs:
        different && shown.length >= 2
          ? g.specs.filter((f) => new Set(shown.map(f.key)).size > 1)
          : g.specs,
    }))
    .filter((g) => g.specs.length);
  return (
    <main id="main" className="tc-discovery tc-design-compare">
      <div className="site-container tc-discovery-content">
        <header className="tc-compare-hero">
          <Link to="/tutors" className="tc-discovery-back">
            ← Danh sách gia sư
          </Link>
          <p className="tc-discovery-kicker">ĐỐI CHIẾU HỒ SƠ</p>
          <h1>So sánh gia sư</h1>
          <p>
            Đặt tối đa ba hồ sơ cạnh nhau. So học phí, kinh nghiệm và lịch dạy trước khi gửi yêu
            cầu.
          </p>
          <div className="tc-compare-summary">
            <span>
              <strong>{selected.length}/3</strong> hồ sơ đã chọn
            </span>
            <span>Liên kết này giữ các lựa chọn của bạn</span>
          </div>
        </header>
        <section className="tc-compare-main" aria-label="Danh sách so sánh">
          <div className="tc-compare-toolbar">
            <div>
              <h2>Bảng thông tin gia sư</h2>
              <p>
                {shown.length >= 2
                  ? 'Đọc từng hàng để tìm điểm khác biệt.'
                  : shown.length
                    ? 'Thêm ít nhất một hồ sơ để đối chiếu.'
                    : 'Chọn hồ sơ để bắt đầu.'}
              </p>
            </div>
            <div className="tc-compare-controls">
              <label>
                <input
                  type="checkbox"
                  checked={different}
                  disabled={shown.length < 2}
                  onChange={(e) => setDifferent(e.target.checked)}
                />{' '}
                Chỉ hiện điểm khác nhau
              </label>
              <button
                className="tc-btn tc-btn-outline"
                type="button"
                aria-expanded={picker}
                aria-controls="tc-compare-picker"
                onClick={() => setPicker((v) => !v)}
              >
                {picker ? 'Ẩn tìm hồ sơ' : '+ Thêm hồ sơ'}
              </button>
              {selected.length > 0 && (
                <button className="tc-btn tc-btn-outline" type="button" onClick={() => select([])}>
                  Xóa danh sách
                </button>
              )}
            </div>
          </div>
          <Feedback
            pending={comparison.pending}
            error={comparison.failure}
            retry={comparison.retry}
          >
            {!!comparison.value?.missingIds.length && (
              <p role="status" className="tc-compare-alert">
                Một số hồ sơ không còn công khai.{' '}
                <button
                  type="button"
                  onClick={() =>
                    select(selected.filter((id) => !comparison.value?.missingIds.includes(id)))
                  }
                >
                  Bỏ hồ sơ không khả dụng
                </button>
                .
              </p>
            )}
            {shown.length > 0 ? (
              <>
                <p className="tc-compare-scrollhint">
                  Vuốt ngang hoặc dùng phím mũi tên để xem hết bảng. Cột tiêu chí luôn ở bên trái.
                </p>
                {shown.length > 1 && column.hasOverflow && (
                  <div className="tc-store-compare-nav" aria-label="Di chuyển giữa các hồ sơ">
                    <span role="status" aria-live="polite">
                      Hồ sơ {column.active + 1}/{shown.length} · {shown[column.active]?.name}
                    </span>
                    <div>
                      <button
                        type="button"
                        aria-label="Xem cột hồ sơ trước"
                        aria-controls="tc-spec-table-area"
                        aria-disabled={column.atStart}
                        onClick={() => {
                          if (!column.atStart) moveColumn(-1);
                        }}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label="Xem cột hồ sơ tiếp theo"
                        aria-controls="tc-spec-table-area"
                        aria-disabled={column.atEnd}
                        onClick={() => {
                          if (!column.atEnd) moveColumn(1);
                        }}
                      >
                        →
                      </button>
                    </div>
                  </div>
                )}
                <div
                  className="tc-spec-scroll"
                  id="tc-spec-table-area"
                  ref={scrollBox}
                  onScroll={(e) => measure(e.currentTarget)}
                  tabIndex={0}
                  role="region"
                  aria-label="Bảng đối chiếu hồ sơ gia sư"
                >
                  <table className="tc-spec-table">
                    <caption className="sr-only">
                      Tiêu chí và thông tin công khai của các gia sư được chọn
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="tc-spec-fixed">
                          Tiêu chí
                        </th>
                        {shown.map((t) => (
                          <th scope="col" className="tc-spec-profile" key={t.id}>
                            <div>
                              <Avatar name={t.name} src={t.avatar} />
                              <Link to={'/tutors/' + t.id}>{t.name}</Link>
                            </div>
                            <p>{t.occupation || t.education || 'Gia sư LearnBridge'}</p>
                            <button
                              type="button"
                              aria-label={'Bỏ khỏi bảng: ' + t.name}
                              onClick={() => select(selected.filter((id) => id !== t.id))}
                            >
                              Bỏ khỏi bảng
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {rows.map((g) => (
                      <tbody key={g.name} aria-label={g.name}>
                        <tr className="tc-spec-section">
                          <th className="tc-spec-fixed" scope="rowgroup">
                            {g.name}
                          </th>
                          {shown.map((t) => (
                            <td key={t.id} aria-hidden="true" />
                          ))}
                        </tr>
                        {g.specs.map((f) => (
                          <tr key={f.label}>
                            <th scope="row" className="tc-spec-fixed">
                              {f.label}
                            </th>
                            {shown.map((t) => (
                              <td key={t.id}>{f.value(t)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    ))}
                    <tfoot>
                      <tr>
                        <th scope="row" className="tc-spec-fixed">
                          Bước tiếp theo
                        </th>
                        {shown.map((t) => (
                          <td key={t.id}>
                            <Link
                              className="tc-btn tc-btn-brand"
                              to={'/tutors/' + t.id + '#dat-lich'}
                            >
                              Kiểm tra giờ học →
                            </Link>
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {different && !rows.length && (
                  <p className="tc-compare-scrollhint">
                    Thông tin trong các nhóm tiêu chí đang giống nhau.
                  </p>
                )}
                {shown.length >= 2 && (
                  <section className="tc-compare-common">
                    <h3>Khung giờ theo tuần trùng nhau</h3>
                    {common.length ? (
                      values(common.map(scheduleLabel))
                    ) : (
                      <p>Chưa có khung giờ trùng nhau trong hồ sơ.</p>
                    )}
                    <p>
                      Lịch tuần chưa phản ánh chỗ trống từng ngày. Mở hồ sơ để kiểm tra ngày học cụ
                      thể.
                    </p>
                  </section>
                )}
              </>
            ) : (
              <div className="tc-discovery-empty tc-compare-empty">
                <h3>Chưa có hồ sơ trong bảng</h3>
                <p>Tìm theo tên hoặc môn dạy bên dưới, hoặc mở một thẻ gia sư từ trang tìm kiếm.</p>
                <div>
                  <Link to="/tutors" className="tc-btn tc-btn-outline">
                    Xem danh sách gia sư
                  </Link>
                </div>
              </div>
            )}
          </Feedback>
        </section>
        <section className="tc-compare-picker" id="tc-compare-picker" hidden={!picker}>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setQuery(draft.trim());
            }}
          >
            <div>
              <h2>Tìm hồ sơ để thêm</h2>
              <p>
                {selected.length >= 3
                  ? 'Đã đủ ba hồ sơ. Bỏ một hồ sơ để thêm hồ sơ khác.'
                  : 'Có thể tìm theo tên gia sư hoặc môn học.'}
              </p>
            </div>
            <label className="tc-search-input">
              <span aria-hidden="true">⌕</span>
              <span className="sr-only">Tên gia sư hoặc môn học</span>
              <input
                value={draft}
                maxLength={100}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Tên gia sư hoặc môn học"
              />
            </label>
            <button className="tc-btn tc-btn-brand" type="submit">
              Tìm hồ sơ
            </button>
          </form>
          <Feedback pending={list.pending} error={list.failure} retry={list.retry}>
            <ul className="tc-compare-candidates">
              {list.value?.items.map((t) => (
                <li key={t.id}>
                  <Avatar name={t.name} src={t.avatar} />
                  <div>
                    <Link to={'/tutors/' + t.id}>{t.name}</Link>
                    <p>
                      {t.subjects.slice(0, 2).join(' · ') || modeLabel(t.mode)}
                      {t.price ? ' · ' + money(t.price) + '/buổi' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={(selected.includes(t.id) ? 'Bỏ ' : 'Thêm ') + t.name}
                    className="tc-btn tc-btn-outline"
                    disabled={!selected.includes(t.id) && selected.length >= 3}
                    onClick={() =>
                      selected.includes(t.id)
                        ? select(selected.filter((id) => id !== t.id))
                        : add(t.id)
                    }
                  >
                    {selected.includes(t.id) ? 'Bỏ chọn' : '+ Thêm'}
                  </button>
                </li>
              ))}
            </ul>
            {list.value && !list.value.items.length && <p>Không tìm thấy hồ sơ phù hợp.</p>}
          </Feedback>
        </section>
      </div>
    </main>
  );
}
