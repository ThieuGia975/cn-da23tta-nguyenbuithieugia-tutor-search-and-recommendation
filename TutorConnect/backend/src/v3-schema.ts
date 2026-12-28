import { db, one } from './db.js';

const ct = 'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
// Mọi câu lệnh đều idempotent: chạy lại nhiều lần hoặc trên DB v2.2 cũ đều an toàn, không xóa dữ liệu.
const tables: string[] = [
  `CREATE TABLE IF NOT EXISTS review_reports (
  ReportID INT AUTO_INCREMENT PRIMARY KEY, ReviewID INT NOT NULL, ReporterID INT NOT NULL,
  Reason ENUM('offensive','fake','spam','privacy','other') NOT NULL DEFAULT 'other',
  Detail VARCHAR(500) NOT NULL DEFAULT '', Status ENUM('open','actioned','dismissed') NOT NULL DEFAULT 'open',
  AdminNote VARCHAR(500) NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ResolvedAt TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_report_once (ReviewID,ReporterID), INDEX idx_report_status (Status,ReportID),
  FOREIGN KEY (ReviewID) REFERENCES reviews(ReviewID) ON DELETE CASCADE,
  FOREIGN KEY (ReporterID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS lesson_logs (
  LogID INT AUTO_INCREMENT PRIMARY KEY, RequestID INT NOT NULL, Covered TEXT NOT NULL, Improve TEXT NOT NULL, NextGoal TEXT NOT NULL,
  HomeworkTitle VARCHAR(200) NOT NULL DEFAULT '', HomeworkDue DATE NULL,
  HomeworkStatus ENUM('none','assigned','submitted','done','redo') NOT NULL DEFAULT 'none',
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_log_request (RequestID), FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS tutor_documents (
  DocID INT AUTO_INCREMENT PRIMARY KEY, TutorID INT NOT NULL,
  Kind ENUM('id_card','degree','certificate','student_card','teaching_photo','other') NOT NULL,
  Title VARCHAR(150) NOT NULL, Issuer VARCHAR(150) NOT NULL DEFAULT '', IssuedYear SMALLINT NULL,
  Mime VARCHAR(20) NOT NULL, Payload MEDIUMBLOB NOT NULL, Sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  Status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending', AdminNote VARCHAR(500) NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ReviewedAt TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_doc_tutor (TutorID,DocID), FOREIGN KEY (TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS tutor_media (
  MediaID INT AUTO_INCREMENT PRIMARY KEY, TutorID INT NOT NULL, Kind ENUM('video','course') NOT NULL,
  Title VARCHAR(150) NOT NULL, Description VARCHAR(1000) NOT NULL DEFAULT '', SubjectID INT NULL, Url VARCHAR(500) NOT NULL DEFAULT '',
  Status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending', AdminNote VARCHAR(500) NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ReviewedAt TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_media_status (Status,MediaID), INDEX idx_media_tutor (TutorID,MediaID),
  FOREIGN KEY (TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE,
  FOREIGN KEY (SubjectID) REFERENCES subjects(SubjectID) ON DELETE SET NULL) ${ct}`,
  `CREATE TABLE IF NOT EXISTS media_lessons (
  LessonID INT AUTO_INCREMENT PRIMARY KEY, MediaID INT NOT NULL, SortOrder SMALLINT NOT NULL DEFAULT 0,
  Title VARCHAR(150) NOT NULL, Url VARCHAR(500) NOT NULL,
  INDEX idx_lesson_media (MediaID,SortOrder), FOREIGN KEY (MediaID) REFERENCES tutor_media(MediaID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS conversations (
  ConvID INT AUTO_INCREMENT PRIMARY KEY, StudentUserID INT NOT NULL, TutorUserID INT NOT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, LastMessageAt TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_conv_pair (StudentUserID,TutorUserID),
  FOREIGN KEY (StudentUserID) REFERENCES users(UserID) ON DELETE CASCADE,
  FOREIGN KEY (TutorUserID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS direct_messages (
  MsgID INT AUTO_INCREMENT PRIMARY KEY, ConvID INT NOT NULL, SenderID INT NOT NULL, Body VARCHAR(2000) NOT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ReadAt TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_dm_conv (ConvID,MsgID), FOREIGN KEY (ConvID) REFERENCES conversations(ConvID) ON DELETE CASCADE,
  FOREIGN KEY (SenderID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS google_accounts (
  UserID INT PRIMARY KEY, GoogleEmail VARCHAR(255) NOT NULL DEFAULT '', RefreshToken TEXT NOT NULL, Scopes TEXT NOT NULL,
  ConnectedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (UserID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS google_sync (
  UserID INT NOT NULL, Kind VARCHAR(24) NOT NULL, LocalID INT NOT NULL, ExternalID VARCHAR(255) NOT NULL, Extra VARCHAR(500) NOT NULL DEFAULT '',
  UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (UserID,Kind,LocalID), FOREIGN KEY (UserID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS booking_meet (
  RequestID INT PRIMARY KEY, MeetUrl VARCHAR(255) NOT NULL, SpaceName VARCHAR(120) NOT NULL DEFAULT '', CreatedBy INT NOT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS shared_documents (
  DocID INT AUTO_INCREMENT PRIMARY KEY, RequestID INT NOT NULL, OwnerID INT NOT NULL, DriveFileId VARCHAR(120) NOT NULL,
  Name VARCHAR(200) NOT NULL, WebViewLink VARCHAR(500) NOT NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_shared_req (RequestID,DocID), FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
  FOREIGN KEY (OwnerID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
  `CREATE TABLE IF NOT EXISTS admin_audit (
  AuditID INT AUTO_INCREMENT PRIMARY KEY, AdminID INT NOT NULL, Action VARCHAR(40) NOT NULL, TargetType VARCHAR(30) NOT NULL,
  TargetID INT NOT NULL, Detail VARCHAR(500) NOT NULL DEFAULT '', CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_time (AuditID), FOREIGN KEY (AdminID) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
];
// [bảng, cột, định nghĩa]
const columns: [string, string, string][] = [
  ['personal_calendar_notes', 'IsBusy', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['reviews', 'HiddenReason', 'VARCHAR(300) NULL'],
  ['reviews', 'HiddenAt', 'TIMESTAMP NULL DEFAULT NULL'],
  ['reviews', 'HiddenBy', 'INT NULL'],
  ['notifications', 'Ref', 'INT NULL'],
  ['notifications', 'Kind', "VARCHAR(16) NOT NULL DEFAULT 'booking'"],
  ['tutors', 'Occupation', 'VARCHAR(120) NULL'],
  ['tutors', 'TeachingMethod', 'TEXT NULL'],
  ['tutors', 'Achievements', 'TEXT NULL'],
  ['tutors', 'SubmittedAt', 'TIMESTAMP NULL DEFAULT NULL'],
  ['tutors', 'ReviewNote', 'VARCHAR(500) NULL'],
  ['tutors', 'ReviewedAt', 'TIMESTAMP NULL DEFAULT NULL'],
];
async function hasColumn(table: string, column: string) {
  return !!(await one(
    'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',
    [table, column],
  ));
}
export async function ensureV3() {
  // Các bảng phụ thuộc bảng cũ (tutor_requests, reviews...) luôn có trong schema.sql của v2.
  for (const [table, column, def] of columns) {
    if (
      !(await one(
        'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',
        [table],
      ))
    )
      continue;
    if (!(await hasColumn(table, column)))
      await db.query('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + def);
  }
  for (const sql of tables) await db.query(sql);
}
