import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { api, json, type User } from './api'
import { Reschedule } from './Reschedule'
import PersonalCalendar from './PersonalCalendar'
import PaymentCard from './PaymentCard'
import PaymentHistory from './PaymentHistory'

type Presence = 'student' | 'tutor' | 'admin'
type Item = { id: number; name: string; icon?: string }
type Slot = { day: number; slot: 'morning'|'afternoon'|'evening' }
type Status = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'rejected'
const panel = 'min-w-0 rounded-[18px] border border-slate-200 bg-white p-4 shadow-[0_12px_35px_-27px_#334e7c80] sm:p-6'
const button = 'inline-flex min-h-10 items-center justify-center rounded-xl bg-[#1d55d0] px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-55'
const outline = 'inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-55'
const field = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200'
const sublink = 'text-sm font-semibold text-blue-700 hover:underline'
const roleNames = {student: 'Không gian học tập', tutor: 'Không gian giảng dạy', admin: 'Quản trị hệ thống'}
const menu: Record<Presence, [string,string,string][]> = {
  student: [['','◫','Tổng quan'],['calendar','▦','Lịch học'],['bookings','◇','Yêu cầu học'],['favorites','♡','Gia sư đã lưu'],['payments','₫','Thanh toán'],['messages','▱','Tin nhắn'],['notifications','●','Thông báo'],['profile','▤','Hồ sơ & nhu cầu']],
  tutor: [['','◫','Tổng quan'],['calendar','▦','Lịch dạy'],['bookings','◇','Yêu cầu học'],['payments','₫','Học phí'],['messages','▱','Tin nhắn'],['notifications','●','Thông báo'],['profile','▤','Hồ sơ & lịch rảnh']],
  admin: [['','◫','Tổng quan'],['tutors','♙','Gia sư'],['users','♧','Người dùng'],['subjects','▤','Môn học'],['grades','▦','Cấp lớp'],['bookings','◇','Yêu cầu học'],['reviews','☆','Đánh giá'],['payments','₫','Giao dịch thử']],
}
const statusText: Record<string,string> = {pending:'Chờ phản hồi', accepted:'Đã xác nhận', completed:'Đã hoàn thành', rejected:'Đã từ chối', cancelled:'Đã hủy', approved:'Đã duyệt', hidden:'Đã ẩn', active:'Đang hoạt động', inactive:'Đã khóa', visible:'Đang hiển thị'}
const statusTone: Record<string,string> = {pending:'bg-amber-100 text-amber-900', accepted:'bg-blue-100 text-blue-800', completed:'bg-emerald-100 text-emerald-800', rejected:'bg-rose-100 text-rose-800', cancelled:'bg-slate-100 text-slate-700', approved:'bg-emerald-100 text-emerald-800', active:'bg-emerald-100 text-emerald-800', hidden:'bg-slate-100 text-slate-700', inactive:'bg-rose-100 text-rose-800'}
const days = ['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7','Chủ Nhật']
const money = (n: number | string | undefined) => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(Number(n||0))
function fmtDate(raw: string | null | undefined, time=false) {
  if (!raw) return 'Chưa hẹn giờ'
  const dt = new Date(raw)
  if (Number.isNaN(dt.getTime())) return raw
  return new Intl.DateTimeFormat('vi-VN',{dateStyle:'short', ...(time ? {timeStyle:'short'} : {}),timeZone:'Asia/Ho_Chi_Minh'}).format(dt)
}
function Badge({status}:{status:string}) {
  return <span className={'inline-flex rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap '+(statusTone[status]||'bg-blue-50 text-blue-900')}>{statusText[status]||status}</span>
}
function Heading({eyebrow,title,desc,side}:{eyebrow:string,title:string,desc?:string,side?:ReactNode}) {
  return <header className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-blue-100 bg-gradient-to-br from-white via-[#edf6ff] to-[#e3eaff] p-5 sm:p-8">
    <div className="min-w-0"><p className="mb-2 text-[11px] font-extrabold tracking-[0.16em] text-blue-700">{eyebrow}</p><h1 className="m-0 break-words text-2xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>{desc&&<p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>}</div>{side}
  </header>
}
function Pane({title,children,aside}:{title:string,children:ReactNode,aside?:ReactNode}) {
  return <section className={panel}><div className="mb-4 flex flex-wrap items-start justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">{title}</h2>{aside}</div>{children}</section>
}
function Place({children}:{children:ReactNode}) {return <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm leading-relaxed text-slate-600">{children}</p>}
function Notice({message,error=false}:{message:string,error?:boolean}) {return <p role={error?'alert':'status'} className={'rounded-xl p-3 text-sm '+(error?'bg-rose-50 text-rose-800':'bg-emerald-50 text-emerald-800')}>{message}</p>}
function Load({error,reload}:{error?:string,reload:()=>void}) {return error?<div className="space-y-2"><Notice message={error} error/><button className={outline} onClick={reload}>Thử lại</button></div>:<p role="status" className="rounded-xl bg-white p-5 text-sm text-slate-600">Đang tải dữ liệu…</p>}
function Label({title,children,help}:{title:string,children:ReactNode,help?:string}) {return <label className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-800"><span>{title}</span>{children}{help&&<small className="text-slate-500">{help}</small>}</label>}
function messageOf(e:unknown) {return e instanceof Error ? e.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.'}
function useRemote<T>(path:string) {
  const [revision,setRevision] = useState(0)
  const reload = useCallback(()=>setRevision(n=>n+1),[])
  const [state,setState] = useState<{path:string;data?:T;error?:string}>({path})
  useEffect(()=>{
    let current = true
    if (!path) return
    api<T>(path).then(data=>{if(current)setState({path,data})}).catch(e=>{if(current)setState({path,error:messageOf(e)})})
    return ()=>{current=false}
  },[path,revision])
  return {...(state.path===path ? state : {path}),reload}
}
function useAction(reload?:()=>void) {
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState<{message:string;error?:boolean}>()
  const run=async (fn:()=>Promise<unknown>,done='Đã lưu thay đổi.')=>{
    if (busy) return false
    setBusy(true);setResult(undefined)
    try {await fn();setResult({message:done});reload?.();return true}
    catch(e){setResult({message:messageOf(e),error:true});return false}
    finally {setBusy(false)}
  }
  return {busy,result,run}
}
function Stats({values}:{values:{label:string,value:string|number}[]}) {
  const tint = ['bg-white','bg-emerald-50','bg-violet-50','bg-blue-50']
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{values.map((v,i)=><div key={v.label} className={'rounded-2xl border border-slate-200 p-4 sm:p-5 '+tint[i%4]}><strong className="block text-2xl font-extrabold text-blue-800 sm:text-3xl">{v.value}</strong><span className="mt-1 block text-sm leading-snug text-slate-600">{v.label}</span></div>)}</div>
}
function signLetter(name:string) {return name.trim().split(/\s+/).at(-1)?.charAt(0)?.toUpperCase()||'T'}
const iconPaths:Record<string,ReactNode> = {
  dashboard:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  profile:<><circle cx="12" cy="8" r="3"/><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/></>,
  bookings:<><rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2m-6 5h6m-6 4h6m-6 4h4"/></>,
  calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2m4 0h2"/></>,
  favorites:<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/>,
  messages:<path d="M21 11.5a8 8 0 0 1-8 8H5l-3 2 1.5-5A8 8 0 1 1 21 11.5Z"/>,
  bell:<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  payments:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></>,
  logout:<><path d="M10 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5m1 8h10m-4-4 4 4-4 4"/></>,
  check:<path d="m5 12 4 4 10-10"/>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  book:<><path d="M4 4h6a2 2 0 0 1 2 2v14a4 4 0 0 0-4-3H4Zm16 0h-6a2 2 0 0 0-2 2v14a4 4 0 0 1 4-3h4Z"/></>,
  chart:<path d="M4 3v17h17M8 16v-5m5 5V7m5 9v-7"/>,
  arrow:<path d="M4 12h15m-5-5 5 5-5 5"/>,
  star:<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>,
  sparkle:<><path d="M12 2c0 6.4 3.6 10 10 10-6.4 0-10 3.6-10 10 0-6.4-3.6-10-10-10 6.4 0 10-3.6 10-10Z"/></>,
}
function LineIcon({name,size=17}:{name:string;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">{iconPaths[name]||iconPaths.dashboard}</svg>
}
function WorkspaceIcon({slug,fallback}:{slug:string;fallback:string}) {
  const name=!slug?'dashboard':slug==='notifications'?'bell':slug==='reviews'?'star':slug==='tutors'||slug==='users'?'profile':slug==='subjects'||slug==='grades'?'book':slug
  return iconPaths[name]?<LineIcon name={name}/>:<span aria-hidden="true">{fallback}</span>
}
function Workspace({user,logout,children,unread,notifications,noticeError,refreshNotices}:{user:User;logout:()=>void;children:ReactNode;unread:number;notifications?:NotificationRow[];noticeError?:string;refreshNotices:()=>void}) {
  const base='/'+user.role
  const navigate=useNavigate()
  const isStudent=user.role==='student'
  const isTutor=user.role==='tutor'
  const studentMode=isStudent?'bg-[#edf4ff]':'bg-[#f8fafc]'
  const border='border-[#e7edf6]'
  const [search,setSearch]=useState('')
  const own=useRemote<ProfileData>(user.role==='admin'?'':'/profile')
  const location=useLocation()
  useEffect(()=>{own.reload()},[location.pathname,own.reload])
  return <div className={'grid min-h-screen text-[#122038] lg:grid-cols-[224px_minmax(0,1fr)] xl:grid-cols-[242px_minmax(0,1fr)] '+studentMode}>
    <a className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3" href="#workspace-main">Chuyển đến nội dung</a>
    <aside className={'flex min-w-0 flex-col gap-3 border-b bg-white px-3 py-3 sm:px-4 lg:sticky lg:top-0 lg:h-dvh lg:gap-5 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:p-4 '+border}>
      <div className="flex items-center justify-between gap-2 lg:py-2"><Link to="/" className="inline-flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight sm:text-lg"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#075bf0] text-white"><svg viewBox="0 0 32 32" width="25" height="25" aria-hidden="true"><path fill="currentColor" d="m3 13 13-7 13 7-13 7L3 13Zm5 5 8 4 8-4v5l-8 4-8-4v-5Z"/><path stroke="currentColor" strokeWidth="1.2" d="M28 14v8"/></svg></span>TutorConnect</Link><button className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 lg:hidden" type="button" onClick={logout}>Đăng xuất</button></div>
      <div className={'hidden px-2 text-[10px] font-extrabold tracking-[.16em] lg:block '+(isStudent?'mt-7 text-blue-700':'mt-3 text-slate-500')}>{roleNames[user.role].toUpperCase()}</div>
      <nav aria-label="Điều hướng tài khoản" className="flex min-w-0 gap-1 overflow-x-auto lg:grid lg:overflow-visible">
        {menu[user.role].map(([slug,icon,label])=><NavLink key={slug} end={!slug} to={slug?base+'/'+slug:base} className={({isActive})=>'inline-flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-bold transition focus-visible:outline-2 focus-visible:outline-blue-600 lg:min-h-11 '+(isActive?(isStudent?'bg-[#d9eaff] text-[#0456d3]':'bg-[#eaf1fe] text-[#164bba]'):'text-slate-600 hover:bg-slate-100 hover:text-blue-800')}><WorkspaceIcon slug={slug} fallback={icon}/>{label}{slug==='notifications'&&unread>0&&<span className="ml-auto rounded-full bg-rose-600 px-1.5 text-[9px] text-white">{unread>99?'99+':unread}</span>}</NavLink>)}
        <Link to="/tutors" className="inline-flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-bold text-slate-600 hover:bg-slate-100 hover:text-blue-800"><LineIcon name="search"/>Danh sách gia sư</Link>
      </nav>
      <button className="mt-auto hidden min-h-11 items-center gap-2 self-start rounded-xl px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 hover:text-blue-800 focus-visible:outline-2 lg:inline-flex" type="button" onClick={logout}><LineIcon name="logout"/>Đăng xuất</button>
    </aside>
    <main id="workspace-main" className="min-w-0">
      <header className={'relative z-20 flex min-h-[67px] flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm font-semibold sm:px-6 lg:px-7 '+(isStudent?'bg-[#edf4ff]':'border-b bg-white '+border)}>
        {isStudent?<form className="order-2 flex w-full max-w-[315px] items-center gap-1 rounded-full bg-white px-2 pl-3 sm:order-none sm:w-[245px] lg:w-[305px]" onSubmit={e=>{e.preventDefault();navigate('/tutors'+(search.trim()?'?q='+encodeURIComponent(search.trim()):''))}}><input aria-label="Tìm gia sư" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm gia sư…" className="min-h-9 w-full min-w-0 text-xs outline-none" type="search"/><button aria-label="Tìm kiếm" type="submit" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2"><LineIcon name="search" size={15}/></button></form>:isTutor?<div className="flex items-center gap-2"><span className="hidden h-8 w-8 place-items-center rounded-lg bg-blue-100 text-blue-700 sm:grid"><LineIcon name="calendar" size={15}/></span><div><p className="font-bold leading-tight">{roleNames[user.role]}</p><p className="hidden text-[10px] font-normal text-slate-500 sm:block">TutorConnect · Quản lý lịch giảng dạy</p></div></div>:<span>{roleNames[user.role]}</span>}
        {isStudent&&<span className="text-[13px] font-bold text-blue-950 sm:hidden">{roleNames[user.role]}</span>}
        <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
          {user.role!=='admin'&&<><Link to={base+'/messages'} aria-label="Tin nhắn" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-blue-950 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"><LineIcon name="messages" size={18}/></Link><NotificationBell user={user} items={notifications} error={noticeError} reload={refreshNotices}/></>}
          <Link title={user.name} to={user.role==='admin'?base:base+'/profile'} aria-label={user.name+' – hồ sơ tài khoản'} className="inline-flex min-w-0 items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-blue-600">
            {own.data?.avatar?<img alt="" src={own.data.avatar} className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white"/>:<span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blue-200 font-extrabold text-blue-900 ring-2 ring-white">{signLetter(user.name)}</span>}
            <span className="hidden max-w-[123px] truncate font-extrabold sm:inline lg:max-w-[190px]">{user.name}</span>
          </Link>
        </div>
      </header>
      <div className={'mx-auto max-w-[1520px] space-y-5 p-4 sm:space-y-6 sm:p-6 lg:p-7 '+(isStudent?'lg:pt-3':'')}>{children}</div>
    </main>
  </div>
}

type Booking = {id:number;tutorId:number;studentId:number;tutorName:string;studentName:string;subjectId:number;subjectName:string;gradeId?:number;status:Status;mode:string;date:string;time:string;message:string;createdAt:string;hasReview:boolean}
type DashboardData = {counts:Record<string,number>;bookings:Booking[];monthStats:{label:string;count:number}[];pendingTutors:number;bookingTotal?:number}
type Tutor = {id:number;name:string;headline?:string;city:string;mode:string;price:number;rating:number;reviews:number;subjects:string[];score?:number;reasons?:string[]}
type ProfileData = {
  name:string; email:string; avatar?:string|null; phone:string; city:string; district:string; mode:string; subjectIds:number[]; gradeIds:number[];
  gradeId:number|null; budget:number|null; goal:string; goals:string[]; headline:string; bio:string; education:string;
  price:number; experience:number; availability:Slot[]; status:string;
}
type Meta = {subjects:Item[];grades:Item[];cities:string[]}
const modes: Record<string,string> = {online:'Trực tuyến',offline:'Trực tiếp',both:'Cả hai'}
const periods = [{key:'morning',label:'Sáng'},{key:'afternoon',label:'Chiều'},{key:'evening',label:'Tối'}] as const
function DateBooking({b}:{b:Booking}) {
  const date = b.date?.slice(0,10)
  return <span>{date?date.split('-').reverse().join('/'):'Chưa chốt ngày'}{b.time&&' · '+b.time.slice(0,5)}{b.mode?' · '+(modes[b.mode]||b.mode):''}</span>
}
function TutorTiles({items,remove,busy}:{items:Tutor[],remove?:(id:number)=>void,busy?:boolean}) {
  if (!items.length) return <Place>Chưa có gia sư để hiển thị. <Link className={sublink} to="/tutors">Xem danh sách gia sư</Link></Place>
  return <div className="grid gap-3 sm:grid-cols-2">{items.map(t=><article className="grid min-w-0 gap-3 rounded-2xl border border-slate-200 bg-white p-4" key={t.id}>
    <div className="flex min-w-0 items-start justify-between gap-2"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 font-bold text-blue-900">{signLetter(t.name)}</span><div className="min-w-0 flex-1"><Link to={'/tutors/'+t.id} className="font-bold text-blue-900 hover:underline">{t.name}</Link><p className="break-words text-xs text-slate-500">{t.headline||t.city||'Gia sư TutorConnect'}</p></div>{typeof t.score==='number'&&<span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold whitespace-nowrap text-emerald-800">{Math.round(t.score)}%</span>}</div>
    <div className="flex flex-wrap gap-1">{(t.subjects||[]).slice(0,5).map(s=><span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700" key={s}>{s}</span>)}</div>
    {t.reasons?.length?<p className="text-xs leading-relaxed text-slate-600">{t.reasons.join(' · ')}</p>:null}
    <div className="flex flex-wrap items-end justify-between gap-2 border-t border-slate-100 pt-3"><div><span className="block text-xs text-amber-800">{t.reviews>0?'★ '+Number(t.rating).toFixed(1)+' ('+t.reviews+')':'Chưa có đánh giá'}</span><span className="text-sm font-bold text-blue-800">{money(t.price)}/giờ</span></div><div className="flex flex-wrap gap-2"><Link className={outline} to={'/tutors/'+t.id}>Xem hồ sơ</Link>{remove&&<button className={outline} type="button" disabled={busy} onClick={()=>remove(t.id)}>Bỏ lưu</button>}</div></div>
  </article>)}</div>
}
function StudentRecs() {
  const pr=useRemote<ProfileData>('/profile')
  const [results,setResults]=useState<Tutor[]>()
  const [error,setError]=useState('')
  useEffect(()=>{
    if (!pr.data) return
    let active=true
    const p=pr.data
    api<{items:Tutor[]}>('/recommend',json('POST',{subjectIds:p.subjectIds||[],gradeId:p.gradeId||undefined,city:p.city||undefined,mode:p.mode||undefined,budget:p.budget||undefined,goal:p.goal||undefined,availability:p.availability||[]})).then(x=>{if(active)setResults(x.items)}).catch(e=>{if(active)setError(messageOf(e))})
    return ()=>{active=false}
  },[pr.data])
  return <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold tracking-widest text-blue-700">DÀNH CHO BẠN</p><h2 className="text-xl font-extrabold">Gia sư được gợi ý</h2></div><Link className={sublink} to="/recommend">Chỉnh tiêu chí →</Link></div>
    {pr.data&&!pr.data.subjectIds?.length&&<div className="rounded-xl bg-blue-100/60 p-3 text-sm text-blue-900">Bổ sung <Link to="/student/profile" className="font-bold underline">môn học và nhu cầu</Link> để hệ thống gợi ý chính xác hơn.</div>}
    {error||pr.error?<Notice message={error||pr.error||''} error/>:results?<TutorTiles items={results.slice(0,6)}/>:<p role="status" className="text-sm text-slate-600">Đang lấy gợi ý…</p>}
  </div>
}
function Recent({items,role}:{items:Booking[];role:Presence}) {
  if (!items.length) return <Place>Chưa có yêu cầu học nào.</Place>
  return <div className="space-y-3">{items.slice(0,5).map(x=><article className="rounded-r-lg border-l-[3px] border-blue-300 bg-slate-50 p-3" key={x.id}>
    <p className="text-xs text-slate-500"><DateBooking b={x}/></p><p className="mt-1 font-semibold">{x.subjectName}</p><p className="mb-2 text-sm leading-relaxed">{role==='student'?<Link className={sublink} to={'/tutors/'+x.tutorId}>{x.tutorName}</Link>:role==='admin'?x.studentName+' → '+x.tutorName:x.studentName}</p><Badge status={x.status}/>
  </article>)}</div>
}
function WeekAvailability({value,update}:{value:Slot[];update?:(slots:Slot[])=>void}) {
  function toggle(day:number,slot:Slot['slot']) {const exists=value.some(v=>v.day===day&&v.slot===slot);update?.(exists?value.filter(v=>v.day!==day||v.slot!==slot):[...value,{day,slot}])}
  return <div className="grid gap-1.5" aria-label="Lịch rảnh theo tuần">{days.map((label,i)=><div className="grid grid-cols-[minmax(64px,1fr)_repeat(3,minmax(0,1fr))] items-center gap-1.5 text-xs sm:gap-2 sm:text-sm" key={label}>
    <span className="font-semibold text-slate-800">{label}</span>
    {periods.map(c=>{const selected=value.some(x=>x.day===i+2&&x.slot===c.key);const cls='min-w-0 rounded-lg px-1 py-2 text-center '+ (selected?'bg-blue-100 font-bold text-blue-900':'bg-slate-100 text-slate-600');return update?<button key={c.key} aria-label={label+' '+c.label} aria-pressed={selected} className={cls+' hover:bg-blue-200'} type="button" onClick={()=>toggle(i+2,c.key)}>{c.label}{selected?' ✓':''}</button>:<span key={c.key} title={selected?'Rảnh':'Không rảnh'} className={cls}>{c.label}{selected?' ✓':' —'}</span>})}
  </div>)}</div>
}
function TutorSummary() {
  const profile=useRemote<ProfileData>('/profile')
  if (!profile.data) return <Load error={profile.error} reload={profile.reload}/>
  const p=profile.data
  const fields:[string,boolean][]=[['Ảnh đại diện',!!p.avatar],['Tiêu đề giới thiệu',!!p.headline],['Giới thiệu bản thân',(p.bio||'').length>=30],['Trường / học vấn',!!p.education],['Học phí mỗi giờ',Number(p.price)>0],['Khu vực dạy',!!p.city],['Môn dạy',!!p.subjectIds?.length],['Cấp lớp dạy',!!p.gradeIds?.length],['Lịch rảnh trong tuần',!!p.availability?.length]]
  const complete=Math.round(fields.filter(x=>x[1]).length/fields.length*100)
  return <><div className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">Trạng thái hồ sơ: <Badge status={p.status||'pending'}/></div>
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <Pane title="Lịch rảnh để nhận dạy" aside={<Link to="/tutor/profile" className={sublink}>Chỉnh lịch →</Link>}>
        <WeekAvailability value={p.availability||[]}/><p className="mt-3 text-xs text-slate-500">Đây là các khung giờ bạn mở để nhận học, không phải lịch đã xác nhận.</p>
      </Pane>
      <Pane title={'Hoàn thiện hồ sơ: '+complete+'%'}>
        <div className="h-2 rounded-full bg-slate-100" role="progressbar" aria-label="Mức hoàn thiện hồ sơ" aria-valuemin={0} aria-valuemax={100} aria-valuenow={complete}><div className="h-full rounded-full bg-blue-700" style={{width:complete+'%'}}/></div>
        <ul className="my-4 grid gap-2 text-sm">{fields.map(([n,ok])=><li key={n} className={ok?'text-emerald-800':'text-slate-600'}>{ok?'✓':'○'} {n}</li>)}</ul>
        <Link className={button} to="/tutor/profile">Chỉnh sửa hồ sơ</Link>
      </Pane>
    </div></>
}
const learningStatuses=['pending','accepted','completed']
const visibleUpcoming=(x:Booking)=>x.date&&x.time&&['accepted','pending'].includes(x.status)&&bookingTime(x)>Date.now()
const bookingTime=(x:Booking)=>x.date&&x.time?new Date(x.date.slice(0,10)+'T'+x.time.slice(0,5)+':00+07:00').getTime():0
const dateKey=(date:Date)=>date.toISOString().slice(0,10)
function vnToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
function addDays(day:string,n:number) {const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return dateKey(d)}
function monday(day:string) {const w=new Date(day+'T12:00:00Z').getUTCDay();return addDays(day,-((w+6)%7))}
function dateCaption(day:string, options:Intl.DateTimeFormatOptions) {return new Intl.DateTimeFormat('vi-VN',{...options,timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'))}
function DateStepper({label,sign,go}:{label:string;sign:-1|1;go:()=>void}) {
  return <button type="button" aria-label={label} onClick={go} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-blue-600">
    <svg aria-hidden="true" className={sign===-1?'rotate-180':''} fill="none" stroke="currentColor" width="15" height="15" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"/></svg>
  </button>
}
function MiniMonth({items,active,select}:{items:Booking[];active:string;select:(d:string)=>void}) {
  const [override,setOverride]=useState('')
  const display=override||active.slice(0,7)
  const [y,m]=display.split('-').map(Number)
  const today=vnToday()
  const start=new Date(Date.UTC(y,m-1,1)),padding=(start.getUTCDay()+6)%7, length=new Date(Date.UTC(y,m,0)).getUTCDate()
  const shift=(n:number)=>setOverride(dateKey(new Date(Date.UTC(y,m-1+n,1))).slice(0,7))
  useEffect(()=>setOverride(''),[active])
  return <section className="min-w-0 rounded-[19px] border border-[#e7edf5] bg-white p-3.5 sm:p-4" aria-label="Lịch tháng tóm tắt">
    <div className="mb-3 flex items-center justify-between gap-1"><DateStepper label="Tháng trước" sign={-1} go={()=>shift(-1)}/><b className="text-xs text-slate-800">Tháng {m}/{y}</b><DateStepper label="Tháng sau" sign={1} go={()=>shift(1)}/></div>
    <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] sm:text-[11px]">
      {['T2','T3','T4','T5','T6','T7','CN'].map(d=><span key={d} className="mb-1 font-extrabold text-[#075bf0]">{d}</span>)}
      {Array.from({length:padding},(_,i)=><span key={'before'+i}/>)}
      {Array.from({length},(_,i)=>{
        const date=display+'-'+String(i+1).padStart(2,'0')
        const has=items.some(b=>b.date?.slice(0,10)===date&&learningStatuses.includes(b.status))
        return <button key={date} type="button" aria-label={date+(has?', có lịch học':'')} aria-pressed={date===active} aria-current={date===today?'date':undefined} onClick={()=>select(date)} className={'relative grid aspect-square min-h-7 place-items-center rounded-lg font-semibold transition focus-visible:outline-2 focus-visible:outline-blue-600 '+(date===active?'bg-[#075bf0] text-white':has?'bg-[#daebff] text-[#0855cb]':'text-slate-600 hover:bg-slate-100')}>{i+1}</button>
      })}
    </div>
  </section>
}
function GraduationIllustration() {
  return <svg aria-hidden="true" viewBox="0 0 200 154" className="pointer-events-none absolute top-6 right-2 h-[136px] w-[177px] opacity-75 sm:right-4 sm:h-[150px] sm:w-[194px] sm:opacity-100" fill="none">
    <ellipse cx="114" cy="119" rx="63" ry="20" fill="#1036A0" opacity=".23"/>
    <path d="M61 64l81 7v28c-15 23-60 24-81 1V64Z" fill="#4A52C6"/>
    <path d="M61 85c18 18 57 17 81-4v18c-15 23-60 24-81 1V85Z" fill="#5267E5"/>
    <path d="M26 58 107 32c4-1 8-1 11 0l64 27c6 3 6 10 0 13l-71 29c-3 2-8 1-11 0L26 71c-7-3-7-10 0-13Z" fill="#545FCE"/>
    <path d="M26 52 105 29c5-2 9-1 13 1l64 26c6 3 6 9 0 12l-71 28c-3 1-7 1-11 0L27 65c-7-3-7-10-1-13Z" fill="#8EA2FB"/>
    <path d="M109 53c9 5 40 18 60 27v18" stroke="#FFD47E" strokeWidth="5" strokeLinecap="round"/>
    <ellipse cx="110" cy="55" rx="8" ry="5" transform="rotate(13 110 55)" fill="#FBE792"/>
    <path d="m169 100-3 16 7-2-4-14Z" stroke="#F2A84F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M156 24v17m-8-9h16M44 29v12m-6-6h12" stroke="#CBE2FF" strokeWidth="2" strokeLinecap="round" opacity=".75"/>
  </svg>
}
const courseTints=[
  {bg:'bg-[#eadbff]',ink:'text-[#7547bb]',icon:'book'},
  {bg:'bg-[#ffead0]',ink:'text-[#a55a16]',icon:'sparkle'},
  {bg:'bg-[#ffdddf]',ink:'text-[#ad3e56]',icon:'messages'},
  {bg:'bg-[#d8ecff]',ink:'text-[#0b60b9]',icon:'chart'},
]
function CourseList({items}:{items:Booking[]}) {
  const courses=new Map<string,Booking[]>()
  for(const b of items.filter(x=>learningStatuses.includes(x.status))){
    const key=b.subjectId+'-'+b.tutorId
    courses.set(key,[...(courses.get(key)||[]),b])
  }
  const groups=Array.from(courses.values()).slice(0,6)
  if(!groups.length)return <Place>Chưa có buổi học. <Link to="/tutors" className={sublink}>Tìm gia sư và đặt buổi đầu tiên →</Link></Place>
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{groups.map((sessions,i)=>{
    const row=sessions[0],t=courseTints[i%courseTints.length],done=sessions.filter(b=>b.status==='completed').length,progress=Math.round(done/sessions.length*100)
    return <article key={row.subjectId+'-'+row.tutorId} className="overflow-hidden rounded-[18px] border border-[#e2eaf7] bg-white shadow-[0_9px_24px_-17px_#4d75b5a0]">
      <div className={'relative grid h-28 place-items-center '+t.bg+' '+t.ink}><div aria-hidden="true" className="absolute top-3 right-3 h-8 w-8 rounded-full border border-current opacity-15"/><div className="grid h-[63px] w-[63px] rotate-[-7deg] place-items-center rounded-[20px] bg-white/55 shadow-md"><LineIcon name={t.icon} size={34}/></div></div>
      <div className="p-3"><Link to={'/student/bookings?booking='+row.id} className="line-clamp-2 text-sm font-extrabold leading-snug hover:text-blue-700 hover:underline">{row.subjectName}</Link><p className="mt-0.5 truncate text-xs text-slate-500">{row.tutorName}</p>
        <div className="mt-3 rounded-xl bg-[#f0f6ff] px-2.5 py-2"><div className="h-1.5 rounded-full bg-[#d8e8fc]" role="progressbar" aria-label={'Tiến độ '+row.subjectName} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="h-full rounded-full bg-[#075bf0]" style={{width:progress+'%'}}/></div>
        <p className="mt-1 text-[10px] font-semibold text-slate-600">{done}/{sessions.length} buổi hoàn thành</p></div>
      </div>
    </article>
  })}</div>
}
function Agenda({items,role,active,filtered}:{items:Booking[];role:'student'|'tutor';active:string;filtered:boolean}) {
  let rows=items.filter(x=>filtered ? x.date?.slice(0,10)===active&&learningStatuses.includes(x.status) : visibleUpcoming(x))
  rows=rows.sort((a,b)=>bookingTime(a)-bookingTime(b)).slice(0,5)
  if(!rows.length)return <Place>{filtered?'Không có lịch vào ngày đã chọn.':'Chưa có lịch sắp tới.'}</Place>
  return <div className="grid gap-2.5">{rows.map((b,i)=>{
    const t=courseTints[i%courseTints.length]
    return <Link key={b.id} to={'/'+role+'/bookings?booking='+b.id} className="flex min-w-0 items-center gap-2.5 rounded-[15px] border border-[#e9eff8] bg-white p-2.5 text-left hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-blue-600">
      <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-xl '+t.bg+' '+t.ink}><LineIcon name={i%2?'clock':'book'} size={15}/></span>
      <span className="min-w-0 flex-1"><strong className="block truncate text-xs">{b.subjectName}</strong><span className="block truncate text-[10px] text-slate-500"><DateBooking b={b}/></span></span><span className="text-slate-500"><LineIcon name="arrow" size={14}/></span>
    </Link>
  })}</div>
}
function StudentDashboard({user,data}:{user:User;data:DashboardData}) {
  const bookingList=useRemote<Booking[]>('/bookings')
  const items=bookingList.data||data.bookings
  const today=vnToday()
  const [cal,setCal]=useState(today)
  const [filtered,setFiltered]=useState(false)
  const c=data.counts
  const activeCount=(c.pending||0)+(c.accepted||0)+(c.completed||0)
  const progress=activeCount?Math.round((c.completed||0)*100/activeCount):null
  return <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(228px,1fr)] xl:grid-cols-[minmax(0,1.95fr)_minmax(285px,1fr)]">
    <div className="min-w-0 space-y-5 lg:space-y-6">
      <header className="relative isolate min-h-[174px] overflow-hidden rounded-[22px] bg-gradient-to-r from-[#064af0] via-[#056cf3] to-[#1599f7] p-5 text-white sm:p-6 lg:min-h-[190px] lg:p-7">
        <GraduationIllustration/>
        <div className="relative z-10 max-w-[76%] space-y-1.5 sm:max-w-[73%]"><p className="mb-3 text-xs font-bold capitalize text-blue-100">{dateCaption(today,{weekday:'long',day:'numeric',month:'long'})}</p><p className="text-[9px] font-extrabold tracking-[.18em] text-white/70">GÓC HỌC TẬP</p><h1 className="mb-1 break-words text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl lg:text-[32px]">Xin chào, {user.name}!</h1><p className="text-xs leading-relaxed text-blue-50 sm:text-sm">{progress===null?'Hãy chọn một gia sư phù hợp để bắt đầu buổi học đầu tiên.':<>Bạn đã hoàn thành <b>{c.completed||0}/{activeCount}</b> yêu cầu học đang theo dõi ({progress}%).</>}</p>
        <Link to="/tutors" className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-extrabold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-white">Tìm gia sư <LineIcon name="arrow" size={12}/></Link></div>
      </header>
      <section className="min-w-0"><div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><p className="text-[9px] font-extrabold tracking-widest text-blue-700">TIẾN ĐỘ CÁ NHÂN</p><h2 className="text-xl font-extrabold sm:text-2xl">Lớp học của tôi</h2></div><Link className={sublink+' text-xs'} to="/student/bookings">Xem yêu cầu →</Link></div><CourseList items={items}/></section>
      <section><h2 className="mb-3 text-xl font-extrabold sm:text-2xl">Dấu mốc học tập</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/student/bookings" className="flex min-w-0 items-center justify-between gap-2 rounded-[17px] border-2 border-[#ffc44f] bg-[#fff2d7] p-4 text-[#9a5c02] hover:bg-amber-100"><span><strong className="block text-xl font-extrabold sm:text-2xl">{c.completed||0}</strong><span className="block text-xs font-bold">Buổi học đã hoàn thành</span></span><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#ffdc8c]"><LineIcon name="check" size={22}/></span></Link>
          <Link to="/student/favorites" className="flex min-w-0 items-center justify-between gap-2 rounded-[17px] border-2 border-[#e1cfff] bg-[#eadcff] p-4 text-[#7043ac] hover:bg-violet-200"><span><strong className="block text-xl font-extrabold sm:text-2xl">{c.favorites||0}</strong><span className="block text-xs font-bold">Gia sư đã lưu</span></span><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#dbbfff]"><LineIcon name="favorites" size={21}/></span></Link>
        </div>
      </section>
      <section className="rounded-[18px] border border-[#e4edf9] bg-white/60 p-3 sm:p-4"><StudentRecs/></section>
    </div>
    <aside className="min-w-0 space-y-5">
      <div><div className="mb-3 flex flex-wrap items-center justify-between gap-1"><h2 className="text-xl font-extrabold">Lịch học của tôi</h2><Link className={sublink+' text-xs'} to="/student/calendar">Xem lịch</Link></div><MiniMonth items={items} active={cal} select={d=>{setCal(d);setFiltered(true)}}/></div>
      <div><div className="mb-2 flex flex-wrap items-center justify-between gap-1"><h2 className="text-lg font-extrabold">{filtered?'Lịch đã chọn':'Buổi học sắp tới'}</h2>{filtered?<button type="button" className={sublink+' text-xs'} onClick={()=>setFiltered(false)}>Xem sắp tới</button>:<Link className={sublink+' text-xs'} to="/student/calendar">Tất cả →</Link>}</div>{filtered&&<p className="mb-2 text-xs text-slate-600">{dateCaption(cal,{weekday:'long',day:'numeric',month:'long'})}</p>}<Agenda role="student" items={items} active={cal} filtered={filtered}/></div>
      <Pane title="Đang chờ phản hồi"><div className="flex items-center justify-between gap-2"><p className="text-2xl font-extrabold text-blue-800">{c.pending||0}</p><Link className={sublink+' text-xs'} to="/student/bookings">Mở yêu cầu →</Link></div></Pane>
    </aside>
  </div>
}
function WeekSummary({items}:{items:Booking[]}) {
  const confirmed=items.filter(x=>x.status==='accepted').length, pending=items.filter(x=>x.status==='pending').length, done=items.filter(x=>x.status==='completed').length
  const total=confirmed+pending+done
  const one=total?confirmed/total*100:0,two=total?(confirmed+pending)/total*100:0
  return <section className="rounded-[18px] border border-[#e7edf5] bg-white p-3.5 sm:p-4"><h2 className="font-extrabold">Tóm tắt trong tuần</h2><p className="text-xs text-slate-500">{total?'Yêu cầu có ngày học trong tuần':'Chưa có buổi học trong tuần'}</p>
    <div className="relative mx-auto my-4 grid h-[105px] w-[105px] place-items-center rounded-full" style={{background:total?'conic-gradient(#1858dc 0 '+one+'%, #f8a73d '+one+'% '+two+'%, #3aa481 '+two+'% 100%)':'#e9eef7'}}><div className="grid h-[84px] w-[84px] content-center rounded-full bg-white text-center"><strong className="text-xl leading-none font-extrabold">{total}</strong><span className="mt-1 text-[10px] text-slate-500">buổi học</span></div></div>
    <ul className="grid gap-1.5 text-xs"><li><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#1858dc]"/>Đã xác nhận: <b>{confirmed}</b></li><li><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#f8a73d]"/>Chờ phản hồi: <b>{pending}</b></li><li><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#3aa481]"/>Đã hoàn thành: <b>{done}</b></li></ul>
  </section>
}
function TutorWeek({week,daysInWeek,items,selected,select}:{week:string;daysInWeek:string[];items:Booking[];selected:string;select:(d:string)=>void}) {
  const hours=Array.from({length:13},(_,i)=>i+8)
  return <div className="min-w-0 overflow-x-auto rounded-[18px] border border-[#e7edf5] bg-white focus-visible:outline-2 focus-visible:outline-blue-600" tabIndex={0} aria-label={'Lưới lịch tuần bắt đầu '+week}>
    <div className="min-w-[640px]">
      <div className="grid grid-cols-[49px_repeat(7,minmax(0,1fr))] items-stretch border-b border-[#e8edf5]"><div className="grid place-items-center text-[8px] font-bold text-slate-500">GMT+7</div>
      {daysInWeek.map((d,i)=><button type="button" aria-pressed={selected===d} onClick={()=>select(d)} key={d} className={'grid gap-0.5 rounded-lg px-1 py-2.5 text-center focus-visible:outline-2 focus-visible:outline-blue-600 '+(selected===d?'bg-blue-100 text-blue-800':'hover:bg-slate-50')}><span className="text-[9px] font-extrabold text-slate-500">{['T2','T3','T4','T5','T6','T7','CN'][i]}</span><span className="text-sm font-extrabold">{Number(d.slice(-2))}</span></button>)}</div>
      <div className="grid grid-cols-[49px_repeat(7,minmax(0,1fr))] grid-rows-[repeat(13,minmax(42px,auto))]">
        {hours.flatMap((h,index)=>[<div key={'h'+h} style={{gridRow:index+1,gridColumn:1}} className="flex items-start justify-center border-b border-[#edf1f7] pt-1.5 text-[9px] font-semibold text-slate-500">{String(h).padStart(2,'0')}:00</div>,...daysInWeek.map((d,i)=>{
          const matching=items.filter(b=>b.date?.slice(0,10)===d&&Number(b.time?.slice(0,2))===h)
          return <div key={d+h} style={{gridRow:index+1,gridColumn:i+2}} className={'min-w-0 space-y-1 border-b border-l border-[#edf1f7] p-[3px] '+(selected===d?'bg-blue-50/25':'')}>{matching.map(b=><Link to={'/tutor/bookings?booking='+b.id} title={b.subjectName+' – '+b.studentName} key={b.id} className={'block rounded-lg border px-1.5 py-1 text-[9px] leading-[1.15] font-bold hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 '+(b.status==='pending'?'border-orange-200 bg-orange-50 text-orange-900':b.status==='completed'?'border-emerald-200 bg-emerald-50 text-emerald-900':'border-blue-200 bg-blue-50 text-blue-900')}><span className="block truncate">{b.subjectName}</span><span className="block truncate font-normal">{b.studentName}</span><span className="block truncate font-semibold">{b.time?.slice(0,5)}</span></Link>)}</div>
        })])}
      </div>
    </div>
  </div>
}
function TutorDashboard({user,data}:{user:User;data:DashboardData}) {
  const bookingList=useRemote<Booking[]>('/bookings')
  const items=bookingList.data||data.bookings
  const today=vnToday(), [selected,setSelected]=useState(today)
  const week=monday(selected), weekDays=Array.from({length:7},(_,i)=>addDays(week,i))
  const inWeek=items.filter(x=>weekDays.includes(x.date?.slice(0,10))&&learningStatuses.includes(x.status))
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-extrabold tracking-[.16em] text-blue-700">KHÔNG GIAN GIA SƯ</p><h1 className="text-2xl font-extrabold sm:text-3xl">Lịch giảng dạy</h1><p className="mt-1 text-xs text-slate-600">Xin chào, {user.name}. Kiểm tra buổi học đã chốt và yêu cầu mới.</p></div><Link className={button+' min-h-9'} to="/tutor/calendar">Mở lịch cá nhân <LineIcon name="arrow" size={14}/></Link></div>
    <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="order-2 grid min-w-0 items-start gap-3 sm:grid-cols-2 xl:order-none xl:grid-cols-1">
        <MiniMonth items={items} active={selected} select={setSelected}/>
        <WeekSummary items={inWeek}/>
        <section className="rounded-[18px] border border-[#e7edf5] bg-white p-3.5 sm:p-4"><h2 className="font-extrabold">Tiếp theo</h2><p className="mb-3 text-xs text-slate-500">Các buổi chưa bắt đầu</p><Agenda items={items} role="tutor" active={selected} filtered={false}/></section>
      </aside>
      <div className="min-w-0">
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7edf5] bg-white p-2">
          <div className="flex flex-wrap items-center gap-1.5"><button className={outline+' min-h-8 px-2 py-1 text-[11px]'} type="button" onClick={()=>setSelected(today)}>Hôm nay</button><DateStepper label="Tuần trước" sign={-1} go={()=>setSelected(addDays(selected,-7))}/><DateStepper label="Tuần tiếp theo" sign={1} go={()=>setSelected(addDays(selected,7))}/><strong className="ml-1 text-[11px] leading-tight sm:text-xs">{dateCaption(week,{day:'numeric',month:'numeric'})} – {dateCaption(weekDays[6],{day:'numeric',month:'numeric',year:'numeric'})}</strong></div>
          <Link className={sublink+' px-1.5 text-xs'} to="/tutor/bookings">Yêu cầu học →</Link>
        </div>
        {!inWeek.length&&<p className="mb-2 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-800">Tuần này không có yêu cầu nào theo lịch. Dùng mũi tên để xem tuần khác.</p>}
        <TutorWeek week={week} daysInWeek={weekDays} items={inWeek} selected={selected} select={setSelected}/>
        <p className="mt-2 text-[10px] text-slate-500">Lưới trên là các buổi học theo yêu cầu. Mở lịch cá nhân để xem và thêm ghi chú riêng.</p>
      </div>
    </div>
    <TutorSummary/>
  </div>
}
function Dashboard({user}:{user:User}) {
  const remote=useRemote<DashboardData>('/dashboard'),d=remote.data
  const admin=user.role==='admin'
  if(!d)return <><Heading eyebrow={admin?'BẢNG ĐIỀU KHIỂN':user.role==='student'?'GÓC HỌC TẬP':'KHÔNG GIAN GIA SƯ'} title={admin?'Tổng quan hệ thống':'Xin chào, '+user.name}/><Load error={remote.error} reload={remote.reload}/></>
  if(user.role==='student')return <StudentDashboard user={user} data={d}/>
  if(user.role==='tutor')return <TutorDashboard user={user} data={d}/>
  const c=d.counts
  const stats=[['Gia sư đã duyệt',c.approved],['Hồ sơ chờ duyệt',d.pendingTutors],['Học viên',c.students],['Yêu cầu học',d.bookingTotal??d.bookings.length],['Hoàn thành',c.completed],['Đánh giá',c.reviews]]
  return <><Heading eyebrow="BẢNG ĐIỀU KHIỂN" title="Tổng quan hệ thống" desc="Theo dõi hoạt động và quản lý dữ liệu TutorConnect." side={<Link className={button} to="/admin/tutors">Duyệt hồ sơ →</Link>}/>
    <Stats values={stats.map(([k,v])=>({label:String(k),value:Number(v||0)}))}/>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"><Pane title="Yêu cầu học theo tháng"><p className="mb-4 text-sm text-slate-500">Số yêu cầu trong 6 tháng gần nhất.</p><Chart data={d.monthStats}/></Pane>
      <Pane title="Hồ sơ gia sư chờ duyệt"><p className="mb-4 text-sm text-slate-600">Có <strong>{d.pendingTutors}</strong> hồ sơ đang chờ duyệt.</p><Link className={outline} to="/admin/tutors">Kiểm tra hồ sơ</Link></Pane>
      <div className="xl:col-span-2"><Pane title="Yêu cầu gần đây"><Recent items={d.bookings} role="admin"/></Pane></div></div>
  </>
}
function Chart({data}:{data:{label:string;count:number}[]}) {
  const max=Math.max(1,...data.map(d=>d.count))
  if(!data.length) return <Place>Chưa có thống kê.</Place>
  return <div className="flex items-end gap-1 overflow-auto sm:gap-3">{data.map(d=><div className="grid min-w-0 flex-1 grid-rows-[1.5rem_120px_auto] justify-items-center text-xs" key={d.label}><span className="font-bold">{d.count}</span><div className="flex h-full w-full items-end justify-center"><div className="w-5 rounded-t-md bg-gradient-to-t from-blue-700 to-sky-400 sm:w-9" style={{height:Math.max(4,Math.round(d.count/max*100))+'%'}}/></div><span className="mt-1 whitespace-nowrap text-[10px] text-slate-600 sm:text-xs">{d.label}</span></div>)}</div>
}

function Profile({user}:{user:User}) {
  const r=useRemote<ProfileData>('/profile'), m=useRemote<Meta>('/meta')
  return <><Heading eyebrow={user.role==='student'?'HỒ SƠ HỌC VIÊN':'HỒ SƠ GIA SƯ'} title={user.role==='student'?'Hồ sơ & nhu cầu học':'Hồ sơ & lịch rảnh'} desc={user.role==='student'?'Cập nhật thông tin để nhận gợi ý phù hợp hơn.':'Thông tin chuyên môn sẽ xuất hiện trên trang hồ sơ công khai sau khi được duyệt.'}/>
    {!r.data?<Load error={r.error} reload={r.reload}/>:!m.data?<Load error={m.error} reload={m.reload}/>:<ProfileForm user={user} value={r.data} meta={m.data}/>}</>
}
function ProfileForm({user,value,meta}:{user:User;value:ProfileData;meta:Meta}) {
  const [form,setForm] = useState<ProfileData>(value)
  const action=useAction()
  const avatarAction=useAction()
  const [avatarRevision,setAvatarRevision]=useState(0)
  const student=user.role==='student'
  const edit=<K extends keyof ProfileData>(key:K,next:ProfileData[K])=>setForm(prev=>({...prev,[key]:next}))
  const setId=(key:'subjectIds'|'gradeIds',id:number)=>{const ids=form[key]||[];edit(key,ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])}
  const uploadAvatar=async (file:File|undefined)=>{
    if(!file)return
    await avatarAction.run(async()=>{
      if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.')
      if(file.size>512*1024)throw new Error('Ảnh tối đa 512 KB. Hãy giảm dung lượng rồi thử lại.')
      const dataUrl=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('Không đọc được ảnh.'))
        reader.onerror=()=>reject(new Error('Không đọc được ảnh.'))
        reader.readAsDataURL(file)
      })
      const next=await api<{avatar:string}>('/profile/avatar',json('POST',{dataUrl}))
      edit('avatar',next.avatar)
      setAvatarRevision(n=>n+1)
    },'Đã cập nhật ảnh đại diện.')
  }
  const removeAvatar=async()=>{
    await avatarAction.run(async()=>{
      const next=await api<{avatar:null}>('/profile/avatar',json('DELETE'))
      edit('avatar',next.avatar)
    },'Đã xóa ảnh đại diện.')
  }
  const submit=async (e:FormEvent)=>{
    e.preventDefault()
    const editable = {name:form.name,phone:form.phone,city:form.city,district:form.district,mode:form.mode||'both',subjectIds:form.subjectIds||[],availability:form.availability||[]}
    const submission=student?{...editable,gradeId:form.gradeId||null,budget:form.budget||0,goal:form.goal||''}:{...editable,gradeIds:form.gradeIds||[],headline:form.headline||'',bio:form.bio||'',education:form.education||'',price:form.price||0,experience:form.experience||0,goals:(form.goals||[]).map(g=>g.trim()).filter(Boolean)}
    await action.run(async ()=>{const next=await api<ProfileData>('/profile',json('PATCH',submission));setForm(next)},'Đã lưu hồ sơ và lịch rảnh.')
  }
  return <form className="space-y-5" onSubmit={submit}>
    <Pane title="Thông tin chung" aside={!student?<Badge status={form.status||'pending'}/>:null}>
      <div className="mb-5 flex flex-wrap items-center gap-4 border-b border-slate-100 pb-4">
        {form.avatar?<img alt="Ảnh đại diện hiện tại" className="h-20 w-20 rounded-2xl border border-slate-200 bg-slate-50 object-cover" src={form.avatar+(avatarRevision?(form.avatar.includes('?')?'&':'?')+'v='+avatarRevision:'')}/>:<span aria-label="Chưa có ảnh đại diện" className="grid h-20 w-20 place-items-center rounded-2xl bg-blue-100 text-3xl font-bold text-blue-800">{signLetter(form.name||user.name)}</span>}
        <div className="min-w-0 space-y-2">
          <Label title="Ảnh đại diện" help="Chọn JPEG, PNG hoặc WebP, tối đa 512 KB. Ảnh được cập nhật ngay.">
            <input disabled={avatarAction.busy||action.busy} type="file" accept="image/jpeg,image/png,image/webp" className="block max-w-full text-sm text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-100 file:px-3 file:py-1.5 file:font-semibold file:text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-700" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void uploadAvatar(file)}}/>
          </Label>
          {form.avatar&&<button className={outline} disabled={avatarAction.busy||action.busy} type="button" onClick={()=>void removeAvatar()}>Xóa ảnh</button>}
          {avatarAction.result&&<Notice {...avatarAction.result}/>}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label title="Họ và tên"><input required className={field} value={form.name||''} maxLength={100} onChange={e=>edit('name',e.target.value)}/></Label>
        <Label title="Email đăng nhập"><input className={field+' bg-slate-50'} value={form.email||user.email} readOnly/></Label>
        <Label title="Điện thoại"><input className={field} type="tel" value={form.phone||''} maxLength={20} onChange={e=>edit('phone',e.target.value)}/></Label>
        <Label title="Tỉnh / thành phố"><select className={field} value={form.city||''} onChange={e=>edit('city',e.target.value)}><option value="">Chọn khu vực</option>{form.city&&!meta.cities.includes(form.city)&&<option>{form.city}</option>}{meta.cities.map(c=><option key={c}>{c}</option>)}</select></Label>
        <Label title="Quận / huyện"><input className={field} value={form.district||''} maxLength={100} onChange={e=>edit('district',e.target.value)}/></Label>
        <Label title={student?'Hình thức muốn học':'Hình thức giảng dạy'}><select className={field} value={form.mode||''} onChange={e=>edit('mode',e.target.value)}><option value="">Chọn hình thức</option>{Object.entries(modes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Label>
      </div>
    </Pane>
    <Pane title={student?'Nhu cầu học tập':'Kinh nghiệm và chuyên môn'}>
      <div className="grid gap-4 sm:grid-cols-2">
        {student?<><Label title="Lớp / cấp học"><select className={field} value={form.gradeId||''} onChange={e=>edit('gradeId',e.target.value?Number(e.target.value):null)}><option value="">Chọn lớp</option>{meta.grades.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></Label>
          <Label title="Ngân sách mỗi giờ (đồng)"><input className={field} type="number" min={0} step={1000} value={form.budget||''} onChange={e=>edit('budget',e.target.value?Number(e.target.value):null)}/></Label>
          <div className="sm:col-span-2"><Label title="Mục tiêu học tập"><textarea className={field} rows={3} maxLength={500} placeholder="Ví dụ: củng cố kiến thức Toán lớp 9, ưu tiên học tối thứ 2" value={form.goal||''} onChange={e=>edit('goal',e.target.value)}/></Label></div></>:
          <><Label title="Tiêu đề hồ sơ"><input className={field} value={form.headline||''} maxLength={160} onChange={e=>edit('headline',e.target.value)}/></Label>
            <Label title="Trường / học vấn"><input className={field} value={form.education||''} maxLength={160} onChange={e=>edit('education',e.target.value)}/></Label>
            <Label title="Học phí mỗi giờ (đồng)"><input type="number" className={field} min={0} step={1000} value={form.price||''} onChange={e=>edit('price',Number(e.target.value))}/></Label>
            <Label title="Số năm kinh nghiệm"><input type="number" className={field} min={0} max={70} step={1} value={form.experience??0} onChange={e=>edit('experience',Number(e.target.value))}/></Label>
            <div className="sm:col-span-2"><Label title="Giới thiệu bản thân"><textarea className={field} rows={4} maxLength={2000} value={form.bio||''} onChange={e=>edit('bio',e.target.value)}/></Label></div>
            <div className="sm:col-span-2"><Label title="Mục tiêu có thể hỗ trợ" help="Ngăn cách bằng dấu phẩy, ví dụ: Ôn thi, mất gốc, giao tiếp."><input className={field} value={(form.goals||[]).join(',')} maxLength={300} onChange={e=>edit('goals',e.target.value.split(','))}/></Label></div>
          </>}
        <div className="sm:col-span-2"><Checks title={student?'Môn muốn học':'Môn giảng dạy'} choices={meta.subjects} selected={form.subjectIds||[]} toggle={id=>setId('subjectIds',id)}/></div>
        {!student&&<div className="sm:col-span-2"><Checks title="Các lớp có thể dạy" choices={meta.grades} selected={form.gradeIds||[]} toggle={id=>setId('gradeIds',id)}/></div>}
      </div>
    </Pane>
    <Pane title="Lịch rảnh trong tuần">
      <p className="mb-3 text-sm text-slate-600">Bấm vào từng ô để chọn hoặc bỏ giờ rảnh. Sáng 08:00–11:00, chiều 13:00–17:00, tối 18:00–20:00. Mỗi giờ hiển thị là giờ bắt đầu một buổi học 60 phút.</p>
      <WeekAvailability value={form.availability||[]} update={slots=>edit('availability',slots)}/>
    </Pane>
    {action.result&&<Notice {...action.result}/>}
    <button className={button} disabled={action.busy||avatarAction.busy}>{action.busy?'Đang lưu…':'Lưu hồ sơ'}</button>
  </form>
}
function Checks({title,choices,selected,toggle}:{title:string;choices:Item[];selected:number[];toggle:(id:number)=>void}) {
  return <fieldset><legend className="mb-2 text-sm font-semibold">{title}</legend><div className="flex flex-wrap gap-2">{choices.map(i=><label key={i.id} className={'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm '+(selected.includes(i.id)?'border-blue-300 bg-blue-50 text-blue-900':'border-slate-200 bg-white')}><input type="checkbox" checked={selected.includes(i.id)} onChange={()=>toggle(i.id)}/>{i.name}</label>)}</div></fieldset>
}
function Favorites() {
  const remote=useRemote<Tutor[]>('/favorites')
  const action=useAction(remote.reload)
  return <><Heading eyebrow="DANH SÁCH CÁ NHÂN" title="Gia sư đã lưu" desc="Giữ lại những hồ sơ bạn muốn xem lại." side={<Link to="/tutors" className={button}>Tìm gia sư</Link>}/>{action.result&&<Notice {...action.result}/>}
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:<TutorTiles items={remote.data} remove={id=>void action.run(()=>api('/favorites/'+id,json('DELETE')),'Đã bỏ lưu gia sư.')} busy={action.busy}/>}</>
}
const transitions:Record<string,{action:string;label:string}[]> = {
  'tutor-pending':[{action:'accept',label:'Nhận dạy'},{action:'reject',label:'Từ chối'}],
  'tutor-accepted':[{action:'complete',label:'Đánh dấu hoàn thành'},{action:'cancel',label:'Hủy lịch'}],
  'student-pending':[{action:'cancel',label:'Hủy yêu cầu'}],
  'student-accepted':[{action:'cancel',label:'Hủy lịch'}],
}
function BookingActions({booking,user,refresh}:{booking:Booking;user:User;refresh:()=>void}) {
  const action=useAction(refresh)
  const [confirm,setConfirm]=useState('')
  const [review,setReview]=useState(false)
  const [rating,setRating]=useState(5)
  const [comment,setComment]=useState('')
  const begins=booking.date&&booking.time?new Date(booking.date.slice(0,10)+'T'+booking.time.slice(0,5)+':00+07:00').getTime():NaN
  const now=Date.now()
  const actions=transitions[user.role+'-'+booking.status]||[]
  const available=actions.filter(a=>!Number.isFinite(begins)||(a.action!=='accept'&&a.action!=='cancel'||now<begins))
  const needsReview=user.role==='student'&&booking.status==='completed'&&!booking.hasReview
  const canMessage=user.role!=='admin'&&['pending','accepted','completed'].includes(booking.status)
  const choose=async (key:string)=>{
    const success=await action.run(()=>api('/bookings/'+booking.id,json('PATCH',{action:key})),'Đã cập nhật trạng thái.')
    if(success)setConfirm('')
  }
  const submit=async (e:FormEvent)=>{
    e.preventDefault()
    const ok=await action.run(()=>api('/bookings/'+booking.id+'/review',json('POST',{rating,comment})),'Cảm ơn bạn đã đánh giá.')
    if(ok)setReview(false)
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">{available.map(({action:key,label})=><button key={key} type="button" disabled={action.busy||(key==='complete'&&Number.isFinite(begins)&&now<begins+3600000)} title={key==='complete'&&Number.isFinite(begins)&&now<begins+3600000?'Thao tác mở sau khi buổi học kết thúc':undefined} className={key==='accept'||key==='complete'?button:outline} onClick={()=>['reject','cancel'].includes(key)?setConfirm(confirm===key?'':key):void choose(key)}>{label}</button>)}
      {needsReview&&<button type="button" className={button} onClick={()=>setReview(!review)}>{review?'Đóng biểu mẫu':'Gửi đánh giá'}</button>}
      {canMessage&&<Link className={outline} to={'/'+user.role+'/messages?booking='+booking.id}>Tin nhắn</Link>}
    </div>
    {confirm&&<div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm"><span>Xác nhận {confirm==='reject'?'từ chối':'hủy'} lịch này?</span><button disabled={action.busy} type="button" className={outline} onClick={()=>setConfirm('')}>Quay lại</button><button disabled={action.busy} type="button" className={button} onClick={()=>void choose(confirm)}>Xác nhận</button></div>}
    {review&&needsReview&&<form className="grid max-w-lg gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={submit}>
      <Label title="Điểm đánh giá"><select className={field} value={rating} onChange={e=>setRating(Number(e.target.value))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n}/5 sao</option>)}</select></Label>
      <Label title="Nhận xét"><textarea className={field} maxLength={1000} rows={3} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Chia sẻ trải nghiệm của bạn"/></Label>
      <button className={button+' justify-self-start'} disabled={action.busy}>Gửi nhận xét</button>
    </form>}
    {action.result&&<Notice {...action.result}/>}
  </div>
}
function BookingCard({b,user,refresh}:{b:Booking;user:User;refresh:()=>void}) {
  const counterpart=user.role==='student'?b.tutorName:user.role==='tutor'?b.studentName:b.studentName+' → '+b.tutorName
  return <article className={panel+' space-y-3'}><div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="text-xs font-semibold text-slate-500">YÊU CẦU #{b.id}</p><h2 className="text-lg font-extrabold">{b.subjectName}</h2><p className="text-sm text-slate-700">{user.role==='student'?<Link className={sublink} to={'/tutors/'+b.tutorId}>{counterpart}</Link>:counterpart}</p></div><Badge status={b.status}/>
  </div>
  <p className="text-sm font-semibold text-blue-900"><DateBooking b={b}/></p>
  {b.message&&<p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{b.message}</p>}
  {b.hasReview&&<p className="text-xs font-semibold text-amber-800">Đã có đánh giá sau buổi học</p>}
  {user.role!=='admin'&&<><BookingActions booking={b} user={user} refresh={refresh}/><Reschedule booking={b} user={user} refresh={refresh}/><PaymentCard booking={b} user={user}/></>}
  </article>
}
function Bookings({user}:{user:User}) {
  const location=useLocation()
  const focus=Number(new URLSearchParams(location.search).get('booking')||0)
  const remote=useRemote<Booking[]>(user.role==='admin'?'/admin/bookings':'/bookings')
  const [status,setStatus]=useState('')
  const selected = (remote.data||[]).filter(b=>(!focus||b.id===focus)&&(!status||b.status===status))
  return <><Heading eyebrow="QUẢN LÝ LỊCH" title="Yêu cầu học" desc="Theo dõi đầy đủ trạng thái từ gửi yêu cầu, xác nhận đến hoàn thành." side={user.role==='student'?<Link className={button} to="/tutors">Đặt lịch với gia sư</Link>:undefined}/>
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:<>
      <div className="flex flex-wrap items-end gap-3"><Label title="Lọc theo trạng thái"><select className={field} value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tất cả trạng thái</option>{(['pending','accepted','completed','cancelled','rejected'] as Status[]).map(s=><option key={s} value={s}>{statusText[s]}</option>)}</select></Label>{focus>0&&<Link className={outline} to={'/'+user.role+'/bookings'}>Xem tất cả yêu cầu</Link>}</div>
      {!!selected.length?<div className="grid gap-4 xl:grid-cols-2">{selected.map(b=><BookingCard key={b.id} b={b} user={user} refresh={remote.reload}/>)}</div>:<Place>Không có yêu cầu phù hợp.</Place>}
    </>}
  </>
}
type MessageRow={id:number;senderId:number;senderName:string;text:string;createdAt:string}
type NotificationRow={id:number;text:string;bookingId?:number|null;read:boolean;createdAt:string}
function NotificationBell({user,items,error,reload}:{user:User;items?:NotificationRow[];error?:string;reload:()=>void}) {
  const [open,setOpen]=useState(false)
  const location=useLocation()
  const root=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const action=useAction(reload)
  const unread=(items||[]).filter(x=>!x.read).length
  useEffect(()=>{setOpen(false)},[location.pathname,location.search])
  useEffect(()=>{
    if(!open)return
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);trigger.current?.focus()}}
    const pointer=(e:PointerEvent)=>{if(e.target instanceof Node&&!root.current?.contains(e.target))setOpen(false)}
    document.addEventListener('keydown',key)
    document.addEventListener('pointerdown',pointer)
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',pointer)}
  },[open])
  const toNotifications='/'+user.role+'/notifications'
  return <div className="relative shrink-0" ref={root}>
    <span className="sr-only" role="status">{unread>0?unread+' thông báo chưa đọc':'Không có thông báo chưa đọc'}</span>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="tc-notification-popover" aria-label={unread?'Thông báo, '+unread+' chưa đọc':'Thông báo'} onClick={()=>{if(!open)reload();setOpen(!open)}} className={'relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border text-blue-950 transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 '+(open?'border-blue-300 bg-blue-50':'border-slate-200 bg-white')}>
      <LineIcon name="bell" size={19}/>
      {unread>0&&<span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid min-h-[17px] min-w-[17px] place-items-center rounded-full bg-rose-600 px-1 text-[9px] leading-none font-bold text-white ring-2 ring-white">{unread>99?'99+':unread}</span>}
    </button>
    {open&&<section id="tc-notification-popover" aria-label="Thông báo gần đây" className="absolute top-full right-[-40px] z-40 mt-3 w-[min(calc(100vw-24px),354px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:right-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3"><div><h2 className="font-extrabold">Thông báo</h2><p className="text-xs font-normal text-slate-500">{unread?'Có '+unread+' thông báo chưa đọc':'Không có thông báo chưa đọc'}</p></div>{unread>0&&<button type="button" disabled={action.busy} className={sublink+' shrink-0 text-xs disabled:opacity-50'} onClick={()=>void action.run(()=>api('/notifications/read-all',json('PATCH',{read:true})),'Đã đánh dấu tất cả là đã đọc.')}>Đọc tất cả</button>}</div>
      {action.result?.error&&<div className="px-3 pt-2"><Notice {...action.result}/></div>}
      <div className="max-h-[320px] overflow-y-auto">
        {error&&!items?<p role="alert" className="p-4 text-xs text-rose-700">{error} <button className={sublink+' text-xs'} type="button" onClick={reload}>Thử lại</button></p>:!items?<p role="status" className="p-4 text-sm text-slate-600">Đang tải thông báo…</p>:!items.length?<p className="p-5 text-center text-sm text-slate-500">Bạn chưa có thông báo nào.</p>:items.slice(0,6).map(note=><div key={note.id} className={'flex items-center gap-2 border-b border-slate-100 p-3 '+(!note.read?'bg-blue-50/70':'')}>
          <Link to={note.bookingId?'/'+user.role+'/bookings?booking='+note.bookingId:toNotifications} onClick={()=>{if(!note.read)void action.run(()=>api('/notifications/'+note.id,json('PATCH',{read:true})));setOpen(false)}} className="min-w-0 flex-1 rounded-lg p-1 hover:bg-white focus-visible:outline-2 focus-visible:outline-blue-600"><span className={'block break-words text-sm leading-snug '+(!note.read?'font-bold':'font-medium')}>{note.text}</span><span className="mt-1 block text-[11px] font-normal text-slate-500">{fmtDate(note.createdAt,true)}</span></Link>
          {!note.read&&<button type="button" aria-label={'Đánh dấu đã đọc: '+note.text} title="Đánh dấu đã đọc" disabled={action.busy} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-blue-700 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600" onClick={()=>void action.run(()=>api('/notifications/'+note.id,json('PATCH',{read:true})))}><span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true"/></button>}
        </div>)}
      </div>
      <Link className="block px-3 py-3 text-center text-sm font-bold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600" to={toNotifications} onClick={()=>setOpen(false)}>Xem tất cả thông báo →</Link>
    </section>}
  </div>
}
function Inbox({user}:{user:User}) {
  const location=useLocation()
  const requested=Number(new URLSearchParams(location.search).get('booking')||0)
  const remote=useRemote<Booking[]>('/bookings')
  const bookings=(remote.data||[]).filter(b=>['pending','accepted','completed'].includes(b.status))
  const picked=bookings.find(b=>b.id===requested)||bookings[0]
  return <><Heading eyebrow="TRAO ĐỔI TRONG HỆ THỐNG" title="Tin nhắn" desc="Trao đổi với bên còn lại theo từng yêu cầu học. Người ngoài cuộc không thể đọc nội dung."/>
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:!picked?<Place>Chưa có hội thoại. Hãy bắt đầu từ một yêu cầu học.</Place>:<div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(220px,.55fr)_minmax(0,1fr)]">
      <Pane title="Cuộc trao đổi"><div className="grid gap-2">{bookings.map(b=><Link aria-current={b.id===picked.id?'page':undefined} to={'/'+user.role+'/messages?booking='+b.id} key={b.id} className={'block rounded-lg border p-2 text-sm hover:border-blue-300 '+(b.id===picked.id?'border-blue-300 bg-blue-50 text-blue-900':'border-slate-200')}><strong className="block">{user.role==='student'?b.tutorName:b.studentName}</strong><span className="text-xs">{b.subjectName} · #{b.id}</span></Link>)}</div></Pane>
      <Conversation user={user} booking={picked} key={picked.id}/>
    </div>}
  </>
}
function Conversation({user,booking}:{user:User;booking:Booking}) {
  const path='/bookings/'+booking.id+'/messages'
  const remote=useRemote<MessageRow[]>(path)
  const action=useAction(remote.reload)
  const [draft,setDraft]=useState('')
  useEffect(()=>{const timer=window.setInterval(remote.reload,8000);return ()=>window.clearInterval(timer)},[remote.reload])
  const submit=async(e:FormEvent)=>{e.preventDefault();if(!draft.trim())return;if(await action.run(()=>api(path,json('POST',{text:draft.trim()})),'Đã gửi tin nhắn.'))setDraft('')}
  return <Pane title={user.role==='student'?booking.tutorName:booking.studentName} aside={<button className={outline} type="button" onClick={remote.reload}>Làm mới</button>}>
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:remote.data.length?<div aria-label="Lịch sử tin nhắn" tabIndex={0} className="mb-4 grid max-h-[430px] min-h-24 gap-2 overflow-auto rounded-xl bg-slate-50 p-3">{remote.data.map(m=><article key={m.id} className={'max-w-[88%] rounded-xl border p-2 text-sm '+(m.senderId===user.id?'justify-self-end border-blue-200 bg-blue-100':'justify-self-start border-slate-200 bg-white')}><p className="break-words text-xs font-semibold text-slate-600">{m.senderName} · {fmtDate(m.createdAt,true)}</p><p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p></article>)}</div>:<div className="mb-4"><Place>Chưa có tin nhắn nào trong yêu cầu này.</Place></div>}
    {remote.data&&<form className="grid gap-2" onSubmit={submit}><Label title="Tin nhắn mới"><textarea className={field} required rows={3} maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Nội dung trao đổi về buổi học…"/></Label><button className={button+' justify-self-start'} disabled={action.busy||!draft.trim()}>Gửi tin nhắn</button></form>}
    {action.result&&<div className="mt-3"><Notice {...action.result}/></div>}
  </Pane>
}
function Notifications({user,items,error,reload}:{user:User;items?:NotificationRow[];error?:string;reload:()=>void}) {
  const action=useAction(reload)
  const unread=(items||[]).filter(x=>!x.read).length
  return <><Heading eyebrow="TRUNG TÂM CẬP NHẬT" title="Thông báo" desc="Thay đổi trạng thái đặt lịch và tin nhắn mới sẽ xuất hiện tại đây." side={unread>0?<button className={outline} type="button" disabled={action.busy} onClick={()=>void action.run(()=>api('/notifications/read-all',json('PATCH',{read:true})),'Đã đánh dấu tất cả là đã đọc.')}>Đọc tất cả</button>:undefined}/>
    {action.result&&<Notice {...action.result}/>}
    {!items?<Load error={error} reload={reload}/>:!items.length?<Place>Bạn chưa có thông báo nào.</Place>:<div className="grid gap-2">{items.map(x=><article className={panel+' flex flex-wrap items-center justify-between gap-3 '+(!x.read?'border-blue-200 bg-blue-50/70':'')} key={x.id}><div className="min-w-0"><p className={'break-words '+(!x.read?'font-bold':'font-medium')}>{x.text}</p><p className="mt-1 text-xs text-slate-500">{fmtDate(x.createdAt,true)}</p></div><div className="flex flex-wrap gap-2">{x.bookingId&&<Link className={outline} to={'/'+user.role+'/bookings?booking='+x.bookingId}>Xem yêu cầu</Link>}{!x.read&&<button className={outline} disabled={action.busy} type="button" onClick={()=>void action.run(()=>api('/notifications/'+x.id,json('PATCH',{read:true})),'Đã đánh dấu đã đọc.')}>Đánh dấu đã đọc</button>}</div></article>)}</div>}
  </>
}
type AdminRecord={id:number;name:string;email?:string;role?:Presence;active?:boolean;headline?:string;status?:string;bio?:string;education?:string;city?:string;price?:number;tutorName?:string;rating?:number;comment?:string;visible?:boolean;createdAt?:string}
const adminTitles = {users:'Quản lý người dùng',tutors:'Duyệt hồ sơ gia sư',reviews:'Kiểm duyệt đánh giá'}
type AdminListKind=keyof typeof adminTitles
function AdminList({kind,user}:{kind:AdminListKind;user:User}) {
  const path='/admin/'+kind
  const remote=useRemote<AdminRecord[]>(path)
  const action=useAction(remote.reload)
  const [q,setQ]=useState('')
  const [status,setStatus]=useState('')
  const [confirm,setConfirm]=useState<number>()
  const rows=(remote.data||[]).filter(r=>[r.name,r.email,r.tutorName].filter(Boolean).join(' ').toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi'))&&(!status||status===r.status))
  const update=(id:number,body:unknown,notice='Đã lưu thay đổi.')=>action.run(()=>api(path+'/'+id,json('PATCH',body)),notice)
  return <><Heading eyebrow="QUẢN TRỊ" title={adminTitles[kind]} desc={kind==='tutors'?'Kiểm tra thông tin và kiểm soát hồ sơ được hiển thị khi tìm gia sư.':kind==='reviews'?'Xem phản hồi từ buổi học đã hoàn thành và kiểm soát phần hiển thị công khai.':'Theo dõi tài khoản theo vai trò và kiểm soát quyền truy cập.'}/>
    {action.result&&<Notice {...action.result}/>}
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:<>
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2"><Label title="Tìm kiếm"><input className={field} type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Tên hoặc email"/></Label>{kind==='tutors'&&<Label title="Trạng thái hồ sơ"><select className={field} value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tất cả</option><option value="pending">Chờ duyệt</option><option value="approved">Đã duyệt</option><option value="rejected">Đã từ chối</option></select></Label>}</div>
      {!rows.length?<Place>Không tìm thấy bản ghi phù hợp.</Place>:<div className="grid gap-3 lg:grid-cols-2">{rows.map(r=><article className={panel+' space-y-2'} key={r.id}>
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words font-bold">{r.name}</h2>{r.email&&<p className="break-all text-sm text-slate-600">{r.email}</p>}</div>
          {kind==='users'&&<Badge status={r.active?'active':'inactive'}/>}
          {kind==='tutors'&&<Badge status={r.status==='pending'?'Chờ duyệt':r.status||'pending'}/>}
          {kind==='reviews'&&<Badge status={r.visible?'visible':'hidden'}/>}
        </div>
        {kind==='users'&&<><p className="text-sm">{r.role?roleNames[r.role]:''}</p>{r.role==='admin'?<small className="text-slate-600">{r.id===user.id?'Tài khoản đang đăng nhập':'Tài khoản quản trị được bảo vệ'}</small>:confirm===r.id?<div className="flex flex-wrap items-center gap-2"><span className="text-sm">Xác nhận khóa tài khoản?</span><button className={outline} type="button" onClick={()=>setConfirm(undefined)}>Hủy</button><button className={button} type="button" disabled={action.busy} onClick={async()=>{if(await update(r.id,{active:false},'Đã khóa tài khoản.'))setConfirm(undefined)}}>Xác nhận</button></div>:<button className={outline} disabled={action.busy} type="button" onClick={()=>r.active?setConfirm(r.id):void update(r.id,{active:true},'Đã mở khóa tài khoản.')}>{r.active?'Khóa tài khoản':'Mở khóa tài khoản'}</button>}</>}
        {kind==='tutors'&&<><p className="break-words text-sm">{r.headline||'Chưa có tiêu đề hồ sơ'}</p>{r.education&&<p className="text-sm text-slate-600">{r.education}</p>}{r.city&&<p className="text-sm text-slate-600">{r.city}{r.price?' · '+money(r.price)+'/giờ':''}</p>}{r.bio&&<details className="text-sm"><summary className="cursor-pointer font-semibold">Xem giới thiệu</summary><p className="mt-2 whitespace-pre-wrap break-words text-slate-600">{r.bio}</p></details>}
          <div className="flex flex-wrap gap-2">{r.status!=='approved'&&<button className={button} disabled={action.busy} type="button" onClick={()=>void update(r.id,{status:'approved'},'Đã duyệt hồ sơ.')}>Duyệt</button>}{r.status!=='pending'&&<button className={outline} disabled={action.busy} type="button" onClick={()=>void update(r.id,{status:'pending'},'Đã đưa về trạng thái chờ duyệt.')}>Đưa về chờ duyệt</button>}{r.status!=='rejected'&&<button className={outline} disabled={action.busy} type="button" onClick={()=>void update(r.id,{status:'rejected'},'Đã từ chối hồ sơ.')}>Từ chối</button>}{r.status==='approved'&&<Link className={outline} to={'/tutors/'+r.id}>Xem hồ sơ</Link>}</div></>}
        {kind==='reviews'&&<><p className="text-sm font-semibold text-amber-800">{r.rating}/5 sao · {r.tutorName}</p><p className="whitespace-pre-wrap break-words text-sm text-slate-700">{r.comment||'Không có nhận xét.'}</p><p className="text-xs text-slate-500">{fmtDate(r.createdAt)}</p><button className={outline} disabled={action.busy} type="button" onClick={()=>void update(r.id,{visible:!r.visible})}>{r.visible?'Ẩn đánh giá':'Hiện đánh giá'}</button></>}
      </article>)}</div>}
    </>}
  </>
}
function Taxonomy({kind}:{kind:'subjects'|'grades'}) {
  const label=kind==='subjects'?'môn học':'cấp lớp'
  const path='/admin/'+kind
  const remote=useRemote<Item[]>(path)
  const action=useAction(remote.reload)
  const [selected,setSelected]=useState(0)
  const [name,setName]=useState('')
  const [q,setQ]=useState('')
  const [confirm,setConfirm]=useState(0)
  const rows=(remote.data||[]).filter(r=>r.name.toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi')))
  async function submit(e:FormEvent) {
    e.preventDefault();if (!name.trim())return
    if(await action.run(()=>api(selected?path+'/'+selected:path,json(selected?'PATCH':'POST',{name:name.trim()})),selected?'Đã lưu tên mới.':'Đã thêm '+label+'.')){setSelected(0);setName('')}
  }
  return <><Heading eyebrow="DANH MỤC HỆ THỐNG" title={'Quản lý '+label} desc="Danh mục này được sử dụng khi khai báo hồ sơ, tìm gia sư và đặt lịch."/>
    {action.result&&<Notice {...action.result}/>}
    <Pane title={(selected?'Sửa ':'Thêm ')+label}><form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={submit}><Label title={'Tên '+label}><input className={field} maxLength={100} required value={name} onChange={e=>setName(e.target.value)}/></Label><div className="flex gap-2"><button className={button} disabled={action.busy||!name.trim()}>{selected?'Lưu':'Thêm mới'}</button>{selected>0&&<button className={outline} type="button" onClick={()=>{setSelected(0);setName('')}}>Hủy sửa</button>}</div></form></Pane>
    {!remote.data?<Load error={remote.error} reload={remote.reload}/>:<Pane title="Danh sách" aside={<input className={field+' max-w-xs'} type="search" aria-label="Tìm trong danh mục" placeholder="Tìm trong danh mục" value={q} onChange={e=>setQ(e.target.value)}/>}>
      {!rows.length?<Place>Không có dữ liệu phù hợp.</Place>:<div className="divide-y divide-slate-100">{rows.map(r=><div className="flex flex-wrap items-center justify-between gap-2 py-3" key={r.id}><span className="break-words font-semibold">{r.name}</span><div className="flex flex-wrap gap-2"><button type="button" disabled={action.busy} className={outline} onClick={()=>{setSelected(r.id);setName(r.name);setConfirm(0)}}>Sửa tên</button>{confirm===r.id?<><button type="button" className={outline} onClick={()=>setConfirm(0)}>Giữ lại</button><button type="button" className={button} disabled={action.busy} onClick={async()=>{if(await action.run(()=>api(path+'/'+r.id,json('DELETE')),'Đã xóa '+label+'.')){setConfirm(0);if(selected===r.id){setSelected(0);setName('')}}}}>Xác nhận xóa</button></>:<button type="button" className={outline} disabled={action.busy} onClick={()=>setConfirm(r.id)}>Xóa</button>}</div></div>)}</div>}
    </Pane>}
  </>
}
export default function Portal({user,logout}:{user:User;logout:()=>void}) {
  const location=useLocation()
  const parts=location.pathname.split('/').filter(Boolean)
  const access = parts[0]===user.role
  const slug = (parts[1]||'').replace(/\.php$/,'').replace(/^requests$/,'bookings').replace(/^index$/,'')
  const n=useRemote<NotificationRow[]>(user.role==='admin'?'':'/notifications')
  const unread=(n.data||[]).filter(x=>!x.read).length
  useEffect(()=>{
    if(user.role==='admin')return;
    n.reload()
    const timer=window.setInterval(n.reload,15000)
    return ()=>window.clearInterval(timer)
  },[user.role,location.pathname,n.reload])
  let content:ReactNode
  if(!access){content=<><Heading eyebrow="QUYỀN TRUY CẬP" title="Khu vực không khả dụng" desc="Tài khoản hiện tại không có quyền mở khu vực này."/>
      <Link to={'/'+user.role} className={button}>Về khu vực của tôi</Link></>}
  else if(!slug)content=<Dashboard user={user}/>
  else if(slug==='bookings')content=<Bookings user={user}/>
  else if(slug==='payments')content=<PaymentHistory user={user}/>
  else if(user.role==='admin'){
    if(slug==='users'||slug==='tutors'||slug==='reviews')content=<AdminList key={slug} kind={slug} user={user}/>
    else if(slug==='subjects'||slug==='grades')content=<Taxonomy key={slug} kind={slug}/>
  }else{
    if(slug==='profile')content=<Profile user={user}/>
    if(slug==='calendar')content=<PersonalCalendar user={user}/>
    if(slug==='favorites'&&user.role==='student')content=<Favorites/>
    if(slug==='messages')content=<Inbox user={user}/>
    if(slug==='notifications')content=<Notifications user={user} items={n.data} error={n.error} reload={n.reload}/>
  }
  if(!content)content=<><Heading eyebrow="TUTORCONNECT" title="Không tìm thấy trang"/><Link className={button} to={'/'+user.role}>Về tổng quan</Link></>
  return <Workspace user={user} logout={logout} unread={unread} notifications={n.data} noticeError={n.error} refreshNotices={n.reload}>{content}</Workspace>
}
