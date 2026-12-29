import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type TutorPage, type User, type Catalog } from './api';
import { Feedback, TutorCard, useLoad, money } from './components';
import './ui-discovery.css';
import './ui-design-discovery.css';
import { SubjectIcon, buildSubjectMarks } from './SubjectIcon';
import { UiIcon } from './UiIcon';
import { entryFromSearch, recommendationFromSearch } from './market';
import {
  AssistantChip,
  AssistantReply,
  assistantExamples,
  assistantGreeting,
  useAssistant,
} from './AssistantChat';

export function MarketTitle({
  title,
  description,
  active,
  actionUrl,
}: {
  title: string;
  description: string;
  actionUrl?: string;
  active: '/tutors' | '/recommend' | '/assistant';
}) {
  const links = [
    ['/tutors', 'Danh sách gia sư'],
    ['/recommend', 'Gợi ý theo nhu cầu'],
    ['/assistant', 'Hỏi trợ lý'],
  ];
  const type =
    active === '/tutors'
      ? 'TÌM GIA SƯ'
      : active === '/recommend'
        ? 'GỢI Ý THEO TIÊU CHÍ'
        : 'TRỢ LÝ LEARNBRIDGE';
  return (
    <header className="tc-discovery-head">
      <nav className="tc-discovery-nav" aria-label="Khám phá LearnBridge">
        {links.map(([url, label]) => (
          <Link key={url} aria-current={active === url ? 'page' : undefined} to={url}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="tc-discovery-heading">
        <div>
          <p className="tc-discovery-kicker">{type}</p>
          <h1>{title}</h1>
          <p className="tc-discovery-lead">{description}</p>
        </div>
        {active !== '/assistant' && (
          <Link
            to={actionUrl || (active === '/recommend' ? '/tutors' : '/recommend')}
            className="tc-btn tc-btn-outline"
          >
            {active === '/recommend' ? 'Xem tất cả gia sư' : 'Tìm theo nhu cầu của bạn'}
          </Link>
        )}
      </div>
    </header>
  );
}
export function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={'tc-field ' + className}>
      {label}
      {children}
    </label>
  );
}
const sorts = {
  rating: 'Đánh giá cao nhất',
  price_asc: 'Học phí thấp trước',
  price_desc: 'Học phí cao trước',
  experience: 'Kinh nghiệm nhiều trước',
};
const filters = [
  'subjectId',
  'gradeId',
  'mode',
  'city',
  'minPrice',
  'maxPrice',
  'minRating',
  'minExperience',
] as const;
const labels: Record<string, string> = {
  q: 'Từ khóa',
  subjectId: 'Môn',
  gradeId: 'Cấp lớp',
  city: 'Khu vực',
  mode: 'Hình thức',
  minPrice: 'Từ',
  maxPrice: 'Đến',
  minRating: 'Đánh giá',
  minExperience: 'Kinh nghiệm',
};
const modeNames: Record<string, string> = { online: 'Trực tuyến', offline: 'Trực tiếp' };
const number = (x: string) => {
  const value = Number(x);
  return Number.isFinite(value) && value >= 0 ? value : 0;
};
function ChipSelect({
  name,
  label,
  value,
  children,
}: {
  name: string;
  label: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <label className="tc-filter-control" data-selected={!!value}>
      <span>{label}</span>
      <select name={name} aria-label={label} defaultValue={value}>
        {children}
      </select>
    </label>
  );
}

export function Search({ user }: { user: User | null }) {
  const [query, setQuery] = useSearchParams(),
    qs = query.toString();
  const meta = useLoad((s) => api<Catalog>('/meta', { signal: s }), 'search-meta');
  const results = useLoad(
    (s) => api<TutorPage>('/tutors' + (qs ? '?' + qs : ''), { signal: s }),
    qs + '|' + (user?.id || 0),
  );
  const [expanded, setExpanded] = useState(false);
  const [formError, setFormError] = useState('');
  const [shared, setShared] = useState<{ url: string; copied: boolean } | null>(null);
  const panelId = useId();
  const recLink = recommendationFromSearch(query),
    origin = entryFromSearch(query);
  const v = (key: string) => query.get(key) || '';
  const headingId = 'ket-qua';
  const subjectMarks = buildSubjectMarks(meta.value?.subjects || []);
  const topics = meta.value?.subjects || [];
  function topicLink(id?: number) {
    const next = new URLSearchParams(query);
    if (id) next.set('subjectId', String(id));
    else next.delete('subjectId');
    next.delete('page');
    const search = next.toString();
    return '/tutors' + (search ? '?' + search : '');
  }

  const shareUrl = new URL(origin.origin, window.location.origin).href;
  async function shareSearch() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShared({ url: shareUrl, copied: true });
    } catch {
      setShared({ url: shareUrl, copied: false });
    }
  }
  const findValues: Record<string, string> = {
    ...Object.fromEntries(filters.map((k) => [k, v(k)])),
    q: v('q'),
  };
  const tokens = (['q', ...filters] as const).filter((k) => !!findValues[k]);
  const renderToken = (k: (typeof tokens)[number]) => {
    const value = findValues[k];
    if (k === 'subjectId')
      return meta.value?.subjects.find((s) => String(s.id) === value)?.name || 'Môn #' + value;
    if (k === 'gradeId')
      return meta.value?.grades.find((s) => String(s.id) === value)?.name || 'Lớp #' + value;
    if (k === 'mode') return modeNames[value] || value;
    if (k === 'minPrice' || k === 'maxPrice') return money(number(value)) + '/buổi';
    if (k === 'minRating') return 'từ ' + value + ' sao';
    if (k === 'minExperience') return 'từ ' + value + ' năm';
    return value;
  };
  function update(next: URLSearchParams) {
    setFormError('');
    setQuery(next);
  }
  function remove(k: string) {
    const next = new URLSearchParams(query);
    next.delete(k);
    next.delete('page');
    update(next);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new URLSearchParams();
    new FormData(e.currentTarget).forEach((f, k) => {
      const entry = String(f).trim();
      if (entry) data.set(k, entry);
    });
    const priceMin = number(data.get('minPrice') || ''),
      priceMax = number(data.get('maxPrice') || '');
    if (priceMin && priceMax && priceMin > priceMax) {
      setFormError('Học phí tối thiểu không được lớn hơn tối đa.');
      setExpanded(true);
      return;
    }
    if (v('sort')) data.set('sort', v('sort'));
    setExpanded(false);
    update(data);
    requestAnimationFrame(() => document.getElementById(headingId)?.focus());
  }
  const sort = (s: string) => {
    const next = new URLSearchParams(query);
    if (s) next.set('sort', s);
    else next.delete('sort');
    next.delete('page');
    update(next);
  };
  const jump = (page: number) => {
    const next = new URLSearchParams(query);
    next.set('page', String(page));
    update(next);
    requestAnimationFrame(() => document.getElementById(headingId)?.focus());
  };
  return (
    <main id="main" className="tc-discovery tc-design-search">
      <div className="site-container tc-design-intro">
        <MarketTitle
          active="/tutors"
          actionUrl={recLink}
          title="Tìm gia sư phù hợp với bạn"
          description="Chọn môn học và ngân sách, rồi mở từng hồ sơ để xem lịch dạy thực tế."
        />
      </div>
      <div className="tc-design-catalog">
        <div className="site-container tc-design-catalog-inner">
          {!!topics.length && (
            <section className="tc-store-topics" aria-labelledby="tc-store-topics-title">
              <div className="tc-store-topics-intro">
                <h2 id="tc-store-topics-title">Khám phá theo môn</h2>
                <p>Đổi môn nhanh, giữ khu vực, học phí và các bộ lọc còn lại.</p>
              </div>
              <nav aria-label="Chọn nhanh môn học" className="tc-design-subjects">
                <Link
                  className="tc-store-topic"
                  to={topicLink()}
                  aria-current={!v('subjectId') ? true : undefined}
                  onClick={() => setFormError('')}
                >
                  <span className="tc-store-topic-icon">
                    <UiIcon name="search" size={21} />
                  </span>
                  <span>Tất cả môn</span>
                </Link>
                {topics.map((s) => (
                  <Link
                    key={s.id}
                    className="tc-store-topic"
                    to={topicLink(s.id)}
                    aria-current={String(s.id) === v('subjectId') ? true : undefined}
                    onClick={() => setFormError('')}
                  >
                    <span className="tc-store-topic-icon">
                      <SubjectIcon mark={subjectMarks.get(s.id)} />
                    </span>
                    <span>{s.name}</span>
                  </Link>
                ))}
              </nav>
            </section>
          )}
          <div className="tc38-search-workspace">
            <form
              key={qs}
              className="tc-search-form"
              aria-label="Tìm và lọc gia sư"
              onSubmit={submit}
              onReset={() => setFormError('')}
            >
              <div className="tc38-search-filter-title">
                <span>
                  <UiIcon name="search" size={17} />
                </span>
                <div>
                  <strong>Tiêu chí tìm kiếm</strong>
                  <small>Lọc danh sách gia sư</small>
                </div>
              </div>
              <div className="tc-search-keyword">
                <label className="tc-search-input">
                  <UiIcon name="search" size={20} />
                  <span className="sr-only">Tên gia sư hoặc môn học</span>
                  <input
                    name="q"
                    defaultValue={v('q')}
                    placeholder="Tên gia sư hoặc môn học"
                    maxLength={100}
                  />
                </label>
                <button className="tc-btn tc-btn-brand" type="submit">
                  Tìm gia sư
                </button>
                <button
                  type="button"
                  className="tc-btn tc-btn-outline tc-search-mobile-toggle"
                  aria-controls={panelId}
                  aria-expanded={expanded}
                  onClick={() => setExpanded((open) => !open)}
                >
                  {expanded ? 'Ẩn bộ lọc' : 'Bộ lọc'}{' '}
                  {filters.filter((k) => v(k)).length > 0 && (
                    <span className="tc-filter-count">{filters.filter((k) => v(k)).length}</span>
                  )}
                </button>
              </div>
              <div id={panelId} className="tc-search-filter-panel" data-open={expanded}>
                <p className="mp-filter-tip">
                  Chọn tiêu chí rồi bấm <strong>Áp dụng bộ lọc</strong> để cập nhật kết quả.
                </p>
                {meta.failure && <Feedback error={meta.failure} retry={meta.retry} />}
                <div className="tc-search-chips" aria-label="Bộ lọc nhanh">
                  <ChipSelect
                    name="subjectId"
                    label="Môn học"
                    value={v('subjectId')}
                    key={'subjects' + !!meta.value}
                  >
                    <option value="">Tất cả</option>
                    {meta.value?.subjects.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </ChipSelect>
                  <ChipSelect
                    name="gradeId"
                    label="Cấp lớp"
                    value={v('gradeId')}
                    key={'grades' + !!meta.value}
                  >
                    <option value="">Mọi lớp</option>
                    {meta.value?.grades.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </ChipSelect>
                  <ChipSelect name="mode" label="Hình thức" value={v('mode')}>
                    <option value="">Linh hoạt</option>
                    <option value="online">Trực tuyến</option>
                    <option value="offline">Trực tiếp</option>
                  </ChipSelect>
                  <ChipSelect
                    name="city"
                    label="Khu vực"
                    value={v('city')}
                    key={'cities' + !!meta.value}
                  >
                    <option value="">Mọi khu vực</option>
                    {meta.value?.cities?.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </ChipSelect>
                  <details className="tc-search-popover" open={!!formError || undefined}>
                    <summary>Học phí {v('minPrice') || v('maxPrice') ? '· đã chọn' : ''}</summary>
                    <div className="tc-search-popover-panel">
                      <Field label="Từ (đ/buổi)">
                        <input
                          name="minPrice"
                          type="number"
                          min={0}
                          max={10000000}
                          className="tc-input"
                          defaultValue={v('minPrice')}
                          placeholder="Không giới hạn"
                        />
                      </Field>
                      <Field label="Đến (đ/buổi)">
                        <input
                          name="maxPrice"
                          type="number"
                          min={0}
                          max={10000000}
                          className="tc-input"
                          defaultValue={v('maxPrice')}
                          placeholder="Không giới hạn"
                        />
                      </Field>
                    </div>
                  </details>
                  <details className="tc-search-popover">
                    <summary>
                      Lọc thêm {v('minRating') || v('minExperience') ? '· đã chọn' : ''}
                    </summary>
                    <div className="tc-search-popover-panel">
                      <Field label="Điểm đánh giá">
                        <select name="minRating" className="tc-input" defaultValue={v('minRating')}>
                          <option value="">Mọi điểm</option>
                          <option value="3">Từ 3 sao</option>
                          <option value="4">Từ 4 sao</option>
                          <option value="4.5">Từ 4,5 sao</option>
                        </select>
                      </Field>
                      <Field label="Kinh nghiệm">
                        <select
                          name="minExperience"
                          className="tc-input"
                          defaultValue={v('minExperience')}
                        >
                          <option value="">Mọi mức</option>
                          <option value="1">Từ 1 năm</option>
                          <option value="3">Từ 3 năm</option>
                          <option value="5">Từ 5 năm</option>
                        </select>
                      </Field>
                    </div>
                  </details>
                  <button className="tc-btn tc-btn-outline tc-search-apply" type="submit">
                    Áp dụng bộ lọc
                  </button>
                </div>
              </div>
              {formError && (
                <p role="alert" className="tc-danger">
                  {formError}
                </p>
              )}
            </form>
            <div className="tc38-search-col">
              {!!tokens.length && (
                <ul className="tc-search-active" aria-label="Bộ lọc đã áp dụng">
                  {tokens.map((k) => (
                    <li key={k}>
                      <button
                        type="button"
                        aria-label={'Xóa bộ lọc ' + labels[k] + ': ' + renderToken(k)}
                        onClick={() => remove(k)}
                      >
                        {k === 'subjectId' && (
                          <SubjectIcon small mark={subjectMarks.get(Number(findValues[k]))} />
                        )}
                        <span>
                          {labels[k]}: {renderToken(k)}
                        </span>
                        <span aria-hidden="true">×</span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      className="tc-clear-filters"
                      onClick={() => update(new URLSearchParams())}
                    >
                      Xóa tất cả
                    </button>
                  </li>
                </ul>
              )}
              <section className="tc-search-results" aria-labelledby={headingId}>
                <div className="tc-search-toolbar">
                  <div>
                    <h2 id={headingId} tabIndex={-1}>
                      Kết quả tìm kiếm
                    </h2>
                    <p aria-live="polite">
                      {results.pending
                        ? 'Đang tìm hồ sơ…'
                        : results.value
                          ? results.value.total + ' gia sư đáp ứng bộ lọc'
                          : 'Xem các hồ sơ đã duyệt'}
                    </p>
                  </div>
                  <div className="tc39-results-tools">
                    <button
                      className="tc-btn tc-btn-outline"
                      type="button"
                      onClick={() => void shareSearch()}
                    >
                      <UiIcon name="arrow" size={15} /> Sao chép liên kết
                    </button>
                    <label className="tc-search-order">
                      <span>Sắp xếp</span>
                      <select value={v('sort')} onChange={(e) => sort(e.target.value)}>
                        <option value="">Mặc định</option>
                        {Object.entries(sorts).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                {shared?.url === shareUrl &&
                  (shared.copied ? (
                    <p className="tc39-share-note" role="status">
                      Đã sao chép liên kết cùng bộ lọc đang áp dụng.
                    </p>
                  ) : (
                    <label className="tc39-share-note">
                      Chọn và sao chép liên kết tìm kiếm
                      <input
                        className="tc-input"
                        value={shareUrl}
                        readOnly
                        onFocus={(e) => e.currentTarget.select()}
                      />
                    </label>
                  ))}
                <Feedback pending={results.pending} error={results.failure} retry={results.retry}>
                  {results.value && (
                    <>
                      {results.value.items.length ? (
                        <div className="tc-search-list">
                          {results.value.items.map((t) => (
                            <TutorCard
                              tutor={t}
                              user={user}
                              variant="search"
                              origin={origin}
                              key={t.id}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="tc-discovery-empty">
                          <h3>Không tìm thấy gia sư</h3>
                          <p>
                            Thử bỏ một tiêu chí, hoặc chuyển sang gợi ý để phân biệt yêu cầu bắt
                            buộc và ưu tiên.
                          </p>
                          <div>
                            <button
                              type="button"
                              className="tc-btn tc-btn-outline"
                              onClick={() => update(new URLSearchParams())}
                            >
                              Đặt lại bộ lọc
                            </button>
                            <Link to={recLink} className="tc-btn tc-btn-brand">
                              Gợi ý theo nhu cầu
                            </Link>
                          </div>
                        </div>
                      )}
                      {results.value.pages > 1 && (
                        <nav aria-label="Phân trang" className="tc-search-pager">
                          <button
                            className="tc-btn tc-btn-outline"
                            type="button"
                            disabled={results.value.page <= 1}
                            onClick={() => jump(results.value!.page - 1)}
                          >
                            ← Trước
                          </button>
                          <span>
                            Trang {results.value.page} / {results.value.pages}
                          </span>
                          <button
                            className="tc-btn tc-btn-outline"
                            type="button"
                            disabled={results.value.page >= results.value.pages}
                            onClick={() => jump(results.value!.page + 1)}
                          >
                            Sau →
                          </button>
                        </nav>
                      )}
                    </>
                  )}
                </Feedback>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
export function Assistant({ user }: { user: User | null }) {
  return <AssistantPage key={user?.id ?? 'guest'} />;
}
function AssistantPage() {
  const chat = useAssistant();
  return (
    <main id="main" className="tc-market tc38-assistant tc-design-assistant">
      <div className="site-container">
        <MarketTitle
          active="/assistant"
          title="Trợ lý tìm gia sư"
          description="Mô tả nhu cầu bằng tiếng Việt để tìm gia sư phù hợp, không cần chọn từng bộ lọc."
        />
        <section className="tc-panel tc38-assistant-room mx-auto max-w-4xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="tc-heading text-lg">Hỏi theo nhu cầu của bạn</h2>
              <p className="text-xs text-muted">
                Bạn có thể bổ sung môn, lớp hoặc học phí ở câu tiếp theo. Không nhập mật khẩu hoặc
                thông tin cá nhân.
              </p>
            </div>
            <button className="tc-btn tc-btn-outline text-xs" type="button" onClick={chat.reset}>
              Xóa cuộc trò chuyện
            </button>
          </div>
          <div
            role="log"
            aria-live="polite"
            aria-label="Cuộc trò chuyện với trợ lý"
            className="tc38-conversation space-y-5"
          >
            {!chat.turns.length && (
              <div className="space-y-2">
                <p className="text-sm">{assistantGreeting}</p>
                <div className="flex flex-wrap gap-2">
                  {assistantExamples.map((s) => (
                    <AssistantChip key={s} text={s} onClick={() => void chat.send(s)} />
                  ))}
                </div>
              </div>
            )}
            {chat.turns.map((turn, i) => (
              <article className="space-y-2" key={i}>
                <p className="ml-auto w-fit max-w-[85%] break-words whitespace-pre-wrap tc-design-chat-user px-4 py-2">
                  {turn.message}
                </p>
                {turn.result && (
                  <AssistantReply
                    wide
                    result={turn.result}
                    pending={chat.pending}
                    send={chat.send}
                  />
                )}
              </article>
            ))}
            {chat.pending && (
              <p className="text-sm text-slate-600" role="status">
                Đang trả lời…
              </p>
            )}
            {chat.error && (
              <p className="text-sm text-red-800" role="alert">
                {chat.error}
              </p>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void chat.send(chat.draft);
            }}
            className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"
          >
            <Field label="Bạn muốn học gì?">
              <textarea
                rows={2}
                maxLength={500}
                required
                className="tc-input"
                placeholder="Ví dụ: Gia sư Toán lớp 9 ở Trà Vinh, dưới 150.000 đ/buổi."
                value={chat.draft}
                onChange={(e) => chat.setDraft(e.target.value)}
              />
            </Field>
            <button
              type="submit"
              className="tc-btn tc-btn-brand"
              disabled={chat.pending || !chat.draft.trim()}
            >
              Gửi
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
