import { z } from 'zod';
import { db, one, rows, write } from './db.js';
import { clean } from './catalog.js';
import { dayFor, HttpError, type User } from './domain.js';
const migration = `CREATE TABLE IF NOT EXISTS personal_calendar_notes (
    NoteID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    UserID INT NOT NULL, Title VARCHAR(120) NOT NULL, NoteDate DATE NOT NULL,
    StartTime TIME NULL, EndTime TIME NULL, Description VARCHAR(1500) NOT NULL DEFAULT '',
    Color ENUM('blue','green','orange','purple') NOT NULL DEFAULT 'blue',
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_owner_date(UserID,NoteDate,StartTime,NoteID),
    CONSTRAINT fk_calendar_owner FOREIGN KEY (UserID) REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT chk_personal_times CHECK (EndTime IS NULL OR (StartTime IS NOT NULL AND EndTime>StartTime))
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;
export async function ensurePersonalCalendar() {
  try {
    await db.query('SELECT NoteID FROM personal_calendar_notes LIMIT 0');
  } catch (error: any) {
    if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
    await db.query(migration);
  }
}
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const form = z
  .object({
    title: clean(120).refine((s) => s.length > 0),
    date: z.string().regex(/^(20\d{2}|2100)-\d{2}-\d{2}$/),
    startTime: time.nullish(),
    endTime: time.nullish(),
    description: clean(1500).optional(),
    color: z.enum(['blue', 'green', 'orange', 'purple']).default('blue'),
    busy: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    if (d.endTime && (!d.startTime || d.endTime <= d.startTime))
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'Giờ kết thúc phải sau giờ bắt đầu.',
      });
  });
const select =
  'SELECT NoteID id,Title title,NoteDate date,LEFT(StartTime,5) startTime,LEFT(EndTime,5) endTime,Description description,Color color,IsBusy busy FROM personal_calendar_notes';
function range(m: unknown): [string, string] {
  const month = z
    .string()
    .regex(/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/)
    .parse(m);
  const [year, n] = month.split('-').map(Number);
  return [month + '-01', new Date(Date.UTC(year, n, 1)).toISOString().slice(0, 10)];
}
export async function listNotes(u: User, month: unknown) {
  const [a, b] = range(month);
  return (
    await rows(
      select + ' WHERE UserID=? AND NoteDate>=? AND NoteDate<? ORDER BY NoteDate,StartTime,NoteID',
      [u.id, a, b],
    )
  ).map((n) => ({ ...n, busy: !!n.busy }));
}
function noteInput(raw: unknown) {
  const p = form.parse(raw);
  dayFor(p.date);
  return [
    p.title,
    p.date,
    p.startTime ? p.startTime + ':00' : null,
    p.endTime ? p.endTime + ':00' : null,
    p.description || '',
    p.color,
    +p.busy,
  ];
}
export async function saveNote(u: User, raw: unknown, id?: number) {
  const vals = noteInput(raw);
  if (id) {
    const r = await write(
      'UPDATE personal_calendar_notes SET Title=?,NoteDate=?,StartTime=?,EndTime=?,Description=?,Color=?,IsBusy=? WHERE NoteID=? AND UserID=?',
      [...vals, id, u.id],
    );
    if (
      !r.affectedRows &&
      !(await one('SELECT 1 FROM personal_calendar_notes WHERE NoteID=? AND UserID=?', [id, u.id]))
    )
      throw new HttpError(404, 'Không tìm thấy ghi chú của bạn.');
  } else {
    const r = await write(
      'INSERT INTO personal_calendar_notes (Title,NoteDate,StartTime,EndTime,Description,Color,IsBusy,UserID) VALUES (?,?,?,?,?,?,?,?)',
      [...vals, u.id],
    );
    id = r.insertId;
  }
  const saved = await one(select + ' WHERE NoteID=? AND UserID=?', [id, u.id]);
  return saved && { ...saved, busy: !!saved.busy };
}
export async function removeNote(u: User, id: number) {
  const r = await write('DELETE FROM personal_calendar_notes WHERE NoteID=? AND UserID=?', [
    id,
    u.id,
  ]);
  if (!r.affectedRows) throw new HttpError(404, 'Không tìm thấy ghi chú của bạn.');
  return { ok: true };
}
