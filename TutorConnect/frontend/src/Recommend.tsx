import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  api,
  errorText,
  json,
  type Availability,
  type Catalog,
  type MustKey,
  type Recommendation,
  type Tutor,
  type User,
} from './api';
import { Feedback, SlotsGrid, TutorCard, money, useLoad } from './components';
import { Field, MarketTitle } from './Explore';
import './ui-discovery.css';
import type { MarketEntry } from './market';

type Criteria = {
  subjectIds: number[];
  gradeId?: number;
  city?: string;
  mode?: string;
  budget?: number;
  availability: Availability[];
  goal?: string;
};
const blank: Criteria = { subjectIds: [], availability: [] };
const keyLabel: Record<MustKey, string> = {
  subject: 'Môn học',
  grade: 'Cấp lớp',
  mode: 'Hình thức',
  city: 'Khu vực',
  budget: 'Học phí tối đa',
  availability: 'Khung giờ rảnh',
};
type PersonalPrefs = {
  focus: 'none' | 'ielts';
  historyEnabled: boolean;
  collaborativeEnabled: boolean;
  viewDays: number;
  retentionDays: number;
};
const initialMust: MustKey[] = ['subject', 'grade', 'mode'];
const defaultPrefs: PersonalPrefs = {
  focus: 'none',
  historyEnabled: false,
  collaborativeEnabled: false,
  viewDays: 0,
  retentionDays: 30,
};
const safeId = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 2147483647;
function prefilled(raw: string | null) {
  if (!raw || raw.length > 2600) return;
  try {
    const x = JSON.parse(raw);
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    const subjectIds: number[] = Array.isArray(x.subjectIds)
      ? [...new Set<number>(x.subjectIds.filter(safeId))].slice(0, 30)
      : [];
    const availability: Availability[] = Array.isArray(x.availability)
      ? x.availability
          .filter(
            (y: any) =>
              y &&
              Number.isInteger(y.day) &&
              y.day >= 2 &&
              y.day <= 8 &&
              ['morning', 'afternoon', 'evening'].includes(y.slot),
          )
          .slice(0, 21)
          .map((y: any) => ({ day: y.day, slot: y.slot }))
      : [];
    const criteria: Criteria = { subjectIds, availability };
    if (safeId(x.gradeId)) criteria.gradeId = x.gradeId;
    if (typeof x.city === 'string' && x.city.length <= 100 && /^[\p{L}\p{M}. -]+$/u.test(x.city))
      criteria.city = x.city;
    if (['online', 'offline', 'both'].includes(x.mode)) criteria.mode = x.mode;
    if (Number.isInteger(x.budget) && x.budget > 0 && x.budget <= 100000000)
      criteria.budget = x.budget;
    if (x.goal === 'IELTS' || x.goal === 'TOEIC') criteria.goal = x.goal;
    const keys = new Set(Object.keys(keyLabel));
    const must: MustKey[] = Array.isArray(x.must)
      ? [...new Set<MustKey>(x.must.filter((k: unknown) => typeof k === 'string' && keys.has(k)))]
      : initialMust;
    if (
      criteria.subjectIds.length ||
      criteria.availability.length ||
      criteria.gradeId ||
      criteria.city ||
      criteria.mode ||
      criteria.budget ||
      criteria.goal
    )
      return { criteria, must };
  } catch {
    /* ignore invalid shared criteria */
  }
}
const strategyLabel = (s: string) =>
  s.includes('python')
    ? 'Xếp hạng bằng dịch vụ gợi ý'
    : s.includes('popular')
      ? 'Gợi ý phổ biến'
      : 'Xếp hạng theo tiêu chí';
type Compare = {
  a: {
    budget: number;
    total: number;
    items: { id: number; name: string; price: number; score: number }[];
  };
  b: {
    budget: number;
    total: number;
    items: { id: number; name: string; price: number; score: number }[];
  };
  added: { id: number; name: string; why: string }[];
  removed: { id: number; name: string; why: string }[];
  moved: { id: number; name: string; from: number; to: number; why: string }[];
  explanation: string;
  budgetIsHard: boolean;
};

const feedbackReasons = [
  ['price', 'Học phí'],
  ['schedule', 'Khung giờ'],
  ['style', 'Cách dạy hoặc mục tiêu học'],
  ['location', 'Khu vực hoặc hình thức học'],
  ['other', 'Lý do khác'],
] as const;
type FitReason = (typeof feedbackReasons)[number][0];
type RankingMode = 'hybrid' | 'criteria';
type RankExplanation = {
  base: number;
  interest: number;
  historyBonus: number;
  historyWeight: number;
  collaborativeBonus: number;
  feedbackPenalty: number;
  adjusted: number;
  interestPriority: number;
  examTier: number;
  order: 'score-first' | 'interest-first';
};
type FitTutor = Tutor & {
  rankExplanation?: RankExplanation;
  contextReasons?: string[];
  fitToken?: string;
  fitFeedback?: { reason: FitReason; adjustment: number };
};
type FitResult = Omit<Recommendation, 'items'> & {
  items: FitTutor[];
  rankingMode?: RankingMode;
  poolLimit?: number;
  poolTruncated?: boolean;
  personalization?: {
    focus: string | null;
    historyUsed: boolean;
    explicit: boolean;
    exploring: boolean;
    collaborativeStatus?: 'off' | 'need-anchor' | 'insufficient' | 'applied' | 'unavailable';
  };
  fit?: { consent: boolean; adjustment: number };
};
type FitProfile = {
  consent: boolean;
  feedback: { tutorId: number; name: string | null; reason: FitReason }[];
};
const fitLabel = (reason: FitReason) =>
  feedbackReasons.find(([key]) => key === reason)?.[1] || 'Lý do khác';
function FitCard({
  tutor,
  user,
  track,
  onChanged,
  origin,
  mode,
}: {
  tutor: FitTutor;
  mode: RankingMode;
  origin?: MarketEntry;
  user: User | null;
  track: boolean;
  onChanged: () => Promise<void>;
}) {
  const target = useRef<HTMLDivElement>(null),
    reported = useRef('');
  const [editing, setEditing] = useState(false),
    [reason, setReason] = useState<FitReason>('schedule'),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  const token = track ? tutor.fitToken : undefined;
  function report() {
    if (!token || reported.current === token) return;
    reported.current = token;
    void api('/fit/impressions', {
      ...json('POST', { tutorId: tutor.id, token }),
      keepalive: true,
    }).catch(() => {
      if (reported.current === token) reported.current = '';
    });
  }
  useEffect(() => {
    if (!token || !target.current || typeof IntersectionObserver === 'undefined') return;
    let visible = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (timer) clearTimeout(timer);
      if (!visible || document.visibilityState !== 'visible') return;
      timer = setTimeout(() => {
        if (visible && document.visibilityState === 'visible') report();
      }, 700);
    };
    const watcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
        check();
      },
      { threshold: 0.35 },
    );
    watcher.observe(target.current);
    document.addEventListener('visibilitychange', check);
    return () => {
      if (timer) clearTimeout(timer);
      watcher.disconnect();
      document.removeEventListener('visibilitychange', check);
    };
  }, [token, tutor.id]);
  async function save(clear = false) {
    setBusy(true);
    setErr('');
    try {
      await api(
        '/fit/feedback/' + tutor.id,
        clear ? { method: 'DELETE' } : json('PUT', { reason }),
      );
      setEditing(false);
      await onChanged();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      ref={target}
      className="tc-rec-card"
      onClickCapture={(e) => {
        if (
          e.target instanceof Element &&
          e.target.closest('a')?.getAttribute('href') === '/tutors/' + tutor.id
        )
          report();
      }}
    >
      <TutorCard
        tutor={
          tutor.contextReasons?.length
            ? {
                ...tutor,
                reasons: tutor.reasons?.filter((x) => !tutor.contextReasons?.includes(x)),
              }
            : tutor
        }
        user={user}
        fitToken={token}
        origin={origin}
      />
      {!!tutor.contextReasons?.length && (
        <ul
          className="grid gap-1 rounded-lg border border-teal-100 bg-teal-50 px-3 py-2 text-xs text-teal-900"
          aria-label="Lý do xếp hạng thêm"
        >
          {tutor.contextReasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {tutor.rankExplanation && (
        <details className="tc-rec-privacy" data-testid="rank-explanation">
          <summary>Vì sao xếp hạng này?</summary>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt>Điểm cơ sở</dt>
            <dd>{tutor.rankExplanation.base.toFixed(0)}</dd>
            <dt>Tương đồng lịch sử cá nhân</dt>
            <dd>
              +{tutor.rankExplanation.historyBonus.toFixed(2)} (
              {Math.round(tutor.rankExplanation.historyWeight * 100)}% trọng số)
            </dd>
            <dt>Lọc cộng tác</dt>
            <dd>+{tutor.rankExplanation.collaborativeBonus.toFixed(2)}</dd>
            <dt>Phản hồi riêng</dt>
            <dd>−{tutor.rankExplanation.feedbackPenalty}</dd>
            <dt className="font-semibold">Điểm sắp xếp</dt>
            <dd className="font-semibold">{tutor.rankExplanation.adjusted.toFixed(2)}</dd>
          </dl>
          <p className="mt-2 text-xs text-muted">
            {tutor.rankExplanation.order === 'interest-first'
              ? 'Khi khám phá theo sở thích, ưu tiên tổng tín hiệu sở thích trước, sau đó xét điểm sắp xếp.'
              : 'Sắp xếp theo điểm sau điều chỉnh, với nhóm chuyên môn IELTS/TOEIC được ưu tiên riêng nếu có.'}{' '}
            Điểm sắp xếp có thể vượt 100 và không phải xác suất thành công hay kết quả học tập.
          </p>
          {tutor.rankExplanation.order === 'interest-first' && (
            <p className="mt-1 text-xs">
              Điểm ưu tiên sở thích: {tutor.rankExplanation.interestPriority.toFixed(2)}
            </p>
          )}
        </details>
      )}
      {user?.role === 'student' && mode === 'hybrid' && (
        <div className="tc-rec-card-feedback">
          {tutor.fitFeedback ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-muted">
                Đã lùi thứ hạng riêng cho bạn ({fitLabel(tutor.fitFeedback.reason).toLowerCase()},
                trừ {tutor.fitFeedback.adjustment} điểm khi sắp xếp; không đổi điểm tiêu chí).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(true)}
                className="font-bold text-brand underline"
              >
                Hoàn tác
              </button>
            </div>
          ) : editing ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
              <label className="grid flex-1 gap-1 font-semibold">
                Lý do riêng tư
                <select
                  className="tc-input"
                  disabled={busy}
                  value={reason}
                  onChange={(e) => setReason(e.target.value as FitReason)}
                >
                  {feedbackReasons.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="tc-btn tc-btn-brand text-xs"
                disabled={busy}
                onClick={() => void save()}
              >
                Lưu
              </button>
              <button
                type="button"
                className="tc-btn tc-btn-outline text-xs"
                disabled={busy}
                onClick={() => setEditing(false)}
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="min-h-8 font-semibold text-muted underline"
              onClick={() => {
                setEditing(true);
                setErr('');
              }}
            >
              Không phù hợp với tôi
            </button>
          )}
          {err && (
            <p role="alert" className="text-rose-800">
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// Tiêu chí bắt buộc lọc cả danh sách; ưu tiên chỉ tác động thứ hạng.
function Rule({
  k,
  must,
  toggle,
  children,
}: {
  k: MustKey;
  must: boolean;
  toggle: (k: MustKey) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="tc-rec-rule" data-required={must}>
      <div>
        <span>{keyLabel[k]}</span>
        <button
          type="button"
          role="switch"
          aria-label={keyLabel[k] + ' · Bắt buộc'}
          aria-checked={must}
          onClick={() => toggle(k)}
        >
          {must ? 'Bắt buộc' : 'Ưu tiên'}
        </button>
      </div>
      {children}
    </div>
  );
}
const recExamples = [
  { title: 'Chốt môn và cấp lớp', text: 'Đặt Bắt buộc cho yêu cầu không thể bỏ.' },
  {
    title: 'Xếp hạng theo ưu tiên',
    text: 'Ngân sách và lịch mong muốn giúp đưa hồ sơ hợp hơn lên trước.',
  },
  {
    title: 'Đọc lý do trước khi đặt',
    text: 'Xem điểm đã khớp và chưa khớp rồi kiểm tra ngày học trong hồ sơ.',
  },
];
export default function Recommend({ user }: { user: User | null }) {
  const location = useLocation(),
    query = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const fromLink = useMemo(() => prefilled(query.get('criteria')), [query]);
  const fromHistory = query.get('source') === 'interests';
  const meta = useLoad((s) => api<Catalog>('/meta', { signal: s }), 'recommend-meta');
  const [criteria, setCriteria] = useState<Criteria>(fromLink?.criteria ?? blank),
    [must, setMust] = useState<MustKey[]>(fromLink?.must ?? initialMust);
  const [rankingMode, setRankingMode] = useState<RankingMode>('hybrid');
  const [result, setResult] = useState<FitResult | null>(null),
    [failure, setFailure] = useState(''),
    [pending, setPending] = useState(false);
  const last = useRef<{
      must: MustKey[];
      criteria: Criteria;
      exploring: boolean;
      rankingMode: RankingMode;
    } | null>(null),
    runVersion = useRef(0);
  const student = user?.role === 'student';
  const fit = useLoad(
    (s) =>
      student
        ? api<FitProfile>('/fit', { signal: s })
        : Promise.resolve({ consent: false, feedback: [] }),
    user?.id ? 'fit-' + user.id : 'fit-guest',
  );
  const prefs = useLoad(
    (s) =>
      student
        ? api<PersonalPrefs>('/preferences/recommendations', { signal: s })
        : Promise.resolve(defaultPrefs),
    user?.id ? 'rec-pref-' + user.id : 'rec-pref-guest',
  );
  const [prefDraft, setPrefDraft] = useState<PersonalPrefs>(defaultPrefs),
    [prefBusy, setPrefBusy] = useState(false),
    [prefMessage, setPrefMessage] = useState(''),
    [prefError, setPrefError] = useState(''),
    [clearConfirm, setClearConfirm] = useState(false);
  useEffect(() => {
    setPrefDraft(prefs.value ?? defaultPrefs);
  }, [prefs.value]);
  useEffect(() => {
    if (!fromLink && !fromHistory) return;
    ++runVersion.current;
    last.current = null;
    setPending(false);
    setResult(null);
    setFailure('');
    setCriteria(fromLink?.criteria ?? blank);
    setMust(fromLink?.must ?? initialMust);
  }, [fromLink, fromHistory]);
  const [fitBusy, setFitBusy] = useState(false),
    [fitError, setFitError] = useState(''),
    [opted, setOpted] = useState<boolean | null>(null);
  useEffect(() => {
    runVersion.current++;
    setResult(null);
    last.current = null;
    setPending(false);
    setOpted(null);
    setFitError('');
  }, [user?.id]);
  const [ba, setBa] = useState(100000),
    [bb, setBb] = useState(200000),
    [cmp, setCmp] = useState<Compare | null>(null),
    [cmpFail, setCmpFail] = useState('');
  const set = <K extends keyof Criteria>(key: K, value: Criteria[K]) =>
    setCriteria((c) => ({ ...c, [key]: value }));
  const toggle = (k: MustKey) =>
    setMust((m) => (m.includes(k) ? m.filter((x) => x !== k) : [...m, k]));
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current && !pending && (result || failure)) {
      submitted.current = false;
      if (window.matchMedia('(max-width: 880px)').matches) resultsTitle.current?.focus();
    }
  }, [pending, result, failure]);
  async function run(nextMust = must, c = criteria, exploring = false, mode = rankingMode) {
    const requestedMode = exploring ? 'hybrid' : mode;
    const version = ++runVersion.current;
    setPending(true);
    setFailure('');
    try {
      const next = await api<FitResult>(
        '/recommend',
        json('POST', {
          ...c,
          must: nextMust,
          discoverInterests: exploring,
          rankingMode: requestedMode,
        }),
      );
      if (version === runVersion.current) {
        setResult(next);
        last.current = { must: nextMust, criteria: c, exploring, rankingMode: requestedMode };
      }
    } catch (e) {
      if (version === runVersion.current) setFailure(errorText(e));
    } finally {
      if (version === runVersion.current) setPending(false);
    }
  }
  async function refreshFit() {
    fit.retry();
    if (last.current)
      await run(
        last.current.must,
        last.current.criteria,
        last.current.exploring,
        last.current.rankingMode,
      );
  }
  async function setConsent(enabled: boolean) {
    setFitBusy(true);
    setFitError('');
    try {
      const reply = await api<{ consent: boolean }>('/fit/consent', json('PUT', { enabled }));
      setOpted(reply.consent);
      await refreshFit();
    } catch (e) {
      setFitError(errorText(e));
    } finally {
      setFitBusy(false);
    }
  }
  async function undoFeedback(tutorId: number) {
    setFitBusy(true);
    setFitError('');
    try {
      await api('/fit/feedback/' + tutorId, { method: 'DELETE' });
      await refreshFit();
    } catch (e) {
      setFitError(errorText(e));
    } finally {
      setFitBusy(false);
    }
  }
  async function savePersonal() {
    setPrefBusy(true);
    setPrefError('');
    setPrefMessage('');
    try {
      const next = await api<PersonalPrefs>(
        '/preferences/recommendations',
        json('PUT', {
          historyEnabled: prefDraft.historyEnabled,
          focus: prefDraft.focus,
          collaborativeEnabled: prefDraft.collaborativeEnabled,
        }),
      );
      setPrefDraft(next);
      setPrefMessage(
        next.collaborativeEnabled
          ? 'Đã bật lọc cộng tác cho tài khoản này.'
          : next.historyEnabled
            ? 'Đã lưu tùy chọn gợi ý cá nhân.'
            : 'Đã lưu tùy chọn; lịch sử xem cá nhân đã được xóa.',
      );
      if (last.current)
        await run(
          last.current.must,
          last.current.criteria,
          last.current.exploring,
          last.current.rankingMode,
        );
    } catch (e) {
      setPrefError(errorText(e));
    } finally {
      setPrefBusy(false);
    }
  }
  async function eraseViewHistory() {
    setPrefBusy(true);
    setPrefError('');
    setPrefMessage('');
    setClearConfirm(false);
    try {
      await api('/preferences/recommendations/views', { method: 'DELETE' });
      setPrefDraft((p) => ({ ...p, viewDays: 0 }));
      setPrefMessage('Đã xóa lịch sử xem. Gia sư đã lưu vẫn được giữ lại.');
      if (last.current)
        await run(
          last.current.must,
          last.current.criteria,
          last.current.exploring,
          last.current.rankingMode,
        );
    } catch (e) {
      setPrefError(errorText(e));
    } finally {
      setPrefBusy(false);
    }
  }
  async function useProfile() {
    setPending(true);
    setFailure('');
    try {
      const p = await api<Partial<Criteria>>('/profile');
      setCriteria({
        subjectIds: p.subjectIds ?? [],
        availability: p.availability ?? [],
        gradeId: p.gradeId || undefined,
        city: p.city || undefined,
        mode: p.mode || undefined,
        budget: p.budget || undefined,
        goal: p.goal || undefined,
      });
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setPending(false);
    }
  }
  async function relax(k: MustKey) {
    const next = must.filter((x) => x !== k);
    setMust(next);
    await run(next);
  }
  async function compare() {
    setCmpFail('');
    setCmp(null);
    try {
      const { budget: _b, ...rest } = criteria;
      setCmp(
        await api<Compare>(
          '/recommend/compare-budget',
          json('POST', { criteria: { ...rest, must }, budgetA: ba, budgetB: bb, rankingMode }),
        ),
      );
    } catch (e) {
      setCmpFail(errorText(e));
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    submitted.current = true;
    void run();
  };
  const origin: MarketEntry = {
    origin: last.current
      ? '/recommend?' +
        new URLSearchParams({
          criteria: JSON.stringify({ ...last.current.criteria, must: last.current.must }),
        })
      : '/recommend',
    gradeId: last.current?.criteria.gradeId,
    subjectId:
      last.current?.criteria.subjectIds.length === 1
        ? last.current.criteria.subjectIds[0]
        : undefined,
    mode:
      last.current?.criteria.mode === 'online' || last.current?.criteria.mode === 'offline'
        ? last.current.criteria.mode
        : undefined,
  };
  return (
    <main id="main" className="tc-discovery tc-design-recommend">
      <div className="site-container tc-discovery-content">
        <MarketTitle
          active="/recommend"
          title="Tìm người dạy theo nhu cầu"
          description="Tách yêu cầu bắt buộc và ưu tiên, rồi xem vì sao từng hồ sơ được gợi ý."
        />
        <div className="tc-rec-layout">
          <form className="tc-rec-form" onSubmit={submit}>
            <div className="tc-rec-form-title">
              <div>
                <p className="tc-discovery-kicker">01 · NHU CẦU</p>
                <h2>Tiêu chí của bạn</h2>
              </div>
              {user?.role === 'student' && (
                <button
                  type="button"
                  className="tc-btn tc-btn-outline text-xs"
                  onClick={() => void useProfile()}
                  disabled={pending}
                >
                  Dùng hồ sơ đã lưu
                </button>
              )}
            </div>
            {fromLink && (
              <p role="status" className="mp-rec-transfer">
                Đã điền tiêu chí từ liên kết. Kiểm tra các mục bắt buộc rồi bấm{' '}
                <strong>Gợi ý gia sư cho tôi</strong> để xem kết quả.
              </p>
            )}
            <div className="tc-rec-legend">
              <p>
                <strong>Bắt buộc</strong> · Không đáp ứng thì không xuất hiện.
              </p>
              <p>
                <strong>Ưu tiên</strong> · Chỉ tác động thứ hạng.
              </p>
            </div>
            <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}>
              <div className="tc-rec-fields">
                <h3>Nội dung học</h3>
                <Rule k="subject" must={must.includes('subject')} toggle={toggle}>
                  <div className="tc-rec-subjects">
                    {meta.value?.subjects.map((s) => (
                      <label className="tc-rec-subject" key={s.id}>
                        <input
                          type="checkbox"
                          className="accent-emerald-800"
                          checked={criteria.subjectIds.includes(s.id)}
                          onChange={(e) =>
                            set(
                              'subjectIds',
                              e.target.checked
                                ? [...criteria.subjectIds, s.id]
                                : criteria.subjectIds.filter((id) => id !== s.id),
                            )
                          }
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </Rule>
                <Rule k="grade" must={must.includes('grade')} toggle={toggle}>
                  <select
                    className="tc-input"
                    aria-label="Cấp lớp"
                    value={criteria.gradeId ?? ''}
                    onChange={(e) => set('gradeId', Number(e.target.value) || undefined)}
                  >
                    <option value="">Không chọn</option>
                    {meta.value?.grades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </Rule>
              </div>
              <div className="tc-rec-fields">
                <h3>Cách học và học phí</h3>
                <Rule k="mode" must={must.includes('mode')} toggle={toggle}>
                  <select
                    className="tc-input"
                    aria-label="Hình thức"
                    value={criteria.mode ?? ''}
                    onChange={(e) => set('mode', e.target.value || undefined)}
                  >
                    <option value="">Linh hoạt</option>
                    <option value="online">Trực tuyến</option>
                    <option value="offline">Trực tiếp</option>
                  </select>
                </Rule>

                <Rule k="budget" must={must.includes('budget')} toggle={toggle}>
                  <input
                    type="number"
                    aria-label="Học phí tối đa mỗi buổi"
                    className="tc-input"
                    value={criteria.budget ?? ''}
                    min={0}
                    max={10000000}
                    onChange={(e) => set('budget', Number(e.target.value) || undefined)}
                    placeholder="Ví dụ: 150000 (đ/buổi 60 phút)"
                  />
                </Rule>
                <Rule k="city" must={must.includes('city')} toggle={toggle}>
                  <select
                    className="tc-input"
                    aria-label="Khu vực"
                    value={criteria.city ?? ''}
                    onChange={(e) => set('city', e.target.value || undefined)}
                  >
                    <option value="">Không chọn</option>
                    {meta.value?.cities?.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Rule>
              </div>
              <details
                className="tc-rec-extra"
                open={criteria.availability.length > 0 || !!criteria.goal || undefined}
              >
                <summary>
                  Lịch rảnh và mục tiêu học{' '}
                  {criteria.availability.length > 0
                    ? '(' + criteria.availability.length + ' buổi)'
                    : ''}
                </summary>
                <div className="tc-rec-extra-body">
                  <Rule k="availability" must={must.includes('availability')} toggle={toggle}>
                    <details>
                      <summary className="cursor-pointer text-xs font-semibold text-brand">
                        Chọn khung giờ{' '}
                        {criteria.availability.length > 0 &&
                          '(' + criteria.availability.length + ')'}
                      </summary>
                      <div className="mt-2">
                        <SlotsGrid
                          value={criteria.availability}
                          onChange={(a) => set('availability', a)}
                        />
                      </div>
                    </details>
                  </Rule>
                  <Field label="Mục tiêu học tập (chỉ dùng để tham khảo)">
                    <input
                      className="tc-input"
                      maxLength={240}
                      value={criteria.goal ?? ''}
                      onChange={(e) => set('goal', e.target.value || undefined)}
                      placeholder="Ví dụ: ôn thi vào lớp 10"
                    />
                  </Field>
                </div>
              </details>
            </Feedback>
            {student && (
              <div className="tc-rec-rule">
                <Field label="Cách xếp hạng">
                  <select
                    className="tc-input"
                    aria-label="Cách xếp hạng"
                    value={rankingMode}
                    onChange={(e) => setRankingMode(e.target.value as RankingMode)}
                    disabled={pending}
                  >
                    <option value="hybrid">Kết hợp cá nhân hóa</option>
                    <option value="criteria">Chỉ theo tiêu chí</option>
                  </select>
                </Field>
                <p className="mt-1 text-xs text-muted">
                  Chế độ chỉ theo tiêu chí không dùng lịch sử xem, tín hiệu cộng tác hay phản hồi
                  riêng để điều chỉnh thứ hạng. Cài đặt quyền riêng tư không thay đổi; lượt xem từ
                  chế độ so sánh không tính vào thống kê gợi ý.
                </p>
              </div>
            )}
            <div className="tc-rec-submit">
              <button type="submit" className="tc-btn tc-btn-brand" disabled={pending}>
                Gợi ý gia sư cho tôi
              </button>
              <button
                className="tc-btn tc-btn-outline"
                type="button"
                onClick={() => {
                  setRankingMode('hybrid');
                  setCriteria(blank);
                  setMust(initialMust);
                  setResult(null);
                  last.current = null;
                  setFailure('');
                  setCmp(null);
                }}
                disabled={pending}
              >
                Xóa tiêu chí
              </button>
            </div>
          </form>
          <section
            className="tc-rec-results"
            aria-busy={pending}
            aria-labelledby="mp-results-title"
          >
            <h2 ref={resultsTitle} id="mp-results-title" tabIndex={-1} className="mp-results-title">
              Kết quả gợi ý
            </h2>
            {student && (
              <details className="tc-rec-privacy" open={fromHistory || undefined} id="ca-nhan-hoa">
                <summary>Sở thích và hồ sơ tương tự</summary>
                <p className="mt-2 text-xs text-muted">
                  Yêu cầu mới bạn nhập luôn được xử lý trước. Bạn có thể lưu ưu tiên IELTS cho khi
                  không nhập yêu cầu mới.
                </p>
                <Feedback pending={prefs.pending} error={prefs.failure} retry={prefs.retry}>
                  {prefs.value && (
                    <div className="mt-3 grid gap-2 text-sm">
                      <Field label="Mục tiêu mặc định">
                        <select
                          className="tc-input"
                          value={prefDraft.focus}
                          onChange={(e) =>
                            setPrefDraft((p) => ({
                              ...p,
                              focus: e.target.value as PersonalPrefs['focus'],
                            }))
                          }
                          disabled={prefBusy}
                        >
                          <option value="none">Không đặt mục tiêu mặc định</option>
                          <option value="ielts">Ưu tiên luyện IELTS</option>
                        </select>
                      </Field>
                      <label className="flex items-start gap-2">
                        <input
                          className="mt-1"
                          type="checkbox"
                          checked={prefDraft.historyEnabled}
                          disabled={prefBusy}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setPrefDraft((p) => ({
                              ...p,
                              historyEnabled: on,
                              collaborativeEnabled: on && p.collaborativeEnabled,
                            }));
                          }}
                        />
                        Dùng hồ sơ đã lưu và lịch sử xem để gợi ý hồ sơ tương tự
                      </label>
                      <p className="text-xs text-muted">
                        Mặc định tắt. Nếu bật, hệ thống giữ mã gia sư và ngày xem trong{' '}
                        {prefDraft.retentionDays} ngày; một hồ sơ xem trong nhiều ngày mới là tín
                        hiệu. Tắt sẽ xóa lịch sử xem, không xóa danh sách đã lưu. Đây là tùy chọn
                        riêng, không phải đồng ý gửi thống kê.
                      </p>
                      <label className="flex items-start gap-2 font-semibold">
                        <input
                          className="mt-1"
                          type="checkbox"
                          checked={prefDraft.collaborativeEnabled}
                          disabled={prefBusy || !prefDraft.historyEnabled}
                          onChange={(e) =>
                            setPrefDraft((p) => ({ ...p, collaborativeEnabled: e.target.checked }))
                          }
                        />
                        Bật lọc cộng tác
                      </label>
                      <p className="text-xs text-muted">
                        Tùy chọn riêng, mặc định tắt. Khi bật, những lượt lưu mới và hồ sơ xem nhiều
                        ngày sau lúc bật có thể đóng góp vào gợi ý tổng hợp cho các tài khoản cùng
                        bật. Không hiển thị danh tính hay danh sách tương tác của người khác. Tắt để
                        ngừng đóng góp và nhận gợi ý cộng tác.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="tc-btn tc-btn-brand text-xs"
                          type="button"
                          disabled={prefBusy}
                          onClick={() => void savePersonal()}
                        >
                          Lưu sở thích
                        </button>
                        {!clearConfirm ? (
                          <button
                            className="tc-btn tc-btn-outline text-xs"
                            type="button"
                            disabled={prefBusy}
                            onClick={() => setClearConfirm(true)}
                          >
                            Xóa lịch sử xem
                          </button>
                        ) : (
                          <>
                            <button
                              className="tc-btn tc-btn-outline text-xs"
                              type="button"
                              disabled={prefBusy}
                              onClick={() => void eraseViewHistory()}
                            >
                              Xác nhận xóa lịch sử
                            </button>
                            <button
                              className="tc-btn tc-btn-outline text-xs"
                              type="button"
                              disabled={prefBusy}
                              onClick={() => setClearConfirm(false)}
                            >
                              Hủy
                            </button>
                          </>
                        )}
                      </div>
                      <div className="rounded-lg border border-teal-100 bg-teal-50 p-2 text-xs text-teal-900">
                        <p>
                          Muốn khám phá rộng hơn? Bạn có thể xem hồ sơ tương tự riêng, không thay
                          đổi các tiêu chí đã nhập bên trái.
                        </p>
                        <button
                          className="mt-1 font-bold underline"
                          type="button"
                          disabled={pending || prefBusy}
                          onClick={() => void run([], blank, true)}
                        >
                          Xem hồ sơ tương tự →
                        </button>
                      </div>
                      {prefError && (
                        <p role="alert" className="text-rose-800">
                          {prefError}
                        </p>
                      )}
                      {prefMessage && (
                        <p role="status" className="text-teal-800">
                          {prefMessage}
                        </p>
                      )}
                    </div>
                  )}
                </Feedback>
              </details>
            )}
            {student && (
              <details className="tc-rec-privacy">
                <summary>Phản hồi của tôi và quyền riêng tư</summary>
                <p className="mt-2 text-xs text-muted">
                  Phản hồi chỉ đổi thứ hạng trên tài khoản bạn, không ảnh hưởng học viên khác hoặc
                  tiêu chí bắt buộc. Bạn có thể hoàn tác bên dưới, kể cả khi thẻ không còn trong kết
                  quả đầu.
                </p>
                <label className="mt-3 flex items-start gap-2 font-semibold">
                  <input
                    type="checkbox"
                    className="mt-1 accent-emerald-700"
                    checked={opted ?? fit.value?.consent ?? false}
                    disabled={fit.pending || fitBusy || !!fit.failure}
                    onChange={(e) => void setConsent(e.target.checked)}
                  />
                  Tôi đồng ý gửi số liệu về cách sử dụng kết quả gợi ý
                </label>
                <p className="mt-1 text-xs text-muted">
                  Tùy chọn, mặc định tắt. Nếu bật, hệ thống lưu mã tài khoản, mã gia sư, ngày/giờ
                  hiển thị và mã yêu cầu đi từ thẻ gợi ý, tối đa 45 ngày. Không sao chép tên, tuổi,
                  nội dung tìm kiếm hoặc lời nhắn. Admin chỉ thấy số tổng. Tắt để xóa lịch sử đo đã
                  ghi; các phản hồi riêng vẫn có thể hoàn tác riêng.
                </p>
                {fitBusy && (
                  <p role="status" className="mt-1 text-xs text-muted">
                    Đang lưu cài đặt…
                  </p>
                )}
                {fit.failure && <Feedback error={fit.failure} retry={fit.retry} />}
                {fitError && (
                  <p role="alert" className="mt-2 text-xs text-rose-800">
                    {fitError}
                  </p>
                )}
                {!!fit.value?.feedback.length && (
                  <ul className="mt-3 grid gap-2">
                    {fit.value.feedback.map((item) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-1.5"
                        key={item.tutorId}
                      >
                        <span>
                          {item.name || 'Hồ sơ #' + item.tutorId} · {fitLabel(item.reason)}
                        </span>
                        <button
                          type="button"
                          className="font-semibold text-brand underline"
                          disabled={fit.pending || fitBusy}
                          onClick={() => void undoFeedback(item.tutorId)}
                        >
                          Hoàn tác
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            )}
            <Feedback pending={pending} error={failure}>
              {result ? (
                <div className="tc-rec-catalog">
                  <div className="tc-rec-result-head">
                    <div>
                      <p className="tc-discovery-kicker">02 · KẾT QUẢ</p>
                      <h3 className="mp-result-subtitle">Gia sư được đề xuất</h3>
                      <p role="status">
                        {result.personalization?.exploring && result.personalization.historyUsed
                          ? 'Hồ sơ mới tương tự'
                          : strategyLabel(result.strategy)}{' '}
                        · {result.items.length} hồ sơ hiển thị
                      </p>
                    </div>
                    <div className="tc-rec-criteria-summary">
                      <div>
                        <strong>Bắt buộc</strong>
                        {result.must.length ? (
                          result.must.map((k) => <span key={k}>{keyLabel[k]}</span>)
                        ) : (
                          <small>Không có</small>
                        )}
                      </div>
                      <div>
                        <strong>Ưu tiên</strong>
                        {result.priority.length ? (
                          result.priority.map((k) => <span key={k}>{keyLabel[k]}</span>)
                        ) : (
                          <small>Không có</small>
                        )}
                      </div>
                    </div>
                    {result.rankingMode === 'criteria' && (
                      <p data-testid="criteria-only">
                        Đang so sánh theo tiêu chí, không điều chỉnh bằng lịch sử, cộng tác hoặc
                        phản hồi riêng.
                      </p>
                    )}
                    {result.personalization?.focus && (
                      <p>
                        Ưu tiên hồ sơ có chuyên môn {result.personalization.focus}; hồ sơ tiếng Anh
                        liên quan được ghi chú riêng.
                      </p>
                    )}
                    {result.personalization?.historyUsed && (
                      <p>Gợi ý có xét hồ sơ bạn đã lưu hoặc xem nhiều ngày.</p>
                    )}
                    {result.personalization?.collaborativeStatus === 'applied' && (
                      <p data-testid="collaborative-applied">
                        <strong>Có dùng lọc cộng tác:</strong> ưu tiên thêm hồ sơ thường được cùng
                        quan tâm. Các tiêu chí bắt buộc vẫn giữ nguyên.
                      </p>
                    )}
                    {result.personalization?.collaborativeStatus === 'need-anchor' && (
                      <p>Chưa có hồ sơ đã lưu hoặc xem nhiều ngày để bắt đầu lọc cộng tác.</p>
                    )}
                    {result.personalization?.collaborativeStatus === 'insufficient' && (
                      <p>
                        Chưa đủ tương tác chung để dùng lọc cộng tác. Hệ thống vẫn gợi ý theo cách
                        hiện có.
                      </p>
                    )}
                    {result.personalization?.collaborativeStatus === 'unavailable' && (
                      <p>
                        Lọc cộng tác tạm thời chưa khả dụng. Hệ thống vẫn hiển thị gợi ý dự phòng.
                      </p>
                    )}
                    {result.personalization?.exploring && !result.personalization.historyUsed && (
                      <p>
                        Chưa có hồ sơ đã lưu hoặc lịch sử đủ để tìm hồ sơ tương tự. Danh sách bên
                        dưới là gợi ý tham khảo.
                      </p>
                    )}
                    {result.poolTruncated && (
                      <p className="text-xs">
                        Đã xét tối đa {result.poolLimit} hồ sơ trong danh mục, ưu tiên hồ sơ đáp ứng
                        điều kiện bắt buộc. Thử thu hẹp tiêu chí để có danh sách sát hơn.
                      </p>
                    )}
                    {result.excluded > 0 && (
                      <p>Đã loại {result.excluded} gia sư không đáp ứng tiêu chí bắt buộc.</p>
                    )}
                  </div>
                  {result.items.length ? (
                    <div className="tc-rec-result-list">
                      {result.items.map((t) => (
                        <FitCard
                          key={t.id}
                          tutor={t}
                          mode={result.rankingMode ?? 'hybrid'}
                          user={user}
                          origin={origin}
                          track={student && !!(opted ?? fit.value?.consent)}
                          onChanged={refreshFit}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="tc-discovery-empty tc-rec-empty">
                      <h3>
                        {result.personalization?.exploring
                          ? 'Chưa có hồ sơ mới tương tự.'
                          : result.poolTruncated
                            ? 'Chưa có gia sư phù hợp trong phạm vi đã xét.'
                            : 'Chưa có gia sư đáp ứng đủ tiêu chí bắt buộc.'}
                      </h3>
                      <p className="mt-1">
                        {result.personalization?.exploring
                          ? 'Bạn có thể xem hoặc lưu thêm gia sư thuộc môn mình quan tâm.'
                          : 'Bạn có thể tự nới từng tiêu chí (chuyển từ Bắt buộc sang Ưu tiên). Hệ thống không tự đổi yêu cầu của bạn:'}
                      </p>
                      <ul className="mt-3 grid gap-2">
                        {result.relaxations.map((r) => (
                          <li
                            key={r.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white p-2.5"
                          >
                            <span>{r.message}</span>
                            {r.count > 0 && (
                              <button
                                type="button"
                                className="tc-btn tc-btn-outline text-xs"
                                onClick={() => void relax(r.key)}
                              >
                                Nới "{r.label}"
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="tc-rec-note">{result.note}</p>
                  <p className="mp-rec-next">
                    Bước tiếp theo: mở hồ sơ để kiểm tra lịch dạy và chọn một buổi học.{' '}
                    <Link to="/tutors">Xem danh sách gia sư</Link>
                  </p>
                </div>
              ) : (
                <div className="tc-rec-guide">
                  <p className="tc-discovery-kicker">02 · CÁCH ĐỌC KẾT QUẢ</p>
                  <h2>Từ nhu cầu đến lựa chọn phù hợp</h2>
                  <ol>
                    {recExamples.map((x, i) => (
                      <li key={x.title}>
                        <span aria-hidden="true">{i + 1}</span>
                        <div>
                          <h3>{x.title}</h3>
                          <p>{x.text}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="tc-rec-note">
                    Điểm dùng để xếp hạng theo tiêu chí, không phải độ chính xác của AI hoặc dự báo
                    kết quả học.
                  </p>
                </div>
              )}
            </Feedback>
            <details className="tc-rec-privacy tc-store-rec-explain">
              <summary>Vì sao các hồ sơ có thứ tự này?</summary>
              <div className="tc-store-rec-evidence">
                <p>
                  <strong>Đầu tiên, lọc yêu cầu bắt buộc.</strong> Hồ sơ không đáp ứng sẽ không được
                  đưa vào kết quả chính.
                </p>
                <p>
                  <strong>Sau đó, xếp theo mức phù hợp.</strong> Ưu tiên bạn chọn và lý do trên từng
                  thẻ giúp bạn đọc được sự khác biệt.
                </p>
                <p>
                  <strong>Cuối cùng, kiểm tra ngày học thật.</strong> Lịch rảnh theo tuần chỉ là
                  tham khảo; hồ sơ gia sư có giờ còn trống theo ngày.
                </p>
              </div>
            </details>
            <details className="tc-rec-budget">
              <summary>So sánh hai mức ngân sách</summary>
              <div>
                <p className="text-xs text-muted">
                  Chạy cùng yêu cầu ở trên với hai mức học phí để xem vì sao danh sách thay đổi.
                </p>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="Mức A (đ/buổi)">
                    <input
                      className="tc-input"
                      type="number"
                      min={10000}
                      step={10000}
                      value={ba}
                      onChange={(e) => setBa(Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Mức B (đ/buổi)">
                    <input
                      className="tc-input"
                      type="number"
                      min={10000}
                      step={10000}
                      value={bb}
                      onChange={(e) => setBb(Number(e.target.value))}
                    />
                  </Field>
                  <button
                    type="button"
                    className="tc-btn tc-btn-brand"
                    onClick={() => void compare()}
                  >
                    So sánh
                  </button>
                </div>
                {cmpFail && (
                  <p role="alert" className="tc-danger">
                    {cmpFail}
                  </p>
                )}
                {cmp && (
                  <div className="space-y-2 text-sm">
                    <p className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900">
                      {cmp.explanation}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {[cmp.a, cmp.b].map((x, i) => (
                        <div key={i} className="rounded-lg border border-line p-2.5">
                          <p className="font-bold">
                            Mức {i ? 'B' : 'A'}: {money(x.budget)} · {x.total} gia sư
                          </p>
                          <ol className="mt-1 list-decimal pl-5 text-xs text-muted">
                            {x.items.slice(0, 5).map((t) => (
                              <li key={t.id}>
                                {t.name} · {money(t.price)}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ))}
                    </div>
                    {cmp.added.length > 0 && (
                      <div>
                        <p className="font-bold text-emerald-800">Thêm vào ở mức B</p>
                        <ul className="list-disc pl-5 text-xs">
                          {cmp.added.map((x) => (
                            <li key={x.id}>
                              <strong>{x.name}</strong>: {x.why}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {cmp.removed.length > 0 && (
                      <div>
                        <p className="font-bold text-rose-800">Rời danh sách ở mức B</p>
                        <ul className="list-disc pl-5 text-xs">
                          {cmp.removed.map((x) => (
                            <li key={x.id}>
                              <strong>{x.name}</strong>: {x.why}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {cmp.moved.length > 0 && (
                      <div>
                        <p className="font-bold text-amber-800">Đổi thứ hạng</p>
                        <ul className="list-disc pl-5 text-xs">
                          {cmp.moved.map((x) => (
                            <li key={x.id}>
                              <strong>{x.name}</strong> #{x.from} → #{x.to}: {x.why}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {!cmp.added.length && !cmp.removed.length && !cmp.moved.length && (
                      <p className="text-xs text-muted">
                        Hai mức ngân sách cho cùng một danh sách.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </details>
          </section>
        </div>
      </div>
    </main>
  );
}
