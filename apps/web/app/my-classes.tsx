"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { ArrowRight, CalendarClock, CalendarRange, CircleCheck, CirclePause, Hourglass, IndianRupee, PlayCircle, RefreshCw, Wallet, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { Notice } from "./tuition-workflow";
import { Kpi } from "./admin-overview";
import { PageBanner } from "../components/ui/page-banner";
import { RefreshButton } from "../components/ui/refresh-button";
import { StatusBadge, StatusFilters } from "../components/ui/status-controls";
type Classes = components["schemas"]["TuitionClasses"];
type Item = Classes["items"][number];
type Tab = "UPCOMING" | "ONGOING" | "COMPLETED";
const states: Record<Item["state"], { label: string; tone: "warning" | "success" | "neutral" | "accent"; icon: LucideIcon }> = {
  UPCOMING: { label: "Upcoming", tone: "accent", icon: CalendarClock },
  ONGOING: { label: "Ongoing", tone: "success", icon: PlayCircle },
  COMPLETED: { label: "Completed", tone: "neutral", icon: CircleCheck },
  REPLACED: { label: "Replaced", tone: "neutral", icon: RefreshCw },
};
const rupees = (paise: number, locale: string) => new Intl.NumberFormat(locale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const day = (v: string, locale: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(v + "T00:00:00Z"));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const daysUntil = (v: string) => Math.round((Date.parse(v + "T00:00:00Z") - Date.parse(today() + "T00:00:00Z")) / 86400000);

export function useTuitionClasses(session: Session) {
  return useQuery({ queryKey: ["tuition-classes", session.account.id], queryFn: ({ signal }) => api<Classes>("/tuition-classes", { signal }), retry: false });
}
/** Where a family, student or teacher opens the full tuition record. */
function recordHref(item: Item, role: string) {
  if (item.kind === "INDEPENDENT") return "/dashboard/student-arrangements?arrangement=" + item.id;
  return role === "GUARDIAN" ? "/dashboard/arrangements?placement=" + item.id : null;
}
/** When the class starts, how long it has run, or how it ended. */
function When({ item }: { item: Item }) {
  const { appText, appLocale } = useAppTranslation();
  if (item.state === "UPCOMING") {
    if (!item.startedOn) return <>{appText(item.confirmed ? "Start date to be confirmed" : "Awaiting confirmation")}</>;
    const n = daysUntil(item.startedOn);
    return <>{appText(n <= 0 ? "Starts today" : n === 1 ? "Starts tomorrow" : "Starts {0} · in {1} days", [day(item.startedOn, appLocale), String(n)])}</>;
  }
  if (item.state === "ONGOING") return <>{appText("Since {0} · month {1}", [item.startedOn ? day(item.startedOn, appLocale) : "—", String(Math.max(1, item.monthsTaught))])}</>;
  return <>{item.closedAt ? appText("Ended {0}", [new Intl.DateTimeFormat(appLocale, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(item.closedAt))]) : appText("Ended")}</>;
}
function ClassRow({ item, role, compact = false }: { item: Item; role: string; compact?: boolean }) {
  const { appText, appLocale, appCurriculum } = useAppTranslation();
  const s = states[item.state], href = recordHref(item, role), teacher = role === "TEACHER";
  return (
    <li className="class-row" data-state={item.state}>
      <span className="class-row-avatar" aria-hidden="true">{item.learnerName.slice(0, 1).toUpperCase()}</span>
      <div className="class-row-main">
        <strong>{item.learnerName} · {item.subject ? appCurriculum(item.subject) : appText("Tuition")}</strong>
        <small>{teacher ? (item.kind === "INDEPENDENT" ? appText("Adult student") : appText("Guardian: {0}", [item.familyName])) : appText("Teacher: {0}", [item.teacherName])}</small>
        <small className="class-row-when"><When item={item} /></small>
      </div>
      <div className="class-row-side">
        {item.paused ? <StatusBadge label={appText("Paused")} tone="warning" icon={CirclePause} /> : <StatusBadge label={appText(s.label)} tone={s.tone} icon={s.icon} />}
        {!compact && item.monthlyPaise !== null && <span className="class-row-fee">{appText("{0}/month", [rupees(item.monthlyPaise, appLocale)])}</span>}
        {!compact && teacher && item.estimatedEarnedPaise !== null && item.monthsTaught > 0 && <small>{appText("Est. earned {0}", [rupees(item.estimatedEarnedPaise, appLocale)])}</small>}
        {!compact && href && <Link className="inline-link" href={href}>{appText("Open")}</Link>}
      </div>
    </li>
  );
}
/** Overview card: counts by state and the next classes to start. */
export function ClassesSnapshot({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  // An unexpected reply is treated like an unavailable one rather than breaking the dashboard.
  const q = useTuitionClasses(session), d = q.data?.summary ? q.data : undefined, teacher = session.account.role === "TEACHER";
  const next = (d?.items ?? []).filter((i) => i.state === "UPCOMING").sort((a, b) => (a.startedOn ?? "9999").localeCompare(b.startedOn ?? "9999")).slice(0, 3);
  return (
    <section className="admin-queue classes-snapshot" aria-labelledby="classes-snapshot-title">
      <header>
        <h3 id="classes-snapshot-title">{appText(teacher ? "Your classes and earnings" : "Your classes")}</h3>
        <Link className="admin-queue-link" href="/dashboard/classes">{appText("See all classes")}<ArrowRight size={14} aria-hidden="true" /></Link>
      </header>
      {q.isPending && <p role="status">{appText("Loading classes…")}</p>}
      {q.error && <Notice error>{appText("Classes could not be loaded.")}</Notice>}
      {d && (
        <div className="classes-snapshot-body">
          <dl className="classes-snapshot-stats">
            <div data-state="UPCOMING"><dt>{appText("Upcoming")}</dt><dd>{d.summary.upcoming}</dd></div>
            <div data-state="ONGOING"><dt>{appText("Ongoing")}</dt><dd>{d.summary.ongoing}</dd></div>
            <div data-state="COMPLETED"><dt>{appText("Completed")}</dt><dd>{d.summary.completed + d.summary.replaced}</dd></div>
            {d.earnings && <div data-state="MONEY"><dt>{appText("Monthly income")}</dt><dd>{rupees(d.earnings.monthlyIncomePaise, appLocale)}</dd></div>}
            {d.earnings && <div data-state="MONEY"><dt>{appText("Earned so far (est.)")}</dt><dd>{rupees(d.earnings.estimatedEarnedPaise, appLocale)}</dd></div>}
          </dl>
          <div className="classes-snapshot-next">
            <h4>{appText("Next to start")}</h4>
            {next.length ? <ul className="class-list">{next.map((i) => <ClassRow key={i.id} item={i} role={session.account.role} compact />)}</ul>
              : <p className="admin-queue-empty">{appText(d.summary.ongoing ? "No new classes are waiting to start." : "No classes yet. They appear here once a teacher accepts an enquiry.")}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
/** Full page: every tuition as a class, by state, with the teacher's earnings estimate. */
export function MyClasses({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const q = useTuitionClasses(session), d = q.data?.summary ? q.data : undefined, teacher = session.account.role === "TEACHER";
  const [tab, setTab] = useState<Tab>("UPCOMING");
  const items = (d?.items ?? []).filter((i) => (tab === "COMPLETED" ? ["COMPLETED", "REPLACED"].includes(i.state) : i.state === tab))
    .sort((a, b) => tab === "UPCOMING" ? (a.startedOn ?? "9999").localeCompare(b.startedOn ?? "9999") : (b.startedOn ?? "").localeCompare(a.startedOn ?? ""));
  return (
    <section className="staff-workspace my-classes">
      <PageBanner icon={CalendarRange} title={appText("My classes")} description={appText(teacher
        ? "Every tuition you teach: what is about to start, what is running and what has finished, with your estimated earnings."
        : "Every tuition for your learners: what is about to start, what is running and what has finished.")} />
      <header className="staff-list-heading">
        <div>
          <h3>{appText("Class tracker")}</h3>
          <p>{appText("A class is one tuition with one teacher for one subject.")}</p>
        </div>
        <RefreshButton label={appText("Refresh classes")} disabled={q.isFetching} onClick={() => void q.refetch()} />
      </header>
      {q.isPending && <p role="status">{appText("Loading classes…")}</p>}
      {q.error && <Notice error>{appText("Classes could not be loaded.")}</Notice>}
      {d && (
        <>
          <dl className="admin-kpis my-classes-kpis">
            <Kpi icon={CalendarClock} name={appText("Upcoming")} value={d.summary.upcoming} />
            <Kpi icon={PlayCircle} name={appText("Ongoing")} value={d.summary.ongoing} />
            <Kpi icon={CircleCheck} name={appText("Completed")} value={d.summary.completed + d.summary.replaced} />
            {d.earnings ? <>
              <div className="admin-kpi"><span aria-hidden="true"><Wallet size={18} /></span><dt>{appText("Monthly income")}</dt><dd>{rupees(d.earnings.monthlyIncomePaise, appLocale)}</dd></div>
              <div className="admin-kpi"><span aria-hidden="true"><IndianRupee size={18} /></span><dt>{appText("Earned so far (est.)")}</dt><dd>{rupees(d.earnings.estimatedEarnedPaise, appLocale)}</dd></div>
            </> : <Kpi icon={Hourglass} name={appText("Awaiting confirmation")} value={d.items.filter((i) => i.state === "UPCOMING" && !i.confirmed).length} />}
          </dl>
          {d.earnings && <p className="my-classes-note">{appText("Earnings are estimated from each monthly fee and the months taught. Families pay teachers directly, so this is not a payment record.")}</p>}
          <StatusFilters label={appText("Class state")} value={tab} onChange={setTab}
            options={[{ value: "UPCOMING" as const, label: appText("Upcoming ({0})", [String(d.summary.upcoming)]) }, { value: "ONGOING" as const, label: appText("Ongoing ({0})", [String(d.summary.ongoing)]) }, { value: "COMPLETED" as const, label: appText("Completed ({0})", [String(d.summary.completed + d.summary.replaced)]) }]} />
          {items.length ? <ul className="class-list">{items.map((i) => <ClassRow key={i.id} item={i} role={session.account.role} />)}</ul>
            : <div className="staff-empty my-classes-empty">
                <p>{appText(!d.items.length ? (teacher ? "No classes yet. They appear here once you accept an enquiry." : "No classes yet. A class appears here once a teacher accepts your request.") : tab === "UPCOMING" ? "No classes are waiting to start." : tab === "ONGOING" ? "No classes are running right now." : "No classes have finished yet.")}</p>
                {!d.items.length && <Link className="inline-link" href={teacher ? "/dashboard/enquiries" : "/teachers"}>{appText(teacher ? "Review enquiries" : "Find a teacher")}<ArrowRight size={14} aria-hidden="true" /></Link>}
              </div>}
        </>
      )}
    </section>
  );
}
