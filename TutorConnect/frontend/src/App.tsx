import {useEffect,useState} from 'react';
import {Link,Navigate,Route,Routes,useLocation,useNavigate,useSearchParams} from 'react-router-dom';
import {api,json,type User,type Role,errorText} from './api';
import {Header,Footer,Feedback} from './components';
import Home from './Home';
import Compare from './Compare';
import {Search,Recommend,Assistant} from './Explore';
import Detail from './Detail';
import Auth from './Auth';
import Portal from './Portal';

function LegacyTutor(){const [q]=useSearchParams();return <Navigate replace to={/^\d+$/.test(q.get('id')||'')?'/tutors/'+q.get('id'):'/tutors'}/>}
function LegacySearch(){const [q]=useSearchParams();const result=new URLSearchParams();for(const [old,key] of [['keyword','q'],['subject','subjectId'],['grade','gradeId'],['city','city'],['mode','mode'],['sort','sort']]){const v=q.get(old);if(v)result.set(key,v)}return <Navigate replace to={{pathname:'/tutors',search:result.toString()}}/>}
export default function App(){
  const [user,setUser]=useState<User|null>(null),[pending,setPending]=useState(true),[failure,setFailure]=useState(''),[attempt,setAttempt]=useState(0);
  const location=useLocation(),navigate=useNavigate();
  useEffect(()=>{const c=new AbortController();setPending(true);setFailure('');api<User|null>('/me',{signal:c.signal}).then(u=>{if(!c.signal.aborted)setUser(u)}).catch(e=>{if(!c.signal.aborted)setFailure(errorText(e))}).finally(()=>{if(!c.signal.aborted)setPending(false)});return()=>c.abort()},[attempt]);
  useEffect(()=>{if(location.hash){let id=location.hash.slice(1);try{id=decodeURIComponent(id)}catch{/* malformed hash */}requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView());}else window.scrollTo({top:0,behavior:'instant'});},[location.pathname,location.hash]);
  async function logout(){await api('/logout',json('POST',{}));setUser(null);navigate('/');}
  const routeRole=(location.pathname.split('/')[1]||'') as Role;
  const isWorkspace=(['student','tutor','admin'] as Role[]).includes(routeRole);
  if(isWorkspace){
    if(pending||failure)return <div className="site-container py-10"><Feedback pending={pending} error={failure} retry={()=>setAttempt(n=>n+1)}/><Link className="mt-3 inline-flex text-brand underline" to="/">Về trang chủ</Link></div>;
    if(!user)return <Navigate replace to="/login"/>;
    if(user.role!==routeRole)return <Navigate replace to={'/'+user.role}/>;
    return <Portal user={user} logout={()=>{void logout().catch(e=>setFailure(errorText(e)));}}/>;
  }
  return <div className="flex min-h-screen flex-col"><a className="sr-only focus:not-sr-only focus:mx-auto focus:px-3 focus:py-2" href="#main">Bỏ qua điều hướng</a><Header user={user} logout={logout} home={location.pathname==='/'}/>
  <Routes>
  <Route path="/" element={<Home user={user}/>}/><Route path="/tutors" element={<Search user={user}/>}/><Route path="/tutors/:id" element={<Detail user={user}/>}/>
  <Route path="/compare" element={<Compare/>}/><Route path="/recommend" element={<Recommend user={user}/>}/><Route path="/assistant" element={<Assistant user={user}/>}/>
  <Route path="/login" element={user?<Navigate replace to={'/'+user.role}/>:<Auth key="login" register={false} onAuth={setUser}/>}/><Route path="/register" element={user?<Navigate replace to={'/'+user.role}/>:<Auth key="register" register onAuth={setUser}/>}/>
  <Route path="/tutors.php" element={<LegacySearch/>}/><Route path="/tutor-detail.php" element={<LegacyTutor/>}/><Route path="/recommend.php" element={<Navigate replace to="/recommend"/>}/><Route path="/login.php" element={<Navigate replace to="/login"/>}/><Route path="/register.php" element={<Navigate replace to="/register"/>}/><Route path="/index.php" element={<Navigate replace to="/"/>}/>
  <Route path="*" element={<main id="main" className="site-container py-16"><div className="tc-state"><h1 className="tc-heading text-2xl">Không tìm thấy trang</h1><Link to="/" className="tc-btn tc-btn-brand mt-3">Về trang chủ</Link></div></main>}/></Routes>
  <Footer/></div>;
}
