"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { ArrowRight, CircleCheck, ClipboardCheck, Eye, FileCheck, Gavel, LayoutDashboard, ShieldCheck, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from "recharts";
import { useAppTranslation } from "./locale";
import { Notice } from "./tuition-workflow";
import { PageBanner } from "../components/ui/page-banner";
import { RefreshButton } from "../components/ui/refresh-button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "../components/ui/chart";
type Overview = components["schemas"]["StaffOverview"];
// Validated pair (lightness, chroma, colour-blind separation) from the brand teal and lavender families.
const series = { decisions: "#0F8A74", documentsOpened: "#8E5BB5" };

function waitingFor(since: string, appText: (t: string, a?: string[]) => string) {
  const hours = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 3600000));
  return hours < 24 ? appText("Oldest waiting {0} h", [String(hours)]) : appText("Oldest waiting {0} days", [String(Math.floor(hours / 24))]);
}
function QueueCard({ icon: Icon, title, value, detail, href, action }: { icon: typeof Users; title: string; value: number; detail: string; href: string; action: string }) {
  return (
    <article className="staff-overview-queue">
      <header><span aria-hidden="true"><Icon size={18} /></span><h4>{title}</h4></header>
      <p className="staff-overview-number">{value}</p>
      <p className="staff-overview-detail">{detail}</p>
      <Link href={href} className="staff-overview-link">{action}<ArrowRight size={14} aria-hidden="true" /></Link>
    </article>
  );
}

/** Reviewer home: what is waiting in the queues they can act on and how much they have reviewed recently. */
export function StaffOverview({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const query = useQuery({ queryKey: ["staff-overview", session.account.id], queryFn: ({ signal }) => api<Overview>("/staff/overview", { signal }), retry: false });
  const d = query.data;
  const dayLabel = (date: string) => new Intl.DateTimeFormat(appLocale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
  return (
    <section className="staff-workspace staff-overview">
      <PageBanner icon={LayoutDashboard} title={appText("Hello, {0}.", [session.account.name.split(" · ")[0]])} description={appText("What is waiting for review in your region, and what you have reviewed recently.")} />
      {query.isPending && <p role="status">{appText("Loading your review desk…")}</p>}
      {query.error && <Notice error>{appText("Your review desk could not be loaded.")}</Notice>}
      {d && (
        <>
          <header className="staff-list-heading">
            <div>
              <h3>{appText("Waiting for review")}</h3>
              <p>{appText("Open a queue to continue where it is needed most.")}</p>
            </div>
            <RefreshButton label={appText("Refresh review desk")} disabled={query.isFetching} onClick={() => query.refetch()} />
          </header>
          <div className="staff-overview-queues">
            <QueueCard icon={ClipboardCheck} title={appText("Teacher applications")} value={d.teachers.waiting}
              detail={appText("{0} sent back for changes", [String(d.teachers.changesRequested)])} href="/dashboard/review" action={appText("Open teacher screening")} />
            <QueueCard icon={Users} title={appText("Guardian relationships")} value={d.guardians.waiting}
              detail={d.guardians.oldestWaitingSince ? waitingFor(d.guardians.oldestWaitingSince, appText) : appText("Nothing waiting right now")} href="/guardian-verification" action={appText("Open guardian verification")} />
            <QueueCard icon={ShieldCheck} title={appText("Approved so far")} value={d.teachers.approved + d.guardians.approved}
              detail={appText("{0} teachers · {1} guardian relationships", [String(d.teachers.approved), String(d.guardians.approved)])} href="/dashboard/evidence-views" action={appText("See scans you reviewed")} />
          </div>
          <header className="staff-list-heading">
            <div>
              <h3>{appText("Your activity")}</h3>
              <p>{appText("Your own decisions and the documents you opened.")}</p>
            </div>
          </header>
          <dl className="evidence-view-summary staff-overview-activity">
            <div><Gavel size={18} aria-hidden="true" /><dt>{appText("Decisions, last 7 days")}</dt><dd>{d.mine.decisionsLast7Days}</dd></div>
            <div><FileCheck size={18} aria-hidden="true" /><dt>{appText("Decisions, last 30 days")}</dt><dd>{d.mine.decisionsLast30Days}</dd></div>
            <div><Eye size={18} aria-hidden="true" /><dt>{appText("Documents opened, last 14 days")}</dt><dd>{d.mine.documentsOpenedLast14Days}</dd></div>
            <div><CircleCheck size={18} aria-hidden="true" /><dt>{appText("Viewed fully")}</dt><dd>{d.mine.viewedFullyPercent === null ? "—" : `${d.mine.viewedFullyPercent}%`}</dd></div>
          </dl>
          <article className="staff-overview-chart">
            <header>
              <h3>{appText("Last 14 days")}</h3>
              <p>{appText("Decisions you recorded and documents you opened each day (India time).")}</p>
            </header>
            <ChartContainer config={{ decisions: { label: appText("Decisions") }, documentsOpened: { label: appText("Documents opened") } }} aria-label={appText("Decisions and documents opened per day")} className="staff-overview-chart-plot">
              <BarChart data={d.daily.map((r) => ({ ...r, day: dayLabel(r.date) }))} accessibilityLayer margin={{ left: 0, right: 8, top: 8 }} barGap={2}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Legend formatter={(value) => <span className="reports-legend-label">{value}</span>} />
                <Bar dataKey="decisions" name={appText("Decisions")} fill={series.decisions} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
                <Bar dataKey="documentsOpened" name={appText("Documents opened")} fill={series.documentsOpened} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
            <details className="staff-overview-table">
              <summary>{appText("Show as table")}</summary>
              <table>
                <thead><tr><th scope="col">{appText("Day")}</th><th scope="col">{appText("Decisions")}</th><th scope="col">{appText("Documents opened")}</th></tr></thead>
                <tbody>{d.daily.map((r) => <tr key={r.date}><th scope="row">{dayLabel(r.date)}</th><td>{r.decisions}</td><td>{r.documentsOpened}</td></tr>)}</tbody>
              </table>
            </details>
          </article>
        </>
      )}
    </section>
  );
}
