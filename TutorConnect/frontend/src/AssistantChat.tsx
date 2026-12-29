import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, json, type Relaxation, type Tutor } from './api';

type AssistantLink = { label: string; to: string };
type Criteria = Record<string, unknown>;
export type AssistantResult = {
  answer: string;
  items?: Tutor[];
  alternatives?: { label: string; items: Tutor[] }[];
  links?: AssistantLink[];
  relaxations?: Relaxation[];
  suggestions?: string[];
  criteria?: Criteria;
};
export const assistantExamples = [
  'Tôi cần tìm gia sư dạy Toán ở Trà Vinh',
  'Tìm gia sư Toán lớp 9 online dưới 150k',
  'Cách đổi lịch học?',
];
export const assistantGreeting =
  'Xin chào! Mình có thể tìm gia sư và hướng dẫn bạn đặt lịch, đổi lịch hoặc dùng nhật ký học tập.';

export function useAssistant() {
  const [draft, setDraft] = useState(''),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const [turns, setTurns] = useState<{ message: string; result?: AssistantResult }[]>([]);
  const criteria = useRef<Criteria | undefined>(undefined),
    active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
      criteria.current = undefined;
    },
    [],
  );
  function reset() {
    active.current?.abort();
    active.current = null;
    criteria.current = undefined;
    setDraft('');
    setTurns([]);
    setError('');
    setPending(false);
  }
  async function send(value: string) {
    const message = value.trim().slice(0, 500);
    if (!message || active.current) return;
    const request = new AbortController();
    active.current = request;
    setDraft('');
    setError('');
    setPending(true);
    setTurns((list) => [...list, { message }]);
    try {
      // No raw transcript or persisted context. Structured criteria carry search follow-ups.
      const result = await api<AssistantResult>('/chatbot', {
        ...json('POST', { message, criteria: criteria.current }),
        signal: request.signal,
      });
      if (active.current !== request) return;
      if (result.criteria !== undefined) criteria.current = result.criteria;
      setTurns((list) => [...list.slice(0, -1), { message, result }]);
    } catch (e) {
      if (active.current === request) {
        setError(errorText(e));
        setDraft(message);
      }
    } finally {
      if (active.current === request) {
        active.current = null;
        setPending(false);
      }
    }
  }
  return { draft, setDraft, error, pending, turns, reset, send };
}

const money = new Intl.NumberFormat('vi-VN');
const modes: Record<string, string> = {
  online: 'Trực tuyến',
  offline: 'Trực tiếp',
  both: 'Trực tiếp và trực tuyến',
};
function AssistantTutor({ t, onNavigate }: { t: Tutor; onNavigate?: () => void }) {
  const matches = Array.from(
    new Set([...(t.matched ?? []).map((item) => item.text), ...(t.reasons ?? [])].filter(Boolean)),
  );
  const misses = Array.from(new Set((t.missed ?? []).map((item) => item.text).filter(Boolean)));
  const meta = [
    (t.subjects ?? []).join(', '),
    [t.district, t.city].filter(Boolean).join(', '),
    t.mode && modes[t.mode],
    Number(t.price) > 0
      ? (t.priceScope === 'minimum' ? 'Từ ' : t.priceScope === 'matched-max' ? 'Tối đa ' : '') +
        money.format(t.price) +
        ' ₫/buổi'
      : null,
  ].filter(Boolean);
  return (
    <article className="min-w-0 break-words space-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h4 className="text-sm font-bold text-blue-900">
          <Link
            className="underline-offset-2 hover:underline focus-visible:underline"
            to={'/tutors/' + t.id}
            onClick={onNavigate}
          >
            {t.name}
          </Link>
        </h4>
        {Number(t.rating) > 0 && (
          <span className="text-xs text-amber-900">★ {Number(t.rating).toFixed(1)}</span>
        )}
      </div>
      {!!meta.length && <p className="text-xs text-slate-600">{meta.join(' · ')}</p>}
      {t.summary && !matches.length && <p className="text-xs">{t.summary}</p>}
      {!!matches.length && (
        <div className="text-xs text-emerald-900">
          <p className="font-semibold">Điểm phù hợp</p>
          <ul className="list-disc pl-4">
            {matches.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {!!misses.length && (
        <div className="rounded bg-amber-50 p-2 text-xs text-amber-950">
          <p className="font-semibold">Tiêu chí chưa đáp ứng</p>
          <ul className="list-disc pl-4">
            {misses.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

const queryKeys = [
  'subjectIds',
  'gradeId',
  'mode',
  'city',
  'budget',
  'availability',
  'must',
] as const;
function recommendationLink(criteria: Criteria) {
  const allowed = Object.fromEntries(
    queryKeys.filter((k) => criteria[k] !== undefined).map((k) => [k, criteria[k]]),
  );
  if (criteria.goal === 'IELTS' || criteria.goal === 'TOEIC') allowed.goal = criteria.goal;
  return '/recommend?' + new URLSearchParams({ criteria: JSON.stringify(allowed) }).toString();
}
export function AssistantReply({
  result,
  send,
  pending,
  onNavigate,
  wide = false,
}: {
  result: AssistantResult;
  send: (value: string) => void;
  pending: boolean;
  onNavigate?: () => void;
  wide?: boolean;
}) {
  const links = (result.links ?? []).filter((l) => l.to.startsWith('/') && !l.to.startsWith('//'));
  const handoff = result.criteria ? recommendationLink(result.criteria) : null;
  const layout = wide ? 'grid gap-2 sm:grid-cols-2' : 'grid gap-2';
  return (
    <div className="space-y-2 break-words">
      <p className="whitespace-pre-wrap rounded-xl bg-blue-50 px-3 py-2 text-sm text-slate-900">
        {result.answer}
      </p>
      {!!result.items?.length && (
        <section className="space-y-1.5">
          <h3 className="text-sm font-bold text-emerald-900">Khớp yêu cầu đã nhập</h3>
          <div className={layout}>
            {result.items.map((t) => (
              <AssistantTutor key={t.id} t={t} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}
      {result.alternatives
        ?.filter((g) => g.items.length)
        .map((group) => (
          <section
            className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2"
            key={group.label}
          >
            <p className="text-[11px] font-bold uppercase text-amber-900">
              Phương án gần đúng · Không khớp toàn bộ
            </p>
            <h3 className="text-sm font-bold text-slate-900">{group.label}</h3>
            <div className={layout}>
              {group.items.map((t) => (
                <AssistantTutor key={t.id} t={t} onNavigate={onNavigate} />
              ))}
            </div>
          </section>
        ))}
      {result.relaxations
        ?.filter((r) => r.count > 0)
        .map((r) => (
          <p key={r.key} className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-950">
            {r.message}
          </p>
        ))}
      {!!(handoff || links.length || result.suggestions?.length) && (
        <div className="flex flex-wrap gap-1.5">
          {handoff && (
            <Link
              to={handoff}
              onClick={onNavigate}
              className="rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-900"
            >
              Mở gợi ý với tiêu chí này →
            </Link>
          )}
          {links
            .filter((l) => !handoff || !/^\/recommend(?:\?|$)/.test(l.to))
            .map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={onNavigate}
                className="rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-900"
              >
                {l.label} →
              </Link>
            ))}
          {result.suggestions?.map((s) => (
            <AssistantChip key={s} disabled={pending} onClick={() => send(s)} text={s} />
          ))}
        </div>
      )}
    </div>
  );
}
export function AssistantChip({
  text,
  onClick,
  disabled,
}: {
  text: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-left text-xs font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-50"
    >
      {text}
    </button>
  );
}
