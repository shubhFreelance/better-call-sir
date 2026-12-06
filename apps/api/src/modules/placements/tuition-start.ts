import type {Account} from '@prisma/client';
import {z} from 'zod';
import {AppService,DB,HttpRequest,fail} from '../../shared';
import {recordedFee} from '../administration/commercial-policy';

export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
export const addDays=(day:string,n:number)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export const startDate=z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(s=>new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s,'Use a real date.');
/** First class dates run from today to 90 days ahead (India time). */
export function checkStartDate(day:string){if(day<today()||day>addDays(today(),90))fail(400,'INVALID_START_DATE','Choose a first class date from today up to 90 days ahead.');}
/** The teacher's half of the tuition agreement: the first class date and a frozen copy of the terms they saw. */
export async function recordTeacherStart(db:DB,service:AppService,req:HttpRequest,actor:Account,kind:string,id:string,day:string){
 const now=new Date();
 const booking=await db.tuitionBooking.upsert({where:{resourceId:id},create:{kind,resourceId:id,month:day.slice(0,7),startDate:day,teacherAgreedAt:now,teacherConfirmed:true},update:{month:day.slice(0,7),startDate:day,teacherAgreedAt:now,teacherConfirmed:true,version:{increment:1}}});
 let terms:{monthlyPaise:number|null;placementFeePaise:number|null;policyVersion:string|null};
 if(kind==='PLACEMENT'){const p=await db.placement.update({where:{id},data:{teacherAccepted:true,version:{increment:1}}});terms={monthlyPaise:p.monthlyPaise,placementFeePaise:recordedFee(p),policyVersion:p.policyVersion};}
 else{const a=await db.studentArrangement.update({where:{id},data:{teacherAcceptedAt:now,version:{increment:1}}}),t=a.terms as Record<string,unknown>;terms={monthlyPaise:Number(t.monthlyPaise),placementFeePaise:t.platformFeePaise==null?null:Number(t.platformFeePaise),policyVersion:String(t.policyVersion)};}
 const m=await db.tuitionMinimum.findUnique({where:{resourceId:id}});
 await service.audit(db,actor,req,'TUITION_AGREED',id,'Teacher chose the first class date and confirmed the tuition',undefined,{side:'TEACHER',startDate:day,...terms,minimumPaise:m?.adjustedPaise??null,lockInDays:m?.days??null,bookingVersion:booking.version});
 return booking;
}
