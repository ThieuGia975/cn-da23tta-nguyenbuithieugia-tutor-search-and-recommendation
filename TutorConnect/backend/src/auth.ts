import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { hash,verify,Algorithm } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';
import { one,write } from './db.js';
import { HttpError,type Role,type User } from './domain.js';
export const secret=process.env.JWT_SECRET||'';
if(secret.length<32) throw new Error('JWT_SECRET phải dài ít nhất 32 ký tự.');
export const cookie='tc_session';
export const cookieOptions={httpOnly:true,sameSite:'lax' as const,secure:process.env.COOKIE_SECURE==='true',path:'/'};
export const passwordHash=(password:string)=>hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1});
export function tokenFor(u:User){return jwt.sign({sub:String(u.id),aud:'tutorconnect'},secret,{algorithm:'HS256',expiresIn:'2h'});}
export async function verifyPassword(password:string,encoded:string){
 try { return encoded.startsWith('$2')?await bcrypt.compare(password,encoded.replace(/^\$2y\$/,'$2b$')):await verify(encoded,password); } catch { return false; }
}
export async function upgradePassword(id:number,password:string,previous:string){
 if(previous.startsWith('$2')) await write('UPDATE users SET PasswordHash=? WHERE UserID=? AND PasswordHash=?',[await passwordHash(password),id,previous]);
}
export async function readUser(req:Request):Promise<User|null>{
 const token=req.cookies?.[cookie]; if(typeof token!=='string')return null;
 let id=0;try{const p=jwt.verify(token,secret,{algorithms:['HS256'],audience:'tutorconnect'}); if(typeof p==='object') id=Number(p.sub);}catch{return null;}
 if(!Number.isSafeInteger(id)||id<1)return null;
 return await one<User>('SELECT UserID id,FullName name,Email email,Role role FROM users WHERE UserID=? AND IsActive=1',[id])||null;
}
export const gate=(...roles:Role[]):RequestHandler=>async(req,res,next)=>{
 const u=await readUser(req);if(!u)throw new HttpError(401,'Vui lòng đăng nhập.');if(roles.length&&!roles.includes(u.role))throw new HttpError(403,'Bạn không có quyền truy cập.');res.locals.user=u;next();
};
