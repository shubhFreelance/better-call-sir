"use client";
import {useEffect,useState,useId,useCallback,type ReactNode} from "react";
import Link from "next/link";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {api,type paths,type Session} from "@bcs/api-client";
import {CalendarDays,CalendarCheck,Check,ChevronDown,Clock3,LockKeyhole} from "lucide-react";
import {LayeredSummaryCard} from "../components/ui/layered-summary-card";
import {FilterButton,FilterButtonGroup} from "../components/ui/filter-button";
import {InfoTooltip} from "../components/ui/info-tooltip";
import {Input} from "../components/ui/input";
import {Modal} from "../components/ui/modal";
import {RefreshButton} from "../components/ui/refresh-button";
import {StatusBadge} from "../components/ui/status-controls";
import {useAppTranslation} from "./locale";
import {Feedback,useDecision} from "./tuition-workflow";

type Booking=paths["/tuition-bookings/{kind}/{id}"]["get"]["responses"][200]["content"]["application/json"];
export function useMonthlyBooking(session:Session,kind:"PLACEMENT"|"INDEPENDENT",id:string,enabled=true){
 return useQuery({queryKey:["tuition-booking",session.account.id,kind,id],queryFn:({signal})=>api<Booking>(`/tuition-bookings/${kind}/${id}`,{signal}),enabled:enabled&&!!id,retry:false,staleTime:0});
}
export function TuitionArrangementCard({title,subtitle,footer,onLockChange,started=false,...props}:{title:ReactNode;subtitle:ReactNode;footer:ReactNode;started?:boolean;session:Session;kind:"PLACEMENT"|"INDEPENDENT";id:string;disabled?:boolean;onLockChange?:(locked:boolean,id:string)=>void}){
 const {appText}=useAppTranslation(),[locked,setLocked]=useState(false),[classRecorded,setClassRecorded]=useState(false);
 const lock=useCallback((value:boolean,id:string)=>{setLocked(value);onLockChange?.(value,id);},[onLockChange]);
 return <LayeredSummaryCard collapsible className="tuition-arrangement-card" aria-label={typeof title==='string'?title:undefined} onClick={event=>{if(locked&&(event.target as HTMLElement).closest('summary')===event.currentTarget.firstElementChild)event.preventDefault();}} header={<><div><h4>{title}</h4><p>{subtitle}</p>{(started||classRecorded)&&<span className="arrangement-start-badge" title={appText("Based on recorded teaching commencement or a class completion reported by the teacher.")}><StatusBadge label={appText("Classes started")} tone="success" icon={CalendarCheck}/></span>}</div><ChevronDown size={18} aria-hidden="true"/></>} footer={footer}>
  <MonthlyHiring {...props} onLockChange={lock} onClassRecordedChange={setClassRecorded}/>
 </LayeredSummaryCard>;
}
export function MonthlyHiring({session,kind,id,disabled=false,onLockChange,onClassRecordedChange}:{session:Session;kind:"PLACEMENT"|"INDEPENDENT";id:string;disabled?:boolean;onLockChange?:(locked:boolean,id:string)=>void;onClassRecordedChange?:(recorded:boolean)=>void}){
 const {appText,appError,appLocale}=useAppTranslation(),client=useQueryClient();
 const [month,setMonth]=useState(""),[ack,setAck]=useState(false),[date,setDate]=useState<string|null>(null),[completionAck,setCompletionAck]=useState(false);
 const path=`/tuition-bookings/${kind}/${id}`;
 const query=useMonthlyBooking(session,kind,id);
 async function refresh(){const result=await query.refetch();if(result.error)throw result.error;await client.invalidateQueries({queryKey:["hiring-dashboard"]});await client.invalidateQueries({queryKey:["dashboard",session.account.id]});await client.invalidateQueries({queryKey:["student-arrangement"]});await client.invalidateQueries({queryKey:["student-arrangements"]});await client.invalidateQueries({queryKey:["direct-enquiries",session.account.id]});}
 const decision=useDecision(session,refresh),data=!query.error?query.data:undefined;
 useEffect(()=>{onClassRecordedChange?.(!!data?.proActive&&data.completions.some(row=>row.completed));},[data,onClassRecordedChange]);
 useEffect(()=>{onLockChange?.(decision.locked,id);return()=>onLockChange?.(false,id);},[decision.locked,id,onLockChange]);
 useEffect(()=>{if(data){setMonth(data.startDate??"");setAck(false);}},[data?.version,data?.bookingVersion]);
 if(query.isPending)return <p role="status">{appText("Loading monthly tuition…")}</p>;
 if(!data)return <div role="alert" className="monthly-hiring-error"><Feedback decision={decision} floating/><p>{appText("Monthly tuition could not be loaded.")} {query.error&&appError(query.error.message)}</p><RefreshButton label={appText("Refresh enquiries")} disabled={decision.busy||decision.uncertain} onClick={()=>decision.reload()}/></div>;
 const locked=disabled||decision.locked||query.isFetching;
 const support=kind==="PLACEMENT"?`/support?placement=${id}`:"/support";
 const selected=date?data.completions.find(row=>row.date===date):undefined;
 const money=(paise:number)=>new Intl.NumberFormat(appLocale,{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}).format(paise/100);
 const dayLabel=(value:string)=>new Intl.DateTimeFormat(appLocale,{dateStyle:"full",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
 const teacherSide=session.account.role==="TEACHER",open=!data.closed&&!data.agreed&&!data.paused&&data.canConfirm;
 const demoAhead=!!data.demoDate&&data.demoDate>=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
 const earliest=data.demoDate&&data.demoDate>=(data.earliestStartDate??"")?new Date(new Date(data.demoDate+"T00:00:00Z").getTime()+86400000).toISOString().slice(0,10):data.earliestStartDate;
 const familyDone=data.familyAgreed||data.agreed,teacherDone=data.teacherAgreed||data.agreed;
 const agree=(startDate:string,message:string)=>{if(!ack||locked||!data.policyVersion)return;void decision.run({path:path+"/agreements",body:{expectedVersion:data.version,expectedBookingVersion:data.bookingVersion,startDate,policyVersion:data.policyVersion,confirmed:true},message,onSaved:()=>setAck(false)});};
 return <section className="monthly-hiring" aria-label={appText("Tuition confirmation")}>
  <header className="monthly-hiring-heading"><CalendarDays size={22} aria-hidden="true"/><div><h3>{appText(data.closed?"Closed":data.agreed?(data.started?"Tuition started":"Tuition confirmed"):"Confirm tuition")}</h3><p>{data.agreed&&data.startDate?appText("First class on {0}. Tuition is paid directly to the teacher.",[dayLabel(data.startDate)]):appText(teacherSide?"Choose the first class date. The family then confirms everything in one step.":data.teacherAgreed?"Check the summary and confirm. This is the only confirmation needed.":"The teacher will choose the first class date. You then confirm everything in one step.")}</p></div><RefreshButton label={appText("Refresh enquiries")} disabled={disabled||decision.busy||decision.uncertain||query.isFetching} onClick={()=>decision.reload()}/></header>
  <dl className="monthly-hiring-facts tuition-summary">
   {data.monthlyPaise!==undefined&&<div><dt>{appText("Monthly tuition")}</dt><dd>{money(data.monthlyPaise)}</dd></div>}
   {data.minimumPaise!==undefined&&<div><dt>{appText("Minimum tuition")}</dt><dd>{data.lockInDays?appText("{0} · {1}-day lock-in",[money(data.minimumPaise),String(data.lockInDays)]):appText("No lock-in")}</dd></div>}
   {data.demoDate&&<div><dt>{appText("Demo class")}</dt><dd>{dayLabel(data.demoDate)}</dd></div>}
   <div><dt>{appText("First class")}</dt><dd>{data.startDate?dayLabel(data.startDate):appText("Teacher to choose")}</dd></div>
   <div><dt>{appText("Family")}</dt><dd><StatusBadge label={appText(familyDone?"Confirmed":"Pending")} tone={familyDone?"success":"warning"} icon={familyDone?Check:Clock3}/></dd></div>
   <div><dt>{appText("Teacher")}</dt><dd><StatusBadge label={appText(teacherDone?"Confirmed":"Pending")} tone={teacherDone?"success":"warning"} icon={teacherDone?Check:Clock3}/></dd></div>
  </dl>
  {!date&&<Feedback decision={decision} floating/>}
  {data.paused&&!data.closed&&<p className="monthly-hiring-wait" role="status">{appText("Staff have paused this tuition. Ask for help if you need to continue.")}</p>}
  {open&&teacherSide&&<form className="tuition-agreement" onSubmit={event=>{event.preventDefault();agree(month,"First class date sent to the family.");}}>
   <div className="monthly-hiring-month"><label>{appText("First class date")}<Input type="date" required min={earliest} max={data.latestStartDate} value={/^\d{4}-\d{2}-\d{2}$/.test(month)?month:""} onChange={event=>{setMonth(event.target.value);setAck(false);}} disabled={locked}/></label><AgreementInfo data={data} money={money}/></div>
   <label className="monthly-hiring-ack"><input type="checkbox" checked={ack} disabled={locked} onChange={event=>setAck(event.target.checked)}/><span>{appText("I will start teaching on this date at the monthly tuition shown.")}</span></label>
   <FilterButtonGroup><FilterButton accent type="submit" disabled={!ack||locked||!/^\d{4}-\d{2}-\d{2}$/.test(month)||!data.policyVersion}>{appText(data.teacherAgreed?"Change first class date":"Confirm and send to family")}</FilterButton><FilterButton asChild disabled={locked}><Link href={support} aria-disabled={locked} onClick={event=>{if(locked)event.preventDefault();}}>{appText("Ask for help")}</Link></FilterButton></FilterButtonGroup>
  </form>}
  {open&&!teacherSide&&data.teacherAgreed&&data.startDate&&demoAhead&&<p className="monthly-hiring-wait" role="status">{appText("Confirm the tuition after the demo class.")}</p>}
  {open&&!teacherSide&&data.teacherAgreed&&data.startDate&&!demoAhead&&<form className="tuition-agreement" onSubmit={event=>{event.preventDefault();agree(data.startDate!,"Tuition confirmed.");}}>
   <AgreementInfo data={data} money={money}/>
   <label className="monthly-hiring-ack"><input type="checkbox" checked={ack} disabled={locked} onChange={event=>setAck(event.target.checked)}/><span>{appText("I confirm this tuition: the teacher, monthly tuition, minimum tuition and first class date shown above.")}</span></label>
   <FilterButtonGroup><FilterButton accent type="submit" disabled={!ack||locked||!data.policyVersion}>{appText("Confirm tuition")}</FilterButton><FilterButton asChild disabled={locked}><Link href={support} aria-disabled={locked} onClick={event=>{if(locked)event.preventDefault();}}>{appText("Ask for help")}</Link></FilterButton></FilterButtonGroup>
  </form>}
  {!data.closed&&!data.agreed&&!data.paused&&(teacherSide?data.teacherAgreed:!data.teacherAgreed)&&<p className="monthly-hiring-wait" role="status">{appText(teacherSide?"Waiting for the family to confirm. You can still change the date until they do.":"Waiting for the teacher to choose the first class date.")}</p>}
  {!data.closed&&!data.agreed&&!data.canConfirm&&<p className="monthly-hiring-wait" role="status">{appText(session.account.role==="STUDENT"?"Your guardian confirms this tuition.":"Confirmation is unavailable right now. Ask for help if this is unexpected.")}</p>}
  {data.confirmed&&<ClassCompletionCalendar data={data} disabled={locked} onSelect={value=>{setDate(value);setCompletionAck(false);}}/>}
  <Modal open={!!date} onOpenChange={open=>{if(!open&&!decision.locked)setDate(null);}} title={appText("Record class completion")}>
   <div className="class-completion-review"><Feedback decision={decision}/><strong>{date&&new Intl.DateTimeFormat(appLocale,{dateStyle:"full",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z"))}</strong><p>{appText(selected?.completed?"Remove this completion mark only if it was recorded by mistake.":"Mark this date only after the class has taken place.")}</p><label className="monthly-hiring-ack"><input type="checkbox" checked={completionAck} disabled={decision.locked} onChange={e=>setCompletionAck(e.target.checked)}/>{appText("I confirm this class record is correct.")}</label><FilterButtonGroup><FilterButton accent disabled={!completionAck||decision.locked} onClick={()=>{if(!date)return;void decision.run({path:path+"/completions",body:{date,completed:!selected?.completed,expectedVersion:selected?.version??0,confirmed:true},message:"Class record saved.",onSaved:()=>setDate(null)});}}>{appText("Confirm")}</FilterButton><FilterButton disabled={decision.locked} onClick={()=>setDate(null)}>{appText("Cancel")}</FilterButton></FilterButtonGroup></div>
  </Modal>
 </section>;
}

/** What confirming means; contact details are not part of the agreement. */
function AgreementInfo({data,money}:{data:Booking;money:(paise:number)=>string}){
 const {appText}=useAppTranslation();
 return <InfoTooltip label={appText("About this confirmation")} items={[appText("Recorded policy: {0}",[data.policyVersion??""]),appText("Tuition is paid directly to the teacher. Confirming does not charge you."),appText("Contact details are not shared by confirming. They are available with Pro."),...(data.placementFeePaise!==undefined?[appText("Proposed teacher placement fee: {0}. Live commercial approval remains pending.",[money(data.placementFeePaise)])]:[])]}/>;
}
function ClassCompletionCalendar({data,disabled,onSelect}:{data:Booking;disabled:boolean;onSelect:(date:string)=>void}){
 const {appText,appLocale}=useAppTranslation(),[year,setYear]=useState(Number(data.month.slice(0,4))),[selectedMonth,setSelectedMonth]=useState<string|null>(null),panelId=useId();
 const month=selectedMonth?Number(selectedMonth.slice(5,7)):1,days=new Date(Date.UTC(year,month,0)).getUTCDate(),offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
 const recordedMonth=selectedMonth===data.month,completed=recordedMonth&&data.proActive?data.completions.filter(row=>row.completed).length:0;
 const lastYear=Math.max(new Date().getFullYear(),Number(data.month.slice(0,4)))+1;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
 const weekdays=Array.from({length:7},(_,index)=>new Intl.DateTimeFormat(appLocale,{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,index+1))));
 return <section className={"class-calendar"+(!data.proActive?" class-calendar-locked":"")} aria-label={appText("Class completion calendar")}>
  <div className="class-calendar-heading"><h4>{appText("Class tracking")}</h4><StatusBadge label="Pro" tone="accent" icon={data.proActive?CalendarDays:LockKeyhole}/><InfoTooltip label={appText("About class tracking")} items={[appText("Lavender dates show classes recorded as completed by the teacher. This is not independent attendance or payment evidence."),appText("Dates follow the actual calendar month. Future dates cannot be marked complete.")]}/></div>
  {!data.proActive&&<p>{appText("An active Pro membership is required to track completed classes.")}</p>}
  <label className="class-calendar-year">{appText("Year")}<select aria-label={appText("Year")} value={year} disabled={disabled} onChange={event=>{setYear(Number(event.target.value));setSelectedMonth(null);}}>{Array.from({length:lastYear-Math.min(2020,Number(data.month.slice(0,4)))+1},(_,i)=>lastYear-i).map(value=><option key={value} value={value}>{value}</option>)}</select></label>
  <div className="class-calendar-months" role="group" aria-label={appText("Tuition months")}>
   {Array.from({length:12},(_,index)=>{const value=`${year}-${String(index+1).padStart(2,'0')}`,active=value===data.month;return <button type="button" key={value} disabled={disabled} className={active?"has-tuition":""} aria-label={new Intl.DateTimeFormat(appLocale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'))} aria-expanded={selectedMonth===value} aria-controls={panelId} onClick={()=>setSelectedMonth(selectedMonth===value?null:value)}>{new Intl.DateTimeFormat(appLocale,{month:'short',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'))}{active&&<span className="class-month-dot" aria-label={appText("Tuition recorded")}/>}</button>;})}
  </div>
  <p className="class-month-legend">{appText("Lavender months have recorded tuition.")}</p>
  <div id={panelId} hidden={!selectedMonth}>
  {selectedMonth&&<section className="class-month-detail" key={selectedMonth} aria-label={appText("Monthly class records")}>
  <header><h5>{new Intl.DateTimeFormat(appLocale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selectedMonth+'-01T00:00:00Z'))}</h5>{data.proActive&&<strong>{appText("Classes recorded complete: {0}",[String(completed)])}</strong>}</header>
  {!recordedMonth&&<p>{appText("No tuition is recorded for this month.")}</p>}
  <div className="class-calendar-grid" role="group" aria-label={appText("Class completion calendar")}>
   {weekdays.map((day,index)=><span className="class-calendar-weekday" key={index}>{day}</span>)}
   {Array.from({length:offset},(_,index)=><span aria-hidden="true" key={"blank"+index}/>)}
   {Array.from({length:days},(_,index)=>{const date=`${selectedMonth}-${String(index+1).padStart(2,'0')}`,done=recordedMonth&&data.proActive&&data.completions.some(row=>row.date===date&&row.completed);return <button key={date} type="button" className={done?"is-completed":""} disabled={disabled||!recordedMonth||!data.canMarkCompleted||date>today} aria-label={appText("{0}: {1}",[new Intl.DateTimeFormat(appLocale,{dateStyle:'full',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')),appText(done?"Completed":"Not recorded")])} aria-pressed={done} onClick={()=>onSelect(date)}><span>{index+1}</span>{done&&<Check size={12} aria-hidden="true"/>}</button>;})}
  </div>
  <p className="class-calendar-legend"><span aria-hidden="true"/>{appText("Completed class")}</p>
  </section>}
  </div>
 </section>;
}
