export type Role = 'student' | 'tutor' | 'admin';
export interface User { id:number; name:string; email:string; role:Role }
export interface Taxon { id:number; name:string; icon?:string; group?:string; tutorCount?:number }
export interface Availability { day:number; slot:string }
export interface Tutor {
  id:number; name:string; avatar?:string|null; headline?:string|null; bio?:string|null; education?:string|null;
  city?:string|null; district?:string|null; mode?:string; price:number;
  rating?:number; reviews?:number; experience?:number; subjectIds:number[]; gradeIds:number[];
  subjects:string[]; grades:string[]; availability:Availability[];
  approved?:boolean; favorite?:boolean; score?:number|null; reasons?:string[]; reviewItems?:Review[]; goals?:string[];
}
export interface Review { id:number; name:string; rating:number; comment?:string; createdAt?:string }
export interface TutorPage {items:Tutor[];total:number;page:number;pages:number}
export interface Recommendation {items:Tutor[]; strategy:string}
export interface Catalog { subjects:Taxon[]; grades:Taxon[]; cities?:string[] }
export class HttpError extends Error {
  constructor(public readonly status:number, message:string){super(message);this.name='HttpError';}
}
export function json(method:string,data?:unknown):RequestInit {
  return {method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)};
}
export async function api<T=any>(path:string, options:RequestInit={}):Promise<T> {
  const headers=new Headers(options.headers);
  headers.set('Accept','application/json');
  const response=await fetch('/api'+path,{credentials:'same-origin',...options,headers});
  const type=response.headers.get('Content-Type') ?? '';
  const data=type.includes('application/json') ? await response.json() : undefined;
  if(!response.ok) throw new HttpError(response.status,data?.message ?? (typeof data?.error==='string'?data.error:undefined) ?? 'Không thể kết nối với hệ thống. Vui lòng thử lại.');
  return data as T;
}
export const errorText=(error:unknown)=>error instanceof Error?error.message:'Đã xảy ra lỗi. Vui lòng thử lại.';
