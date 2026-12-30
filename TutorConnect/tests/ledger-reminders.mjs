import assert from 'node:assert/strict';
// Integration test. Use only a fresh local fixture database, never a real database.
if (
  process.env.TEST_DB_ALLOW_WRITES !== '1' ||
  process.env.DB_NAME !== 'tc_ledger_fixture' ||
  !['127.0.0.1', 'localhost'].includes(process.env.DB_HOST || '') ||
  process.env.PAYMENT_MODE !== 'demo' ||
  Number(process.env.LEDGER_COMMISSION_BPS ?? '1000') !== 1000
) {
  throw new Error(
    'Require TEST_DB_ALLOW_WRITES=1, DB_NAME=tc_ledger_fixture, DB_HOST=127.0.0.1 or localhost, PAYMENT_MODE=demo and LEDGER_COMMISSION_BPS=1000.',
  );
}
const base = new URL('../backend/dist/', import.meta.url).href;
const { db, rows, write, one } = await import(base + 'db.js');
const { ensurePayments, beginPayment, finishDemo } = await import(base + 'payments.js');
const { ensureLessonsPlus } = await import(base + 'lessons-plus.js');
const { ensureLedger, reconcileLedger, listLedger, applyLedger, ledgerCsv, commissionFor } =
  await import(base + 'ledger.js');
const { ensureReminders, dispatchReminders, dueReminder } = await import(base + 'reminders.js');
async function run() {
  const version = await one('SELECT DATABASE() activeName');
  assert.equal(version.activeName, 'tc_ledger_fixture');
  const preflight = await one(
    "SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('booking_payments','lesson_disputes','tutor_ledger_entries','lesson_reminder_log')",
  );
  assert.equal(
    Number(preflight.n),
    0,
    'Run against a fresh fixture created with database/schema.sql và database/seed.sql, not an active app database.',
  );
  await db.query(
    "ALTER TABLE notifications ADD COLUMN Ref INT NULL,ADD COLUMN Kind VARCHAR(16) NOT NULL DEFAULT 'booking'",
  );
  await ensurePayments();
  await ensureLessonsPlus();
  await ensureLedger();
  await ensureLedger();
  await ensureReminders();
  await ensureReminders();
  const student = await one(
    "SELECT UserID id,FullName name,Email email,Role role FROM users WHERE Role='student' ORDER BY UserID LIMIT 1",
  );
  const admin = await one(
    "SELECT UserID id,FullName name,Email email,Role role FROM users WHERE Role='admin' ORDER BY UserID LIMIT 1",
  );
  const tutors = await rows(
    'SELECT u.UserID id,u.FullName name,u.Email email,u.Role role,t.TutorID tutorId FROM users u JOIN tutors t ON t.UserID=u.UserID ORDER BY t.TutorID LIMIT 2',
  );
  const tutor = tutors[0],
    other = tutors[1];
  const subject = (await one('SELECT SubjectID id FROM subjects ORDER BY SubjectID LIMIT 1')).id;
  const { insertId: id } = await write(
    "INSERT INTO tutor_requests(StudentUserID,TutorID,SubjectID,Mode,SessionsPerWeek,Status,LessonDate,LessonTime) VALUES (?,?,?,'online',1,'accepted','2031-01-02','08:00')",
    [student.id, tutor.tutorId, subject],
  );
  await write(
    "INSERT INTO lesson_plan_items(RequestID,Kind,Price) VALUES (?,'trial-paid',125001)",
    [id],
  );
  assert.equal(dueReminder('2031-01-02', '08:00', Date.parse('2031-01-01T01:00:00Z')), 1440);
  assert.equal(dueReminder('2031-01-02', '08:00', Date.parse('2031-01-02T00:00:00Z')), 60);
  assert.equal(dueReminder('2031-01-02', '08:00', Date.parse('2031-01-02T01:00:00Z')), null);
  const now = Date.parse('2031-01-01T02:00:00Z');
  assert.equal((await dispatchReminders({ now, onlyBooking: id })).sent, 2);
  assert.equal((await dispatchReminders({ now, onlyBooking: id })).sent, 0);
  assert.equal(
    (await dispatchReminders({ now: Date.parse('2031-01-02T00:20:00Z'), onlyBooking: id })).sent,
    2,
  );
  await write("UPDATE tutor_requests SET LessonTime='09:00' WHERE RequestID=?", [id]);
  assert.equal(
    (await dispatchReminders({ now: Date.parse('2031-01-01T03:00:00Z'), onlyBooking: id })).sent,
    2,
  );
  await write("UPDATE tutor_requests SET Status='cancelled' WHERE RequestID=?", [id]);
  assert.equal(
    (await dispatchReminders({ now: Date.parse('2031-01-02T01:30:00Z'), onlyBooking: id })).sent,
    0,
  );
  assert.equal(
    (await one("SELECT COUNT(*) n FROM notifications WHERE Kind='reminder' AND RequestID=?", [id]))
      .n,
    6,
  );
  await write("UPDATE tutor_requests SET Status='accepted' WHERE RequestID=?", [id]);
  const quote = await beginPayment(student, id);
  assert.equal(quote.amount, 125001);
  const paid = await finishDemo(student, id, { result: 'paid', reference: quote.reference });
  assert.equal(paid.status, 'paid');
  await Promise.all([reconcileLedger(admin), reconcileLedger(admin)]);
  assert.equal(
    (await one('SELECT COUNT(*) n FROM tutor_ledger_entries WHERE RequestID=?', [id])).n,
    1,
  );
  const pending = (await listLedger(tutor, {})).items.find((x) => x.bookingId === id);
  assert.equal(pending.state, 'pending');
  assert.equal(pending.fee, 12500);
  assert.equal(pending.net, 112501);
  assert.equal(pending.entries[0].reason, '');
  assert.ok(!(await listLedger(other, {})).items.some((x) => x.bookingId === id));
  const settle = { kind: 'settle', key: 'settleAttempt1', reason: 'Đối soát thử' };
  await assert.rejects(applyLedger(admin, id, settle), /hoàn thành/);
  await assert.rejects(applyLedger(tutor, id, settle), /quản trị/);
  await write("UPDATE tutor_requests SET Status='completed' WHERE RequestID=?", [id]);
  await write("INSERT INTO lesson_disputes(RequestID,ReporterID,Kind) VALUES (?,?,'no-show')", [
    id,
    student.id,
  ]);
  assert.equal((await listLedger(admin, {})).items.find((x) => x.bookingId === id).state, 'frozen');
  await assert.rejects(applyLedger(admin, id, settle), /Sự cố/);
  await write("UPDATE lesson_disputes SET Status='dismissed' WHERE RequestID=?", [id]);
  assert.equal((await applyLedger(admin, id, settle)).state, 'settled');
  assert.equal((await applyLedger(admin, id, settle)).entries.length, 2);
  await assert.rejects(
    applyLedger(admin, id, { ...settle, reason: 'Mã giống dữ liệu khác' }),
    /đã dùng/,
  );
  const refunded = await applyLedger(admin, id, {
    kind: 'refund',
    key: 'refundAttempt1',
    amount: 25001,
    reason: 'Hoàn một phần thử',
  });
  assert.equal(refunded.gross, 100000);
  assert.equal(refunded.fee, 10000);
  assert.equal(refunded.net, 90000);
  await assert.rejects(
    applyLedger(admin, id, {
      kind: 'refund',
      key: 'refundAttempt2',
      amount: 100001,
      reason: 'Hoàn vượt số dư',
    }),
    /vượt/,
  );
  const adjust = await applyLedger(admin, id, {
    kind: 'adjustment',
    key: 'adjustAttempt1',
    amount: -1,
    reason: 'Điều chỉnh làm tròn thử',
  });
  assert.equal(adjust.gross, 99999);
  assert.equal(adjust.fee, commissionFor(99999, 1000));
  const csv = ledgerCsv([{ ...adjust, studentName: '=1+1' }]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('\"\'=1+1\"'));
  const all = await listLedger(admin, { state: 'settled' });
  assert.equal(all.items.find((x) => x.bookingId === id).entries.length, 4);
  console.log(
    'PASS ledger: actual demo payment, quote snapshot, concurrent idempotent capture, access control, dispute freeze, append-only settlement/refund/adjustment, exact commission, CSV formula mitigation; reminders: 24h/1h boundaries, both roles, repeat-scan dedup, reschedule and cancel.',
  );
}
try {
  await run();
} finally {
  await db.end();
}
