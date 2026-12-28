SET NAMES utf8mb4;

-- =========================================================
-- HỆ THỐNG HỖ TRỢ TÌM KIẾM VÀ GỢI Ý GIA SƯ
-- =========================================================

CREATE TABLE users (
    UserID INT AUTO_INCREMENT PRIMARY KEY,
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(255) NOT NULL,
    PasswordHash VARCHAR(255) NOT NULL,
    Phone VARCHAR(20) NULL,
    Role ENUM('admin','tutor','student') NOT NULL DEFAULT 'student',
    Avatar VARCHAR(255) NULL,
    IsActive TINYINT(1) NOT NULL DEFAULT 1,
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_users_email UNIQUE (Email)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE subjects (
    SubjectID INT AUTO_INCREMENT PRIMARY KEY,
    SubjectName VARCHAR(100) NOT NULL,
    Icon VARCHAR(16) NULL,
    Description TEXT NULL,
    CONSTRAINT uq_subject_name UNIQUE (SubjectName)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE grade_levels (
    GradeID INT AUTO_INCREMENT PRIMARY KEY,
    GradeName VARCHAR(100) NOT NULL,
    GradeGroup VARCHAR(50) NOT NULL,
    SortOrder INT NOT NULL DEFAULT 0
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE tutors (
    TutorID INT AUTO_INCREMENT PRIMARY KEY,
    UserID INT NOT NULL,
    Headline VARCHAR(200) NULL,
    Bio TEXT NULL,
    Education VARCHAR(200) NULL,
    ExperienceYears INT NOT NULL DEFAULT 0,
    HourlyRate DECIMAL(12,0) NOT NULL DEFAULT 0,
    City VARCHAR(100) NULL,
    District VARCHAR(100) NULL,
    TeachingMode ENUM('online','offline','both') NOT NULL DEFAULT 'both',
    Gender ENUM('male','female','other') NOT NULL DEFAULT 'other',
    BirthYear INT NULL,
    Status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
    AvgRating DECIMAL(3,2) NOT NULL DEFAULT 0,
    ReviewCount INT NOT NULL DEFAULT 0,
    ViewCount INT NOT NULL DEFAULT 0,
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_tutors_user UNIQUE (UserID),
    CONSTRAINT chk_tutors_rate CHECK (HourlyRate >= 0),
    CONSTRAINT chk_tutors_exp CHECK (ExperienceYears >= 0),
    CONSTRAINT fk_tutors_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    INDEX idx_tutors_status_city (Status, City)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE tutor_subjects (
    TutorID INT NOT NULL,
    SubjectID INT NOT NULL,
    PRIMARY KEY (TutorID, SubjectID),
    CONSTRAINT fk_ts_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE,
    CONSTRAINT fk_ts_subject FOREIGN KEY (SubjectID)
        REFERENCES subjects(SubjectID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE tutor_grades (
    TutorID INT NOT NULL,
    GradeID INT NOT NULL,
    PRIMARY KEY (TutorID, GradeID),
    CONSTRAINT fk_tg_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE,
    CONSTRAINT fk_tg_grade FOREIGN KEY (GradeID)
        REFERENCES grade_levels(GradeID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- DayOfWeek: 2 = Thứ 2 ... 7 = Thứ 7, 8 = Chủ nhật
CREATE TABLE tutor_availability (
    TutorID INT NOT NULL,
    DayOfWeek TINYINT NOT NULL,
    Slot ENUM('morning','afternoon','evening') NOT NULL,
    PRIMARY KEY (TutorID, DayOfWeek, Slot),
    CONSTRAINT chk_ta_day CHECK (DayOfWeek BETWEEN 2 AND 8),
    CONSTRAINT fk_ta_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE student_profiles (
    UserID INT PRIMARY KEY,
    GradeID INT NULL,
    City VARCHAR(100) NULL,
    District VARCHAR(100) NULL,
    PreferredMode ENUM('online','offline','both') NOT NULL DEFAULT 'both',
    BudgetMax DECIMAL(12,0) NULL,
    Goals TEXT NULL,
    CONSTRAINT fk_sp_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT fk_sp_grade FOREIGN KEY (GradeID)
        REFERENCES grade_levels(GradeID) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE student_subjects (
    UserID INT NOT NULL,
    SubjectID INT NOT NULL,
    PRIMARY KEY (UserID, SubjectID),
    CONSTRAINT fk_ss_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT fk_ss_subject FOREIGN KEY (SubjectID)
        REFERENCES subjects(SubjectID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE student_availability (
    UserID INT NOT NULL,
    DayOfWeek TINYINT NOT NULL,
    Slot ENUM('morning','afternoon','evening') NOT NULL,
    PRIMARY KEY (UserID, DayOfWeek, Slot),
    CONSTRAINT fk_sa_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE tutor_requests (
    RequestID INT AUTO_INCREMENT PRIMARY KEY,
    StudentUserID INT NOT NULL,
    TutorID INT NOT NULL,
    SubjectID INT NOT NULL,
    GradeID INT NULL,
    Mode ENUM('online','offline') NOT NULL DEFAULT 'online',
    SessionsPerWeek TINYINT NOT NULL DEFAULT 2,
    Message TEXT NULL,
    Status ENUM('pending','accepted','rejected','completed','cancelled')
        NOT NULL DEFAULT 'pending',
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_req_sessions CHECK (SessionsPerWeek BETWEEN 1 AND 14),
    CONSTRAINT fk_req_student FOREIGN KEY (StudentUserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT fk_req_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE,
    CONSTRAINT fk_req_subject FOREIGN KEY (SubjectID)
        REFERENCES subjects(SubjectID),
    CONSTRAINT fk_req_grade FOREIGN KEY (GradeID)
        REFERENCES grade_levels(GradeID) ON DELETE SET NULL,
    INDEX idx_req_tutor_status (TutorID, Status),
    INDEX idx_req_student (StudentUserID)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE reviews (
    ReviewID INT AUTO_INCREMENT PRIMARY KEY,
    RequestID INT NOT NULL,
    TutorID INT NOT NULL,
    StudentUserID INT NOT NULL,
    Rating TINYINT NOT NULL,
    Comment TEXT NULL,
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_review_request UNIQUE (RequestID),
    CONSTRAINT chk_review_rating CHECK (Rating BETWEEN 1 AND 5),
    CONSTRAINT fk_rev_request FOREIGN KEY (RequestID)
        REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
    CONSTRAINT fk_rev_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE,
    CONSTRAINT fk_rev_student FOREIGN KEY (StudentUserID)
        REFERENCES users(UserID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE favorites (
    UserID INT NOT NULL,
    TutorID INT NOT NULL,
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (UserID, TutorID),
    CONSTRAINT fk_fav_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT fk_fav_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Lịch sử xem hồ sơ: dùng làm tín hiệu hành vi cho gợi ý
CREATE TABLE tutor_views (
    ViewID INT AUTO_INCREMENT PRIMARY KEY,
    UserID INT NULL,
    TutorID INT NOT NULL,
    ViewedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tv_user FOREIGN KEY (UserID)
        REFERENCES users(UserID) ON DELETE CASCADE,
    CONSTRAINT fk_tv_tutor FOREIGN KEY (TutorID)
        REFERENCES tutors(TutorID) ON DELETE CASCADE,
    INDEX idx_tv_user (UserID, ViewedAt)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ===== 2. Hoàn thiện cấu trúc nền =====
ALTER TABLE tutor_requests ADD COLUMN LessonDate DATE NULL, ADD COLUMN LessonTime TIME NULL,
    ADD INDEX idx_req_schedule (TutorID, LessonDate, LessonTime, Status),
    ADD INDEX idx_student_schedule (StudentUserID, LessonDate, LessonTime, Status);
ALTER TABLE reviews ADD COLUMN IsVisible TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE tutors ADD COLUMN Goals TEXT NULL;
CREATE TABLE booking_messages (
    MessageID INT AUTO_INCREMENT PRIMARY KEY,
    RequestID INT NOT NULL, SenderID INT NOT NULL, Body VARCHAR(2000) NOT NULL,
    CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_messages_request (RequestID, MessageID),
    FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
    FOREIGN KEY (SenderID) REFERENCES users(UserID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE notifications (
    NotificationID INT AUTO_INCREMENT PRIMARY KEY,
    UserID INT NOT NULL, RequestID INT NULL, Body VARCHAR(250) NOT NULL,
    IsRead TINYINT(1) NOT NULL DEFAULT 0, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notifications_user (UserID,NotificationID),
    FOREIGN KEY (UserID) REFERENCES users(UserID) ON DELETE CASCADE,
    FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE profile_images (
    UserID INT PRIMARY KEY, MimeType VARCHAR(20) NOT NULL, Payload MEDIUMBLOB NOT NULL,
    UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (UserID) REFERENCES users(UserID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
