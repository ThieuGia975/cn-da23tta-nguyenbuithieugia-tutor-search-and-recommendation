SET NAMES utf8mb4;

INSERT INTO subjects (SubjectName, Icon, Description) VALUES
    ('Toán','🧮','Đại số, hình học, giải tích, luyện đề'),
    ('Vật lý','⚛️','Cơ học, điện học, quang học, vật lý hiện đại'),
    ('Hóa học','🧪','Hóa vô cơ, hữu cơ, bài tập nâng cao'),
    ('Sinh học','🧬','Di truyền, tế bào, sinh thái'),
    ('Ngữ văn','📖','Đọc hiểu, nghị luận, làm văn'),
    ('Tiếng Anh','🌐','Giao tiếp, ngữ pháp, ôn thi'),
    ('Lịch sử','🏛️','Lịch sử Việt Nam và thế giới'),
    ('Địa lý','🌏','Địa lý tự nhiên, kinh tế, Atlat'),
    ('Tin học','💻','Lập trình, Scratch, Python, tin học văn phòng'),
    ('IELTS / TOEIC','🎧','Luyện thi chứng chỉ tiếng Anh quốc tế');

INSERT INTO grade_levels (GradeName, GradeGroup, SortOrder) VALUES
    ('Lớp 1','Tiểu học',1),
    ('Lớp 2','Tiểu học',2),
    ('Lớp 3','Tiểu học',3),
    ('Lớp 4','Tiểu học',4),
    ('Lớp 5','Tiểu học',5),
    ('Lớp 6','THCS',6),
    ('Lớp 7','THCS',7),
    ('Lớp 8','THCS',8),
    ('Lớp 9','THCS',9),
    ('Lớp 10','THPT',10),
    ('Lớp 11','THPT',11),
    ('Lớp 12','THPT',12),
    ('Luyện thi vào lớp 10','Luyện thi',13),
    ('Luyện thi THPT Quốc gia','Luyện thi',14),
    ('Đại học / Người đi làm','Khác',15);

INSERT INTO users (FullName, Email, PasswordHash, Phone, Role) VALUES
    ('Quản trị viên','admin@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0900000000','admin'),
    ('Nguyễn Minh Triết','triet@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000001','tutor'),
    ('Trần Thị Thu Hà','ha@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000002','tutor'),
    ('Lê Hoàng Phúc','phuc@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000003','tutor'),
    ('Phạm Ngọc Anh','anh@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000004','tutor'),
    ('Võ Quốc Bảo','bao@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000005','tutor'),
    ('Đặng Thị Mai','mai@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000006','tutor'),
    ('Bùi Văn Hiếu','hieu@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000007','tutor'),
    ('Huỳnh Thanh Tâm','tam@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000008','tutor'),
    ('Ngô Đức Thịnh','thinh@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000009','tutor'),
    ('Phan Khánh Linh','linh@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000010','tutor'),
    ('Trương Gia Bảo','giabao@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000011','tutor'),
    ('Lý Thị Kim Ngân','ngan@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0901000012','tutor'),
    ('Nguyễn Thị Lan Anh','lananh@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000001','student'),
    ('Trần Quốc Huy','huy@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000002','student'),
    ('Lê Mỹ Duyên','duyen@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000003','student'),
    ('Phạm Gia Hân','han@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000004','student'),
    ('Võ Thanh Sang','sang@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000005','student'),
    ('Đỗ Minh Khoa','khoa@giasu.local','$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','0902000006','student');

INSERT INTO tutors (UserID, Headline, Bio, Education, ExperienceYears, HourlyRate, City, District, TeachingMode, Gender, BirthYear, Status) VALUES
    (2,'Thủ khoa Toán – Lý, 6 năm luyện thi THPT Quốc gia','Mình tập trung xây nền tảng tư duy, chữa lỗi sai cá nhân hóa và luyện đề bám sát cấu trúc mới của Bộ GD&ĐT. Học viên của mình thường tăng 1,5–2,5 điểm sau 2 tháng.','ĐH Bách Khoa TP.HCM',6,180000,'TP. Hồ Chí Minh','Bình Thạnh','both','male',1996,'approved'),
    (3,'Giáo viên Ngữ văn giàu kinh nghiệm, chuyên nghị luận','Giúp học sinh viết văn có cấu trúc, lập luận chặt và không sợ đọc hiểu. Có tài liệu riêng theo từng dạng đề.','ĐH Sư phạm Hà Nội',8,150000,'Hà Nội','Cầu Giấy','both','female',1992,'approved'),
    (4,'Sinh viên CNTT dạy Tin học, Toán và lập trình cơ bản','Dạy Scratch, Python và Toán tư duy cho học sinh THCS–THPT. Phương pháp học qua dự án nhỏ, dễ nhớ.','ĐH Trà Vinh',3,120000,'Trà Vinh','TP. Trà Vinh','both','male',2001,'approved'),
    (5,'Cử nhân Ngôn ngữ Anh, dạy giao tiếp & ngữ pháp trực tuyến','Lộ trình cá nhân hóa cho từng trình độ, từ mất gốc đến giao tiếp tự tin. Lớp 1-1 qua Google Meet.','ĐH Ngoại ngữ – ĐH Đà Nẵng',5,200000,'Đà Nẵng','Hải Châu','online','female',1995,'approved'),
    (6,'Dạy Hóa – Sinh, bồi dưỡng học sinh khá giỏi','Chuyên bài tập nâng cao, ôn thi học sinh giỏi và thi đại học khối B. Giải thích bản chất, hạn chế học vẹt.','ĐH Cần Thơ',4,140000,'Cần Thơ','Ninh Kiều','both','male',1997,'approved'),
    (7,'Cô giáo tiểu học 10 năm kinh nghiệm, dạy Toán cho bé','Kiên nhẫn, nhẹ nhàng, giúp các em lớp 1–9 lấy lại căn bản Toán và yêu thích môn học.','ĐH Sư phạm Kỹ thuật Vĩnh Long',10,100000,'Vĩnh Long','TP. Vĩnh Long','offline','female',1988,'approved'),
    (8,'Kỹ sư dạy Vật lý – Toán, giải đề chuyên sâu online','Hệ thống hóa công thức, dạy mẹo giải nhanh trắc nghiệm, phù hợp học sinh muốn bứt phá 8+.','ĐH Bách Khoa Hà Nội',7,220000,'Hà Nội','Đống Đa','online','male',1993,'approved'),
    (9,'Giáo viên Tiếng Anh – Ngữ văn cho học sinh tiểu học và THCS','Phương pháp trò chơi hóa, giúp bé tự tin giao tiếp. Có phản hồi hằng tuần cho phụ huynh.','ĐH Sư phạm TP.HCM',2,130000,'TP. Hồ Chí Minh','Quận 7','both','female',1999,'approved'),
    (10,'Giáo viên Sử – Địa, ôn thi tốt nghiệp THPT','Dạy theo sơ đồ tư duy và Atlat, giúp nhớ sự kiện logic, làm bài thi trắc nghiệm nhanh.','ĐH Sư phạm Huế',5,110000,'Huế','TP. Huế','both','male',1994,'approved'),
    (11,'IELTS 8.0 – chuyên Writing & Speaking','Chữa bài chi tiết từng lỗi, lộ trình 8–12 tuần theo mục tiêu band. Học viên đạt 6.5–7.5.','ĐH Kinh tế TP.HCM',6,250000,'TP. Hồ Chí Minh','Phú Nhuận','online','female',1994,'approved'),
    (12,'Ôn thi vào lớp 10: Hóa, Toán, Lý','Chương trình luyện thi vào 10 trọng điểm, bám sát đề các năm trước của Hà Nội.','ĐH Quốc gia Hà Nội',4,160000,'Hà Nội','Thanh Xuân','both','male',1997,'approved'),
    (13,'Sinh viên sư phạm Toán, dạy kèm tiểu học – THCS','Nhiệt tình, có phản hồi đều đặn cho phụ huynh. Đang chờ xét duyệt hồ sơ.','ĐH Trà Vinh',1,90000,'Trà Vinh','TP. Trà Vinh','both','female',2003,'pending');

INSERT INTO tutor_subjects (TutorID, SubjectID) VALUES (1,1), (1,2), (2,5), (3,9), (3,1), (4,6), (4,10), (5,3), (5,4), (6,1), (7,2), (7,1), (8,6), (8,5), (9,7), (9,8), (10,10), (10,6), (11,3), (11,1), (11,2), (12,1), (12,9);

INSERT INTO tutor_grades (TutorID, GradeID) VALUES (1,10), (1,11), (1,12), (1,14), (2,6), (2,7), (2,8), (2,9), (2,10), (2,11), (2,12), (2,13), (3,8), (3,9), (3,10), (3,11), (3,12), (3,15), (4,1), (4,2), (4,3), (4,4), (4,5), (4,6), (4,7), (4,8), (4,9), (4,10), (4,11), (4,12), (4,15), (5,8), (5,9), (5,10), (5,11), (5,12), (5,14), (6,1), (6,2), (6,3), (6,4), (6,5), (6,6), (6,7), (6,8), (6,9), (7,10), (7,11), (7,12), (7,14), (8,1), (8,2), (8,3), (8,4), (8,5), (8,6), (8,7), (8,8), (8,9), (9,6), (9,7), (9,8), (9,9), (9,10), (9,11), (9,12), (9,14), (10,10), (10,11), (10,12), (10,15), (11,8), (11,9), (11,13), (12,3), (12,4), (12,5), (12,6), (12,7), (12,8), (12,9);

INSERT INTO tutor_availability (TutorID, DayOfWeek, Slot) VALUES (1,2,'afternoon'), (1,2,'evening'), (1,4,'afternoon'), (1,4,'evening'), (1,6,'afternoon'), (1,6,'evening'), (1,8,'afternoon'), (2,3,'afternoon'), (2,5,'afternoon'), (2,7,'morning'), (2,7,'afternoon'), (3,2,'afternoon'), (3,2,'evening'), (3,3,'afternoon'), (3,3,'evening'), (3,5,'afternoon'), (3,5,'evening'), (3,7,'morning'), (3,8,'morning'), (4,2,'afternoon'), (4,2,'evening'), (4,3,'afternoon'), (4,3,'evening'), (4,4,'afternoon'), (4,4,'evening'), (4,6,'afternoon'), (4,6,'evening'), (4,7,'afternoon'), (4,8,'afternoon'), (5,3,'afternoon'), (5,3,'evening'), (5,5,'afternoon'), (5,5,'evening'), (5,7,'morning'), (5,7,'afternoon'), (5,8,'morning'), (6,2,'afternoon'), (6,3,'afternoon'), (6,4,'afternoon'), (6,5,'afternoon'), (6,6,'afternoon'), (6,7,'morning'), (7,2,'afternoon'), (7,2,'evening'), (7,3,'afternoon'), (7,3,'evening'), (7,4,'afternoon'), (7,4,'evening'), (7,5,'afternoon'), (7,5,'evening'), (7,6,'afternoon'), (7,6,'evening'), (8,2,'afternoon'), (8,4,'afternoon'), (8,6,'afternoon'), (8,7,'morning'), (8,7,'afternoon'), (8,8,'morning'), (9,3,'afternoon'), (9,5,'afternoon'), (9,7,'morning'), (9,7,'afternoon'), (9,8,'morning'), (10,2,'afternoon'), (10,2,'evening'), (10,3,'afternoon'), (10,3,'evening'), (10,5,'afternoon'), (10,5,'evening'), (10,6,'afternoon'), (10,6,'evening'), (10,8,'afternoon'), (11,3,'afternoon'), (11,3,'evening'), (11,4,'afternoon'), (11,4,'evening'), (11,7,'morning'), (11,7,'afternoon'), (11,8,'afternoon'), (12,3,'afternoon'), (12,3,'evening'), (12,5,'afternoon'), (12,5,'evening'), (12,7,'morning');

INSERT INTO student_profiles (UserID, GradeID, City, District, PreferredMode, BudgetMax, Goals) VALUES
    (14,12,'TP. Hồ Chí Minh','Bình Thạnh','both',200000,'Ôn thi THPT Quốc gia khối A, mục tiêu 26 điểm.'),
    (15,9,'Trà Vinh','TP. Trà Vinh','offline',120000,'Củng cố Toán và học thêm Tin học.'),
    (16,11,'Hà Nội','Cầu Giấy','both',160000,'Cải thiện Ngữ văn và Tiếng Anh.'),
    (17,5,'Cần Thơ','Ninh Kiều','offline',120000,'Con cần củng cố Toán và làm quen Tiếng Anh.'),
    (18,15,'Đà Nẵng','Hải Châu','online',250000,'Đạt IELTS 6.5 trong 3 tháng.'),
    (19,10,'TP. Hồ Chí Minh','Quận 7','both',180000,'Học Hóa và Lý nâng cao.');

INSERT INTO student_subjects (UserID, SubjectID) VALUES (14,1), (14,2), (15,1), (15,9), (16,5), (16,6), (17,1), (17,6), (18,10), (19,3), (19,2);

INSERT INTO student_availability (UserID, DayOfWeek, Slot) VALUES (14,3,'evening'), (14,5,'evening'), (14,7,'afternoon'), (15,2,'evening'), (15,4,'evening'), (15,7,'morning'), (16,3,'evening'), (16,5,'afternoon'), (16,7,'afternoon'), (17,2,'afternoon'), (17,4,'afternoon'), (17,6,'afternoon'), (18,2,'evening'), (18,4,'evening'), (18,6,'evening'), (19,3,'evening'), (19,5,'evening'), (19,8,'morning');

INSERT INTO tutor_requests (StudentUserID, TutorID, SubjectID, GradeID, Mode, SessionsPerWeek, Message, Status) VALUES
    (14,1,1,12,'online',3,'Em cần ôn thi THPT Quốc gia môn Toán, đang yếu phần hình học không gian.','completed'),
    (14,7,2,12,'online',2,'Em muốn luyện đề Vật lý, tập trung dao động và sóng.','completed'),
    (15,3,9,9,'offline',2,'Em muốn học Python cơ bản.','completed'),
    (15,6,1,9,'offline',2,'Em cần lấy lại căn bản Toán lớp 9.','completed'),
    (16,2,5,11,'online',2,'Em muốn cải thiện bài nghị luận xã hội.','completed'),
    (16,4,6,11,'online',2,'Em cần luyện giao tiếp và ngữ pháp.','completed'),
    (17,8,6,5,'online',2,'Con mình học lớp 5, muốn làm quen giao tiếp Tiếng Anh.','completed'),
    (18,10,10,15,'online',3,'Cần luyện Writing và Speaking, mục tiêu band 6.5.','completed'),
    (18,4,10,15,'online',2,'Muốn học thêm phần Listening và Reading.','completed'),
    (19,5,3,10,'online',2,'Em cần học Hóa lớp 10 nâng cao.','completed'),
    (19,1,2,10,'online',2,'Em muốn củng cố Vật lý lớp 10.','completed'),
    (14,1,2,12,'online',2,'Em muốn học thêm Vật lý với thầy.','pending'),
    (15,3,1,9,'offline',2,'Em muốn học thêm Toán.','accepted'),
    (16,2,5,11,'online',1,'Em muốn học thêm đọc hiểu.','pending'),
    (17,8,5,5,'online',1,'Con cần luyện đọc viết tiếng Việt.','accepted'),
    (19,7,2,10,'online',2,'Em muốn luyện đề Vật lý.','rejected'),
    (16,9,8,11,'online',2,'Em cần ôn Địa lý.','completed'),
    (14,9,7,12,'online',2,'Em cần ôn Lịch sử thi tốt nghiệp.','completed');

INSERT INTO reviews (RequestID, TutorID, StudentUserID, Rating, Comment) VALUES
    (1,1,14,5,'Thầy giảng rất dễ hiểu, sau 2 tháng em tăng gần 2 điểm Toán.'),
    (2,7,14,4,'Thầy nhiệt tình, bài tập hơi nhiều nhưng hiệu quả.'),
    (3,3,15,5,'Anh dạy dễ hiểu, có ví dụ thực tế.'),
    (4,6,15,5,'Cô kiên nhẫn, em đã hiểu lại căn bản.'),
    (5,2,16,5,'Cô chữa bài rất kỹ, bài nghị luận của em tiến bộ rõ.'),
    (6,4,16,4,'Cô dạy tốt, lộ trình rõ ràng.'),
    (7,8,17,5,'Bé nhà mình rất thích học với cô, tự tin nói tiếng Anh hơn.'),
    (8,10,18,5,'Chị chữa Writing cực kỹ, band tăng rõ rệt.'),
    (9,4,18,4,'Buổi học chất lượng, tài liệu đầy đủ.'),
    (10,5,19,5,'Anh giải thích bản chất rất rõ, em không còn sợ môn Hóa.'),
    (11,1,19,4,'Thầy dạy ổn, dễ hiểu.'),
    (17,9,16,5,'Thầy dạy Địa lý bằng sơ đồ rất dễ nhớ.'),
    (18,9,14,4,'Thầy có phương pháp học sử hay, nhớ nhanh hơn.');

UPDATE tutors t SET
    AvgRating = IFNULL((SELECT AVG(r.Rating) FROM reviews r WHERE r.TutorID = t.TutorID), 0),
    ReviewCount = (SELECT COUNT(*) FROM reviews r WHERE r.TutorID = t.TutorID);

INSERT INTO favorites (UserID, TutorID) VALUES (14,1),(14,7),(15,3),(16,2),(16,4),(18,10);

INSERT INTO tutor_views (UserID, TutorID) VALUES (14,1),(14,1),(14,7),(14,11),(15,3),(15,6),(15,12),(16,2),(16,4),(16,9),(17,8),(18,10),(18,4),(19,5),(19,1),(NULL,1),(NULL,2),(NULL,10);

UPDATE tutors t SET ViewCount = (SELECT COUNT(*) FROM tutor_views v WHERE v.TutorID = t.TutorID) + 20;

-- ===== 4. Số liệu biểu đồ cho bộ mẫu tiêu chuẩn (không dùng cho Demo100) =====
SET NAMES utf8mb4;
SET @dashboard_day = CURRENT_DATE();
INSERT INTO tutor_requests
  (StudentUserID,TutorID,SubjectID,GradeID,Mode,SessionsPerWeek,Message,Status,LessonDate,LessonTime,CreatedAt,UpdatedAt)
SELECT u.UserID,t.TutorID,s.SubjectID,g.GradeID,'online',1,
       CONCAT('[DEMO DASHBOARD v3.5] ',d.seq,'-',n.seq,' · Luyện Toán theo chuyên đề'),
       CASE WHEN d.seq IN (3,7) AND n.seq=1 THEN 'cancelled'
            WHEN d.seq=9 AND n.seq=2 THEN 'rejected'
            ELSE 'completed' END,
       DATE_SUB(@dashboard_day,INTERVAL d.days DAY),
       MAKETIME(13+n.seq,0,0),
       TIMESTAMP(DATE_SUB(@dashboard_day, INTERVAL (d.days+2) DAY),'09:00:00'),
       TIMESTAMP(DATE_SUB(@dashboard_day, INTERVAL d.days DAY),'19:00:00')
FROM
 (SELECT 1 seq,142 days,2 qty UNION ALL SELECT 2,109,3
  UNION ALL SELECT 3,81,4 UNION ALL SELECT 4,60,2 UNION ALL SELECT 5,49,5
  UNION ALL SELECT 6,38,4 UNION ALL SELECT 7,30,2 UNION ALL SELECT 8,24,5
  UNION ALL SELECT 9,18,3 UNION ALL SELECT 10,12,4
  UNION ALL SELECT 11,8,1 UNION ALL SELECT 12,3,5) d
JOIN (SELECT 1 seq UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5) n ON n.seq<=d.qty
JOIN users u ON u.Email=CASE WHEN n.seq IN (1,2,4) THEN 'lananh@giasu.local' ELSE 'sang@giasu.local' END AND u.Role='student'
JOIN users tu ON tu.Email='triet@giasu.local' AND tu.Role='tutor'
JOIN tutors t ON t.UserID=tu.UserID AND t.Status='approved'
JOIN subjects s ON s.SubjectName='Toán'
JOIN grade_levels g ON g.GradeName='Lớp 12'
WHERE DATABASE() <> 'tutorconnect_demo100'
  AND COALESCE(@tc_skip_dashboard_demo, 0) = 0
  AND NOT EXISTS (
 SELECT 1 FROM tutor_requests b WHERE b.StudentUserID=u.UserID AND b.TutorID=t.TutorID
  AND b.Message=CONCAT('[DEMO DASHBOARD v3.5] ',d.seq,'-',n.seq,' · Luyện Toán theo chuyên đề')
);
