export type Role = 'student' | 'tutor' | 'admin';
export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}
export interface Taxon {
  id: number;
  name: string;
  icon?: string;
  group?: string;
  tutorCount?: number;
}
export interface Availability {
  day: number;
  slot: string;
}
export interface Tutor {
  id: number;
  name: string;
  avatar?: string | null;
  headline?: string | null;
  bio?: string | null;
  education?: string | null;
  city?: string | null;
  district?: string | null;
  mode?: string;
  price: number;
  subjectRates?: { subjectId: number; rate: number; override: number | null }[];
  priceScope?: 'subject' | 'matched-max' | 'minimum' | 'default';
  rating?: number;
  reviews?: number;
  experience?: number;
  subjectIds: number[];
  gradeIds: number[];
  subjects: string[];
  grades: string[];
  availability: Availability[];
  isOwn?: boolean;
  approved?: boolean;
  favorite?: boolean;
  score?: number | null;
  reasons?: string[];
  reviewItems?: Review[];
  goals?: string[];
  summary?: string;
  matched?: Reason[];
  missed?: Reason[];
  verified?: boolean;
  mediaCount?: number;
  occupation?: string;
  teachingMethod?: string;
  achievements?: string;
}
export interface Reason {
  key: string;
  text: string;
}
export interface Review {
  id: number;
  name: string;
  rating: number;
  comment?: string;
  createdAt?: string;
  subjectName?: string;
  lessonDate?: string | null;
}
export interface TutorPage {
  items: Tutor[];
  total: number;
  page: number;
  pages: number;
}
export type MustKey = 'subject' | 'grade' | 'mode' | 'city' | 'budget' | 'availability';
export interface Relaxation {
  key: MustKey;
  label: string;
  count: number;
  message: string;
}
export interface Recommendation {
  items: Tutor[];
  strategy: string;
  must: MustKey[];
  priority: MustKey[];
  excluded: number;
  pool: number;
  relaxations: Relaxation[];
  note: string;
}
export interface Catalog {
  subjects: Taxon[];
  grades: Taxon[];
  cities?: string[];
}
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
export function json(method: string, data?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  };
}
// A distinct API path selects a distinct HttpOnly cookie and JWT audience on the server.
export const adminLocation = (path: string) => /^\/admin(?:\/|$)|^\/login\/admin\/?$/i.test(path);
export function apiUrl(
  path: string,
  admin = typeof window !== 'undefined' && adminLocation(window.location.pathname),
) {
  return (admin ? '/admin-api' : '/api') + path;
}
export function safeExternalUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined;
  } catch {
    return undefined;
  }
}
export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  const admin = typeof window !== 'undefined' && adminLocation(window.location.pathname);
  const response = await fetch(apiUrl(path, admin), {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const type = response.headers.get('Content-Type') ?? '';
  const data = type.includes('application/json') ? await response.json() : undefined;
  if (
    response.status === 401 &&
    !(/^\/login(?:\/|$)/.test(path) || ['/register', '/trust/appeals'].includes(path)) &&
    typeof window !== 'undefined' &&
    admin === adminLocation(window.location.pathname)
  )
    window.dispatchEvent(new Event('tc-session-invalidated'));
  if (!response.ok)
    throw new HttpError(
      response.status,
      data?.message ??
        (typeof data?.error === 'string' ? data.error : undefined) ??
        'Không thể kết nối với hệ thống. Vui lòng thử lại.',
      data,
    );
  return data as T;
}
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';
