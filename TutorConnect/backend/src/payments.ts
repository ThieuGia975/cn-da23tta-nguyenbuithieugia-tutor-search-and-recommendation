import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {Router,type Request,type Response} from 'express';
import type {PoolConnection} from 'mysql2/promise';
import {z} from 'zod';
import {gate} from './auth.js';
import {one,rows,tx,write} from './db.js';
import {HttpError,type User} from './domain.js';

const gateway='https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const ttl=15*60*1000;
const maxAmount=9_999_999_999; // VNPAY limits the amount multiplied by 100 to 12 digits.
type Mode='demo'|'vnpay-sandbox';
type StoredStatus='pending'|'paid'|'failed'|'cancelled';
type Status='unpaid'|StoredStatus;
type CheckoutConfig={mode:'demo'}|{mode:'vnpay-sandbox';merchant:string;secret:string;returnUrl:string};
type SandboxConfig=Extract<CheckoutConfig,{mode:'vnpay-sandbox'}>;
type BookingQuote={id:number;studentId:number;tutorId:number;tutorUserId:number;tutorAvailable:number;status:string;date:string|null;time:string|null;hourlyRate:string|number};
type PayRow={id:number;bookingId:number;mode:Mode;status:StoredStatus;amount:string|number;reference:string;startedAt:string|number;expiresAt:string|number|null;createdAt:string;paidAt:string|null};
type Callback={reference:string;amountMinor:number;responseCode:string;transactionStatus:string;transactionNo:string};
type View={mode:Mode;amount:number;currency:'VND';status:Status;canPay:boolean;reference?:string;checkoutUrl?:string;expiresAt?:string};
type AckCode='00'|'01'|'02'|'04'|'97'|'99';
const select='SELECT p.PaymentID id,p.RequestID bookingId,p.Provider mode,p.Status status,p.AmountVnd amount,p.Reference reference,p.StartedMs startedAt,p.ExpiresMs expiresAt,p.CreatedAt createdAt,p.PaidAt paidAt FROM booking_payments p';
const paramsSchema=z.coerce.number().int().min(1).max(2_147_483_647);
const resultsSchema=z.object({result:z.enum(['paid','failed']),reference:z.string().regex(/^[A-Za-z0-9]{1,64}$/)}).strict();
const refPattern=/^[A-Za-z0-9]{1,64}$/;
const formatVN=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});

function config():CheckoutConfig{
 const mode=process.env.PAYMENT_MODE||'demo';
 if(mode==='demo')return {mode};
 if(mode!=='vnpay-sandbox')throw new Error('PAYMENT_MODE chỉ được là demo hoặc vnpay-sandbox.');
 const merchant=(process.env.VNPAY_TMN_CODE||'').trim();
 const secret=(process.env.VNPAY_HASH_SECRET||'').trim();
 let returnUrl:URL|undefined;try{returnUrl=new URL(process.env.VNPAY_RETURN_URL||'');}catch{/* validated below */}
 if(!/^[A-Za-z0-9]{8}$/.test(merchant)||secret.length<16||secret.length>255||
   !returnUrl||returnUrl.protocol!=='https:'||returnUrl.username||returnUrl.password||returnUrl.search||returnUrl.hash||
   returnUrl.pathname!=='/api/payments/vnpay/return'||returnUrl.href.length>255){
  throw new Error('Thiết lập VNPAY sandbox cần TMN code, hash secret và HTTPS return URL /api/payments/vnpay/return.');
 }
 return {mode,merchant,secret,returnUrl:returnUrl.href};
}
export async function ensurePayments(){
 config();
 try{await rows('SELECT PaymentID FROM booking_payments LIMIT 0');return;}
 catch(e){if((e as {code?:string})?.code!=='ER_NO_SUCH_TABLE')throw e;}
 await write(`CREATE TABLE IF NOT EXISTS booking_payments (
  PaymentID BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  RequestID INT NOT NULL,
  Provider ENUM('demo','vnpay-sandbox') NOT NULL,
  Reference VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  AmountVnd DECIMAL(12,0) NOT NULL,
  Status ENUM('pending','paid','failed','cancelled') NOT NULL DEFAULT 'pending',
  StartedMs BIGINT UNSIGNED NOT NULL,
  ExpiresMs BIGINT UNSIGNED NULL,
  ProviderTxnNo VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ProviderCode CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PaidAt TIMESTAMP NULL DEFAULT NULL,
  ActiveRequestID INT NULL,
  INDEX idx_payment_request (RequestID,PaymentID),
  CONSTRAINT uq_payment_reference UNIQUE (Reference),
  CONSTRAINT uq_payment_active_request UNIQUE (ActiveRequestID),
  CONSTRAINT uq_payment_provider_txn UNIQUE (Provider,ProviderTxnNo),
  CONSTRAINT chk_payment_positive CHECK (AmountVnd>0 AND AmountVnd<=9999999999),
  CONSTRAINT chk_payment_active CHECK ((Status IN ('pending','paid') AND ActiveRequestID IS NOT NULL) OR (Status IN ('failed','cancelled') AND ActiveRequestID IS NULL)),
  CONSTRAINT fk_payment_request FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

// VNPAY 2.1.0 example signs sorted form encoding (spaces encoded as '+').
const encode=(s:string)=>encodeURIComponent(s).replace(/[!'()*~]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g,'+');
export function canonicalVnpay(fields:Record<string,string>){
 return Object.keys(fields).filter(k=>k.startsWith('vnp_')&&k!=='vnp_SecureHash'&&k!=='vnp_SecureHashType').sort()
  .map(k=>encode(k)+'='+encode(fields[k])).join('&');
}
export function signVnpay(fields:Record<string,string>,secret:string){return createHmac('sha512',secret).update(canonicalVnpay(fields),'utf8').digest('hex');}
export function vnpayDate(ms:number){
 const parts=Object.fromEntries(formatVN.formatToParts(new Date(ms)).map(({type,value})=>[type,value]));
 return parts.year+parts.month+parts.day+parts.hour+parts.minute+parts.second;
}
export function checkoutSandbox(cfg:SandboxConfig, row:Pick<PayRow,'reference'|'bookingId'|'amount'|'startedAt'|'expiresAt'>, ip?:string){
 const normalizedIp=(ip||'').replace(/^::ffff:/i,'');
 const signed={
  vnp_Version:'2.1.0',vnp_Command:'pay',vnp_TmnCode:cfg.merchant,vnp_Amount:String(Number(row.amount)*100),
  vnp_CreateDate:vnpayDate(Number(row.startedAt)),vnp_ExpireDate:vnpayDate(Number(row.expiresAt)),vnp_CurrCode:'VND',
  vnp_IpAddr:isIP(normalizedIp)?normalizedIp:'127.0.0.1',vnp_Locale:'vn',vnp_OrderInfo:'Thanh toan lich hoc '+row.bookingId,
  vnp_OrderType:'other',vnp_ReturnUrl:cfg.returnUrl,vnp_TxnRef:row.reference,
 };
 return gateway+'?'+canonicalVnpay(signed)+'&vnp_SecureHash='+signVnpay(signed,cfg.secret);
}
export function verifyVnpay(rawQuery:string,cfg:Pick<SandboxConfig,'merchant'|'secret'>):Callback|null{
 if(rawQuery.length>8192)return null;
 const fields:Record<string,string>=Object.create(null);
 for(const [key,value] of new URLSearchParams(rawQuery)){
  if(!key.startsWith('vnp_'))continue;
  if(!/^vnp_[A-Za-z0-9_]{1,64}$/.test(key)||Object.hasOwn(fields,key)||value.length>2048)return null;
  fields[key]=value;
 }
 const signature=fields.vnp_SecureHash||'';
 if(!/^[A-Fa-f0-9]{128}$/.test(signature)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(signVnpay(fields,cfg.secret),'hex')))return null;
 if(fields.vnp_TmnCode!==cfg.merchant||(fields.vnp_CurrCode!==undefined&&fields.vnp_CurrCode!=='VND')||
    !refPattern.test(fields.vnp_TxnRef||'')||!/^\d{1,12}$/.test(fields.vnp_Amount||'')||
    !/^\d{2}$/.test(fields.vnp_ResponseCode||'')||!/^\d{2}$/.test(fields.vnp_TransactionStatus||''))return null;
 const transactionNo=fields.vnp_TransactionNo||'';
 if(transactionNo&&!/^\d{1,15}$/.test(transactionNo))return null;
 return {reference:fields.vnp_TxnRef,amountMinor:Number(fields.vnp_Amount),transactionNo:transactionNo.replace(/^0+(?=\d)/,''),
  responseCode:fields.vnp_ResponseCode,transactionStatus:fields.vnp_TransactionStatus};
}
export function callbackStatus(cb:Callback):Exclude<StoredStatus,'pending'>|null{
 if(cb.responseCode==='00'&&cb.transactionStatus==='00'&&/[1-9]/.test(cb.transactionNo))return 'paid';
 // Only close an unequivocally failed VNPAY payment (gateway status 02).
 // Incomplete, reversed/refund or inconsistent callbacks must not enable a retry.
 if(cb.responseCode!=='00'&&cb.transactionStatus==='02')return cb.responseCode==='24'?'cancelled':'failed';
 return null;
}
const ack=(RspCode:AckCode)=>({RspCode,Message:({ '00':'Confirm success','01':'Order not found','02':'Order already confirmed','04':'Invalid amount','97':'Invalid signature','99':'Unresolved transaction' } as const)[RspCode]});

async function bookingQuote(id:number,cx?:PoolConnection,lock=false):Promise<BookingQuote|undefined>{
 if(lock&&!await one('SELECT RequestID FROM tutor_requests WHERE RequestID=? FOR UPDATE',[id],cx))return;
 return one<BookingQuote>('SELECT r.RequestID id,r.StudentUserID studentId,r.TutorID tutorId,t.UserID tutorUserId,u.IsActive tutorAvailable,r.Status status,r.LessonDate date,r.LessonTime time,t.HourlyRate hourlyRate FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN users u ON u.UserID=t.UserID WHERE r.RequestID=?',[id],cx);
}
function authorize(u:User,r:BookingQuote|undefined){
 if(!r||!(u.role==='admin'||(u.role==='student'&&u.id===r.studentId)||(u.role==='tutor'&&u.id===r.tutorUserId)))throw new HttpError(404,'Không tìm thấy yêu cầu học.');
 return r;
}
function amountFor(r:BookingQuote){
 const amount=Number(r.hourlyRate);
 return Number.isSafeInteger(amount)&&amount>0&&amount<=maxAmount?amount:0;
}
function buyer(u:User,r:BookingQuote){return u.role==='student'&&u.id===r.studentId;}
function eligibleBooking(u:User,r:BookingQuote){return buyer(u,r)&&r.status==='accepted'&&!!r.date&&!!r.time&&!!r.tutorAvailable;}
async function latest(id:number,cx?:PoolConnection,lock=false){return one<PayRow>(select+' WHERE p.RequestID=? ORDER BY p.PaymentID DESC LIMIT 1'+(lock?' FOR UPDATE':''),[id],cx);}
function show(u:User,r:BookingQuote,p:PayRow|undefined,c:CheckoutConfig,ip?:string):View{
 const mode=p?.mode??c.mode;
 const status=p?.status??'unpaid';
 const unexpired=mode==='demo'||(p?.expiresAt!=null&&Number(p.expiresAt)>Date.now());
 const validPending=p?.status==='pending'&&mode===c.mode&&unexpired;
 const eligible=eligibleBooking(u,r);
 const currentAmount=amountFor(r);
 const canPay=status!=='paid'&&eligible&&(status==='pending'?validPending:currentAmount>0);
 const view:View={mode,amount:p?Number(p.amount):amountFor(r),currency:'VND',status,canPay};
 if(p)view.reference=p.reference;
 if(p?.expiresAt!=null)view.expiresAt=new Date(Number(p.expiresAt)).toISOString();
 if(p&&canPay&&validPending&&c.mode==='vnpay-sandbox')view.checkoutUrl=checkoutSandbox(c,p,ip);
 return view;
}
export async function lookupPayment(u:User,id:number,ip?:string){
 const r=authorize(u,await bookingQuote(id));
 return show(u,r,await latest(id),config(),ip);
}
export async function beginPayment(u:User,id:number,ip?:string){
 const c=config();
 return tx(async cx=>{
  const r=authorize(u,await bookingQuote(id,cx,true));
  if(!buyer(u,r))throw new HttpError(403,'Chỉ học viên của lịch này được tạo giao dịch.');
  const previous=await latest(id,cx,true);
  if(previous?.status==='paid'||previous?.status==='pending')return show(u,r,previous,c,ip);
  if(!eligibleBooking(u,r)||!amountFor(r))throw new HttpError(409,'Chỉ thanh toán lịch đã nhận, có ngày giờ và học phí hợp lệ.');
  const reference=(c.mode==='demo'?'D':'V')+id+'X'+randomBytes(16).toString('hex');
  const now=Date.now(), expires=c.mode==='vnpay-sandbox'?now+ttl:null;
  await write('INSERT INTO booking_payments(RequestID,Provider,Reference,AmountVnd,StartedMs,ExpiresMs,ActiveRequestID) VALUES (?,?,?,?,?,?,?)',[id,c.mode,reference,amountFor(r),now,expires,id],cx);
  return show(u,r,await latest(id,cx,true),c,ip);
 });
}
async function notifySettlement(cx:PoolConnection,r:BookingQuote,next:Exclude<StoredStatus,'pending'>,mode:Mode){
 const label=mode==='demo'?'mô phỏng':'VNPAY Sandbox';
 const studentText=next==='paid'?'Thanh toán '+label+' đã thành công.':
  next==='cancelled'?'Thanh toán '+label+' đã bị hủy tại cổng thử nghiệm.':
  'Thanh toán '+label+' chưa thành công.';
 if(next==='paid'){
  await write('INSERT INTO notifications(UserID,RequestID,Body) VALUES (?,?,?),(?,?,?)',
   [r.studentId,r.id,studentText,r.tutorUserId,r.id,'Học viên của lịch này đã hoàn tất thanh toán '+label+'.'],cx);
 }else{
  await write('INSERT INTO notifications(UserID,RequestID,Body) VALUES (?,?,?)',[r.studentId,r.id,studentText],cx);
 }
}
export async function finishDemo(u:User,id:number,input:unknown){
 const {result,reference}=resultsSchema.parse(input);
 const c=config();
 if(c.mode!=='demo')throw new HttpError(409,'Chế độ mô phỏng đang tắt.');
 return tx(async cx=>{
  const r=authorize(u,await bookingQuote(id,cx,true));
  if(!buyer(u,r))throw new HttpError(403,'Chỉ học viên của lịch này được xác nhận mô phỏng.');
  // Bind completion to the original attempt. A retried stale request may not
  // accidentally finish a later attempt (including in a second tab).
  const p=await one<PayRow>(select+' WHERE p.RequestID=? AND p.Reference=? FOR UPDATE',[id,reference],cx);
  if(!p||p.mode!=='demo')throw new HttpError(409,'Chưa có giao dịch mô phỏng phù hợp.');
  if(p.status!=='pending')return show(u,r,p,c);
  if(!eligibleBooking(u,r))throw new HttpError(409,'Lịch hiện tại không cho phép thanh toán.');
  const changed=await write('UPDATE booking_payments SET Status=?,ActiveRequestID=?,PaidAt=CASE WHEN ?=\'paid\' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE PaymentID=? AND Status=\'pending\'',[result,result==='paid'?id:null,result,p.id],cx);
  if(changed.affectedRows===1)await notifySettlement(cx,r,result,'demo');
  return show(u,r,await latest(id,cx,true),c);
 });
}
export async function acceptIpn(cb:Callback):Promise<AckCode>{
 // Read the booking id, then lock the parent before any payment row. Starting
 // checkout and processing callbacks serialize on that same parent row.
 const found=await one<Pick<PayRow,'bookingId'>>(select+" WHERE p.Reference=? AND p.Provider='vnpay-sandbox'",[cb.reference]);
 if(!found)return '01';
 return tx(async cx=>{
  const r=await bookingQuote(found.bookingId,cx,true);
  if(!r)return '01';
  const p=await one<PayRow>(select+" WHERE p.Reference=? AND p.Provider='vnpay-sandbox' FOR UPDATE",[cb.reference],cx);
  if(!p)return '01';
  if(Number(p.amount)*100!==cb.amountMinor)return '04';
  if(p.status!=='pending')return '02';
  const next=callbackStatus(cb);
  if(!next)return '99';
  try{
   // A late verified success is recorded even if the booking has since been
   // cancelled; provider state is distinct from the booking and no refund is automatic.
   const changed=await write('UPDATE booking_payments SET Status=?,ActiveRequestID=?,ProviderTxnNo=?,ProviderCode=?,PaidAt=CASE WHEN ?=\'paid\' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE PaymentID=? AND Status=\'pending\'',
    [next,next==='paid'?r.id:null,next==='paid'?cb.transactionNo:null,cb.responseCode,next,p.id],cx);
   if(changed.affectedRows!==1)return '02';
  }catch(e){if((e as {code?:string})?.code==='ER_DUP_ENTRY')return '99';throw e;}
  await notifySettlement(cx,r,next,'vnpay-sandbox');
  return '00';
 });
}

async function history(u:User){
 const filter=u.role==='admin'?'':u.role==='student'?' AND r.StudentUserID=?':' AND t.UserID=?';
 const items=await rows<PayRow&{tutorName:string;studentName:string;subjectName:string}>(select.replace(' FROM booking_payments p',',tu.FullName tutorName,s.FullName studentName,m.SubjectName subjectName FROM booking_payments p')+
  ' JOIN tutor_requests r ON r.RequestID=p.RequestID JOIN tutors t ON t.TutorID=r.TutorID JOIN users tu ON tu.UserID=t.UserID JOIN users s ON s.UserID=r.StudentUserID JOIN subjects m ON m.SubjectID=r.SubjectID'+
  ' WHERE p.PaymentID=(SELECT MAX(p2.PaymentID) FROM booking_payments p2 WHERE p2.RequestID=p.RequestID)'+filter+' ORDER BY p.PaymentID DESC LIMIT 150',u.role==='admin'?[]:[u.id]);
 return items.map(p=>({bookingId:p.bookingId,tutorName:p.tutorName,studentName:p.studentName,subjectName:p.subjectName,mode:p.mode,status:p.status,amount:Number(p.amount),currency:'VND',reference:p.reference,createdAt:p.createdAt,paidAt:p.paidAt}));
}
const user=(res:Response)=>res.locals.user as User;
const bookingId=(req:Request)=>paramsSchema.parse(req.params.id);
const query=(req:Request)=>req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')+1):'';

export const paymentsRouter=Router();
paymentsRouter.get('/bookings/:id/payment',gate(),async(req,res)=>{res.json(await lookupPayment(user(res),bookingId(req),req.ip));});
paymentsRouter.post('/bookings/:id/payment',gate('student'),async(req,res)=>{res.json(await beginPayment(user(res),bookingId(req),req.ip));});
paymentsRouter.post('/bookings/:id/payment/demo',gate('student'),async(req,res)=>{res.json(await finishDemo(user(res),bookingId(req),req.body));});
paymentsRouter.get('/payments',gate(),async(_req,res)=>{res.json(await history(user(res)));});
paymentsRouter.get('/payments/vnpay/ipn',async(req,res)=>{
 const c=config();
 const cb=c.mode==='vnpay-sandbox'?verifyVnpay(query(req),c):null;
 if(!cb){res.json(ack('97'));return;}
 try{res.json(ack(await acceptIpn(cb)));}
 catch(e){console.error('VNPAY sandbox IPN could not be recorded:',(e as {code?:string})?.code||'error');res.json(ack('99'));}
});
paymentsRouter.get('/payments/vnpay/return',async(req,res)=>{
 const c=config();
 const cb=c.mode==='vnpay-sandbox'?verifyVnpay(query(req),c):null;
 res.set('Referrer-Policy','no-referrer');
 const row=cb&&await one<Pick<PayRow,'bookingId'|'amount'>>(select+" WHERE p.Reference=? AND p.Provider='vnpay-sandbox'",[cb.reference]);
 if(!row||!cb||!Number.isSafeInteger(row.bookingId)||row.bookingId<1||Number(row.amount)*100!==cb.amountMinor){
  res.redirect(303,'/student/bookings?payment=unverified');return;
 }
 res.redirect(303,'/student/bookings?booking='+row.bookingId+'&payment=return');
});
