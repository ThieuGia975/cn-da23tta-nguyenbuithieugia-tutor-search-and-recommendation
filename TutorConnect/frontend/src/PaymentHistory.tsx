import {Link} from 'react-router-dom';
import {api,type User} from './api';
import {Feedback,money,useLoad} from './components';
type Entry={bookingId:number;tutorName:string;studentName:string;subjectName:string;createdAt?:string;paidAt?:string|null;mode:'demo'|'vnpay-sandbox';status:'unpaid'|'pending'|'paid'|'failed'|'cancelled';amount:number;reference?:string};
const labels={unpaid:'Chưa thanh toán',pending:'Chờ kết quả',paid:'Đã thanh toán thử',failed:'Thất bại',cancelled:'Đã hủy'};
const colors={unpaid:'bg-slate-100 text-slate-700',pending:'bg-amber-100 text-amber-900',paid:'bg-emerald-100 text-emerald-900',failed:'bg-rose-100 text-rose-900',cancelled:'bg-slate-100 text-slate-700'};
export default function PaymentHistory({user}:{user:User}){
 const r=useLoad(signal=>api<Entry[]>('/payments',{signal}),'payments-'+user.id);
 return <section className="space-y-4">
  <header className="rounded-[22px] border border-teal-100 bg-linear-to-br from-white to-teal-50 p-5 sm:p-7">
   <p className="mb-2 text-xs font-extrabold tracking-widest text-teal-800">KHÔNG THU TIỀN THẬT</p>
   <h1 className="tc-heading text-2xl sm:text-3xl">{user.role==='admin'?'Giao dịch thử nghiệm':'Thanh toán học phí'}</h1>
   <p className="mt-2 text-sm text-slate-600">{user.role==='student'?'Mở một yêu cầu đã nhận dạy, có ngày giờ, rồi chọn Thanh toán học phí.':'Theo dõi trạng thái thanh toán thử nghiệm theo từng buổi học.'}</p>
   <Link className="tc-btn tc-btn-outline mt-3 text-xs" to={'/'+user.role+'/bookings'}>Xem yêu cầu học →</Link>
  </header>
  <Feedback pending={r.pending} error={r.failure} retry={r.retry}>
   {r.value?.length?<ul className="grid gap-3 md:grid-cols-2">{r.value.map(item=><li key={item.bookingId} className="tc-panel min-w-0 space-y-2 p-4!">
    <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-bold text-slate-900">{item.subjectName} <small className="text-slate-500">#{item.bookingId}</small></h2><span className={'rounded-full px-2 py-1 text-xs font-semibold '+colors[item.status]}>{labels[item.status]}</span></div>
    <p className="text-sm text-slate-600">{user.role==='student'?item.tutorName:user.role==='tutor'?item.studentName:item.studentName+' → '+item.tutorName}</p>
    <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>{money(item.amount)}</strong><span className="text-slate-600">{item.mode==='demo'?'Mô phỏng':'VNPAY Sandbox'}</span></div>
    {item.reference&&<p className="break-all text-xs text-slate-600">Mã: {item.reference}</p>}
    <Link className="inline-flex text-xs font-semibold text-brand underline" to={'/'+user.role+'/bookings?booking='+item.bookingId+'&payment=history'}>Mở yêu cầu và trạng thái</Link>
   </li>)}</ul>:<p className="tc-state">Chưa có giao dịch thử nghiệm nào.</p>}
  </Feedback>
 </section>;
}
