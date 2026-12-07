"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { ArrowRight, CalendarCheck, CircleAlert, CircleCheck, ClipboardList, GraduationCap, LifeBuoy, MessageCircle, ShieldCheck, UserCheck, type LucideIcon } from "lucide-react";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import { useAppTranslation } from "./locale";
import { Notice } from "./tuition-workflow";
import { DirectEnquiries } from "./direct-enquiries";
import { PromotionPerformanceCard } from "./promotion-insights";
import { PageBanner } from "../components/ui/page-banner";
import { RefreshButton } from "../components/ui/refresh-button";
import { FilterButton } from "../components/ui/filter-button";
import { StatusBadge } from "../components/ui/status-controls";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "../components/ui/chart";
type View = components["schemas"]["HiringDashboard"];
type Operations = NonNullable<View["operations"]>;
// Validated against the chart surface for lightness, chroma and contrast (single-series bars).
const BAR = "#0F8A74";
const label = (s: string) => s.toLowerCase().replaceAll("_", " ").replace(/^./, (v) => v.toUpperCase());
const when = (s: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(s));

export function Kpi({ icon: Icon, name, value, tone = "default" }: { icon: LucideIcon; name: string; value: number; tone?: "default" | "attention" }) {
  return (
    <div className="admin-kpi" data-tone={tone}>
      <span aria-hidden="true"><Icon size={18} /></span>
      <dt>{name}</dt>
      <dd>{value.toLocaleString()}</dd>
    </div>
  );
}
/** One queue as labelled horizontal bars with the count at each bar end; the table semantics stay in the hidden list. */
export function QueueChart({ title, rows, href, action }: { title: string; rows: { label: string; count: number }[]; href: string; action: string }) {
  const { appText } = useAppTranslation();
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <section className="admin-queue">
      <header>
        <h3>{appText(title)}</h3>
        <span className="admin-queue-total">{appText("{0} total", [total.toLocaleString()])}</span>
      </header>
      {total ? (
        <>
          <ChartContainer config={{ count: { label: appText("Records") } }} aria-label={appText("{0} by state", [appText(title)])} className="admin-queue-plot" style={{ height: rows.length * 30 + 12 }}>
            <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 36, top: 4, bottom: 4 }} accessibilityLayer>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="label" width={128} tickLine={false} axisLine={false} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              <Bar dataKey="count" fill={BAR} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false}>
                <LabelList dataKey="count" position="right" className="admin-queue-value" />
              </Bar>
            </BarChart>
          </ChartContainer>
          <dl className="sr-only">{rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.count}</dd></div>)}</dl>
        </>
      ) : (
        <p className="admin-queue-empty">{appText("No recorded items in this queue.")}</p>
      )}
      <Link className="admin-queue-link" href={href}>{appText(action)}<ArrowRight size={14} aria-hidden="true" /></Link>
    </section>
  );
}
type Register = components["schemas"]["TuitionRegisterPage"];
/** Tuitions across all regions as classes: upcoming, ongoing and completed, with a path to the register. */
function StaffClasses({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  const q = useQuery({ queryKey: ["tuition-register-summary", session.account.id], queryFn: ({ signal }) => api<Register>("/staff/tuitions?limit=1", { signal }), retry: false, refetchOnWindowFocus: false });
  const s = q.data?.summary;
  return (
    <section className="admin-queue classes-snapshot" aria-labelledby="staff-classes-title">
      <header><h3 id="staff-classes-title">{appText("Tuition classes")}</h3><Link className="admin-queue-link" href="/dashboard/tuition-register">{appText("Open tuition register")}<ArrowRight size={14} aria-hidden="true" /></Link></header>
      {q.error && <Notice error>{appText("Classes could not be loaded.")}</Notice>}
      {s && <dl className="classes-snapshot-stats">
        <div data-state="UPCOMING"><dt>{appText("Upcoming")}</dt><dd>{s.awaiting + s.confirmed}</dd></div>
        <div data-state="ONGOING"><dt>{appText("Ongoing")}</dt><dd>{s.started + s.paused}</dd></div>
        <div data-state="COMPLETED"><dt>{appText("Completed")}</dt><dd>{s.closed}</dd></div>
        <div data-state="MONEY"><dt>{appText("Awaiting confirmation")}</dt><dd>{s.awaiting}</dd></div>
      </dl>}
    </section>
  );
}
function Governance({ o }: { o: Operations }) {
  const { appText } = useAppTranslation();
  const rows: [string, number, string][] = [
    ["Open support cases", o.openSupport, "Cases waiting for a support decision"],
    ["Pending privacy requests", o.pendingPrivacy, "Corrections and deletions waiting for review"],
    ["Unprocessed jobs with five or more attempts", o.failedJobs, "Background work that keeps failing"],
  ];
  return (
    <section className="admin-governance">
      <header><h3>{appText("Attention & governance")}</h3></header>
      <ul>
        {rows.map(([name, count, hint]) => (
          <li key={name}>
            <div><strong>{appText(name)}</strong><small>{appText(hint)}</small></div>
            <span className="admin-governance-count">{count}</span>
            <StatusBadge label={appText(count ? "Needs attention" : "Clear")} tone={count ? "warning" : "success"} icon={count ? CircleAlert : CircleCheck} />
          </li>
        ))}
      </ul>
      <nav className="admin-governance-links" aria-label={appText("Governance workspaces")}>
        <Link href="/dashboard/support" className="inline-link">{appText("Review support & disputes")}</Link>
        <Link href="/dashboard/admin" className="inline-link">{appText("Privacy, people, controls & audit")}</Link>
        <Link href="/dashboard/finance" className="inline-link">{appText("Inspect financial records")}</Link>
        <Link href="/dashboard/security" className="inline-link">{appText("Authenticator & recovery")}</Link>
      </nav>
    </section>
  );
}

/** Super admin home: headline numbers, every operational queue as a chart, governance flags, promotions and direct enquiries. */
export function AdminOverview({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  // Same request and cache key as the hiring overview, so switching views does not refetch.
  const query = useQuery({ queryKey: ["hiring-dashboard", session.account.id, "section=ENQUIRIES&limit=5"], queryFn: ({ signal }) => api<View>("/dashboard/hiring?section=ENQUIRIES&limit=5", { signal }), retry: false, refetchOnWindowFocus: false });
  const d = query.data, o = d?.operations;
  const submitted = o?.teachers.find((t) => t.status === "SUBMITTED")?.count ?? 0;
  return (
    <div className="admin-overview">
      <PageBanner icon={ShieldCheck} title={appText("Marketplace overview")} description={appText("Welcome, {0}. Enquiries, screening, arrangements and governance in one view.", [session.account.name.split(" · ")[0]])} />
      <div className="admin-overview-bar">
        <p>{d ? <>{appText("Current records · Updated")} {when(d.asOf, appLocale)} {appText("IST")}</> : appText("Loading current records…")}</p>
        <div>
          <RefreshButton label={appText("Refresh overview")} disabled={query.isFetching} onClick={() => query.refetch()} />
          <FilterButton asChild accent><Link href="/dashboard/admin">{appText("Open control console")}</Link></FilterButton>
        </div>
      </div>
      {query.error && <Notice error>{appText("The marketplace overview could not be loaded.")}</Notice>}
      {d && o && (
        <>
          <dl className="admin-kpis">
            <Kpi icon={ClipboardList} name={appText("Assisted enquiries")} value={d.counts.enquiries} />
            <Kpi icon={MessageCircle} name={appText("Open enquiries")} value={d.counts.openEnquiries} />
            <Kpi icon={CalendarCheck} name={appText("Awaiting tuition start")} value={d.counts.termsPending} />
            <Kpi icon={GraduationCap} name={appText("Active arrangements")} value={d.counts.activeArrangements} />
            <Kpi icon={UserCheck} name={appText("Teachers waiting for screening")} value={submitted} tone={submitted ? "attention" : "default"} />
            <Kpi icon={LifeBuoy} name={appText("Open support cases")} value={o.openSupport} tone={o.openSupport ? "attention" : "default"} />
          </dl>
          <StaffClasses session={session} />
          <div className="admin-queues">
            <QueueChart title="Enquiry & matching queues" href="/dashboard/matching" action="Review matching"
              rows={o.requests.map((r) => ({ label: `${appText(label(r.status))} · ${appText(r.matchStatus.toLowerCase().replaceAll("_", " "))}`, count: r.count }))} />
            <QueueChart title="Teacher screening" href="/dashboard/review" action="Review teacher evidence"
              rows={o.teachers.map((r) => ({ label: appText(label(r.status)), count: r.count }))} />
            <QueueChart title="Arrangement states" href="/dashboard/reports" action="Open operational reports"
              rows={o.arrangements.map((r) => ({ label: appText(label(r.status)), count: r.count }))} />
          </div>
          <div className="admin-overview-pair">
            <Governance o={o} />
            <PromotionPerformanceCard session={session} />
          </div>
        </>
      )}
      <DirectEnquiries session={session} />
      <p className="admin-overview-note">{appText("Queue counts describe recorded state. They do not establish screened supply availability, financial settlement or a live release. Sensitive grants and commercial editing retain their separate approval requirements.")}</p>
    </div>
  );
}
