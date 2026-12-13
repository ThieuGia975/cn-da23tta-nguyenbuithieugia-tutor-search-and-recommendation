-- Chạy một lần trên bản sao DB cũ; Docker tự chạy với DB mới.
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
