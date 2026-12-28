import { z } from 'zod';
import { clean } from './catalog.js';
import { tutorConversation } from './assistant-search.js';
import { duePendingSql } from './booking-holds.js';
import { rows } from './db.js';
import { normalize, vnInstant, type User } from './domain.js';
// Chatbot của hệ thống: luật + cơ sở tri thức về LearnBridge; tìm gia sư dùng cùng bộ lọc bắt buộc/ưu tiên.
// Chỉ khi bật CHATBOT_LLM=true và có ANTHROPIC_API_KEY mới dùng mô hình ngôn ngữ cho câu hỏi tự do (kèm giới hạn kiến thức bên dưới).
type Link = { label: string; to: string };
const faq: { keys: string[]; answer: string; links?: Link[] }[] = [
  {
    keys: ['dat lich', 'dat buoi', 'dat gia su', 'gui yeu cau'],
    answer:
      'Mở hồ sơ gia sư, chọn môn, ngày và khung giờ còn trống rồi gửi yêu cầu. Giờ bạn chọn được giữ chỗ cho tới khi gia sư nhận hoặc từ chối. Nếu có người khác vừa giữ giờ đó, hệ thống sẽ báo lý do và gợi ý giờ khác.',
    links: [{ label: 'Tìm gia sư', to: '/tutors' }],
  },
  {
    keys: ['doi lich', 'doi gio', 'hoan lich'],
    answer:
      'Với buổi đã xác nhận, mở Yêu cầu học → "Đổi lịch" và đề xuất giờ mới. Lịch cũ được giữ nguyên cho tới khi bên kia đồng ý và giờ mới vẫn còn trống.',
  },
  {
    keys: ['huy lich', 'huy buoi', 'huy yeu cau'],
    answer: 'Bạn có thể hủy yêu cầu đang chờ hoặc đã nhận trước giờ bắt đầu trong mục Yêu cầu học.',
  },
  {
    keys: ['thanh toan', 'hoc phi', 'tra tien', 'vnpay'],
    answer:
      'Sau khi gia sư nhận dạy, mở Yêu cầu học → Thanh toán học phí. Bản này chạy chế độ thử nghiệm (không thu tiền thật).',
    links: [{ label: 'Thanh toán', to: '/student/payments' }],
  },
  {
    keys: ['danh gia', 'sao', 'review', 'bao cao'],
    answer:
      'Mỗi buổi học đã hoàn thành được đánh giá một lần, chỉ bởi học sinh của buổi đó. Bạn có thể báo cáo đánh giá không phù hợp; quản trị viên xem xét và chỉ ẩn kèm lý do.',
  },
  {
    keys: ['nhat ky', 'bai tap', 'nhan xet'],
    answer:
      'Sau mỗi buổi hoàn thành, gia sư ghi nội dung đã học, điểm cần cải thiện và bài tập/mục tiêu buổi tới. Học sinh hoặc phụ huynh xem tại mục Nhật ký học tập.',
    links: [{ label: 'Nhật ký học tập', to: '/student/journal' }],
  },
  {
    keys: ['tro thanh gia su', 'dang ky gia su', 'duyet ho so', 'xac minh'],
    answer:
      'Đăng ký tài khoản Gia sư, hoàn thiện hồ sơ, tải ảnh giấy tờ và bằng cấp rồi bấm "Gửi duyệt". Quản trị viên kiểm tra minh chứng và có thể yêu cầu bổ sung.',
    links: [{ label: 'Đăng ký gia sư', to: '/register?role=tutor' }],
  },
  {
    keys: ['hoc thu', 'video', 'khoa hoc mien phi', 'tham khao'],
    answer:
      'Gia sư có thể đăng video giới thiệu và khóa học thử miễn phí; nội dung chỉ hiện sau khi quản trị viên duyệt.',
    links: [{ label: 'Học thử miễn phí', to: '/library' }],
  },
  {
    keys: ['google', 'calendar', 'meet', 'classroom', 'drive', 'gmail', 'tasks'],
    answer:
      'Vào Tích hợp Google để kết nối: Calendar (đồng bộ lịch), Tasks (công việc), Classroom (lớp và bài tập), Meet (phòng học), Drive (tài liệu) và Gmail (nhắc lịch). Bạn chọn từng quyền và có thể ngắt kết nối bất kỳ lúc nào.',
  },
  {
    keys: ['tin nhan', 'nhan tin', 'lien he gia su'],
    answer:
      'Bạn có thể nhắn tin trực tiếp với gia sư từ hồ sơ của họ trước khi đặt lịch. Sau khi đặt lịch, hội thoại theo từng yêu cầu học nằm ở mục Tin nhắn.',
  },
  {
    keys: ['diem phu hop', 'goi y', 'ai ', 'chinh xac'],
    answer:
      '"Điểm phù hợp" là điểm xếp hạng cộng từ các tiêu chí bạn nhập, không phải độ chính xác của AI. Bạn có thể chọn tiêu chí nào bắt buộc (loại hẳn) và tiêu chí nào chỉ ưu tiên (cộng điểm), mỗi kết quả đều có dòng lý do.',
    links: [{ label: 'Gợi ý theo nhu cầu', to: '/recommend' }],
  },
];
const kb = faq.map((f) => f.answer).join('\n');
async function llm(
  message: string,
  history: { role: string; text: string }[],
): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || process.env.CHATBOT_LLM !== 'true') return null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({
        model: process.env.CHATBOT_MODEL || 'claude-haiku-5-5',
        max_tokens: 350,
        system:
          'Bạn là trợ lý của nền tảng gia sư LearnBridge. Trả lời ngắn gọn bằng tiếng Việt, chỉ dựa trên cơ sở tri thức sau. Nếu không có thông tin, nói chưa rõ và gợi ý liên hệ quản trị viên. Không bịa chính sách, giá hay tính năng. Không nói "độ chính xác AI" khi nhắc điểm phù hợp.\n\n' +
          kb,
        messages: [
          ...history
            .slice(-6)
            .map((h) => ({ role: h.role === 'bot' ? 'assistant' : 'user', content: h.text })),
          { role: 'user', content: message },
        ],
      }),
    });
    if (!r.ok) return null;
    const d: any = await r.json();
    const t = d?.content?.find((c: any) => c.type === 'text')?.text;
    return typeof t === 'string' && t.trim() ? t.trim().slice(0, 1200) : null;
  } catch {
    return null;
  }
}
async function personal(u: User, t: string) {
  if (
    /(buoi hoc|lich).*(sap toi|tiep theo|ke tiep|hom nay|tuan nay)|sap toi.*(buoi|lich)/.test(t)
  ) {
    const who = u.role === 'student' ? 'r.StudentUserID=?' : 't.UserID=?';
    const list = (
      await rows(
        `SELECT r.LessonDate d,LEFT(r.LessonTime,5) h,m.SubjectName s,r.Status st FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN subjects m ON m.SubjectID=r.SubjectID WHERE ${who} AND r.Status IN ('accepted','pending') AND NOT ${duePendingSql('r')} AND r.LessonDate IS NOT NULL AND r.LessonDate>=CURRENT_DATE ORDER BY r.LessonDate,r.LessonTime LIMIT 20`,
        [u.id],
      )
    )
      .filter((x) => vnInstant(String(x.d).slice(0, 10), x.h) > Date.now())
      .slice(0, 3);
    return list.length
      ? {
          answer:
            'Lịch sắp tới của bạn:\n' +
            list
              .map(
                (x) =>
                  '• ' +
                  String(x.d).slice(0, 10).split('-').reverse().join('/') +
                  ' ' +
                  x.h +
                  ' · ' +
                  x.s +
                  (x.st === 'pending' ? ' (đang chờ xác nhận)' : ' (đã xác nhận)'),
              )
              .join('\n'),
          links: [{ label: 'Mở lịch', to: '/' + u.role + '/calendar' }],
        }
      : {
          answer: 'Bạn chưa có buổi học nào sắp tới.',
          links: [{ label: 'Tìm gia sư', to: '/tutors' }],
        };
  }
  if (u.role === 'student' && /bai tap/.test(t)) {
    const n = Number(
      (
        await rows(
          "SELECT COUNT(*) n FROM lesson_logs l JOIN tutor_requests r ON r.RequestID=l.RequestID WHERE r.StudentUserID=? AND l.HomeworkStatus IN ('assigned','redo')",
          [u.id],
        )
      )[0]?.n || 0,
    );
    return {
      answer: n ? 'Bạn có ' + n + ' bài tập đang cần nộp.' : 'Hiện không có bài tập nào cần nộp.',
      links: [{ label: 'Nhật ký học tập', to: '/student/journal' }],
    };
  }
  return null;
}
const input = z.object({
  message: clean(500).refine((s) => s.length >= 1),
  criteria: z.any().optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'bot']), text: z.string().max(1200) }))
    .max(12)
    .optional(),
});
export async function chat(raw: unknown, user: User | null) {
  const p = input.parse(raw),
    t = normalize(p.message);
  if (/^(xin chao|chao|hello|hi|hey)(?: ban)?[!., ]*$/.test(t))
    return {
      answer:
        'Chào bạn! Mình có thể giúp tìm gia sư, giải thích cách đặt lịch, nhật ký học tập, thanh toán hoặc tích hợp Google.',
      suggestions: [
        'Tìm gia sư Toán lớp 9 online dưới 150k',
        'Cách đổi lịch học?',
        'Buổi học sắp tới của tôi',
      ],
      source: 'rule',
    };
  if (/^(cam on|thanks|thank you)(?: ban)?[!., ]*$/.test(t))
    return { answer: 'Rất vui được giúp bạn!', suggestions: [], source: 'rule' };
  if (user && user.role !== 'admin') {
    const mine = await personal(user, t);
    if (mine) return { ...mine, suggestions: [], source: 'account' };
  }
  const search = await tutorConversation(p.message, p.criteria, user);
  if (search) return search;
  const hit = faq
    .map((f) => ({ f, n: f.keys.filter((k) => t.includes(k)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)[0];
  if (hit)
    return { answer: hit.f.answer, links: hit.f.links || [], suggestions: [], source: 'faq' };
  const free = await llm(p.message, p.history || []);
  if (free) return { answer: free, suggestions: [], source: 'llm' };
  return {
    answer:
      'Mình chưa hiểu rõ câu hỏi. Bạn có thể mô tả nhu cầu như "Toán lớp 9 online dưới 150k, tối thứ Ba", hoặc hỏi về đặt lịch, đổi lịch, thanh toán, nhật ký học tập, Google.',
    suggestions: ['Cách đặt lịch học?', 'Điểm phù hợp tính thế nào?', 'Làm sao trở thành gia sư?'],
    source: 'fallback',
  };
}
