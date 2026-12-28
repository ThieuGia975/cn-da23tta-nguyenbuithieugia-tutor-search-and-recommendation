import { Router, type Request, type Response } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { gate } from './auth.js';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';

const cap = 9_999_999_999;
const modes = ['demo', 'vnpay-sandbox'] as const;
type Mode = (typeof modes)[number];
type Kind = 'capture' | 'refund' | 'adjustment' | 'settle';
type State = 'pending' | 'releasable' | 'settled' | 'frozen' | 'refund_required' | 'refunded';
type Head = {
  bookingId: number;
  studentId: number;
  tutorUserId: number;
  studentName: string;
  tutorName: string;
  subjectName: string;
  bookingStatus: string;
  date: string | null;
  time: string | null;
  disputed: number;
};
type Snapshot = {
  paymentId: number;
  mode: Mode;
  paymentReference: string;
  amount: number | string;
};
type Entry = {
  id: number;
  bookingId: number;
  paymentId: number;
  actorId: number | null;
  operationKey: string;
  kind: Kind;
  grossDelta: number | string;
  feeDelta: number | string;
  commissionBps: number;
  reason: string;
  createdAt: string;
};
const states = [
  'pending',
  'releasable',
  'settled',
  'frozen',
  'refund_required',
  'refunded',
] as const;
export const commissionFor = (gross: number, bps: number) =>
  Math.floor((gross * bps + 5000) / 10000);
function configuredFee() {
  const bps = Number(process.env.LEDGER_COMMISSION_BPS ?? '1000');
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 3000)
    throw new Error('LEDGER_COMMISSION_BPS phải là số nguyên trong 0–3000.');
  return bps;
}
export function ledgerPosition(
  bookingStatus: string,
  disputed: boolean,
  total: number,
  settled: boolean,
): State {
  if (disputed) return 'frozen';
  if (total === 0) return 'refunded';
  if (['cancelled', 'rejected'].includes(bookingStatus)) return 'refund_required';
  if (settled) return 'settled';
  return bookingStatus === 'completed' ? 'releasable' : 'pending';
}
export async function ensureLedger() {
  configuredFee();
  try {
    await rows('SELECT EntryID FROM tutor_ledger_entries LIMIT 0');
    return;
  } catch (e) {
    if ((e as { code?: string }).code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  await write(`CREATE TABLE IF NOT EXISTS tutor_ledger_entries (
 EntryID BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 RequestID INT NOT NULL, PaymentID BIGINT UNSIGNED NOT NULL, ActorID INT NULL,
 OperationKey VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 Kind ENUM('capture','refund','adjustment','settle') NOT NULL,
 GrossDelta DECIMAL(13,0) NOT NULL, FeeDelta DECIMAL(13,0) NOT NULL,
 CommissionBps SMALLINT UNSIGNED NOT NULL, Reason VARCHAR(250) NOT NULL,
 CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT uq_ledger_operation UNIQUE(RequestID,OperationKey),
 INDEX idx_ledger_payment (PaymentID),
 CONSTRAINT fk_ledger_request FOREIGN KEY(RequestID) REFERENCES tutor_requests(RequestID) ON DELETE RESTRICT,
 CONSTRAINT fk_ledger_payment FOREIGN KEY(PaymentID) REFERENCES booking_payments(PaymentID) ON DELETE RESTRICT,
 CONSTRAINT fk_ledger_actor FOREIGN KEY(ActorID) REFERENCES users(UserID) ON DELETE RESTRICT,
 CONSTRAINT chk_ledger_fee CHECK(CommissionBps<=3000),
 CONSTRAINT chk_ledger_direction CHECK ((Kind='capture' AND GrossDelta>0 AND FeeDelta>=0) OR (Kind='refund' AND GrossDelta<0 AND FeeDelta<=0) OR (Kind='adjustment' AND GrossDelta<>0) OR (Kind='settle' AND GrossDelta=0 AND FeeDelta=0))
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}
const headerColumns = `r.RequestID bookingId,r.StudentUserID studentId,t.UserID tutorUserId,s.FullName studentName,u.FullName tutorName,m.SubjectName subjectName,
 r.Status bookingStatus,r.LessonDate date,LEFT(r.LessonTime,5) time,
 EXISTS(SELECT 1 FROM lesson_disputes d WHERE d.RequestID=r.RequestID AND d.Status='open') disputed`;
const from = ` FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN users s ON s.UserID=r.StudentUserID
 JOIN users u ON u.UserID=t.UserID JOIN subjects m ON m.SubjectID=r.SubjectID`;
const payColumns =
  'p.PaymentID paymentId,p.Provider mode,p.Reference paymentReference,p.AmountVnd amount';
const lines =
  'SELECT EntryID id,RequestID bookingId,PaymentID paymentId,ActorID actorId,OperationKey operationKey,Kind kind,GrossDelta grossDelta,FeeDelta feeDelta,CommissionBps commissionBps,Reason reason,CreatedAt createdAt FROM tutor_ledger_entries';
function scope(u: User) {
  return {
    sql: u.role === 'admin' ? '1=1' : u.role === 'tutor' ? 't.UserID=?' : 'r.StudentUserID=?',
    args: u.role === 'admin' ? [] : [u.id],
  };
}
async function scopeBooking(u: User, id: number, cx: PoolConnection) {
  if (!(await one('SELECT RequestID FROM tutor_requests WHERE RequestID=? FOR UPDATE', [id], cx)))
    return undefined;
  const s = scope(u);
  return one<Head>(
    'SELECT ' + headerColumns + from + ' WHERE r.RequestID=? AND ' + s.sql,
    [id, ...s.args],
    cx,
  );
}
function nonNegativeInteger(raw: unknown) {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 && n <= cap ? n : null;
}
async function capture(u: User, id: number, cx: PoolConnection) {
  const r = await scopeBooking(u, id, cx);
  if (!r) throw new HttpError(404, 'Không tìm thấy yêu cầu thuộc phạm vi của bạn.');
  const p = await one<Snapshot>(
    `SELECT ${payColumns} FROM booking_payments p WHERE p.RequestID=? AND p.Status='paid' ORDER BY p.PaymentID LIMIT 1`,
    [id],
    cx,
  );
  if (!p || !modes.includes(p.mode))
    throw new HttpError(409, 'Chưa có thanh toán thử nghiệm thành công cho buổi này.');
  let entries = await rows<Entry>(lines + ' WHERE RequestID=? ORDER BY EntryID', [id], cx);
  if (!entries.length) {
    const amount = nonNegativeInteger(p.amount),
      bps = configuredFee();
    if (amount === null || amount === 0)
      throw new HttpError(409, 'Chi trả thử nghiệm không có số tiền hợp lệ.');
    await append(
      cx,
      id,
      p.paymentId,
      null,
      'capture:' + p.paymentId,
      'capture',
      amount,
      commissionFor(amount, bps),
      bps,
      'Chụp lại giao dịch thử đã ghi nhận thành công.',
    );
    entries = await rows<Entry>(lines + ' WHERE RequestID=? ORDER BY EntryID', [id], cx);
  }
  if (entries[0].kind !== 'capture' || String(entries[0].paymentId) !== String(p.paymentId))
    throw new HttpError(409, 'Có chênh lệch giữa giao dịch và sổ theo dõi; cần đối soát quản trị.');
  return { r, p, entries };
}
function append(
  cx: PoolConnection,
  id: number,
  pay: number,
  actor: number | null,
  key: string,
  kind: Kind,
  gross: number,
  fee: number,
  bps: number,
  reason: string,
) {
  return write(
    'INSERT INTO tutor_ledger_entries(RequestID,PaymentID,ActorID,OperationKey,Kind,GrossDelta,FeeDelta,CommissionBps,Reason) VALUES (?,?,?,?,?,?,?,?,?)',
    [id, pay, actor, key, kind, gross, fee, bps, reason],
    cx,
  );
}
function summarize(r: Head, p: Snapshot, entries: Entry[], role: User['role'] = 'admin') {
  const gross = entries.reduce((n, x) => n + Number(x.grossDelta), 0),
    fee = entries.reduce((n, x) => n + Number(x.feeDelta), 0);
  const refund = -entries
    .filter((x) => x.kind === 'refund')
    .reduce((n, x) => n + Number(x.grossDelta), 0);
  const adjustments = entries
    .filter((x) => x.kind === 'adjustment')
    .reduce((n, x) => n + Number(x.grossDelta), 0);
  const state = ledgerPosition(
    r.bookingStatus,
    !!r.disputed,
    gross,
    entries.some((x) => x.kind === 'settle'),
  );
  const common = {
    bookingId: r.bookingId,
    studentName: r.studentName,
    tutorName: r.tutorName,
    subjectName: r.subjectName,
    bookingStatus: r.bookingStatus,
    date: r.date,
    time: r.time,
    disputed: !!r.disputed,
    mode: p.mode,
    paymentReference: p.paymentReference,
    initialAmount: Number(p.amount),
    gross,
    refund,
    adjustments,
    state,
  };
  const history = entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    grossDelta: Number(e.grossDelta),
    createdAt: e.createdAt,
    ...(role === 'student'
      ? {}
      : { feeDelta: Number(e.feeDelta), reason: role === 'admin' ? e.reason : '' }),
  }));
  if (role === 'student') return { ...common, entries: history };
  return {
    ...common,
    fee,
    net: gross - fee,
    commissionBps: entries[0]?.commissionBps ?? 0,
    entries: history,
  };
}
type View = ReturnType<typeof summarize>;
export async function reconcileLedger(u: User, limit = 200) {
  const s = scope(u);
  const missing = await rows<{ id: number }>(
    `SELECT DISTINCT r.RequestID id ${from} JOIN booking_payments p ON p.RequestID=r.RequestID
  LEFT JOIN tutor_ledger_entries e ON e.RequestID=r.RequestID AND e.Kind='capture'
  WHERE p.Status='paid' AND e.EntryID IS NULL AND ${s.sql} ORDER BY r.RequestID ASC LIMIT ?`,
    [...s.args, limit],
  );
  let processed = 0;
  const exceptions: number[] = [];
  for (const r of missing) {
    try {
      await tx((cx) => capture(u, r.id, cx));
      processed++;
    } catch (e) {
      if (e instanceof HttpError) {
        exceptions.push(r.id);
        continue;
      }
      throw e;
    }
  }
  return { scanned: missing.length, processed, exceptions };
}
const querySchema = z.object({
  state: z.enum(states).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export async function listLedger(u: User, raw: unknown, exporting = false) {
  const q = querySchema.parse(raw),
    s = scope(u);
  if (q.from && q.to && q.from > q.to)
    throw new HttpError(400, 'Ngày bắt đầu phải không sau ngày kết thúc.');
  await reconcileLedger(u, 300);
  const more = (q.from ? ' AND r.LessonDate>=?' : '') + (q.to ? ' AND r.LessonDate<=?' : '');
  const params = [...s.args, ...(q.from ? [q.from] : []), ...(q.to ? [q.to] : [])];
  return tx(async (cx) => {
    const entries = await rows<Head & Snapshot>(
      `SELECT ${headerColumns},${payColumns}${from}
   JOIN tutor_ledger_entries c ON c.RequestID=r.RequestID AND c.Kind='capture'
   JOIN booking_payments p ON p.PaymentID=c.PaymentID
   WHERE ${s.sql}${more} ORDER BY r.RequestID DESC LIMIT 2001`,
      params,
      cx,
    );
    if (entries.length > 2000)
      throw new HttpError(422, 'Thêm bộ lọc ngày để giới hạn tối đa 2.000 buổi mỗi lần đối soát.');
    const events = entries.length
      ? await rows<Entry>(
          lines + ' WHERE RequestID IN (' + entries.map(() => '?').join(',') + ') ORDER BY EntryID',
          entries.map((r) => r.bookingId),
          cx,
        )
      : [];
    const byRequest = new Map<number, Entry[]>();
    for (const e of events) {
      let list = byRequest.get(e.bookingId);
      if (!list) {
        list = [];
        byRequest.set(e.bookingId, list);
      }
      list.push(e);
    }
    const all = entries.map((r) => summarize(r, r, byRequest.get(r.bookingId) || [], u.role));
    const totals = {
      gross: 0,
      refund: 0,
      fee: 0,
      net: 0,
      pending: 0,
      releasable: 0,
      settled: 0,
      frozen: 0,
      refundRequired: 0,
    };
    const selected = all.filter((r) => !q.state || q.state === r.state);
    for (const r of selected) {
      totals.gross += r.gross;
      totals.refund += r.refund;
      if ('net' in r && r.net !== undefined) {
        totals.net += r.net;
        totals.fee += r.fee;
        if (
          r.state === 'pending' ||
          r.state === 'releasable' ||
          r.state === 'settled' ||
          r.state === 'frozen'
        )
          totals[r.state] += r.net;
        if (r.state === 'refund_required') totals.refundRequired += r.gross;
      }
    }
    const missing = await one<{ n: number | string }>(
      `SELECT COUNT(DISTINCT r.RequestID) n${from}
  JOIN booking_payments p ON p.RequestID=r.RequestID AND p.Status='paid'
  LEFT JOIN tutor_ledger_entries c ON c.RequestID=r.RequestID AND c.Kind='capture'
  WHERE ${s.sql}${more} AND c.EntryID IS NULL`,
      params,
      cx,
    );
    return {
      sandbox: true,
      currency: 'VND',
      totals,
      reconciliation: {
        uncaptured: Number(missing?.n || 0),
        refundRequired: selected.filter((r) => r.state === 'refund_required').length,
        frozen: selected.filter((r) => r.state === 'frozen').length,
      },
      items: exporting ? selected : selected.slice((q.page - 1) * 20, q.page * 20),
      page: q.page,
      pages: Math.max(1, Math.ceil(selected.length / 20)),
      total: selected.length,
    };
  });
}
const command = z.object({
  kind: z.enum(['refund', 'adjustment', 'settle']),
  amount: z.number().int().min(-cap).max(cap).optional(),
  reason: z.string().trim().min(3).max(250),
  key: z.string().regex(/^[a-zA-Z0-9_-]{10,64}$/),
});
export async function applyLedger(u: User, id: number, body: unknown) {
  if (u.role !== 'admin') throw new HttpError(403, 'Chỉ quản trị viên đối soát sổ thử nghiệm.');
  const q = command.parse(body);
  if (
    (q.kind === 'refund' && !(q.amount && q.amount > 0)) ||
    (q.kind === 'adjustment' && !q.amount) ||
    (q.kind === 'settle' && q.amount !== undefined)
  )
    throw new HttpError(400, 'Số tiền nguyên VND không hợp lệ cho thao tác.');
  return tx(async (cx) => {
    const { r, p, entries } = await capture(u, id, cx);
    const key = 'admin:' + q.key;
    const grossDelta =
      q.kind === 'refund' ? -(q.amount || 0) : q.kind === 'adjustment' ? q.amount || 0 : 0;
    const duplicate = entries.find((e) => e.operationKey === key);
    if (duplicate) {
      if (
        duplicate.kind !== q.kind ||
        duplicate.reason !== q.reason ||
        Number(duplicate.grossDelta) !== grossDelta ||
        duplicate.actorId !== u.id
      )
        throw new HttpError(409, 'Mã thao tác đã dùng cho thông tin khác.');
      return summarize(r, p, entries);
    }
    const current = summarize(r, p, entries);
    if (current.state === 'frozen')
      throw new HttpError(
        409,
        'Sự cố đang mở. Hãy xử lý trong trang Khiếu nại trước khi thay đổi dòng tiền thử.',
      );
    if (q.kind === 'settle' && current.state !== 'releasable')
      throw new HttpError(
        409,
        'Chỉ quyết toán một lần sau khi hoàn thành, còn số dư và không có khiếu nại mở.',
      );
    // Refunds can follow settlement; they are append-only reversals, not changes to a historic settlement.
    if (
      q.kind === 'adjustment' &&
      (current.state === 'refunded' || current.state === 'refund_required')
    )
      throw new HttpError(
        409,
        'Không thể điều chỉnh một buổi đã hoàn đủ hoặc đang chờ hoàn do hủy.',
      );
    const next = current.gross + grossDelta;
    if (nonNegativeInteger(next) === null)
      throw new HttpError(
        409,
        'Không thể hoàn/giảm vượt số tiền còn lại hoặc vượt hạn mức sổ thử.',
      );
    const bps = entries[0].commissionBps;
    const feeDelta = commissionFor(next, bps) - commissionFor(current.gross, bps);
    await append(cx, id, p.paymentId, u.id, key, q.kind, grossDelta, feeDelta, bps, q.reason);
    return summarize(
      r,
      p,
      await rows<Entry>(lines + ' WHERE RequestID=? ORDER BY EntryID', [id], cx),
    );
  });
}
function csvCell(value: unknown) {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export function ledgerCsv(items: View[]) {
  const head = [
    'Yêu cầu',
    'Học viên',
    'Gia sư',
    'Môn',
    'Ngày học',
    'Cổng thử',
    'Mã giao dịch',
    'Số tiền gốc (VND)',
    'Còn lại (VND)',
    'Phí (VND)',
    'Thực nhận thử (VND)',
    'Đã hoàn (VND)',
    'Điều chỉnh (VND)',
    'Trạng thái',
    'Đang tranh chấp',
  ];
  const body = items.map((r) => [
    r.bookingId,
    r.studentName,
    r.tutorName,
    r.subjectName,
    r.date,
    r.mode,
    r.paymentReference,
    r.initialAmount,
    r.gross,
    'fee' in r ? r.fee : '',
    'net' in r ? r.net : '',
    r.refund,
    r.adjustments,
    r.state,
    r.disputed ? 'Có' : 'Không',
  ]);
  return '\uFEFF' + [head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
const me = (r: Response) => r.locals.user as User;
const id = (q: Request) => z.coerce.number().int().positive().parse(q.params.id);
export const ledgerRouter = Router();
ledgerRouter.get('/ledger', gate('tutor', 'admin'), async (q, r) => {
  r.json(await listLedger(me(r), q.query));
});
ledgerRouter.get('/ledger/export.csv', gate('tutor', 'admin'), async (q, r) => {
  const x = await listLedger(me(r), q.query, true);
  r.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="LearnBridge-ledger-sandbox.csv"',
    'Cache-Control': 'private, no-store',
  }).send(ledgerCsv(x.items));
});
ledgerRouter.post('/ledger/reconcile', gate('admin'), async (_q, r) => {
  r.json(await reconcileLedger(me(r), 500));
});
ledgerRouter.post('/ledger/bookings/:id/actions', gate('admin'), async (q, r) => {
  r.json(await applyLedger(me(r), id(q), q.body));
});
