import {useState,type FormEvent,type ReactNode} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {api,errorText,json,type TutorPage,type User,type Catalog,type Recommendation,type Availability,type Tutor} from './api';
import {Feedback,TutorCard,SlotsGrid,useLoad,money} from './components';

function MarketTitle({title,description,active}:{title:string,description:string,active:'/tutors'|'/recommend'|'/assistant'}){
  const links=[['/tutors','Tất cả gia sư'],['/recommend','Gợi ý theo nhu cầu'],['/assistant','Hỏi trợ lý']];
  return <>
    <div className="tc-market-hero flex flex-wrap items-center justify-between gap-5 rounded-[21px] p-5 sm:p-8"><div><p className="tc-eyebrow text-emerald-800">KHÁM PHÁ GIA SƯ</p><h1 className="tc-heading text-[clamp(1.6rem,3vw,2.6rem)]">{title}</h1><p className="mt-1 text-muted">{description}</p></div><Link to={active==='/recommend'?'/tutors':'/recommend'} className="tc-btn tc-btn-brand">{active==='/recommend'?'Xem danh sách gia sư':'Gợi ý theo nhu cầu'} →</Link></div>
    <nav className="tc-tabs my-4 flex flex-wrap gap-5 border-b border-[#d5e8df]" aria-label="Danh mục tìm gia sư">{links.map(([url,label])=><Link className="pb-2 pt-1 text-sm font-semibold text-muted hover:text-emerald-800" key={url} aria-current={active===url?'page':undefined} to={url}>{label}</Link>)}</nav>
  </>;
}
function Field({label,children,className=''}:{label:string,children:ReactNode,className?:string}){return <label className={'tc-field '+className}>{label}{children}</label>}
const labels={rating:'Đánh giá cao nhất',price_asc:'Học phí thấp trước',price_desc:'Học phí cao trước',experience:'Kinh nghiệm nhiều trước'};

export function Search({user}:{user:User|null}){
  const [query,setQuery]=useSearchParams(),qs=query.toString();
  const meta=useLoad(s=>api<Catalog>('/meta',{signal:s}),'search-meta');
  const results=useLoad(s=>api<TutorPage>('/tutors'+(qs?'?'+qs:''),{signal:s}),qs+(user?.id||0));
  const [draftPrice,setDraftPrice]=useState<{key:string,value:string}|null>(null);
  const maxPrice=draftPrice?.key===qs?draftPrice.value:(query.get('maxPrice')||'');
  const setMaxPrice=(value:string)=>setDraftPrice({key:qs,value});
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new URLSearchParams();new FormData(e.currentTarget).forEach((v,k)=>{if(String(v).trim())data.set(k,String(v).trim())});setQuery(data);
  }
  const v=(name:string)=>query.get(name)||'';
  const jump=(page:number)=>{const next=new URLSearchParams(query);next.set('page',String(page));setQuery(next);requestAnimationFrame(()=>document.getElementById('ket-qua')?.scrollIntoView({block:'start'}));};
  return <main id="main" className="tc-market py-6 md:py-8"><div className="site-container">
    <MarketTitle active="/tutors" title="Tìm gia sư" description="Khám phá gia sư theo môn học, cấp lớp, khu vực và mức học phí."/>
    <form key={qs} className="tc-panel grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={submit}>
      <div className="sm:col-span-2 lg:col-span-4"><h2 className="tc-heading text-lg">Bộ lọc tìm kiếm</h2><p className="text-xs text-muted">Chọn tiêu chí phù hợp với bạn</p>{meta.failure&&<Feedback error={meta.failure} retry={meta.retry}/>}</div>
      <Field label="Từ khóa" className="lg:col-span-2"><input className="tc-input" name="q" defaultValue={v('q')} list="goi-y-tu-khoa" placeholder="Tên gia sư, môn học…" maxLength={100}/><datalist id="goi-y-tu-khoa">{meta.value?.subjects.map(s=><option key={s.id} value={s.name}/>)}</datalist></Field>
      <Field label="Môn học"><select className="tc-input" name="subjectId" defaultValue={v('subjectId')} key={'s'+!!meta.value}><option value="">Tất cả môn học</option>{meta.value?.subjects.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Cấp lớp"><select className="tc-input" name="gradeId" defaultValue={v('gradeId')} key={'g'+!!meta.value}><option value="">Tất cả cấp lớp</option>{meta.value?.grades.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Khu vực"><select className="tc-input" name="city" defaultValue={v('city')} key={'c'+!!meta.value}><option value="">Tất cả khu vực</option>{meta.value?.cities?.map(c=><option key={c}>{c}</option>)}</select></Field>
      <Field label="Hình thức"><select className="tc-input" name="mode" defaultValue={v('mode')}><option value="">Tất cả hình thức</option><option value="online">Trực tuyến</option><option value="offline">Trực tiếp</option></select></Field>
      <Field label="Kinh nghiệm"><select className="tc-input" name="minExperience" defaultValue={v('minExperience')}><option value="">Mọi kinh nghiệm</option><option value="1">Từ 1 năm</option><option value="3">Từ 3 năm</option><option value="5">Từ 5 năm</option></select></Field>
      <Field label="Điểm đánh giá"><select className="tc-input" name="minRating" defaultValue={v('minRating')}><option value="">Mọi điểm</option><option value="3">Từ 3 sao</option><option value="4">Từ 4 sao</option><option value="4.5">Từ 4,5 sao</option></select></Field>
      <Field label="Học phí từ (đ/giờ)"><input name="minPrice" type="number" min={0} max={10000000} defaultValue={v('minPrice')} className="tc-input" placeholder="Không giới hạn"/></Field>
      <Field label="Học phí đến (đ/giờ)"><input name="maxPrice" type="number" min={0} max={10000000} value={maxPrice} onChange={e=>setMaxPrice(e.target.value)} className="tc-input" placeholder="Không giới hạn"/></Field>
      <Field label="Điều chỉnh trần học phí"><input className="mt-2 w-full accent-emerald-800" type="range" min={0} max={1000000} step={10000} value={Math.min(1000000,Number(maxPrice||0))} onChange={e=>setMaxPrice(e.target.value==='0'?'':e.target.value)}/><small className="block text-xs font-normal text-muted">{maxPrice?money(Number(maxPrice)):'Không giới hạn'}</small></Field>
      <Field label="Sắp xếp"><select className="tc-input" name="sort" defaultValue={v('sort')}><option value="">Mặc định</option>{Object.entries(labels).map(([k,label])=><option value={k} key={k}>{label}</option>)}</select></Field>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3 sm:col-span-2 lg:col-span-4"><Link to="/tutors" className="tc-btn tc-btn-outline" onClick={()=>setMaxPrice('')}>Xóa bộ lọc</Link><button className="tc-btn tc-btn-brand" type="submit">Áp dụng bộ lọc</button></div>
    </form>
    <div id="ket-qua" className="mt-6">
      <Feedback pending={results.pending} error={results.failure} retry={results.retry}>
        {results.value&&<><h2 className="tc-heading mb-3 text-xl">Kết quả tìm kiếm <span className="ml-1 text-sm font-medium text-muted">· {results.value.total} gia sư</span></h2>
        {results.value.items.length?<div className="grid gap-4 sm:grid-cols-2">{results.value.items.map(t=><TutorCard tutor={t} user={user} key={t.id}/>)}</div>:<div className="tc-state">Không tìm thấy gia sư. Hãy thử bỏ bớt tiêu chí hoặc <Link className="font-bold text-brand underline" to="/recommend">nhận gợi ý</Link>.</div>}
        {results.value.pages>1&&<nav aria-label="Phân trang" className="mt-5 flex flex-wrap items-center justify-center gap-3"><button className="tc-btn tc-btn-outline" type="button" disabled={results.value.page<=1} onClick={()=>jump(results.value!.page-1)}>← Trước</button><span className="text-sm font-bold" aria-live="polite">Trang {results.value.page} / {results.value.pages}</span><button className="tc-btn tc-btn-outline" type="button" disabled={results.value.page>=results.value.pages} onClick={()=>jump(results.value!.page+1)}>Sau →</button></nav>}</>}
      </Feedback></div></div></main>;
}
type Criteria={subjectIds:number[],gradeId?:number,city?:string,mode?:string,budget?:number,availability:Availability[],goal?:string};
const blank:Criteria={subjectIds:[],availability:[]};
const strategyLabel=(s:string)=>s.includes('python')?'Xếp hạng bằng dịch vụ gợi ý':s.includes('popular')?'Gợi ý phổ biến':'Xếp hạng theo tiêu chí';
export function Recommend({user}:{user:User|null}){
  const meta=useLoad(s=>api<Catalog>('/meta',{signal:s}),'recommend-meta');
  const [criteria,setCriteria]=useState<Criteria>(blank),[result,setResult]=useState<Recommendation|null>(null);
  const [failure,setFailure]=useState(''),[pending,setPending]=useState(false);
  const set=<K extends keyof Criteria>(key:K,value:Criteria[K])=>setCriteria(c=>({...c,[key]:value}));
  async function useProfile(){
    setPending(true);setFailure('');
    try{const p=await api<Partial<Criteria>>('/profile');setCriteria({subjectIds:p.subjectIds??[],availability:p.availability??[],gradeId:p.gradeId||undefined,city:p.city||undefined,mode:p.mode||undefined,budget:p.budget||undefined,goal:p.goal||undefined});}catch(e){setFailure(errorText(e));}finally{setPending(false)}
  }
  async function recommend(e:FormEvent){e.preventDefault();setPending(true);setFailure('');try{setResult(await api<Recommendation>('/recommend',json('POST',criteria)));}catch(e){setFailure(errorText(e));}finally{setPending(false)}}
  return <main id="main" className="tc-market py-6 md:py-8"><div className="site-container"><MarketTitle active="/recommend" title="Gia sư phù hợp với bạn" description="Nhập nhu cầu học và xem vì sao mỗi gia sư được đề xuất."/>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
      <form className="tc-panel space-y-4" onSubmit={recommend}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="tc-eyebrow text-emerald-800">Bước 01</p><h2 className="tc-heading text-xl">Tiêu chí của bạn</h2></div>{user?.role==='student'&&<button type="button" className="tc-btn tc-btn-outline text-xs" onClick={()=>void useProfile()} disabled={pending}>Dùng hồ sơ đã lưu</button>}</div>
      <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}>
        <fieldset><legend className="tc-field mb-2">Môn cần học</legend><div className="flex flex-wrap gap-2">{meta.value?.subjects.map(s=><label className="inline-flex items-center gap-1.5 rounded-full border border-[#d5e8df] px-2.5 py-1.5 text-xs" key={s.id}><input type="checkbox" className="accent-emerald-800" checked={criteria.subjectIds.includes(s.id)} onChange={e=>set('subjectIds',e.target.checked?[...criteria.subjectIds,s.id]:criteria.subjectIds.filter(id=>id!==s.id))}/>{s.name}</label>)}</div></fieldset>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Cấp lớp"><select className="tc-input" value={criteria.gradeId??''} onChange={e=>set('gradeId',Number(e.target.value)||undefined)}><option value="">Tất cả cấp lớp</option>{meta.value?.grades.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></Field><Field label="Khu vực"><select className="tc-input" value={criteria.city??''} onChange={e=>set('city',e.target.value||undefined)}><option value="">Không bắt buộc</option>{meta.value?.cities?.map(c=><option key={c}>{c}</option>)}</select></Field>
        <Field label="Hình thức"><select className="tc-input" value={criteria.mode??''} onChange={e=>set('mode',e.target.value||undefined)}><option value="">Linh hoạt</option><option value="online">Trực tuyến</option><option value="offline">Trực tiếp</option></select></Field><Field label="Trần học phí (đ/giờ)"><input type="number" className="tc-input" value={criteria.budget??''} min={0} max={10000000} onChange={e=>set('budget',Number(e.target.value)||undefined)} placeholder="Ví dụ: 200000"/></Field></div>
      </Feedback>
      <Field label="Mục tiêu học tập"><input className="tc-input" maxLength={240} value={criteria.goal??''} onChange={e=>set('goal',e.target.value||undefined)} placeholder="Ví dụ: ôn thi vào lớp 10"/></Field>
      <details className="rounded-xl border border-line p-3"><summary className="font-bold">Lịch rảnh {criteria.availability.length>0&&'('+criteria.availability.length+' buổi)'}</summary><div className="mt-2"><SlotsGrid value={criteria.availability} onChange={a=>set('availability',a)}/></div></details>
      <div className="flex flex-wrap gap-2"><button type="submit" className="tc-btn tc-btn-brand" disabled={pending}>Gợi ý gia sư cho tôi →</button><button className="tc-btn tc-btn-outline" type="button" onClick={()=>{setCriteria(blank);setResult(null);setFailure('')}} disabled={pending}>Xóa tiêu chí</button></div>
      </form>
      <section className="min-w-0" aria-label="Gia sư được đề xuất">
        <Feedback pending={pending} error={failure}>{result?<><div className="mb-3"><p className="tc-eyebrow text-emerald-800">Bước 02</p><h2 className="tc-heading text-xl">Kết quả đề xuất</h2><p className="text-xs text-muted">{strategyLabel(result.strategy)} · {result.items.length} kết quả</p></div>
          {result.items.length?<div className="grid gap-3 xl:grid-cols-2">{result.items.map(t=><TutorCard key={t.id} tutor={t} user={user}/>)}</div>:<p className="tc-state">Chưa tìm thấy gia sư đủ phù hợp. Thử bỏ bớt tiêu chí.</p>}</>:<div className="tc-panel"><p className="tc-eyebrow text-emerald-800">Cách ghép gia sư</p><h2 className="tc-heading text-xl">Hệ thống chấm điểm như thế nào?</h2><ul className="mt-4 list-disc space-y-2 pl-5 text-muted"><li>Ưu tiên môn muốn học và cấp lớp bạn cần.</li><li>So sánh lịch rảnh, ngân sách, địa điểm và hình thức học.</li><li>Nêu lý do để bạn cân nhắc, không tự đặt lịch thay bạn.</li><li>Bỏ trống tiêu chí để xem danh sách gia sư phổ biến.</li></ul></div>}</Feedback>
      </section>
    </div></div></main>;
}

type ChatResult={answer:string;criteria:object;items:Tutor[];strategy:string};
const examples=['Tìm gia sư Toán lớp 9 học trực tuyến dưới 200 nghìn','Tìm gia sư Tiếng Anh ở Trà Vinh','Ôn thi vào lớp 10'];
export function Assistant({user}:{user:User|null}){
  const [text,setText]=useState(''),[pending,setPending]=useState(false),[failure,setFailure]=useState('');
  const [history,setHistory]=useState<{prompt:string,result:ChatResult}[]>([]);
  async function send(e:FormEvent){e.preventDefault();const message=text.trim();if(!message)return;setFailure('');setPending(true);try{const result=await api<ChatResult>('/assistant',json('POST',{message,criteria:history.at(-1)?.result.criteria}));setHistory(h=>[...h,{prompt:message,result}]);setText('');}catch(e){setFailure(errorText(e));}finally{setPending(false)}}
  return <main id="main" className="tc-market py-6 md:py-8"><div className="site-container"><MarketTitle active="/assistant" title="Trợ lý tìm gia sư" description="Mô tả nhu cầu bằng tiếng Việt để tìm gia sư phù hợp, không cần chọn từng bộ lọc."/>
  <section className="tc-panel mx-auto max-w-4xl space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="tc-heading text-lg">Hỏi theo nhu cầu của bạn</h2><p className="text-xs text-muted">Trợ lý nhớ tiêu chí trong cuộc trò chuyện này. Bạn có thể bổ sung môn, lớp hoặc học phí ở câu tiếp theo.</p></div>{history.length>0&&<button className="tc-btn tc-btn-outline text-xs" type="button" disabled={pending} onClick={()=>{setHistory([]);setFailure('');}}>Xóa cuộc trò chuyện</button>}</div>
  {!history.length&&<div className="flex flex-wrap gap-2">{examples.map(e=><button className="tc-btn tc-btn-outline text-left text-xs" key={e} type="button" onClick={()=>setText(e)}>{e}</button>)}</div>}
  <div role="log" aria-live="polite" aria-label="Cuộc trò chuyện với trợ lý" className="space-y-5">{history.map(({prompt,result},i)=><article className="space-y-2" key={i}><p className="ml-auto w-fit max-w-[85%] rounded-xl bg-emerald-800 px-4 py-2 text-white">{prompt}</p><p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm whitespace-pre-wrap"><strong>Trợ lý: </strong>{result.answer}</p>{!!result.items.length&&<div className="grid gap-3 sm:grid-cols-2">{result.items.map(t=><TutorCard tutor={t} user={user} key={t.id}/>)}</div>}</article>)}</div>
  <Feedback pending={pending} error={failure}/><form onSubmit={send} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"><Field label="Bạn muốn học gì?"><textarea rows={2} maxLength={500} required className="tc-input" placeholder="Ví dụ: Em cần gia sư Toán lớp 9, học online, dưới 200.000 đ/giờ." value={text} onChange={e=>setText(e.target.value)}/></Field><button type="submit" className="tc-btn tc-btn-brand" disabled={pending||!text.trim()}>Gửi →</button></form></section></div></main>;
}
