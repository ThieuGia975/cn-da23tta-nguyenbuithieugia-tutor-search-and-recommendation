import {type FormEvent,useState} from 'react';
import {Link,useLocation,useNavigate,useSearchParams} from 'react-router-dom';
import {api,errorText,json,type User} from './api';
import {Feedback} from './components';

const safeReturn=(x:unknown)=>typeof x==='string'&&/^\/tutors\/\d+(\?.*)?$/.test(x)?x:null;
export default function Auth({register,onAuth}:{register:boolean;onAuth:(u:User)=>void}){
  const navigate=useNavigate(),location=useLocation(),[params]=useSearchParams();
  const [pending,setPending]=useState(false),[failure,setFailure]=useState('');
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const f=new FormData(e.currentTarget);setPending(true);setFailure('');
    const data=Object.fromEntries(f);
    try{const user=await api<User>(register?'/register':'/login',json('POST',data));onAuth(user);navigate((user.role==='student'&&safeReturn(location.state?.returnTo))||'/'+user.role,{replace:true});}
    catch(e){setFailure(errorText(e));}finally{setPending(false);}
  }
  const title=register?'Tạo tài khoản TutorConnect':'Chào mừng bạn trở lại';
  return <main className="site-container py-8 sm:py-14" id="main"><div className="mx-auto grid max-w-4xl overflow-hidden rounded-[20px] border border-line bg-white shadow-sm md:grid-cols-2">
    <div className="bg-linear-to-br from-[#063d78] to-[#126ec1] p-6 text-white sm:p-9"><p className="tc-eyebrow text-blue-100">TUTORCONNECT</p><h1 className="mt-2 text-3xl font-black tracking-tight">{title}</h1><p className="mt-3 text-blue-50">Tìm gia sư phù hợp, trao đổi và theo dõi lịch học trong một nơi.</p><ul className="mt-6 hidden space-y-2 text-sm text-blue-50 md:block"><li>✓ Hồ sơ và lịch rảnh rõ ràng</li><li>✓ Gợi ý có giải thích</li><li>✓ Quản lý yêu cầu học dễ dàng</li></ul></div>
    <form className="space-y-3 p-6 sm:p-8" onSubmit={submit}><h2 className="tc-heading text-xl">{register?'Đăng ký':'Đăng nhập'}</h2>
    <fieldset disabled={pending} className="space-y-3">
      {register&&<label className="tc-field">Họ và tên<input name="name" autoComplete="name" className="tc-input" maxLength={100} required/></label>}
      <label className="tc-field">Email<input type="email" name="email" autoComplete="email" maxLength={150} className="tc-input" required/></label>
      <label className="tc-field">Mật khẩu<input type="password" name="password" autoComplete={register?'new-password':'current-password'} minLength={register?8:undefined} maxLength={72} className="tc-input" required/>{register&&<span className="text-xs font-normal text-muted">Tối thiểu 8 ký tự.</span>}</label>
      {register&&<label className="tc-field">Vai trò<select name="role" defaultValue={params.get('role')==='tutor'?'tutor':'student'} className="tc-input"><option value="student">Học sinh / Phụ huynh</option><option value="tutor">Gia sư</option></select></label>}
    </fieldset>
    {failure&&<Feedback error={failure}/>}
    <button type="submit" className="tc-btn tc-btn-brand w-full" disabled={pending}>{pending?'Đang xử lý…':register?'Tạo tài khoản':'Đăng nhập'}</button>
    <p className="text-center text-xs text-muted">{register?'Đã có tài khoản?':'Chưa có tài khoản?'} <Link state={location.state} className="font-extrabold text-brand underline" to={register?'/login':'/register'}>{register?'Đăng nhập':'Đăng ký ngay'}</Link></p>
    </form></div></main>;
}
