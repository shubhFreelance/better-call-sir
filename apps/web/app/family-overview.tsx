"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components, type paths } from "@bcs/api-client";
import { ArrowRight, ArrowUpRight, CalendarCheck, CircleCheck, CircleX, Clock3, Eye, GraduationCap, House, MessageCircle, MousePointerClick, Send, Users, type LucideIcon } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "../components/ui/chart";
import { currentMonth, useInsights } from "./promotion-insights";
import { useAppTranslation } from "./locale";
import { educationLabel } from "./learner-education";
import { Kpi } from "./admin-overview";
import { PageBanner } from "../components/ui/page-banner";
import { ClassesSnapshot } from "./my-classes";
import { GetStarted } from "./get-started";
import { RefreshButton } from "../components/ui/refresh-button";
import { FilterButton } from "../components/ui/filter-button";
import { StatusBadge } from "../components/ui/status-controls";
type View = components["schemas"]["HiringDashboard"];
type Inbox = paths["/direct-enquiries"]["get"]["responses"][200]["content"]["application/json"];
const when = (s: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(s));
const day = (s: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(new Date(s));
/** Direct enquiry states grouped the way families think about them. */
const outcome: Record<string, [string, "warning" | "success" | "danger" | "accent", LucideIcon]> = {
  PENDING: ["Awaiting teacher reply", "warning", Clock3],
  PROPOSED: ["Alternative proposed", "accent", MessageCircle],
  ACCEPTED: ["Accepted", "success", CircleCheck],
  PROPOSAL_ACCEPTED: ["Accepted", "success", CircleCheck],
  DECLINED: ["Declined", "danger", CircleX],
};

// Status hues validated together (adjacent colour-blind separation >= 10); labels, icons and counts carry meaning too.
const SEGMENTS = [
  { key: "ACCEPTED", states: ["ACCEPTED", "PROPOSAL_ACCEPTED"], color: "#0F8A74" },
  { key: "PENDING", states: ["PENDING"], color: "#D39A12" },
  { key: "PROPOSED", states: ["PROPOSED"], color: "#8E5BB5" },
  { key: "DECLINED", states: ["DECLINED"], color: "#C8414F" },
] as const;
/** Part-to-whole of enquiry outcomes: a headline total, one segmented bar and a legend with counts and shares. */
function OutcomeCard({ counts, href, action, teacher = false }: { counts: Record<string, number>; href: string; action: string; teacher?: boolean }) {
  const { appText } = useAppTranslation();
  const rows = SEGMENTS.map((s) => ({ ...s, count: s.states.reduce((n, k) => n + (counts[k] ?? 0), 0), name: s.key === "PENDING" && teacher ? "Awaiting your reply" : outcome[s.key][0], icon: outcome[s.key][2] }));
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return (
    <section className="admin-queue outcome-card">
      <header><h3>{appText("Enquiry outcomes")}</h3></header>
      <p className="outcome-total"><strong>{total}</strong> <span>{appText(teacher ? "enquiries received" : "enquiries sent")}</span></p>
      {total ? (
        <>
          <div className="outcome-bar" role="img" aria-label={rows.filter((r) => r.count).map((r) => `${appText(r.name)} ${r.count}`).join(", ")}>
            {rows.filter((r) => r.count).map((r) => <span key={r.key} style={{ flexGrow: r.count, background: r.color }} title={`${appText(r.name)}: ${r.count}`} />)}
          </div>
          <ul className="outcome-legend">
            {rows.filter((r) => r.count || r.key !== "PROPOSED").map((r) => {
              const Icon = r.icon;
              return (
                <li key={r.key} data-empty={!r.count}>
                  <span className="outcome-swatch" style={{ background: r.color }} aria-hidden="true" />
                  <Icon size={14} aria-hidden="true" />
                  <span className="outcome-name">{appText(r.name)}</span>
                  <strong>{r.count}</strong>
                  <small>{pct(r.count)}%</small>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="admin-queue-empty">{appText(teacher ? "No enquiries yet. Families find you through search and promotions." : "No teacher enquiries yet. Find a teacher to send your first one.")}</p>
      )}
      <Link className="admin-queue-link" href={href}>{appText(action)}<ArrowRight size={14} aria-hidden="true" /></Link>
    </section>
  );
}

/** Guardian and student home: headline numbers, enquiry outcomes, learners and the latest enquiries, above the detailed sections. */
export function FamilyOverview({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const guardian = session.account.role === "GUARDIAN";
  // Shares the cache with the hiring section below, so the page reads these records once.
  const hiring = useQuery({ queryKey: ["hiring-dashboard", session.account.id, "section=ENQUIRIES&limit=5"], queryFn: ({ signal }) => api<View>("/dashboard/hiring?section=ENQUIRIES&limit=5", { signal }), retry: false, refetchOnWindowFocus: false });
  const inbox = useQuery({ queryKey: ["direct-enquiries", session.account.id, "overview"], queryFn: ({ signal }) => api<Inbox>("/direct-enquiries?limit=4", { signal }), retry: false });
  const h = hiring.data, counts = (inbox.data?.counts ?? {}) as Record<string, number>;
  const count = (...states: string[]) => states.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const sent = Object.values(counts).reduce((n, v) => n + v, 0);
  const learners = h?.learners ?? [];
  const name = session.account.name.split(" · ")[0];
  const enquiriesHref = guardian ? "/dashboard/requests" : "/dashboard/learning-choices";
  return (
    <div className="family-overview">
      <PageBanner icon={House} title={appText(guardian ? "Parent or Guardian Dashboard" : "Your student dashboard")}
        description={appText(guardian ? "Welcome, {0}. Your learners, teacher enquiries and tuition arrangements at a glance." : "Welcome, {0}. Your teacher enquiries and learning arrangements at a glance.", [name])} />
      {guardian && <GetStarted session={session} />}
      <div className="admin-overview-bar">
        <p>{h ? <>{appText("Current records · Updated")} {when(h.asOf, appLocale)} {appText("IST")}</> : appText("Loading current records…")}</p>
        <div>
          <RefreshButton label={appText("Refresh overview")} disabled={hiring.isFetching || inbox.isFetching} onClick={() => { hiring.refetch(); inbox.refetch(); }} />
          <FilterButton asChild accent><Link href="/teachers">{appText("Find a teacher")}<ArrowUpRight size={14} aria-hidden="true" /></Link></FilterButton>
          {guardian && <FilterButton asChild><Link href="/teachers?tab=assisted">{appText("Let us search for you")}</Link></FilterButton>}
        </div>
      </div>
      <dl className="admin-kpis family-kpis">
        {guardian
          ? <Kpi icon={Users} name={appText("Learners")} value={learners.length} />
          : <Kpi icon={CalendarCheck} name={appText("Awaiting tuition start")} value={h?.counts.termsPending ?? 0} />}
        <Kpi icon={Send} name={appText("Enquiries sent")} value={sent} />
        <Kpi icon={Clock3} name={appText("Awaiting teacher reply")} value={count("PENDING", "PROPOSED")} tone={count("PENDING", "PROPOSED") ? "attention" : "default"} />
        <Kpi icon={CircleCheck} name={appText("Accepted by teachers")} value={count("ACCEPTED", "PROPOSAL_ACCEPTED")} />
        <Kpi icon={MessageCircle} name={appText("Open assisted searches")} value={h?.counts.openEnquiries ?? 0} />
        <Kpi icon={GraduationCap} name={appText("Active arrangements")} value={h?.counts.activeArrangements ?? 0} />
      </dl>
      <ClassesSnapshot session={session} />
      <div className="family-overview-grid">
        <OutcomeCard counts={counts} href={enquiriesHref} action="Open enquiries & teacher choices" />
        <section className="admin-queue family-learners">
          <header>
            <h3>{appText(guardian ? "Your learners" : "Your learning profile")}</h3>
            <span className="admin-queue-total">{appText("{0} total", [String(learners.length)])}</span>
          </header>
          {learners.length ? (
            <ul>
              {learners.slice(0, 4).map((c) => (
                <li key={c.id}>
                  <span className="family-avatar" aria-hidden="true">{c.alias.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{c.alias}</strong>
                    <small>{appText(educationLabel(c))}</small>
                    {!!c.schoolSubjects?.length && <span className="family-chips">{c.schoolSubjects.slice(0, 3).map((x) => <span key={x}>{appText(x)}</span>)}{c.schoolSubjects.length > 3 && <span>+{c.schoolSubjects.length - 3}</span>}</span>}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-queue-empty">{appText(guardian ? "No learner profiles yet. Register a student to begin." : "Your learning profile is not linked yet.")}</p>
          )}
          <Link className="admin-queue-link" href={guardian ? "/dashboard/learners" : "/onboarding/student"}>{appText(guardian ? "Manage children & learners" : "Review education details")}<ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
        <section className="admin-queue family-recent">
          <header>
            <h3>{appText("Latest enquiries")}</h3>
            <span className="admin-queue-total">{appText("{0} total", [String(sent)])}</span>
          </header>
          {inbox.data?.items.length ? (
            <ul>
              {inbox.data.items.map((e) => {
                const [label, tone, icon] = outcome[e.status] ?? ["Closed", "accent", CircleX];
                return (
                  <li key={e.id}>
                    <div>
                      <strong>{appText(e.subject)} · {e.teacherName}</strong>
                      <small>{e.learner?.name ? appText("For {0}", [e.learner.name]) : appText("Sent")} · {day(e.createdAt, appLocale)}</small>
                    </div>
                    <StatusBadge label={appText(label)} tone={tone} icon={icon} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="admin-queue-empty">{appText(inbox.error ? "Enquiries could not be loaded. Refresh before acting." : "No teacher enquiries yet. Find a teacher to send your first one.")}</p>
          )}
          <Link className="admin-queue-link" href={enquiriesHref}>{appText("See all enquiries")}<ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
      </div>
    </div>
  );
}

// Validated pair (lightness, chroma, colour-blind separation) for two series on the white chart surface.
const LINES = { visits: "#0F8A74", clicks: "#8E5BB5" };
/** Teacher home: enquiry numbers, profile reach this month as a line chart, screening status and the latest enquiries. */
export function TeacherOverview({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const hiring = useQuery({ queryKey: ["hiring-dashboard", session.account.id, "section=ENQUIRIES&limit=5"], queryFn: ({ signal }) => api<View>("/dashboard/hiring?section=ENQUIRIES&limit=5", { signal }), retry: false, refetchOnWindowFocus: false });
  const inbox = useQuery({ queryKey: ["direct-enquiries", session.account.id, "overview"], queryFn: ({ signal }) => api<Inbox>("/direct-enquiries?limit=4", { signal }), retry: false });
  const report = useInsights(session, currentMonth());
  const h = hiring.data, p = h?.profile, r = report.data && !report.error ? report.data : null, counts = (inbox.data?.counts ?? {}) as Record<string, number>;
  const count = (...states: string[]) => states.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const received = Object.values(counts).reduce((n, v) => n + v, 0);
  const daily = [...(r?.daily ?? [])].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ ...d, label: day(d.day + "T00:00:00+05:30", appLocale) }));
  const screening = p?.status === "APPROVED" ? (["Approved", "success", CircleCheck] as const) : p?.status === "SUSPENDED" ? (["Suspended", "danger", CircleX] as const) : p?.status === "CHANGES_REQUESTED" ? (["Changes requested", "warning", Clock3] as const) : (["Under review", "warning", Clock3] as const);
  return (
    <div className="family-overview teacher-overview">
      <PageBanner icon={GraduationCap} title={appText("Your teaching dashboard")} description={appText("Welcome, {0}. Your enquiries, profile reach and teaching arrangements at a glance.", [session.account.name.split(" · ")[0]])} />
      <div className="admin-overview-bar">
        <p>{h ? <>{appText("Current records · Updated")} {when(h.asOf, appLocale)} {appText("IST")}</> : appText("Loading current records…")}</p>
        <div>
          <RefreshButton label={appText("Refresh overview")} disabled={hiring.isFetching || inbox.isFetching} onClick={() => { hiring.refetch(); inbox.refetch(); report.refetch(); }} />
          <FilterButton asChild accent><Link href="/onboarding/teacher">{appText("Review your application")}</Link></FilterButton>
          <FilterButton asChild><Link href="/dashboard/promotions">{appText("Promote profile")}</Link></FilterButton>
        </div>
      </div>
      <dl className="admin-kpis family-kpis">
        <Kpi icon={Send} name={appText("Enquiries received")} value={received} />
        <Kpi icon={Clock3} name={appText("Awaiting your reply")} value={count("PENDING")} tone={count("PENDING") ? "attention" : "default"} />
        <Kpi icon={CircleCheck} name={appText("Accepted enquiries")} value={count("ACCEPTED", "PROPOSAL_ACCEPTED")} />
        <Kpi icon={GraduationCap} name={appText("Active arrangements")} value={h?.counts.activeArrangements ?? 0} />
        <Kpi icon={Eye} name={appText("Profile visits this month")} value={r?.summary.visitsMonth ?? 0} />
        <Kpi icon={MousePointerClick} name={appText("Sponsored clicks this month")} value={r?.summary.clicksMonth ?? 0} />
      </dl>
      <ClassesSnapshot session={session} />
      <div className="teacher-overview-top">
        <section className="admin-queue teacher-reach">
          <header>
            <h3>{appText("Profile reach this month")}</h3>
            {r?.enquiries.detailsAccess === "PRO_PREVIEW" && <StatusBadge label={appText("Pro test access")} tone="accent" icon={CircleCheck} />}
            <span className="admin-queue-total">{appText("Visits and sponsored clicks per day (India time)")}</span>
          </header>
          {daily.length ? (
            <>
              <ChartContainer config={{ visits: { label: appText("Profile visits") }, clicks: { label: appText("Sponsored clicks") } }} aria-label={appText("Profile visits and sponsored clicks per day")} className="teacher-reach-plot">
                <LineChart data={daily} margin={{ left: 0, right: 12, top: 8, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span className="reports-legend-label">{value}</span>} />
                  <Line type="monotone" dataKey="visits" name={appText("Profile visits")} stroke={LINES.visits} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="clicks" name={appText("Sponsored clicks")} stroke={LINES.clicks} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                </LineChart>
              </ChartContainer>
              <details className="staff-overview-table">
                <summary>{appText("Show as table")}</summary>
                <table>
                  <thead><tr><th scope="col">{appText("Day")}</th><th scope="col">{appText("Profile visits")}</th><th scope="col">{appText("Sponsored clicks")}</th></tr></thead>
                  <tbody>{daily.map((d) => <tr key={d.day}><th scope="row">{d.label}</th><td>{d.visits}</td><td>{d.clicks}</td></tr>)}</tbody>
                </table>
              </details>
            </>
          ) : (
            <p className="admin-queue-empty">{appText(report.isPending ? "Loading profile reach…" : "No profile visits recorded this month yet.")}</p>
          )}
          <Link className="admin-queue-link" href="/dashboard/promotion-insights">{appText("View promotion insights")}<ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
        <section className="admin-queue teacher-profile-status">
          <header><h3>{appText("Your profile")}</h3><StatusBadge label={appText(screening[0])} tone={screening[1]} icon={screening[2]} /></header>
          {p ? (
            <dl>
              <div><dt>{appText("Subjects")}</dt><dd>{p.subjects.length ? p.subjects.map((s) => appText(s)).join(", ") : "—"}</dd></div>
              <div><dt>{appText("Screening")}</dt><dd>{appText(p.screeningComplete ? "Complete" : "In progress")}</dd></div>
              <div><dt>{appText("Screening valid until")}</dt><dd>{p.screeningValidUntil ? day(p.screeningValidUntil, appLocale) : "—"}</dd></div>
              <div><dt>{appText("Fee terms")}</dt><dd>{appText(p.feeTermsAccepted ? "Accepted" : "Not accepted yet")}</dd></div>
            </dl>
          ) : (
            <p className="admin-queue-empty">{appText("Your teaching profile is not set up yet.")}</p>
          )}
          <Link className="admin-queue-link" href="/onboarding/teacher">{appText("Edit teaching profile")}<ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
      </div>
      <div className="teacher-overview-bottom">
        <OutcomeCard counts={counts} href="/dashboard/enquiries" action="Review assigned enquiries" teacher />
        <section className="admin-queue family-recent">
          <header>
            <h3>{appText("Latest enquiries")}</h3>
            <span className="admin-queue-total">{appText("{0} total", [String(received)])}</span>
          </header>
          {inbox.data?.items.length ? (
            <ul>
              {inbox.data.items.map((e) => {
                const [label, tone, icon] = e.status === "PENDING" ? (["Awaiting your reply", "warning", Clock3] as const) : outcome[e.status] ?? ["Closed", "accent", CircleX];
                return (
                  <li key={e.id}>
                    <div>
                      <strong>{appText(e.subject)} · {e.learner?.name ?? e.parentName}</strong>
                      <small>{appText("From {0}", [e.parentName])} · {day(e.createdAt, appLocale)}</small>
                    </div>
                    <StatusBadge label={appText(label)} tone={tone} icon={icon} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="admin-queue-empty">{appText(inbox.error ? "Enquiries could not be loaded. Refresh before acting." : "No enquiries yet. Families find you through search and promotions.")}</p>
          )}
          <Link className="admin-queue-link" href="/dashboard/enquiries">{appText("See all enquiries")}<ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
      </div>
    </div>
  );
}
