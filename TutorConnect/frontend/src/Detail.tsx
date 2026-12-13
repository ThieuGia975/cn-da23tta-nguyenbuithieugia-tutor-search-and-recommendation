import {useState,type FormEvent} from 'react';
import {Link,useLocation,useParams} from 'react-router-dom';
import {api,json,errorText,type Tutor,type User} from './api';
import {Avatar,Favorite,Feedback,SlotsGrid,money,modeLabel,useLoad} from './components';

const today=()=>{
  const parts=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value).join('-');
};
function BookingPanel({tutor,user}:{tutor:Tutor,user:User|null}){
  const location=useLocation();
  const [date,setDate]=useState(''),[time,setTime]=useState('');
  const slots=useLoad(s=>date?api<{slots:string[]}>('/bookings/slots?'+new URLSearchParams({tutorId:String(tutor.id),date}),{signal:s}):Promise.resolve({slots:[]}),tutor.id+'|'+date);
  const [saving,setSaving]=useState(false),[success,setSuccess]=useState(false),[failure,setFailure]=useState('');
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!date||!time||!slots.value?.slots.includes(time))return;
    const f=new FormData(e.currentTarget);
    setSaving(true);setFailure('');setSuccess(false);
    try{await api('/bookings',json('POST',{tutorId:tutor.id,subjectId:Number(f.get('subjectId')),gradeId:Number(f.get('gradeId'))||undefined,mode:f.get('mode'),date,time,message:String(f.get('message')||'').trim()}));setSuccess(true);setTime('');slots.retry();}catch(e){setFailure(errorText(e));slots.retry();}finally{setSaving(false);}
  }
  return <div className="tc-panel" id="dat-lich"><p className="tc-eyebrow text-violet-700">YÊU CẦU HỌC</p><p className="text-xs text-muted"><strong className="text-[25px] font-black text-violet-800">{money(tutor.price)}</strong> / giờ</p><hr className="my-4 border-line"/>
  {user?.role==='student'?<form onSubmit={submit} className="space-y-3">
    <fieldset disabled={saving} className="space-y-3">
      <label className="tc-field">Môn học<select className="tc-input" name="subjectId" required defaultValue=""><option value="" disabled>Chọn môn học</option>{tutor.subjectIds?.map((id,i)=><option value={id} key={id}>{tutor.subjects[i]||'Môn '+id}</option>)}</select></label>
      {!!tutor.gradeIds?.length&&<label className="tc-field">Cấp lớp<select className="tc-input" name="gradeId"><option value="">Không bắt buộc</option>{tutor.gradeIds.map((id,i)=><option value={id} key={id}>{tutor.grades[i]||'Lớp '+id}</option>)}</select></label>}
      <label className="tc-field">Hình thức<select name="mode" className="tc-input" required>{tutor.mode!=='offline'&&<option value="online">Trực tuyến</option>}{tutor.mode!=='online'&&<option value="offline">Trực tiếp</option>}</select></label>
      <div className="grid grid-cols-2 gap-2"><label className="tc-field">Ngày học<input className="tc-input" type="date" required min={today()} value={date} onChange={e=>{setDate(e.target.value);setTime('');setSuccess(false)}}/></label><label className="tc-field">Khung giờ<select className="tc-input" required value={time} onChange={e=>setTime(e.target.value)} disabled={!date||slots.pending||!slots.value?.slots.length}><option value="">{!date?'Chọn ngày trước':slots.pending?'Đang tải…':'Chọn giờ'}</option>{slots.value?.slots.map(t=><option key={t} value={t}>{t}</option>)}</select></label></div>
      {date&&slots.failure&&<Feedback error={slots.failure} retry={slots.retry}/>}
      {date&&!slots.pending&&!slots.failure&&!slots.value?.slots.length&&<p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-900">Ngày này chưa có giờ trống. Hãy chọn ngày khác.</p>}
      <label className="tc-field">Lời nhắn cho gia sư<textarea name="message" rows={3} maxLength={1000} className="tc-input" placeholder="Mục tiêu, trình độ hiện tại hoặc nội dung muốn học…"/></label>
    </fieldset>
    {failure&&<Feedback error={failure}/>}
    {success&&<div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">Đã gửi yêu cầu. <Link to="/student/bookings" className="font-bold underline">Xem lịch của tôi →</Link></div>}
    <button type="submit" className="tc-btn tc-btn-brand w-full" disabled={saving||!time||!tutor.subjectIds?.length}>{saving?'Đang gửi…':'Gửi yêu cầu đặt lịch'}</button>
    <p className="text-xs text-muted">Giờ Việt Nam. Lịch chỉ được xác nhận sau khi gia sư nhận dạy.</p>
  </form>:user?<p className="text-sm text-muted">Chỉ tài khoản học sinh hoặc phụ huynh mới gửi được yêu cầu học.</p>:<><p className="mb-3 text-sm text-muted">Đăng nhập bằng tài khoản học sinh hoặc phụ huynh để chọn giờ và gửi yêu cầu.</p><Link state={{returnTo:location.pathname+location.search}} to="/login" className="tc-btn tc-btn-brand w-full">Đăng nhập để gửi yêu cầu</Link></>}
  </div>;
}

export default function Detail({user}:{user:User|null}){
  const {id}=useParams();
  const row=useLoad(s=>api<Tutor>('/tutors/'+encodeURIComponent(id||''),{signal:s}),[id,user?.id].join('|'));
  const links=[['gioi-thieu','Giới thiệu'],['mon-day','Môn dạy'],['lich-ranh','Lịch rảnh'],['danh-gia','Đánh giá'],['dat-lich','Đặt lịch']];
  return <main className="tc-profile py-5 md:py-8" id="main"><div className="site-container"><Link to="/tutors" className="mb-4 inline-flex font-semibold text-violet-800 hover:underline">← Danh sách gia sư</Link>
    <Feedback pending={row.pending} error={row.failure} retry={row.retry}>
      {row.value&&(()=>{const t=row.value;return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <section className="min-w-0 space-y-4">
          <div className="tc-panel tc-profile-hero flex flex-wrap items-start gap-4"><Avatar name={t.name} src={t.avatar} large/><div className="min-w-[180px] flex-1"><div className="flex items-start justify-between gap-2"><div><p className="tc-eyebrow text-violet-700">HỒ SƠ GIA SƯ</p><h1 className="tc-heading break-words text-3xl">{t.name}</h1></div><Favorite tutor={t} allowed={user?.role==='student'}/></div>
          {t.approved&&<p className="mt-1 w-fit rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">✓ Hồ sơ đã được duyệt</p>}
          {t.headline&&<p className="mt-2 text-muted">{t.headline}</p>}
          <p className="mt-2 text-sm"><span className="font-bold text-amber-800">★ {t.rating?Number(t.rating).toFixed(1):'Chưa có đánh giá'}</span>{t.reviews? <span className="text-muted"> · {t.reviews} đánh giá</span>:null}</p>
          <p className="mt-2 text-xs text-muted">{[t.education,[t.district,t.city].filter(Boolean).join(', '),t.experience?t.experience+' năm kinh nghiệm':null,modeLabel(t.mode)].filter(Boolean).join(' · ')}</p></div></div>
          <nav className="tc-tabs flex flex-wrap gap-3 border-b border-violet-100" aria-label="Nội dung hồ sơ">{links.map(([id,label])=><a href={'#'+id} key={id} className="pb-2 text-sm font-bold text-violet-800 hover:underline">{label}</a>)}</nav>
          <section className="tc-panel" id="gioi-thieu"><h2 className="tc-heading mb-2 text-lg">Giới thiệu</h2><p className="whitespace-pre-wrap break-words text-muted">{t.bio||'Gia sư chưa cập nhật phần giới thiệu.'}</p>{!!t.goals?.length&&<div className="mt-3 flex flex-wrap gap-2">{t.goals.map(g=><span className="tc-chip" key={g}>{g}</span>)}</div>}</section>
          <section className="tc-panel" id="mon-day"><h2 className="tc-heading mb-2 text-lg">Môn dạy & cấp lớp</h2><div className="flex flex-wrap gap-2">{t.subjects?.map((s,i)=><Link className="tc-chip hover:underline" key={s+i} to={'/tutors?subjectId='+t.subjectIds[i]}>{s}</Link>)}</div><p className="mt-2 text-sm text-muted">{t.grades?.join(' · ')||'Chưa cập nhật cấp lớp.'}</p></section>
          <section className="tc-panel" id="lich-ranh"><h2 className="tc-heading mb-1 text-lg">Lịch rảnh trong tuần</h2><p className="mb-3 text-xs text-muted">Lịch này giúp bạn tham khảo. Hãy chọn ngày học ở khung đặt lịch để xem giờ trống thực tế.</p>{t.availability?.length?<SlotsGrid value={t.availability}/>:<p className="text-sm text-muted">Gia sư chưa cập nhật lịch rảnh.</p>}</section>
          <section className="tc-panel" id="danh-gia"><h2 className="tc-heading mb-3 text-lg">Đánh giá từ học viên</h2>{t.reviewItems?.length?<ul className="divide-y divide-line">{t.reviewItems.map(r=><li key={r.id} className="py-3"><p className="flex flex-wrap justify-between gap-1"><strong>{r.name}</strong><span className="font-bold text-amber-800">★ {Number(r.rating).toFixed(1)}</span></p>{r.comment&&<p className="mt-1 break-words whitespace-pre-wrap text-muted">{r.comment}</p>}</li>)}</ul>:<p className="text-sm text-muted">Chưa có đánh giá nào.</p>}</section>
        </section>
        <aside className="min-w-0 lg:sticky lg:top-22"><BookingPanel key={t.id} tutor={t} user={user}/></aside></div>;})()}
    </Feedback></div></main>;
}
