import {useState} from 'react';
import {api,errorText,json,type User} from './api';
import {Feedback,money,useLoad} from './components';
type PayStatus='unpaid'|'pending'|'paid'|'failed'|'cancelled';
type Payment={mode:'demo'|'vnpay-sandbox';amount:number;currency:'VND';status:PayStatus;canPay:boolean;reference?:string;checkoutUrl?:string};
type Booking={id:number;status:string;date:string|null;time:string|null};
const statusLabels:Record<PayStatus,string>={unpaid:'Chưa thanh toán',pending:'Chờ kết quả',paid:'Đã thanh toán thử',failed:'Giao dịch thử không thành công',cancelled:'Đã hủy'};
const tones:Record<PayStatus,string>={unpaid:'bg-slate-100 text-slate-700',pending:'bg-amber-100 text-amber-900',paid:'bg-emerald-100 text-emerald-900',failed:'bg-rose-100 text-rose-900',cancelled:'bg-slate-100 text-slate-700'};
const button='tc-btn tc-btn-brand text-xs';
const outline='tc-btn tc-btn-outline text-xs';
function gateway(url:string|undefined){
 try{const x=new URL(url||'');return x.protocol==='https:'&&x.hostname==='sandbox.vnpayment.vn'&&x.port===''&&x.username===''&&x.password===''&&x.pathname==='/paymentv2/vpcpay.html'?x.href:null}catch{return null;}
}
export default function PaymentCard({booking,user}:{booking:Booking;user:User}){
 const [open,setOpen]=useState(()=>{const q=new URLSearchParams(window.location.search);return q.has('payment')&&q.get('booking')===String(booking.id);});
 const [changed,setChanged]=useState<Payment|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [version,setVersion]=useState(0);
 const path='/bookings/'+booking.id+'/payment';
 const remote=useLoad(s=>open?api<Payment>(path,{signal:s}):Promise.resolve(null),[open,booking.id,booking.status,version].join(':'));
 const p=changed||remote.value;
 const mayView=!!booking.date&&!!booking.time&&['accepted','completed','cancelled','rejected'].includes(booking.status);
 if(!mayView)return null;
 const canStart=user.role==='student'&&p?.canPay&&p.status!=='paid';
 async function action(kind:'start'|'paid'|'failed'){
  setBusy(true);setError('');
  try{
   const data=kind==='start'?await api<Payment>(path,json('POST',{})):await api<Payment>(path+'/demo',json('POST',{result:kind,reference:p?.reference}));
   setChanged(data);
   if(kind==='start'&&data.mode==='vnpay-sandbox'){
    const target=gateway(data.checkoutUrl);
    if(target)window.location.assign(target);
    else if(data.status==='pending')setError('Chưa nhận được liên kết VNPAY Sandbox hợp lệ.');
   }
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 return <section className="space-y-2 border-t border-line pt-3" aria-label="Học phí thử nghiệm">
   <button className={outline} type="button" aria-expanded={open} onClick={()=>{setOpen(v=>!v);setChanged(null);setError('');}}>Thanh toán học phí</button>
   {open&&<div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
    <p className="text-sm font-semibold text-teal-950">Học phí thử nghiệm <span className="ml-1 rounded-full bg-white px-2 py-1 text-xs">Không thu tiền thật</span></p>
    {error&&<p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-900">{error}</p>}
    <Feedback pending={remote.pending&&!changed} error={remote.failure} retry={()=>{setChanged(null);remote.retry();}}>
    {p&&<>
      <div className="flex flex-wrap items-center gap-2 text-sm"><strong>{p.amount>0?money(p.amount):'Chưa có học phí'}</strong><span role="status" className={'rounded-full px-2 py-1 text-xs font-semibold '+tones[p.status]}>{statusLabels[p.status]}</span>{p.reference&&<span className="break-all text-xs text-slate-600">Mã: {p.reference}</span>}</div>
      {p.mode==='vnpay-sandbox'&&<p className="text-xs text-slate-600">VNPAY Sandbox. Chỉ dùng thông tin thử nghiệm; hệ thống cập nhật sau khi máy chủ nhận xác minh.</p>}
      {p.mode==='demo'&&<p className="text-xs text-slate-600">Mô phỏng trong TutorConnect. Không kết nối ngân hàng và không nhập thông tin thẻ.</p>}
      <div className="flex flex-wrap gap-2">
      {canStart&&(p.status!=='pending'||p.mode==='vnpay-sandbox')&&<button className={button} type="button" disabled={busy} onClick={()=>void action('start')}>{p.mode==='demo'?'Tạo thanh toán mô phỏng':p.status==='pending'?'Mở lại VNPAY Sandbox':'Mở VNPAY Sandbox'}</button>}
      {user.role==='student'&&p.mode==='demo'&&p.status==='pending'&&<><button className={button} type="button" disabled={busy} onClick={()=>void action('paid')}>Mô phỏng thành công</button><button className={outline} type="button" disabled={busy} onClick={()=>void action('failed')}>Mô phỏng thất bại</button></>}
      <button className={outline} type="button" disabled={busy} onClick={()=>{setError('');setChanged(null);setVersion(v=>v+1);}}>Cập nhật trạng thái</button>
      </div>
      {p.status==='paid'&&booking.status==='cancelled'&&<p className="text-xs text-slate-700">Lịch đã hủy. Bản thử nghiệm không xử lý hoàn tiền tự động.</p>}
    </>}
    </Feedback>
   </div>}
 </section>;
}
