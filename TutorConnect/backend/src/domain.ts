export type Role = 'student' | 'tutor' | 'admin';
export type User = { id: number; name: string; email: string; role: Role };
export const slots = ['morning', 'afternoon', 'evening'] as const;
export type Slot = { day: number; slot: (typeof slots)[number] };
export type Criteria = {
  subjectIds?: number[];
  gradeId?: number;
  city?: string;
  mode?: string;
  budget?: number;
  availability?: Slot[];
  goal?: string;
  must?: string[];
};
export type Tutor = {
  id: number;
  name: string;
  avatar?: string | null;
  headline: string;
  bio: string;
  city: string;
  district: string;
  mode: string;
  price: number;
  subjectRates?: { subjectId: number; rate: number; override: number | null }[];
  priceScope?: 'subject' | 'matched-max' | 'minimum' | 'default';
  rating: number;
  reviews: number;
  experience: number;
  education: string;
  subjectIds: number[];
  gradeIds: number[];
  subjects: string[];
  grades: string[];
  approved: boolean;
  availability: Slot[];
  favorite: boolean;
  goals: string[];
  views: number;
};
export type Ranking = { id: number; score: number; reasons: string[] };
export const cityList = [
  'Hà Nội',
  'TP. Hồ Chí Minh',
  'Đà Nẵng',
  'Hải Phòng',
  'Cần Thơ',
  'Trà Vinh',
  'Vĩnh Long',
  'Bến Tre',
  'Sóc Trăng',
  'Huế',
  'Nha Trang',
  'Đà Lạt',
  'Biên Hòa',
  'Bình Dương',
  'Vũng Tàu',
];
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const timeGrid: Record<Slot['slot'], string[]> = {
  morning: ['08:00', '09:00', '10:00', '11:00'],
  afternoon: ['13:00', '14:00', '15:00', '16:00', '17:00'],
  evening: ['18:00', '19:00', '20:00'],
};
export function vnInstant(date: string, time: string) {
  return new Date(date + 'T' + time + ':00+07:00').getTime();
}
export function dayFor(date: string) {
  const parsed = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)
    throw new HttpError(400, 'Ngày học không hợp lệ.');
  return parsed.getUTCDay() || 7;
}
export function weeklySlots(date: string, availability: Slot[]) {
  const day = dayFor(date) + 1;
  return availability
    .filter((x) => x.day === day)
    .flatMap((x) => timeGrid[x.slot])
    .filter((t) => vnInstant(date, t) > Date.now())
    .sort();
}
export type BookingStatus = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'rejected';
export type BookingAction = 'accept' | 'reject' | 'cancel' | 'complete';
export class BookingRequest {
  constructor(
    private current: BookingStatus,
    private startAt: number | null,
  ) {}
  get status() {
    return this.current;
  }
  apply(action: BookingAction, actor: Role, now = Date.now()): BookingStatus {
    const isTutor = actor === 'tutor';
    const change: BookingStatus | undefined =
      this.current === 'pending' && isTutor && action === 'accept'
        ? 'accepted'
        : this.current === 'pending' && isTutor && action === 'reject'
          ? 'rejected'
          : (this.current === 'pending' || this.current === 'accepted') &&
              (isTutor || actor === 'student') &&
              action === 'cancel'
            ? 'cancelled'
            : this.current === 'accepted' && isTutor && action === 'complete'
              ? 'completed'
              : undefined;
    if (!change) throw new HttpError(409, 'Không thể thực hiện thao tác ở trạng thái hiện tại.');
    if (change === 'accepted' && this.startAt !== null && now >= this.startAt)
      throw new HttpError(409, 'Khung giờ đã qua.');
    if (change === 'completed' && this.startAt !== null && now < this.startAt + 3600000)
      throw new HttpError(409, 'Chỉ hoàn thành sau giờ kết thúc buổi học.');
    if (change === 'cancelled' && this.startAt !== null && now >= this.startAt)
      throw new HttpError(409, 'Không thể hủy sau giờ bắt đầu.');
    this.current = change;
    return this.current;
  }
}
export function normalize(s: string) {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .trim();
}
const key = (s: Slot) => s.day + '-' + s.slot;
const tokens = (s: string) => new Set(normalize(s).match(/[a-z0-9]{3,}/g) || []);
export interface RecommendationStrategy {
  rank(c: Criteria, tutors: Tutor[]): Ranking[];
}
export class PopularStrategy implements RecommendationStrategy {
  rank(_: Criteria, tutors: Tutor[]) {
    const top = Math.max(1, ...tutors.map((t) => t.views));
    return tutors
      .map((t) => ({
        id: t.id,
        score: Math.min(
          100,
          Math.round(
            (55 * (t.rating * t.reviews + 4 * 5)) / (t.reviews + 5) / 5 +
              (30 * t.views) / top +
              (15 * Math.min(t.reviews, 10)) / 10,
          ),
        ),
        reasons: [
          t.reviews ? t.reviews + ' đánh giá từ học viên' : 'Gia sư đã được duyệt',
          t.views ? t.views + ' lượt xem hồ sơ' : 'Khám phá gia sư mới',
        ],
      }))
      .sort(byScore);
  }
}
const byScore = (a: Ranking, b: Ranking) => b.score - a.score || a.id - b.id;
export class ContentStrategy implements RecommendationStrategy {
  rank(c: Criteria, tutors: Tutor[]) {
    return tutors
      .map((t) => {
        let sum = 0,
          total = 0;
        const reasons: string[] = [];
        function add(w: number, v: number, reason?: string) {
          total += w;
          sum += w * v;
          if (reason) reasons.push(reason);
        }
        if (c.subjectIds?.length) {
          const n = c.subjectIds.filter((id) => t.subjectIds.includes(id)).length;
          add(
            30,
            n / c.subjectIds.length,
            n ? 'Dạy ' + n + '/' + c.subjectIds.length + ' môn bạn chọn' : undefined,
          );
        }
        if (c.gradeId) {
          const ok = t.gradeIds.includes(c.gradeId);
          add(15, +ok, ok ? 'Phù hợp cấp lớp' : undefined);
        }
        if (c.city) {
          const ok = normalize(c.city) === normalize(t.city);
          add(12, ok ? 1 : t.mode !== 'offline' ? 0.35 : 0, ok ? 'Cùng khu vực' : undefined);
        }
        if (c.mode && c.mode !== 'both') {
          const ok = t.mode === c.mode || t.mode === 'both';
          add(8, +ok, ok ? 'Phù hợp hình thức học' : undefined);
        }
        if (c.budget) {
          const ok = t.price > 0 && t.price <= c.budget;
          add(
            10,
            ok ? 1 : t.price ? Math.max(0, 1 - (t.price - c.budget) / (c.budget * 0.3)) : 0,
            ok ? 'Trong ngân sách' : undefined,
          );
        }
        if (c.availability?.length) {
          const open = new Set(t.availability.map(key));
          const n = c.availability.filter((x) => open.has(key(x))).length;
          add(10, n / c.availability.length, n ? 'Trùng ' + n + ' buổi rảnh/tuần' : undefined);
        }
        if (c.goal) {
          const wanted = tokens(c.goal),
            known = tokens([t.headline, t.bio, ...t.goals, ...t.subjects].join(' '));
          const n = [...wanted].filter((x) => known.has(x)).length;
          if (wanted.size)
            add(10, n / wanted.size, n ? 'Có từ khóa trùng mục tiêu học' : undefined);
        }
        add(
          10,
          (t.rating * t.reviews + 4 * 5) / (t.reviews + 5) / 5,
          t.reviews ? t.rating.toFixed(1) + '/5 từ ' + t.reviews + ' đánh giá' : undefined,
        );
        add(
          5,
          Math.min(1, t.experience / 10),
          t.experience ? t.experience + ' năm kinh nghiệm' : undefined,
        );
        return { id: t.id, score: Math.round((100 * sum) / total), reasons };
      })
      .sort(byScore);
  }
}
