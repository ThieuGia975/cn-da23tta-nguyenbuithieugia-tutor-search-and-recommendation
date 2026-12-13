import type {PoolConnection} from 'mysql2/promise';
import {z} from 'zod';
import {one,rows,tx,write} from './db.js';
import {BookingRequest,HttpError,weeklySlots,vnInstant,type Slot,type User} from './domain.js';
import {clean,idSchema} from './catalog.js';
const dateInput=z.string().regex(/^\d{4}-\d\d-\d\d$/);
const timeInput=z.string().regex(/^\d{2}:\d{2}$/);
const bookingInput=z.object({tutorId:idSchema,subjectId:idSchema,gradeId:idSchema.nullish(),mode:z.enum(['online','offline']),date:dateInput,time:timeInput,message:clean(1000).optional()});
const base='SELECT r.RequestID id,r.TutorID tutorId,r.StudentUserID studentId,t.UserID tutorUserId,s.FullName studentName,u.FullName tutorName,r.SubjectID subjectId,m.SubjectName subjectName,r.GradeID gradeId,r.Status status,r.Mode mode,r.LessonDate date,LEFT(r.LessonTime,5) time,COALESCE(r.Message,\'\') message,r.CreatedAt createdAt, EXISTS(SELECT 1 FROM reviews w WHERE w.RequestID=r.RequestID) hasReview FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN subjects m ON m.SubjectID=r.SubjectID JOIN users u ON u.UserID=t.UserID JOIN users s ON s.UserID=r.StudentUserID';
const cleanBooking=(r:Record<string,any>)=>{const {tutorUserId,...data}=r;return {...data,hasReview:!!r.hasReview};};
async function booking(id:number,cx?:PoolConnection,lock=false){return one(base+' WHERE r.RequestID=?'+(lock?' FOR UPDATE':''),[id],cx);}
function authorize(u:User,r:Record<string,any>|undefined){
 if(!r||!((u.role==='student'&&u.id===r.studentId)||(u.role==='tutor'&&u.id===r.tutorUserId)))throw new HttpError(404,'Không tìm thấy yêu cầu học.');
 return r;
}
export async function getBookings(u:User,limit=250){
 const filter=u.role==='admin'?'':u.role==='tutor'?' WHERE t.UserID=?':' WHERE r.StudentUserID=?';
 return (await rows(base+filter+' ORDER BY r.RequestID DESC LIMIT ?',u.role==='admin'?[limit]:[u.id,limit])).map(cleanBooking);
}
async function openGrid(tutorId:number,date:string,cx?:PoolConnection){
 const a=await rows<Slot>('SELECT DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID=?',[tutorId],cx);
 const all=weeklySlots(date,a);
 const busy=await rows('SELECT LEFT(LessonTime,5) time FROM tutor_requests WHERE TutorID=? AND LessonDate=? AND Status IN (\'pending\',\'accepted\')',[tutorId,date],cx);
 return all.filter(s=>!busy.some(b=>b.time===s));
}
function withinWindow(date:string){const start=vnInstant(date,'23:59');return Number.isFinite(start)&&start>Date.now()&&start<Date.now()+91*24*3600000;}
export async function freeSlots(tutorId:number,raw:unknown){
 const date=dateInput.parse(raw);
 if(!await one("SELECT 1 FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",[tutorId]))throw new HttpError(404,'Không tìm thấy gia sư.');
 if(!withinWindow(date))return {slots:[]};
 return {slots:await openGrid(tutorId,date)};
}
async function notify(cx:PoolConnection,userId:number,requestId:number,text:string){
 await write('INSERT INTO notifications (UserID,RequestID,Body) VALUES (?,?,?)',[userId,requestId,text],cx);
}
export async function createBooking(u:User,raw:unknown){
 const p=bookingInput.parse(raw); if(!withinWindow(p.date))throw new HttpError(400,'Chọn một ngày hợp lệ trong 90 ngày tới.');
 return tx(async cx=>{
  // Same tutor lock serializes requests for the same date/time; lock student too to avoid double booking.
  const tutor=await one("SELECT t.TutorID,t.UserID,t.TeachingMode,t.Status FROM tutors t WHERE t.TutorID=? FOR UPDATE",[p.tutorId],cx);
  if(!tutor||tutor.Status!=='approved')throw new HttpError(404,'Không tìm thấy gia sư đang hoạt động.');
  await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE',[u.id],cx);
  if(!await one('SELECT 1 FROM users WHERE UserID=? AND IsActive=1',[tutor.UserID],cx))throw new HttpError(404,'Không tìm thấy gia sư đang hoạt động.');
  if(tutor.TeachingMode!=='both'&&tutor.TeachingMode!==p.mode)throw new HttpError(400,'Gia sư không dạy theo hình thức này.');
  if(!await one('SELECT 1 FROM tutor_subjects WHERE TutorID=? AND SubjectID=?',[p.tutorId,p.subjectId],cx))throw new HttpError(400,'Gia sư không dạy môn đã chọn.');
  if(p.gradeId&&!await one('SELECT 1 FROM tutor_grades WHERE TutorID=? AND GradeID=?',[p.tutorId,p.gradeId],cx))throw new HttpError(400,'Gia sư không dạy cấp lớp đã chọn.');
  if(!(await openGrid(p.tutorId,p.date,cx)).includes(p.time))throw new HttpError(409,'Khung giờ không còn trống. Vui lòng chọn giờ khác.');
  if(await one("SELECT 1 FROM tutor_requests WHERE StudentUserID=? AND LessonDate=? AND LessonTime=? AND Status IN ('pending','accepted')",[u.id,p.date,p.time+':00'],cx))throw new HttpError(409,'Bạn đã có yêu cầu khác trong khung giờ này.');
  const {insertId:id}=await write('INSERT INTO tutor_requests (StudentUserID,TutorID,SubjectID,GradeID,Mode,SessionsPerWeek,Message,LessonDate,LessonTime) VALUES (?,?,?,?,?,1,?,?,?)',[u.id,p.tutorId,p.subjectId,p.gradeId??null,p.mode,p.message||null,p.date,p.time+':00'],cx);
  await notify(cx,tutor.UserID,id,'Bạn có một yêu cầu đặt lịch mới.');
  return cleanBooking((await booking(id,cx))!);
 });
}
const actions=z.enum(['accept','reject','cancel','complete']);
export async function updateBooking(u:User,id:number,raw:unknown){
 const {action}=z.object({action:actions}).parse(raw);
 return tx(async cx=>{
  const r=authorize(u,await booking(id,cx,true));
  const request=new BookingRequest(r.status,r.date&&r.time?vnInstant(r.date,r.time):null);
  const next=request.apply(action,u.role);
  await write('UPDATE tutor_requests SET Status=? WHERE RequestID=?',[next,id],cx);
  const labels={accepted:'Gia sư đã nhận dạy.',cancelled:'Yêu cầu học đã được hủy.',completed:'Buổi học đã hoàn thành. Bạn có thể đánh giá gia sư.',rejected:'Gia sư đã từ chối yêu cầu.',pending:'Yêu cầu chờ phản hồi.'};
  await notify(cx,u.role==='tutor'?r.studentId:r.tutorUserId,id,labels[next]);
  return cleanBooking((await booking(id,cx))!);
 });
}
export async function refreshRating(cx:PoolConnection,tutorId:number){
 await write('UPDATE tutors SET AvgRating=COALESCE((SELECT AVG(Rating) FROM reviews WHERE TutorID=? AND IsVisible=1),0),ReviewCount=(SELECT COUNT(*) FROM reviews WHERE TutorID=? AND IsVisible=1) WHERE TutorID=?',[tutorId,tutorId,tutorId],cx);
}
export async function addReview(u:User,id:number,raw:unknown){
 const p=z.object({rating:z.number().int().min(1).max(5),comment:clean(1000).optional()}).parse(raw);
 await tx(async cx=>{
  const r=authorize(u,await booking(id,cx,true));
  if(r.status!=='completed')throw new HttpError(409,'Chỉ đánh giá sau khi buổi học hoàn thành.');
  if(r.hasReview)throw new HttpError(409,'Yêu cầu học này đã được đánh giá.');
  await write('INSERT INTO reviews (RequestID,TutorID,StudentUserID,Rating,Comment) VALUES (?,?,?,?,?)',[id,r.tutorId,u.id,p.rating,p.comment||null],cx);
  await refreshRating(cx,r.tutorId);
  await notify(cx,r.tutorUserId,id,'Bạn vừa nhận được một đánh giá mới.');
 });
 return {ok:true};
}
const messageBase='SELECT m.MessageID id,m.SenderID senderId,u.FullName senderName,m.Body text,m.CreatedAt createdAt FROM booking_messages m JOIN users u ON u.UserID=m.SenderID';
export async function getMessages(u:User,id:number){
 authorize(u,await booking(id));
 return (await rows(messageBase+' WHERE m.RequestID=? ORDER BY m.MessageID DESC LIMIT 150',[id])).reverse();
}
export async function postMessage(u:User,id:number,raw:unknown){
 const p=z.object({text:clean(2000).refine(s=>s.length>0)}).parse(raw);
 return tx(async cx=>{
  const r=authorize(u,await booking(id,cx,true));
  if(!['pending','accepted','completed'].includes(r.status))throw new HttpError(409,'Cuộc trò chuyện đã đóng.');
  const {insertId}=await write('INSERT INTO booking_messages (RequestID,SenderID,Body) VALUES (?,?,?)',[id,u.id,p.text],cx);
  await notify(cx,u.role==='tutor'?r.studentId:r.tutorUserId,id,'Bạn có tin nhắn mới trong yêu cầu học.');
  return one(messageBase+' WHERE m.MessageID=?',[insertId],cx);
 });
}
export async function notices(u:User){
 const result=await rows('SELECT NotificationID id,Body text,RequestID bookingId,IsRead `read`,CreatedAt createdAt FROM notifications WHERE UserID=? ORDER BY NotificationID DESC LIMIT 80',[u.id]);
 return result.map(r=>({...r,read:!!r.read}));
}
