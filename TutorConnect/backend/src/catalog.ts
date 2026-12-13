import { z } from 'zod';
import {getAvatarUrl} from './avatars.js';
import { one,rows,write,tx } from './db.js';
import { HttpError,ContentStrategy,PopularStrategy,normalize,slots,cityList,type Criteria,type Ranking,type Tutor,type User } from './domain.js';
export const idSchema=z.coerce.number().int().min(1).max(2147483647);
export const modeSchema=z.enum(['online','offline','both']);
export const sl=z.object({day:z.number().int().min(2).max(8),slot:z.enum(slots)});
export const ids=z.array(idSchema).max(30).transform(x=>[...new Set(x)]);
const schedule=z.array(sl).max(21).transform(a=>[...new Map(a.map(s=>[s.day+'-'+s.slot,s])).values()]);
export const clean=(max:number)=>z.string().trim().max(max);
export const criteriaSchema=z.object({subjectIds:ids.optional(),gradeId:idSchema.optional(),city:clean(100).optional(),mode:modeSchema.optional(),budget:z.number().int().min(0).max(100000000).optional(),availability:schedule.optional(),goal:clean(500).optional()});
const base='SELECT t.*, u.FullName, EXISTS(SELECT 1 FROM profile_images im WHERE im.UserID=t.UserID) HasAvatar FROM tutors t JOIN users u ON u.UserID=t.UserID';
const marks=(n:number)=>Array(n).fill('?').join(',');
const list=(x:Record<string,any>[],id:number)=>x.filter(r=>r.TutorID===id);
export async function enrich(src:Record<string,any>[],uid?:number):Promise<Tutor[]>{
 if(!src.length)return [];
 const keys=src.map(q=>q.TutorID), part=' IN ('+marks(keys.length)+')';
 const [ss,gs,aa,ff]=await Promise.all([
  rows('SELECT ts.TutorID,s.SubjectID,s.SubjectName FROM tutor_subjects ts JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE ts.TutorID'+part+' ORDER BY s.SubjectName',keys),
  rows('SELECT tg.TutorID,g.GradeID,g.GradeName FROM tutor_grades tg JOIN grade_levels g ON g.GradeID=tg.GradeID WHERE tg.TutorID'+part+' ORDER BY g.SortOrder,g.GradeID',keys),
  rows('SELECT TutorID,DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID'+part+' ORDER BY DayOfWeek,Slot',keys),
  uid?rows('SELECT TutorID FROM favorites WHERE UserID=? AND TutorID'+part,[uid,...keys]):Promise.resolve([])
 ]);
 return src.map(r=>({id:r.TutorID,name:r.FullName,avatar:r.HasAvatar?'/api/avatars/'+r.UserID:null,headline:r.Headline||'',bio:r.Bio||'',education:r.Education||'',city:r.City||'',district:r.District||'',mode:r.TeachingMode,price:Number(r.HourlyRate),rating:Number(r.AvgRating),reviews:r.ReviewCount,experience:r.ExperienceYears,views:r.ViewCount,approved:r.Status==='approved',subjectIds:list(ss,r.TutorID).map(x=>x.SubjectID),gradeIds:list(gs,r.TutorID).map(x=>x.GradeID),subjects:list(ss,r.TutorID).map(x=>x.SubjectName),grades:list(gs,r.TutorID).map(x=>x.GradeName),availability:list(aa,r.TutorID).map(x=>({day:x.day,slot:x.slot})),favorite:ff.some(x=>x.TutorID===r.TutorID),goals:(r.Goals||'').split('|').filter(Boolean)}));
}
export async function getMeta(){const [subjects,grades]=await Promise.all([rows('SELECT s.SubjectID id,s.SubjectName name,s.Icon icon,(SELECT COUNT(*) FROM tutor_subjects ts JOIN tutors t ON ts.TutorID=t.TutorID JOIN users u ON t.UserID=u.UserID WHERE ts.SubjectID=s.SubjectID AND t.Status=\'approved\' AND u.IsActive=1) tutorCount FROM subjects s ORDER BY s.SubjectID'),rows('SELECT GradeID id,GradeName name,GradeGroup AS `group` FROM grade_levels ORDER BY SortOrder,GradeID')]);return {subjects,grades,cities:cityList};}
const querySchema=z.object({q:clean(100).optional(),subjectId:idSchema.optional(),gradeId:idSchema.optional(),city:clean(100).optional(),mode:modeSchema.optional(),minPrice:z.coerce.number().int().min(0).max(100000000).optional(),maxPrice:z.coerce.number().int().min(0).max(100000000).optional(),minRating:z.coerce.number().min(0).max(5).optional(),minExperience:z.coerce.number().int().min(0).max(70).optional(),sort:z.enum(['rating','price_asc','price_desc','experience','relevance']).optional(),page:z.coerce.number().int().min(1).max(100000).optional()});
export async function search(raw:unknown,uid?:number){
 const q=querySchema.parse(raw),where=["t.Status='approved' AND u.IsActive=1"],args:(string|number)[]=[];
 function add(k:string,...v:(string|number)[]){where.push(k);args.push(...v);}
 if(q.q){const v='%'+q.q+'%';add('(u.FullName LIKE ? OR t.Headline LIKE ? OR t.Bio LIKE ? OR EXISTS(SELECT 1 FROM tutor_subjects ts JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE ts.TutorID=t.TutorID AND s.SubjectName LIKE ?))',v,v,v,v);}
 if(q.subjectId)add('EXISTS(SELECT 1 FROM tutor_subjects ts WHERE ts.TutorID=t.TutorID AND ts.SubjectID=?)',q.subjectId);
 if(q.gradeId)add('EXISTS(SELECT 1 FROM tutor_grades tg WHERE tg.TutorID=t.TutorID AND tg.GradeID=?)',q.gradeId);
 if(q.city)add('t.City=?',q.city);
 if(q.mode&&q.mode!=='both')add("t.TeachingMode IN (?, 'both')",q.mode);
 if(q.minPrice)add('t.HourlyRate>=?',q.minPrice);
 if(q.maxPrice)add('t.HourlyRate<=?',q.maxPrice);
 if(q.minPrice&&q.maxPrice&&q.minPrice>q.maxPrice)throw new HttpError(400,'Học phí tối thiểu không được lớn hơn tối đa.');
 if(q.minRating)add('t.AvgRating>=?',q.minRating);
 if(q.minExperience)add('t.ExperienceYears>=?',q.minExperience);
 const w=' WHERE '+where.join(' AND ');
 const total=Number((await one('SELECT COUNT(*) n FROM tutors t JOIN users u ON u.UserID=t.UserID'+w,args))?.n||0),pages=Math.max(1,Math.ceil(total/10)),page=Math.min(q.page||1,pages);
 const order={rating:'t.AvgRating DESC,t.ReviewCount DESC',price_asc:'t.HourlyRate ASC',price_desc:'t.HourlyRate DESC',experience:'t.ExperienceYears DESC',relevance:'t.AvgRating DESC,t.ReviewCount DESC'}[q.sort||'relevance'];
 return {items:await enrich(await rows(base+w+' ORDER BY '+order+', t.TutorID LIMIT 10 OFFSET ?',[...args,(page-1)*10]),uid),total,page,pages};
}
export async function compareTutors(raw:unknown){
 const input=z.string().regex(/^\d+(,\d+){0,2}$/).parse(raw);
 const selected=[...new Set(input.split(',').map(x=>idSchema.parse(x)))];
 const result=await enrich(await rows(base+" WHERE t.Status='approved' AND u.IsActive=1 AND t.TutorID IN ("+marks(selected.length)+")",selected));
 const byId = new Map(result.map(r=>[r.id,r]));
 return {items:selected.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]),missingIds:selected.filter(id=>!byId.has(id))};
}
export async function tutorDetail(id:number,user:User|null){
 const r=await one(base+' WHERE t.TutorID=? AND u.IsActive=1',[id]);
 if(!r||(r.Status!=='approved'&&user?.role!=='admin'&&user?.id!==r.UserID))throw new HttpError(404,'Không tìm thấy gia sư.');
 if(user?.role==='student'&&r.Status==='approved')await tx(async cx=>{await write('INSERT INTO tutor_views (UserID,TutorID) VALUES (?,?)',[user.id,id],cx);await write('UPDATE tutors SET ViewCount=ViewCount+1 WHERE TutorID=?',[id],cx);});
 const [t]=await enrich([r],user?.id);
 const reviewItems=await rows('SELECT r.ReviewID id,u.FullName name,r.Rating rating,r.Comment comment,r.CreatedAt createdAt FROM reviews r JOIN users u ON u.UserID=r.StudentUserID WHERE r.TutorID=? AND r.IsVisible=1 ORDER BY r.ReviewID DESC LIMIT 30',[id]);
 return {...t,reviewItems};
}
export async function favorites(uid:number){return enrich(await rows(base+" JOIN favorites f ON f.TutorID=t.TutorID WHERE f.UserID=? AND t.Status='approved' AND u.IsActive=1 ORDER BY f.CreatedAt DESC LIMIT 100",[uid]),uid);}
export async function changeFavorite(uid:number,id:number,add:boolean){
 if(add){
  const result=await write("INSERT IGNORE INTO favorites (UserID,TutorID) SELECT ?,t.TutorID FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",[uid,id]);
  if(!result.affectedRows&&!await one('SELECT 1 FROM favorites WHERE UserID=? AND TutorID=?',[uid,id]))throw new HttpError(404,'Không tìm thấy gia sư.');
 } else await write('DELETE FROM favorites WHERE UserID=? AND TutorID=?',[uid,id]);
 return {favorite:add};
}
export async function getProfile(user:User){
 const contact=await one('SELECT Phone phone FROM users WHERE UserID=?',[user.id]); const avatar=await getAvatarUrl(user.id)?'/api/profile/avatar':null; const baseProfile={avatar,name:user.name,email:user.email,phone:contact?.phone||'',city:'',district:'',mode:'both',subjectIds:[] as number[],gradeIds:[] as number[],gradeId:null as number|null,budget:0,goal:'',goals:[] as string[],headline:'',bio:'',education:'',price:0,experience:0,availability:[] as {day:number;slot:string}[],status:''};
 if(user.role==='student'){
  const p=await one('SELECT * FROM student_profiles WHERE UserID=?',[user.id]);
  const [subjects,availability]=await Promise.all([rows('SELECT SubjectID id FROM student_subjects WHERE UserID=? ORDER BY SubjectID',[user.id]),rows<{day:number;slot:string}>('SELECT DayOfWeek day,Slot slot FROM student_availability WHERE UserID=? ORDER BY DayOfWeek,Slot',[user.id])]);
  return {...baseProfile,city:p?.City||'',district:p?.District||'',mode:p?.PreferredMode||'both',gradeId:p?.GradeID||null,budget:Number(p?.BudgetMax||0),goal:p?.Goals||'',subjectIds:subjects.map(x=>x.id),availability};
 }
 if(user.role==='tutor'){
  const r=await one(base+' WHERE t.UserID=?',[user.id]);if(!r)throw new HttpError(404,'Không có hồ sơ gia sư.');
  const [t]=await enrich([r]);return {...baseProfile,...t,avatar,status:r.Status};
 }
 return baseProfile;
}
const profileInput=z.object({name:clean(100).refine(s=>s.length>=2).optional(),phone:clean(20).refine(s=>!s||/^[+0-9 .()-]{8,20}$/.test(s)).optional(),city:clean(100).optional(),district:clean(100).optional(),mode:modeSchema.optional(),subjectIds:ids.optional(),gradeIds:ids.optional(),gradeId:idSchema.nullish(),budget:z.number().int().min(0).max(100000000).optional(),goal:clean(500).optional(),goals:z.array(clean(100).refine(s=>!s.includes('|'))).max(10).optional(),headline:clean(200).optional(),bio:clean(4000).optional(),education:clean(200).optional(),price:z.number().int().min(0).max(100000000).optional(),experience:z.number().int().min(0).max(70).optional(),availability:schedule.optional()});
export async function updateProfile(user:User,raw:unknown){
 const p=profileInput.parse(raw);
 await tx(async cx=>{
   await write('UPDATE users SET FullName=COALESCE(?,FullName), Phone=COALESCE(?,Phone) WHERE UserID=?',[p.name??null,p.phone??null,user.id],cx);
   const tutor=user.role==='tutor', owner=tutor?'TutorID':'UserID';
   const ma=tutor?'tutor':'student';
   const id=tutor?(await one('SELECT TutorID id FROM tutors WHERE UserID=? FOR UPDATE',[user.id],cx))?.id:user.id;
   if(!id)throw new HttpError(404,'Không có hồ sơ.');
   const exists=async(table:string,column:string,values:number[])=>{if(values.length&&(await rows('SELECT '+column+' FROM '+table+' WHERE '+column+' IN ('+marks(values.length)+')',values,cx)).length!==values.length)throw new HttpError(400,'Môn học hoặc cấp lớp không tồn tại.');};
   if(p.subjectIds)await exists('subjects','SubjectID',p.subjectIds);
   if(tutor&&p.gradeIds)await exists('grade_levels','GradeID',p.gradeIds);
   if(!tutor&&p.gradeId)await exists('grade_levels','GradeID',[p.gradeId]);
   const sync=async(table:string,column:string,values:number[])=>{await write('DELETE FROM '+table+' WHERE '+owner+'=?',[id],cx);for(const v of values)await write('INSERT INTO '+table+' ('+owner+','+column+') VALUES (?,?)',[id,v],cx);};
   if(p.subjectIds)await sync(ma+'_subjects','SubjectID',p.subjectIds);
   if(tutor&&p.gradeIds)await sync('tutor_grades','GradeID',p.gradeIds);
   if(p.availability){
    await write('DELETE FROM '+ma+'_availability WHERE '+owner+'=?',[id],cx);
    for(const s of p.availability)await write('INSERT INTO '+ma+'_availability ('+owner+',DayOfWeek,Slot) VALUES (?,?,?)',[id,s.day,s.slot],cx);
   }
   const pairs: [string,unknown][] = [['City',p.city],['District',p.district]];
   if(tutor)pairs.push(['TeachingMode',p.mode],['Headline',p.headline],['Bio',p.bio],['Education',p.education],['HourlyRate',p.price],['ExperienceYears',p.experience],['Goals',p.goals?.join('|')]);
   else {
    await write('INSERT IGNORE INTO student_profiles (UserID) VALUES (?)',[id],cx);
    pairs.push(['PreferredMode',p.mode],['BudgetMax',p.budget],['Goals',p.goal],['GradeID',p.gradeId]);
   }
   const update=pairs.filter(x=>x[1]!==undefined);
   if(update.length)await write('UPDATE '+(tutor?'tutors':'student_profiles')+' SET '+update.map(([key])=>key+'=?').join(',')+" WHERE "+owner+'=?',[...update.map(x=>x[1]),id],cx);
   if(tutor)await write("UPDATE tutors SET Status='pending' WHERE TutorID=? AND Status='rejected'",[id],cx);
 });
 return getProfile({...user,name:p.name??user.name});
}
export async function recommend(raw:unknown,user:User|null){
 const input=criteriaSchema.parse(raw),c:Criteria={...input};const has=(x:Criteria)=>!!(x.subjectIds?.length||x.gradeId||x.city||(x.mode&&x.mode!=='both')||x.budget||x.availability?.length||x.goal);
 if(!has(c)&&user?.role==='student'){
   const p=await getProfile(user);
   Object.assign(c,{subjectIds:p.subjectIds,gradeId:p.gradeId||undefined,city:p.city,mode:p.mode,budget:p.budget,availability:p.availability,goal:p.goal});
   if(!c.subjectIds?.length){
    const interests=await rows('SELECT ts.SubjectID id, COUNT(*) freq FROM (SELECT TutorID FROM favorites WHERE UserID=? UNION ALL SELECT TutorID FROM tutor_views WHERE UserID=?) i JOIN tutor_subjects ts ON ts.TutorID=i.TutorID GROUP BY ts.SubjectID ORDER BY freq DESC, ts.SubjectID LIMIT 3',[user.id,user.id]);
    if(interests.length)c.subjectIds=interests.map(x=>x.id);
   }
 }
 let candidates=await enrich(await rows(base+" WHERE t.Status='approved' AND u.IsActive=1 ORDER BY t.ViewCount DESC,t.TutorID LIMIT 300"),user?.id);
 if(c.subjectIds?.length)candidates=candidates.filter(t=>t.subjectIds.some(id=>c.subjectIds!.includes(id)));
 // Keep requested offline/online feasibility before scoring.
 if(c.mode&&c.mode!=='both')candidates=candidates.filter(t=>t.mode==='both'||t.mode===c.mode);
 const personal=has(c);let strategy=personal?'content':'popular';let ranks:Ranking[]|undefined;
 const remote=process.env.RECOMMENDER_URL;
 if(remote && personal && candidates.length){
  try {
   const response=await fetch(remote.replace(/\/$/,'')+'/rank',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({criteria:c,candidates}),signal:AbortSignal.timeout(2200)});
   if(!response.ok)throw new Error('ranking service');
   const shape=z.object({items:z.array(z.object({id:idSchema,score:z.number().min(0).max(100),reasons:z.array(z.string().max(200)).max(12)})).max(300)}).parse(await response.json());
   const valid=new Set(candidates.map(t=>t.id));
   if(shape.items.length!==valid.size||new Set(shape.items.map(r=>r.id)).size!==valid.size||shape.items.some(r=>!valid.has(r.id)))throw new Error('incomplete ranking');
   ranks=shape.items;strategy='python-content';
  }catch{ /* fallback scores remain accessible offline */ }
 }
 ranks??=(personal?new ContentStrategy():new PopularStrategy()).rank(c,candidates);
 const map=new Map(candidates.map(t=>[t.id,t]));
 return {items:ranks.slice(0,12).map(({id,score,reasons})=>({...map.get(id)!,score,reasons})),strategy};
}
export async function assistant(raw:unknown,user:User|null){
 const x=z.object({message:clean(500).refine(s=>s.length>=2),criteria:criteriaSchema.optional()}).parse(raw);
 const t=normalize(x.message),meta=await getMeta(),criteria:Criteria={...x.criteria};
 const match=(term:string)=>new RegExp('(?:^|[^a-z0-9])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^a-z0-9])','i').test(t);
 const subjectIds=meta.subjects.filter(s=>match(normalize(s.name))).map(s=>s.id);
 if(!subjectIds.length){const aliases:Record<string,string[]>={'toan':['toan hoc'],'anh':['tieng anh'],'ly':['vat ly'],'hoa':['hoa hoc'],'van':['ngu van'],'sinh':['sinh hoc'],'tin':['tin hoc']};
  for(const [alias,names] of Object.entries(aliases))if(match(alias)){const s=meta.subjects.find(q=>names.some(n=>normalize(q.name)===n));if(s)subjectIds.push(s.id);}
 }
 if(subjectIds.length)criteria.subjectIds=subjectIds;
 const grade=t.match(/\blop\s*(1[0-2]|[1-9])\b/)?.[1];
 if(grade){const found=meta.grades.find(q=>normalize(q.name)==='lop '+grade);if(found)criteria.gradeId=found.id;}
 const city=meta.cities.find(c=>match(normalize(c)));
 if(city)criteria.city=city;
 else if(/\b(hcm|tphcm|sai gon)\b/.test(t))criteria.city='TP. Hồ Chí Minh';
 if(/\b(online|truc tuyen)\b/.test(t))criteria.mode='online';
 else if(/\b(offline|truc tiep|tai nha)\b/.test(t))criteria.mode='offline';
 const budget=t.match(/(\d{1,4})\s*(?:k\b|nghin\b|ngan\b)/);
 const full=t.match(/(?:^|\s)(\d{2,3}(?:[., ]\d{3})+|\d{5,9})\s*(?:vnd|dong|d)?\b/);
 if(budget)criteria.budget=Number(budget[1])*1000;
 else if(full)criteria.budget=Math.min(100000000,Number(full[1].replace(/\D/g,'')));
 if(/\b(ielts|toeic|on thi|mat goc|nang cao|thi tot nghiep)\b/.test(t))criteria.goal=x.message;
 const foundCriteria=Object.keys(criteria).length>0;
 const result=await recommend(criteria,user);
 const answer=!foundCriteria?'Bạn có thể nói môn học, lớp hoặc học phí mong muốn. Ví dụ: “Toán lớp 12 online dưới 200k”. Bên dưới là một số gia sư để bạn tham khảo.':result.items.length?'Mình đã tìm theo các tiêu chí nhận diện được. Mở hồ sơ hoặc xem lý do gợi ý để so sánh trước khi đặt lịch.':'Chưa tìm thấy gia sư theo môn hoặc hình thức này. Bạn có thể thử đổi môn hoặc chọn học trực tuyến.';
 return {answer,criteria,...result};
}

export async function homeStats(){
 const [students,reviews,reviewItems]=await Promise.all([
  one("SELECT COUNT(*) total FROM users WHERE Role='student' AND IsActive=1"),
  one("SELECT COUNT(*) total FROM reviews r JOIN tutors t ON t.TutorID=r.TutorID JOIN users u ON u.UserID=t.UserID WHERE r.IsVisible=1 AND t.Status='approved' AND u.IsActive=1"),
  rows("SELECT r.ReviewID id,s.FullName name,t.TutorID tutorId,u.FullName tutorName,r.Rating rating,LEFT(r.Comment,300) comment FROM reviews r JOIN tutors t ON t.TutorID=r.TutorID JOIN users u ON u.UserID=t.UserID JOIN users s ON s.UserID=r.StudentUserID WHERE r.IsVisible=1 AND t.Status='approved' AND u.IsActive=1 AND r.Comment IS NOT NULL AND r.Comment<>'' ORDER BY r.ReviewID DESC LIMIT 4")
 ]);
 return {students:Number(students?.total||0),reviews:Number(reviews?.total||0),reviewItems};
}
