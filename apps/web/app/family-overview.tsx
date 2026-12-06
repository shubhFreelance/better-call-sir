"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components, type paths } from "@bcs/api-client";
import { ArrowRight, ArrowUpRight, CalendarCheck, CircleCheck, CircleX, Clock3, GraduationCap, House, MessageCircle, Send, Users, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { educationLabel } from "./learner-education";
import { Kpi, QueueChart } from "./admin-overview";
import { PageBanner } from "../components/ui/page-banner";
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

/** Guardian and student home: headline numbers, enquiry outcomes, learners and the latest enquiries, above the detailed sections. */
export function FamilyOverview({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const guardian = session.account.role === "GUARDIAN";
  // Shares the cache with the hiring section below, so the page reads these records once.
  const hiring = useQuery({ queryKey: ["hiring-dashboard", session.account.id, "section=ENQUIRIES"], queryFn: ({ signal }) => api<View>("/dashboard/hiring?section=ENQUIRIES", { signal }), retry: false, refetchOnWindowFocus: false });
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
      <div className="family-overview-grid">
        <QueueChart title="Enquiry outcomes" href={enquiriesHref} action="Open enquiries & teacher choices"
          rows={(["PENDING", "PROPOSED", "ACCEPTED", "DECLINED"] as const)
            .map((s) => ({ label: appText(outcome[s][0]), count: s === "ACCEPTED" ? count("ACCEPTED", "PROPOSAL_ACCEPTED") : count(s) }))
            .filter((r, i) => r.count || i !== 1)} />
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
                    <small>{appText(educationLabel(c))}{c.schoolSubjects?.length ? " · " + appText("{0} subjects", [String(c.schoolSubjects.length)]) : ""}</small>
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
                      <small>{e.learner?.alias ? `${e.learner.alias} · ` : ""}{day(e.createdAt, appLocale)}</small>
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
