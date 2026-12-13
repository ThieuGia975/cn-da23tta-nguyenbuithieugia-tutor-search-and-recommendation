import {useState, type FormEvent, type ReactNode} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {api,type Tutor} from './api';
import {Avatar,Feedback,useLoad,modeLabel,money,DAYS,SLOTS} from './components';

type CompareResult={items:Tutor[];missingIds:number[]};
type ResultPage={items:Tutor[]};
const selectedIds=(value:string|null)=>[...new Set((value||'').split(',').filter(x=>/^\d{1,10}$/.test(x)).map(Number).filter(n=>n>=1&&n<=2147483647))].slice(0,3);
const cell='border-b border-line p-3 align-top text-sm';
const text=(value:unknown)=>value===undefined||value===null||value===''?'Chưa cập nhật':String(value);
const slotKey=(v:{day:number;slot:string})=>v.day+'-'+v.slot;
function scheduleLabel(v:{day:number;slot:string}){return (DAYS.find(([id])=>id===v.day)?.[1]||'')+' · '+(SLOTS.find(([id])=>id===v.slot)?.[1]||v.slot);}
export function compareUrl(id:number){return '/compare?ids='+id;}
export default function Compare(){
 const [params,setParams]=useSearchParams();
 const selected=selectedIds(params.get('ids'));
 const [query,setQuery]=useState(''),[draft,setDraft]=useState(''),[different,setDifferent]=useState(false);
 const comparison=useLoad(signal=>selected.length?api<CompareResult>('/compare?ids='+selected.join(','),{signal}):Promise.resolve<CompareResult>({items:[],missingIds:[]}),selected.join(','));
 const list=useLoad(signal=>api<ResultPage>('/tutors?q='+encodeURIComponent(query),{signal}),query);
 const shown=comparison.value?.items||[];
 function select(ids:number[]){const q=new URLSearchParams();if(ids.length)q.set('ids',ids.join(','));setParams(q);}
 const add=(id:number)=>{if(!selected.includes(id)&&selected.length<3)select([...selected,id]);};
 const priceMin=Math.min(...shown.map(t=>t.price).filter(n=>n>0));
 const common=shown.length>=2?(shown[0].availability||[]).filter(a=>shown.every(t=>t.availability?.some(b=>slotKey(a)===slotKey(b)))):[];
 const fields:{label:string;key:(t:Tutor)=>string;value:(t:Tutor)=>ReactNode}[]=[
  {label:'Học phí / giờ',key:t=>String(t.price),value:t=>t.price>0?<>{money(t.price)}{shown.length>=2&&t.price===priceMin&&shown.some(x=>x.price>priceMin)&&<span className="ml-2 text-xs font-bold text-emerald-800">Thấp nhất trong danh sách</span>}</>:'Chưa cập nhật'},
  {label:'Môn dạy',key:t=>[...t.subjects].sort().join('|'),value:t=>t.subjects.join(', ')||'Chưa cập nhật'},
  {label:'Cấp lớp',key:t=>[...t.grades].sort().join('|'),value:t=>t.grades.join(', ')||'Chưa cập nhật'},
  {label:'Hình thức / khu vực',key:t=>[t.mode,t.city,t.district].join('|'),value:t=>[modeLabel(t.mode),t.city,t.district].filter(Boolean).join(' · ')},
  {label:'Kinh nghiệm',key:t=>String(t.experience),value:t=>t.experience===undefined?'Chưa cập nhật':t.experience+' năm'},
  {label:'Đánh giá',key:t=>[t.rating,t.reviews].join('|'),value:t=>t.reviews?Number(t.rating).toFixed(1)+'/5 ('+t.reviews+' đánh giá)':'Chưa có đánh giá'},
  {label:'Học vấn',key:t=>text(t.education),value:t=>text(t.education)},
  {label:'Lịch rảnh theo tuần',key:t=>(t.availability||[]).map(slotKey).sort().join('|'),value:t=>t.availability?.length?<ul className="space-y-0.5">{t.availability.map(s=><li key={slotKey(s)}>{scheduleLabel(s)}</li>)}</ul>:'Chưa khai báo'}
 ];
 const rows=different&&shown.length>=2?fields.filter(f=>new Set(shown.map(f.key)).size>1):fields;
 return <main id="main" className="site-container space-y-5 py-7">
   <header className="tc-panel bg-emerald-50!"><p className="section-eyebrow">CHỌN GIA SƯ CÓ CĂN CỨ</p><h1 className="tc-heading text-3xl">So sánh gia sư</h1><p className="mt-2 text-sm text-muted">Đặt 2–3 hồ sơ cạnh nhau để đối chiếu học phí, môn, lịch và đánh giá. Liên kết giữ các lựa chọn để bạn có thể gửi cho phụ huynh.</p></header>
   <section className="tc-panel"><form className="flex flex-wrap items-end gap-2" onSubmit={(e:FormEvent)=>{e.preventDefault();setQuery(draft.trim());}}>
    <label className="block min-w-0 flex-1 text-sm font-bold">Tìm hồ sơ để thêm<input value={draft} maxLength={100} onChange={e=>setDraft(e.target.value)} className="tc-input" placeholder="Tên gia sư hoặc môn học"/></label><button className="tc-btn tc-btn-brand" type="submit">Tìm</button>
   </form>
   <Feedback pending={list.pending} error={list.failure} retry={list.retry}>
   <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{list.value?.items.map(t=><li className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm" key={t.id}><Link className="min-w-0 break-words font-semibold text-brand hover:underline" to={'/tutors/'+t.id}>{t.name}</Link><button type="button" aria-label={(selected.includes(t.id)?'Bỏ ':'Thêm ')+t.name} className="tc-btn tc-btn-outline text-xs" disabled={!selected.includes(t.id)&&selected.length>=3} onClick={()=>selected.includes(t.id)?select(selected.filter(id=>id!==t.id)):add(t.id)}>{selected.includes(t.id)?'Bỏ chọn':'Thêm'}</button></li>)}</ul>
   {list.value&&!list.value.items.length&&<p className="mt-3 text-sm text-muted">Không tìm thấy hồ sơ phù hợp.</p>}
   </Feedback>
   </section>
   <section className="tc-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="tc-heading text-xl">Danh sách so sánh <span aria-live="polite">({selected.length}/3)</span></h2><div className="flex flex-wrap items-center gap-3"><label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={different} disabled={shown.length<2} onChange={e=>setDifferent(e.target.checked)}/>Chỉ hiện điểm khác nhau</label>{selected.length>0&&<button className="tc-btn tc-btn-outline text-xs" type="button" onClick={()=>select([])}>Xóa danh sách</button>}</div></div>
    <Feedback pending={comparison.pending} error={comparison.failure} retry={comparison.retry}>
     {!!comparison.value?.missingIds.length&&<p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Một số hồ sơ không còn công khai. <button type="button" className="underline" onClick={()=>select(selected.filter(id=>!comparison.value?.missingIds.includes(id)))}>Bỏ hồ sơ không khả dụng</button>.</p>}
     {!shown.length?<p className="text-sm text-muted">Chọn gia sư phía trên để bắt đầu.</p>:<>
      {shown.length===1&&<p className="text-sm text-muted">Thêm ít nhất một gia sư nữa để đối chiếu.</p>}
      <p className="text-xs text-muted sm:hidden">Vuốt ngang trên bảng nếu không thấy hết các hồ sơ.</p>
      <div className="relative max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Bảng đối chiếu hồ sơ gia sư">
       <table className="w-full min-w-[510px] text-left"><caption className="sr-only">Đối chiếu thông tin công khai của gia sư</caption>
        <thead><tr><th scope="col" className={cell}>Tiêu chí</th>{shown.map(t=><th scope="col" className={cell+' min-w-32'} key={t.id}><Avatar name={t.name} src={t.avatar}/><Link to={'/tutors/'+t.id} className="mt-1 block text-brand hover:underline">{t.name}</Link><button className="text-xs font-normal underline" type="button" aria-label={'Bỏ khỏi bảng: '+t.name} onClick={()=>select(selected.filter(id=>id!==t.id))}>Bỏ khỏi bảng</button></th>)}</tr></thead>
        <tbody>{rows.map(f=><tr key={f.label}><th scope="row" className={cell+' min-w-26 bg-slate-50'}>{f.label}</th>{shown.map(t=><td className={cell} key={t.id}>{f.value(t)}</td>)}</tr>)}</tbody>
       </table>
      </div>
      {different&&!rows.length&&<p className="text-sm text-muted">Các tiêu chí hiển thị giống nhau.</p>}
      {shown.length>=2&&<div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm"><strong>Buổi rảnh chung: </strong>{common.length?common.map(scheduleLabel).join('; '):'Không có buổi rảnh chung được khai báo.'}<p className="mt-1 text-xs text-muted">Đây là lịch tuần đã khai báo. Mở hồ sơ để kiểm tra ngày và giờ còn trống thực tế.</p></div>}
     </>}
    </Feedback>
   </section>
 </main>;
}
