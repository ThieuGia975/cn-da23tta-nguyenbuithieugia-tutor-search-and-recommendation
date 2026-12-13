import {useEffect, useState, type ReactNode} from 'react';
import {Link,NavLink} from 'react-router-dom';
import {api, errorText, type Tutor, type User, type Availability} from './api';

export const money=(n:number)=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(n);
export const modeLabel=(m?:string)=>({online:'Trực tuyến',offline:'Trực tiếp',both:'Trực tuyến và trực tiếp'}[m||'']||'Chưa cập nhật');
export const dayLabels={2:'Thứ 2',3:'Thứ 3',4:'Thứ 4',5:'Thứ 5',6:'Thứ 6',7:'Thứ 7',8:'Chủ nhật'};
export const slotLabels={morning:'Sáng',afternoon:'Chiều',evening:'Tối'};
export const DAYS=Object.entries(dayLabels).map(([k,v])=>[+k,v] as const);
export const SLOTS=Object.entries(slotLabels);
export const initials=(s:string)=>s.trim().split(/\s+/).slice(-2).map(i=>i.charAt(0).toUpperCase()).join('');

export function useLoad<T>(loader:(signal:AbortSignal)=>Promise<T>, key:string){
  const [value,setValue]=useState<T|null>(null), [failure,setFailure]=useState(''), [pending,setPending]=useState(true);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setPending(true);setFailure('');setValue(null);
    loader(controller.signal).then(d=>{if(!controller.signal.aborted)setValue(d);}).catch(e=>{if(!controller.signal.aborted)setFailure(errorText(e));}).finally(()=>{if(!controller.signal.aborted)setPending(false);});
    return ()=>controller.abort();
  // The caller supplies a stable key for the URL or request identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[key,retry]);
  return {value,failure,pending,retry:()=>setRetry(n=>n+1)};
}
export function Feedback({pending,error,retry,children}:{pending?:boolean,error?:string,retry?:()=>void,children?:ReactNode}){
  if(pending)return <div className="tc-state" role="status">Đang tải dữ liệu…</div>;
  if(error)return <div className="tc-danger" role="alert"><p>{error}</p>{retry&&<button className="tc-btn tc-btn-outline mt-2" onClick={retry}>Thử lại</button>}</div>;
  return <>{children}</>;
}
export function Brand(){return <Link to="/" className="flex w-fit shrink-0 items-center gap-2.5 font-black text-deep" aria-label="TutorConnect – Trang chủ"><span className="grid size-10 place-items-center rounded-xl bg-linear-to-br from-[#0872ce] to-[#064782] text-[22px] text-white italic shadow-sm">T</span><span className="leading-tight">Tutor<span className="text-warm">Connect</span><small className="block text-[8px] font-bold tracking-[.17em] text-muted">KẾT NỐI TRI THỨC</small></span></Link>}
export function Header({user,logout,home}:{user:User|null,logout:()=>Promise<void>,home:boolean}){
  const [open,setOpen]=useState(false),[failure,setFailure]=useState('');
  const nav=[['/','Trang chủ'],['/tutors','Tìm gia sư'],['/recommend','Gia sư phù hợp'],['/compare','So sánh'],['/assistant','Trợ lý'],['/#subjects','Môn học'],['/#how-it-works','Cách hoạt động']];
  return <>
    {home&&<div className="bg-deep py-1.5 text-[11px] text-[#dbe9f7]"><div className="site-container flex justify-between gap-3"><span><span className="mr-2 inline-block size-1.5 rounded-full bg-emerald-300"/>Nền tảng kết nối gia sư và học viên</span><span className="hidden gap-4 sm:flex"><Link to="/#how-it-works">Hướng dẫn học</Link><Link to="/#faq">Trợ giúp</Link></span></div></div>}
    <header className="sticky top-0 z-40 border-b border-line bg-white/98 py-2.5 shadow-[0_4px_18px_rgba(22,55,89,.045)]">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-4">
        <Brand/>
        <button className="tc-btn tc-btn-outline lg:hidden" aria-expanded={open} aria-controls="public-nav" onClick={()=>setOpen(!open)}>☰ <span>Menu</span></button>
        <div id="public-nav" className={`${open?'flex':'hidden'} w-full min-w-0 flex-col gap-3 py-2 lg:flex lg:w-auto lg:flex-1 lg:flex-row lg:items-center lg:justify-between lg:gap-2 lg:py-0`}>
          <nav className="flex flex-wrap gap-x-3 gap-y-1 lg:gap-x-2.5 xl:gap-x-4" aria-label="Điều hướng chính">{nav.map(([to,label])=>to.includes('#')?<Link key={to} to={to} className="py-1 text-xs font-semibold text-[#354b65] hover:text-brand" onClick={()=>setOpen(false)}>{label}</Link>:<NavLink key={to} end={to==='/'} to={to} className={({isActive})=>`py-1 text-xs font-bold ${isActive?'text-brand':'text-[#354b65] hover:text-brand'}`} onClick={()=>setOpen(false)}>{label}</NavLink>)}</nav>
          <div className="flex flex-wrap items-center gap-2">
            {user?<><Link to={'/'+user.role} className="tc-btn tc-btn-outline text-xs" onClick={()=>setOpen(false)}>{user.name}</Link><button className="tc-btn tc-btn-soft text-xs" onClick={()=>void logout().catch(e=>setFailure(errorText(e)))}>Đăng xuất</button></>:<><Link to="/login" className="tc-btn tc-btn-outline text-xs" onClick={()=>setOpen(false)}>Đăng nhập</Link><Link to="/register" className="tc-btn tc-btn-brand text-xs" onClick={()=>setOpen(false)}>Đăng ký →</Link></>}
          </div>
        </div>
        {failure&&<p role="alert" className="tc-danger mt-2 w-full">{failure}</p>}
      </div>
    </header>
  </>;
}
export function Footer(){return <footer className="mt-auto bg-deep py-10 text-xs text-[#c0d2e5]"><div className="site-container"><div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.5fr]"><div><h2 className="mb-3 text-xl font-black text-white">Tutor<span className="text-orange-300">Connect</span></h2><p className="max-w-90">Nền tảng tìm kiếm, gợi ý và kết nối học viên với gia sư phù hợp theo năng lực, lịch học và mục tiêu.</p></div><div><h2 className="mb-3 font-bold text-white">Khám phá</h2><ul className="space-y-2"><li><Link to="/tutors" className="tc-footer-link">Tất cả gia sư</Link></li><li><Link to="/recommend" className="tc-footer-link">Gợi ý gia sư</Link></li><li><Link to="/assistant" className="tc-footer-link">Trợ lý tìm gia sư</Link></li></ul></div><div><h2 className="mb-3 font-bold text-white">Dành cho bạn</h2><ul className="space-y-2"><li><Link to="/register?role=tutor" className="tc-footer-link">Trở thành gia sư</Link></li><li><Link to="/#faq" className="tc-footer-link">Câu hỏi thường gặp</Link></li></ul></div></div><p className="mt-8 border-t border-white/20 pt-4">© {new Date().getFullYear()} TutorConnect · Kết nối tri thức</p></div></footer>}
export function Avatar({name,src,large=false}:{name:string,src?:string|null,large?:boolean}){
  const size=large?'size-20 text-2xl sm:size-26':'size-12 text-sm';
  return src&&/^\/api\/avatars\/\d+$/.test(src)?<img src={src} width={large?104:48} height={large?104:48} loading="lazy" className={`${size} shrink-0 rounded-[15px] object-cover`} alt=""/>:<span aria-hidden="true" className={`${size} grid shrink-0 place-items-center rounded-[15px] bg-[#e6f0ff] font-extrabold text-brand`}>{initials(name)}</span>;
}
export function Favorite({tutor,allowed}:{tutor:Tutor,allowed:boolean}){
  const [saved,setSaved]=useState(!!tutor.favorite),[saving,setSaving]=useState(false),[failure,setFailure]=useState('');
  useEffect(()=>{setSaved(!!tutor.favorite);setFailure('')},[tutor.id,tutor.favorite]);
  if(!allowed)return null;
  async function toggle(){setSaving(true);setFailure('');try{const r=await api<{favorite:boolean}>('/favorites/'+tutor.id,{method:saved?'DELETE':'PUT'});setSaved(r.favorite)}catch(e){setFailure(errorText(e))}finally{setSaving(false)}}
  return <div><button className={`grid size-10 place-items-center rounded-full border border-line text-xl ${saved?'bg-rose-50 text-rose-700':'text-slate-600 hover:text-rose-700'}`} type="button" onClick={()=>void toggle()} disabled={saving} aria-pressed={saved} aria-label={saved?'Bỏ lưu gia sư':'Lưu gia sư'}>{saved?'♥':'♡'}</button>{failure&&<small role="alert" className="block text-red-800">{failure}</small>}</div>;
}
export function TutorCard({tutor,user}:{tutor:Tutor,user?:User|null}){
  return <article className="tc-panel flex h-full min-w-0 flex-col gap-3 p-4! transition hover:-translate-y-0.5 hover:shadow-md">
    <div className="flex min-w-0 items-start gap-3"><Avatar name={tutor.name} src={tutor.avatar}/><div className="min-w-0 flex-1">
      <h3 className="font-extrabold text-ink"><Link to={'/tutors/'+tutor.id} className="break-words hover:underline">{tutor.name}</Link></h3><p className="line-clamp-1 text-xs text-muted">{tutor.education||'Gia sư TutorConnect'}</p>
      <p className="mt-1 text-xs text-muted"><span className="font-bold text-[#995000]">★ {tutor.rating?Number(tutor.rating).toFixed(1):'Chưa có'}</span> · {tutor.reviews||0} đánh giá</p>
    </div><Favorite tutor={tutor} allowed={user?.role==='student'}/></div>
    {(tutor.score??null)!==null&&<div className="rounded-xl border border-emerald-100 bg-[#f0f7f3] px-3 py-2 text-xs text-[#155e48]"><div className="flex justify-between gap-2 font-bold"><span>Độ phù hợp</span><span>{Math.round(tutor.score!)}%</span></div><progress className="h-2 w-full accent-emerald-700" max={100} value={Math.round(tutor.score!)} aria-label="Độ phù hợp"/>{!!tutor.reasons?.length&&<ul className="mt-1 list-disc pl-4">{tutor.reasons.map((r,i)=><li key={r+i}>{r}</li>)}</ul>}</div>}
    {tutor.headline&&<p className="line-clamp-2 text-xs text-muted">{tutor.headline}</p>}
    <div className="flex flex-wrap gap-1">{(tutor.subjects||[]).slice(0,4).map(s=><span className="tc-chip" key={s}>{s}</span>)}</div>
    <p className="text-xs text-muted">{[tutor.city,modeLabel(tutor.mode),tutor.experience? tutor.experience+' năm kinh nghiệm':null].filter(Boolean).join(' · ')}</p>
    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><span className="text-xs text-muted"><strong className="text-[15px] font-black text-[color:var(--tc-accent,var(--accent-dark))]">{money(tutor.price)}</strong> / giờ</span><Link to={'/tutors/'+tutor.id} className="tc-btn tc-btn-brand text-xs">Xem hồ sơ</Link><Link to={'/compare?ids='+tutor.id} aria-label={'So sánh '+tutor.name} className="text-xs font-semibold text-brand underline">So sánh</Link></div>
  </article>;
}
export const selectedSlot=(list:Availability[],day:number,slot:string)=>list.some(a=>a.day===day&&a.slot===slot);
export function SlotsGrid({value,onChange}:{value:Availability[],onChange?:(value:Availability[])=>void}){
  return <div className="overflow-x-auto"><table className="w-full min-w-100 border-separate border-spacing-1 text-center text-xs" aria-label="Lịch theo tuần"><thead><tr><th scope="col" className="p-1">Buổi</th>{DAYS.map(([day,label])=><th className="bg-slate-50 p-2" key={day} scope="col">{label}</th>)}</tr></thead><tbody>{SLOTS.map(([slot,label])=><tr key={slot}><th scope="row" className="bg-slate-50 p-2">{label}</th>{DAYS.map(([day,dayLabel])=>{const checked=selectedSlot(value,day,slot);return <td className={`rounded p-2 ${checked?'bg-violet-100 font-bold text-violet-900':'bg-slate-50 text-muted'}`} key={day}>{onChange?<input type="checkbox" className="size-4 accent-emerald-700" checked={checked} aria-label={dayLabel+', '+label} onChange={()=>onChange(checked?value.filter(a=>a.day!==day||a.slot!==slot):[...value,{day,slot}])}/>:checked?'Rảnh':'—'}</td>})}</tr>)}</tbody></table></div>;
}
