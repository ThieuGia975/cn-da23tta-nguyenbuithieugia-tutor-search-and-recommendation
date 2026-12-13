import {type FormEvent} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {api,type Catalog,type TutorPage,type User,type Taxon} from './api';
import {Feedback,TutorCard,useLoad} from './components';

type HomeStats={students:number;reviews:number;reviewItems:{id:number;name:string;tutorId:number;tutorName:string;rating:number;comment:string}[]};

const subjectIcons:Record<string,string>={'toán':'📐','văn':'📕','anh':'🌐','lý':'⚡','hóa':'🧪','sinh':'🌿','tin':'💻','sử':'🏛','địa':'🗺'};
const iconOf=(name:string)=>Object.entries(subjectIcons).find(([s])=>name.toLowerCase().includes(s))?.[1]||'📚';
function gradeGroup(g:Taxon){if(g.group)return g.group;const n=+(g.name.match(/\d+/)?.[0]||0);return n&&n<=5?'Tiểu học':n<=9&&n>5?'Trung học cơ sở':n<=12&&n>9?'Trung học phổ thông':'Khác';}
function Heading({eyebrow,title,description,link}:{eyebrow:string,title:string,description:string,link?:string}){
  return <div className="section-heading-row"><div><p className="section-eyebrow">{eyebrow}</p><h2 className="section-title text-2xl md:text-3xl">{title}<small>{description}</small></h2></div>{link&&<Link to="/tutors" className="tc-btn tc-btn-outline text-xs">{link} →</Link>}</div>;
}
const steps=[['Tìm kiếm & gợi ý','Lọc theo môn, lớp, học phí, khu vực hoặc nhận gợi ý tự động.'],['Gửi yêu cầu học','Xem hồ sơ, lịch rảnh và đánh giá, rồi gửi yêu cầu cho gia sư.'],['Học & đánh giá','Gia sư xác nhận, hai bên trao đổi, sau đó bạn để lại đánh giá.']];
const features=[['🎯','Gợi ý đúng nhu cầu','Chấm điểm phù hợp theo môn, cấp lớp, khu vực, ngân sách và lịch rảnh.'],['🧑‍🏫','Hồ sơ minh bạch','Xem kinh nghiệm, môn dạy, học phí và đánh giá của gia sư.'],['📅','Chủ động lịch học','Chọn ngày và giờ còn trống rồi gửi yêu cầu trực tiếp.'],['⭐','Đánh giá sau học','Chia sẻ trải nghiệm để cộng đồng có thêm thông tin lựa chọn gia sư.']];
const faq=[
  ['Làm thế nào để tìm gia sư phù hợp?','Bạn có thể tìm theo từ khóa, môn học và khu vực tại trang Tìm gia sư. Để cá nhân hóa, hãy cập nhật hồ sơ nhu cầu học hoặc dùng trang Gợi ý gia sư.'],
  ['Tôi có thể xem thông tin và đánh giá gia sư ở đâu?','Mở hồ sơ chi tiết để xem giới thiệu, môn dạy, học phí, lịch rảnh và đánh giá.'],
  ['Làm sao để đăng ký trở thành gia sư?','Đăng ký tài khoản với vai trò gia sư, bổ sung hồ sơ, môn dạy, cấp lớp, học phí và lịch rảnh để gửi xét duyệt.'],
  ['Khi nào đơn đặt lịch được xác nhận?','Yêu cầu ở trạng thái chờ cho tới khi gia sư nhận dạy. Bạn có thể xem trạng thái và trao đổi về buổi học trong khu vực học sinh.']
];
export default function Home({user}:{user:User|null}){
  const navigate=useNavigate();
  const meta=useLoad(s=>api<Catalog>('/meta',{signal:s}),'home-meta');
  const stats=useLoad(s=>api<HomeStats>('/home-stats',{signal:s}),'home-stats');
  const featured=useLoad(s=>api<TutorPage>('/tutors?sort=rating',{signal:s}),'home-featured-'+(user?.id||0));
  const groups=(meta.value?.grades||[]).reduce<Record<string,Taxon[]>>((a,g)=>{const k=gradeGroup(g);(a[k]??=[]).push(g);return a},{});
  function search(e:FormEvent<HTMLFormElement>){e.preventDefault();const q=new URLSearchParams();new FormData(e.currentTarget).forEach((v,k)=>{if(String(v).trim())q.set(k,String(v).trim());});navigate({pathname:'/tutors',search:q.toString()});}
  return <main id="main">
    <section className="hero"><div className="site-container"><div className="grid items-center gap-7 lg:grid-cols-[1.3fr_1fr]">
      <div><div className="hero-kicker"><span/> NỀN TẢNG KẾT NỐI GIA SƯ THÔNG MINH</div><h1>Tìm đúng gia sư.<br/>Vững bước tương lai.</h1><p className="lead mt-3">Kết nối với gia sư phù hợp dựa trên môn học, cấp lớp, khu vực, ngân sách và lịch học. Hành trình học tập hiệu quả bắt đầu từ lựa chọn đúng.</p>
        <div className="hero-actions"><Link to="/tutors" className="tc-btn tc-btn-accent">Khám phá gia sư →</Link><Link to="/recommend" className="tc-btn tc-btn-outline">✨ Nhận gợi ý thông minh</Link></div>
        <div className="hero-stats">
          <div><strong>{featured.value?.total??'—'}</strong>Gia sư đã duyệt</div><div><strong>{meta.value?.subjects.length??'—'}</strong>Môn học</div><div><strong>{stats.value?.students??'—'}</strong>Học viên</div><div><strong>{stats.value?.reviews??'—'}</strong>Đánh giá</div>
        </div>
      </div>
      <div className="hidden lg:block"><div className="hero-visual" aria-label="Minh họa tìm gia sư"><div className="hero-orbit"/><div className="hero-board"><div className="hero-board-top"><span>GỢI Ý DÀNH CHO BẠN</span><span>● Cá nhân hóa</span></div><div className="hero-board-label">KẾT QUẢ ĐỀ XUẤT</div><div className="hero-board-title">Tìm gia sư theo nhu cầu</div>
        {[['👩🏻‍🏫','Môn học phù hợp','Ví dụ: Toán học · Cấp trung học'],['👨🏻‍🏫','Lịch học linh hoạt','Trực tuyến và trực tiếp'],['👩🏻‍🎓','Học theo mục tiêu','Xếp hạng kèm lý do đề xuất']].map(([i,t,d])=><div className="hero-person" key={t}><div className="hero-avatar">{i}</div><div><strong>{t}</strong><small>{d}</small></div><span className="hero-score">✓</span></div>)}
        </div><div className="hero-float one">✦ Đề xuất thông minh<b>THEO NHU CẦU</b></div><div className="hero-float two">✓ Kết nối dễ dàng<b>Học tập chủ động</b></div></div></div>
    </div></div></section>
    <div className="site-container"><form className="search-box" onSubmit={search}><p className="search-heading">Tìm gia sư phù hợp với nhu cầu của bạn</p><div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1.25fr_1.25fr_auto]"><input className="tc-input mt-0!" name="q" aria-label="Tên gia sư hoặc môn học" placeholder="Bạn muốn học môn gì? Hoặc tên gia sư..."/><select aria-label="Môn học" className="tc-input mt-0!" name="subjectId"><option value="">Chọn môn học</option>{meta.value?.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select aria-label="Khu vực" className="tc-input mt-0!" name="city"><option value="">Chọn khu vực</option>{meta.value?.cities?.map(s=><option key={s}>{s}</option>)}</select><button type="submit" className="tc-btn tc-btn-brand min-h-11">Tìm gia sư →</button></div></form></div>
    <section className="section-wrap" id="subjects"><div className="site-container"><Heading eyebrow="Khám phá chương trình" title="Chọn môn học của bạn" description="Đa dạng môn học, đáp ứng nhu cầu học tập ở nhiều cấp độ." link="Tất cả gia sư"/>
      <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}><div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{meta.value?.subjects.map(s=><Link className="subject-tile" to={'/tutors?subjectId='+s.id} key={s.id}><span className="icon" aria-hidden="true">{s.icon||iconOf(s.name)}</span><strong>{s.name}</strong><span className="text-xs text-muted">{s.tutorCount!==undefined?s.tutorCount+' gia sư':'Xem gia sư'}</span></Link>)}</div></Feedback>
    </div></section>
    <section className="section-wrap pt-0!"><div className="site-container"><Heading eyebrow="Lựa chọn theo độ tuổi" title="Tìm theo cấp học" description="Chọn đúng cấp lớp để tìm gia sư có kinh nghiệm phù hợp."/>
      <Feedback pending={meta.pending} error={meta.failure} retry={meta.retry}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(groups).map(([group,items])=><div className="grade-group" key={group}><h3 className="mb-2 font-bold text-brand">{group}</h3>{items.map(g=><Link className="grade-chip" key={g.id} to={'/tutors?gradeId='+g.id}>{g.name}</Link>)}</div>)}</div></Feedback>
    </div></section>
    <section className="section-wrap pt-0!"><div className="site-container"><Heading eyebrow="Đội ngũ gia sư" title="Gia sư nổi bật" description="Được học viên đánh giá cao nhất." link="Xem tất cả"/>
      <Feedback pending={featured.pending} error={featured.failure} retry={featured.retry}>{featured.value?.items.length?<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{featured.value?.items.slice(0,8).map(t=><TutorCard tutor={t} user={user} key={t.id}/>)}</div>:<p className="tc-state">Hiện chưa có gia sư nào được duyệt.</p>}</Feedback>
    </div></section>
    <section className="section-wrap pt-0!"><div className="site-container"><div className="cta-band flex flex-wrap items-center justify-between gap-4 p-6 md:p-9"><div><h2 className="tc-heading text-2xl">✨ Không biết chọn ai? Để hệ thống gợi ý cho bạn</h2><p className="mt-1.5 text-muted">Nhập môn, lớp, khu vực, ngân sách và lịch rảnh để nhận kết quả có giải thích.</p></div><Link to="/recommend" className="tc-btn tc-btn-accent">Nhận gợi ý ngay</Link></div></div></section>
    <section className="section-wrap pt-0!" id="how-it-works"><div className="site-container"><div className="mb-6 text-center"><div className="section-eyebrow">Đơn giản và thuận tiện</div><h2 className="section-title text-3xl">Bắt đầu chỉ với 3 bước</h2><p className="text-muted">Từ tìm kiếm đến kết nối gia sư, mọi thứ đều rõ ràng.</p></div><div className="grid gap-5 text-center md:grid-cols-3">{steps.map(([t,d],i)=><div key={t}><div className="step-no">{i+1}</div><h3 className="tc-heading text-lg">{t}</h3><p className="mx-auto mt-1 max-w-70 text-sm text-muted">{d}</p></div>)}</div></div></section>
    <section className="section-wrap pt-0!"><div className="site-container"><Heading eyebrow="Lợi ích nổi bật" title="Học tập hiệu quả hơn mỗi ngày" description="Công cụ hỗ trợ để học viên và gia sư kết nối thuận tiện."/><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{features.map(([i,t,d])=><article className="feature-card" key={t}><div className="feature-icon" aria-hidden="true">{i}</div><h3>{t}</h3><p className="mt-1">{d}</p></article>)}</div></div></section>
    {!!stats.value?.reviewItems.length&&<section className="section-wrap pt-0!"><div className="site-container"><Heading eyebrow="Chia sẻ từ học viên" title="Học viên nói gì?" description="Những trải nghiệm được ghi nhận trên TutorConnect."/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{stats.value.reviewItems.map(r=><article className="review-card" key={r.id}><span className="font-extrabold text-amber-800" aria-label={Number(r.rating).toFixed(1)+' trên 5 sao'}>★ {Number(r.rating).toFixed(1)}</span><blockquote className="my-2 break-words">“{r.comment}”</blockquote><p className="text-xs text-muted">— <strong>{r.name}</strong> về gia sư <Link className="font-semibold text-brand underline" to={'/tutors/'+r.tutorId}>{r.tutorName}</Link></p></article>)}</div></div></section>}
    <section className="section-wrap pt-0!" id="faq"><div className="site-container"><div className="mb-6 text-center"><p className="section-eyebrow">Bạn cần hỗ trợ?</p><h2 className="section-title text-3xl">Câu hỏi thường gặp</h2></div><div className="mx-auto max-w-3xl">{faq.map(([q,a])=><details className="faq-item" key={q}><summary className="px-4 py-3 font-bold">{q}</summary><p className="px-4 pb-3 text-muted">{a}</p></details>)}</div></div></section>
  </main>;
}
