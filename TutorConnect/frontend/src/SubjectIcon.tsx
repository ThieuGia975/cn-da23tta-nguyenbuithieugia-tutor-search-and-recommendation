import type { Taxon } from './api';
import './ui-subject-icons.css';

const symbols = {
  calculator:
    'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm1 4h8m-7 5h.01m3 0h.01m3 0h.01m-6 4h.01m3 0h.01m3 0h.01',
  atom: 'M12 12h.01M22 12c0 2.4-4.5 4.3-10 4.3S2 14.4 2 12s4.5-4.3 10-4.3 10 1.9 10 4.3Zm-5-8.7c2.1 1.2 1.5 6.1-1.3 10.9s-6.7 7.8-8.7 6.6-1.5-6.1 1.3-10.9S15 2.1 17 3.3Zm0 17.4c-2.1 1.2-6-1.8-8.7-6.6S4.9 4.5 7 3.3s6 1.8 8.7 6.6 3.4 9.6 1.3 10.8Z',
  flask:
    'M9 3h6m-5 0v6l-5.5 8.5A2.3 2.3 0 0 0 6.5 21h11a2.3 2.3 0 0 0 2-3.5L14 9V3M8 13h8m-5 4h.01m3 1h.01',
  dna: 'M6 3c0 9 12 9 12 18M18 3c0 9-12 9-12 18m1-15h10M9.5 9h5m-5 6h5M7 18h10',
  feather: 'M20 4c-4-3-12 .7-13 8l-1 6 6-1c7-1 11-9 8-13ZM4 20 15 9m-5 5h6m-4-2V8',
  speech:
    'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 9 2.5-5 2.5 5m-4-1.5h3m3-2h2m-2 3h2',
  landmark: 'M3 9h18L12 3 3 9Zm1 11h16M3 22h18M6 10v7m4-7v7m4-7v7m4-7v7',
  compass: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20Zm4-14-2 6-6 2 2-6 6-2Z',
  code: 'M4 4h16a1 1 0 0 1 1 1v12H3V5a1 1 0 0 1 1-1Zm-2 16h20m-12-12-3 2.5 3 2.5m4-5 3 2.5-3 2.5',
  headphones:
    'M4 14v-2a8 8 0 0 1 16 0v2M4 13h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H4v-7Zm16 0h-2a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v-7Z',
  microphone: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5ZM6 11v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6',
  certificate: 'M6 3h12v12H6V3Zm3 4h6m-6 3h6m-6 5v6l3-2 3 2v-6',
  prism: 'M4 19 12 4l8 15H4ZM8 12l7 3m1-4 5-2',
  palette:
    'M12 3a9 9 0 1 0 0 18h1a1.5 1.5 0 0 0 1-2.6 1.5 1.5 0 0 1 1-2.6h2c5 0 5-12.8-5-12.8ZM7 11h.01m3-4h.01m5 .4h.01m3 3h.01',
  music:
    'M9 18V6l11-3v12M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0Zm11-3a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM9 9l11-3',
  scales: 'M12 3v18m-5 0h10M3 7h18M6 7l-3 7h6L6 7Zm12 0-3 7h6l-3-7Z',
  briefcase: 'M8 6V4h8v2M3 7h18v13H3V7Zm0 6h18m-11 0v2h4v-2',
  activity: 'M3 12h5l3-7 3 14 3-7h4',
} as const;

type SymbolName = keyof typeof symbols;
type Tone = 'blue' | 'violet' | 'teal' | 'rose' | 'amber' | 'indigo';
type Art = { kind: SymbolName; tone: Tone };
type Mark = Art | { code: string; tone: Tone };
const tones: Tone[] = ['blue', 'violet', 'teal', 'rose', 'amber', 'indigo'];
const rules: [RegExp, SymbolName, Tone][] = [
  [/\bielts\b.*\btoeic\b|\btoeic\b.*\bielts\b/, 'headphones', 'violet'],
  [/\bielts\b/, 'microphone', 'rose'],
  [/\btoeic\b|\btoefl\b/, 'certificate', 'indigo'],
  [/\btoan\b/, 'calculator', 'blue'],
  [/\b(vat ly|ly hoc)\b|^ly$/, 'atom', 'violet'],
  [/^hoa( hoc)?\b/, 'flask', 'teal'],
  [/\bsinh( hoc)?\b/, 'dna', 'rose'],
  [/\b(ngu van|van hoc|tieng viet)\b|^van$/, 'feather', 'amber'],
  [/^(?:(?:tieng )?anh(?: van| ngu)?|english|ngoai ngu)\b/, 'speech', 'indigo'],
  [/\blich su\b|^su$/, 'landmark', 'amber'],
  [/\bdia( ly| li| hoc)?\b/, 'compass', 'teal'],
  [/\b(tin hoc|tin|lap trinh|cong nghe thong tin|ict)\b/, 'code', 'blue'],
  [/\bkhoa hoc( tu nhien)?\b/, 'prism', 'violet'],
  [/\b(my thuat|ve|hoi hoa)\b/, 'palette', 'rose'],
  [/\b(am nhac|nhac)\b/, 'music', 'indigo'],
  [/\b(giao duc cong dan|phap luat|gdcd)\b/, 'scales', 'blue'],
  [/\b(kinh te|ke toan|quan tri)\b/, 'briefcase', 'amber'],
  [/\b(the duc|the thao|giao duc the chat)\b/, 'activity', 'teal'],
];

const simplify = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function buildSubjectMarks(subjects: ReadonlyArray<Pick<Taxon, 'id' | 'name'>>) {
  const marks = new Map<number, Mark>(),
    usedArt = new Set<SymbolName>(),
    usedCodes = new Set<string>();
  for (const subject of [...subjects].sort((a, b) => a.id - b.id)) {
    const key = simplify(subject.name);
    const art = rules.find(([match]) => match.test(key));
    if (art && !usedArt.has(art[1])) {
      usedArt.add(art[1]);
      marks.set(subject.id, { kind: art[1], tone: art[2] });
      continue;
    }
    const words = key.split(' ').filter(Boolean);
    let code = (
      words.length > 1
        ? words
            .slice(0, 3)
            .map((w) => w[0])
            .join('')
        : key.slice(0, 3)
    ).toUpperCase();
    if (!code || usedCodes.has(code)) {
      code = '·' + subject.id.toString(36).toUpperCase();
    }
    usedCodes.add(code);
    marks.set(subject.id, { code, tone: tones[subject.id % tones.length] ?? 'blue' });
  }
  return marks;
}

export function SubjectIcon({ mark, small = false }: { mark: Mark | undefined; small?: boolean }) {
  if (!mark) return null;
  return (
    <span
      className={'tc-subject-mark' + (small ? ' tc-subject-mark-sm' : '')}
      data-tone={mark.tone}
      data-subject-glyph={'kind' in mark ? mark.kind : 'text:' + mark.code}
      aria-hidden="true"
    >
      {'kind' in mark ? (
        <svg
          viewBox="0 0 24 24"
          width={21}
          height={21}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.65}
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
        >
          <path d={symbols[mark.kind]} />
        </svg>
      ) : (
        <span className="tc-subject-mark-text" data-long={mark.code.length > 4 || undefined}>
          {mark.code}
        </span>
      )}
    </span>
  );
}
