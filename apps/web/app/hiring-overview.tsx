"use client";
import { MonthlyHiring } from "./monthly-hiring";
import { InfoTooltip } from "../components/ui/info-tooltip";
import { RefreshButton } from "../components/ui/refresh-button";
import { TeacherDashboardProfile } from "./teacher-dashboard-profile";
import { minimumHref } from "./tuition-minimum-workspace";
import { useAppTranslation } from "./locale";
import { educationLabel } from "./learner-education";
import { useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, Users, ShieldCheck, ArrowUpRight, ArrowRight, ClipboardList, MessageCircle, CalendarCheck, GraduationCap, LifeBuoy, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3 } from "lucide-react";
import { StatusBadge } from "../components/ui/status-controls";
import { api, type Session, type components } from "@bcs/api-client";
import { Button } from "../components/ui/button";
import { FilterButton, FilterButtonGroup } from "../components/ui/filter-button";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/ui/tabs";
import { Notice, Feedback, useDecision } from "./tuition-workflow";
type View = components["schemas"]["HiringDashboard"];
type Enquiry = components["schemas"]["HiringEnquiry"];
const label = (s: string) => s.toLowerCase().replaceAll("_", " ");
const date = (s: string, locale = "en-IN") =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(s));
const money = (n: number, locale = "en-IN") =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n / 100);
/** summary=false hides the intro, update bar and totals when a page shows its own overview above. */
export function HiringOverview({ session, summary = true }: { session: Session; summary?: boolean }) {
  const { appText, appError, appLocale, appCurriculum } = useAppTranslation();

  const arrangementId = useSearchParams().get("arrangement");
  const role = session.account.role,
    guardian = role === "GUARDIAN",
    student = role === "STUDENT",
    teacher = role === "TEACHER",
    admin = role === "ADMIN";
  const [monthlyLockedId,setMonthlyLockedId]=useState<string|null>(null);
  const monthlyLock=useCallback((locked:boolean,id:string)=>setMonthlyLockedId(current=>locked?id:current===id?null:current),[]);
  const [section, setSection] = useState<"ENQUIRIES" | "ARRANGEMENTS">(
      arrangementId ? "ARRANGEMENTS" : "ENQUIRIES",
    ),
    [cursors, setCursors] = useState<string[]>([]),
    // Rows whose teacher has recorded a completed class (reported by the confirmation card).
    [recorded, setRecorded] = useState<Record<string, boolean>>({}),
    [showAllLearners, setShowAllLearners] = useState(false),
    [selected, setSelected] = useState<Enquiry | null>(null),
    [response, setResponse] = useState("ACCEPTED"),
    [ack, setAck] = useState(false);
  // Five records per page keeps long histories scannable.
  const params = new URLSearchParams({ section, limit: "5" });
  if (arrangementId && section === "ARRANGEMENTS")
    params.set("arrangementId", arrangementId);
  else if (cursors.at(-1)) params.set("cursor", cursors.at(-1)!);
  const query = useQuery({
    queryKey: ["hiring-dashboard", session.account.id, params.toString()],
    queryFn: ({ signal }) =>
      api<View>("/dashboard/hiring?" + params, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  async function refresh() {
    const r = await query.refetch();
    if (r.error) throw r.error;
    if (selected) {
      setSelected(r.data?.enquiries.find((e) => e.id === selected.id) || null);
      setAck(false);
    }
  }
  const decision = useDecision(session, refresh),
    data = query.data,
    locked = !!selected || decision.locked || !!monthlyLockedId;
  return (
    <div className="care-workspace hiring-overview">
      {summary && <section className="hiring-intro">
        <div>
          <span className="hiring-mark">
            {admin ? (
              <ShieldCheck size={26} aria-hidden="true" />
            ) : teacher ? (
              <Users size={26} aria-hidden="true" />
            ) : (
              <Search size={26} aria-hidden="true" />
            )}
          </span>
          <h2>
            {admin
              ? appText("A clear view of the marketplace.")
              : teacher
                ? appText("Your next teaching opportunity.")
                : student
                  ? appText("Your next step in learning.")
                  : appText("Find a teacher. Follow every step.")}
          </h2>
          <p>
            {admin
              ? appText(
                  "Follow enquiries, screening and arrangements. Open the right queue to act on recorded evidence.",
                )
              : teacher
                ? appText(
                    "Keep your application current, review assigned enquiries and follow your teaching arrangements.",
                  )
                : student
                  ? appText(
                      "Explore teachers and follow your search. Your guardian-selected management choice determines who makes learning decisions.",
                    )
                  : appText(
                      "Find a teacher who fits, follow your enquiries and keep every choice in view.",
                    )}
          </p>
        </div>
        <div className="hiring-intro-actions">
          {student && (
            <Link className="button" href="/dashboard/learning-choices">
              {appText("Open my teacher choices")}
            </Link>
          )}
          {teacher ? (
            <Link className="button" href="/onboarding/teacher">
              {appText("Review your application")}{" "}
            </Link>
          ) : admin ? (
            <Link className="button" href="/dashboard/admin">
              {appText("Open control console")}{" "}
            </Link>
          ) : (
            <>
              <Link className="button" href="/teachers">
                {appText("Find a teacher")} <ArrowUpRight size={17} />
              </Link>
              <Link className="button secondary" href="/teachers?tab=assisted">
                {appText("Let us search for you")}{" "}
              </Link>
            </>
          )}
        </div>
      </section>}
      {query.isPending && (
        <p role="status">{appText("Loading your hiring overview…")}</p>
      )}
      {query.error && (
        <Notice error>
          {appText("Your hiring overview could not be refreshed.")}{" "}
          {data
            ? appText(
                "The displayed records are from the last successful read.",
              )
            : appText(
                "Counts are unavailable; this is not an empty enquiry list.",
              )}{" "}
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => query.refetch()}
          >
            {appText("Retry hiring overview")}{" "}
          </Button>
          {cursors.length > 0 && (
            <Button
              variant="outline"
              disabled={locked}
              onClick={() => setCursors([])}
            >
              {appText("Return to first page")}{" "}
            </Button>
          )}
        </Notice>
      )}
      {arrangementId && section === "ARRANGEMENTS" && (
        <Notice>
          {appText("Viewing the linked hiring arrangement.")}{" "}
          <Link href="/dashboard" className="inline-link">
            {appText("View all hiring records")}{" "}
          </Link>
        </Notice>
      )}
      <Feedback decision={decision} />
      {data && (
        <>
          {summary && <div className="hiring-snapshot">
            <span>
              {appText("Current records · Updated")}{" "}
              {date(data.asOf, appLocale)} {appText("IST")}
            </span>
            <RefreshButton
              variant="outline"
              disabled={locked || query.isFetching}
              onClick={() => query.refetch()}
             label={appText("Refresh overview")} />
          </div>}
          {guardian &&
            data.gate &&
            (!data.gate.verified ||
              !data.gate.consent ||
              data.gate.privacyPaused) && (
              <Notice>
                {data.gate.privacyPaused
                  ? appText(
                      "New tuition decisions are paused while your deletion request is reviewed.",
                    )
                  : !data.gate.verified
                    ? appText(
                        "Guardian verification is pending. Complete verification before submitting learner details.",
                      )
                    : appText(
                        "Guardian consent is missing or withdrawn. Review your permission before starting a new enquiry.",
                      )}{" "}
                <Link
                  href={
                    data.gate.privacyPaused
                      ? "/dashboard/privacy"
                      : "/onboarding/guardian"
                  }
                  className="inline-link"
                >
                  {data.gate.privacyPaused
                    ? appText("Review privacy request")
                    : appText("Review guardian onboarding")}
                </Link>
              </Notice>
            )}
          {summary && <dl className="hiring-counts">
            {[
              { name: teacher ? "Assisted enquiries" : "Assisted enquiries", value: data.counts.enquiries, Icon: ClipboardList, tone: "lavender" },
              { name: teacher ? "Awaiting your response" : "Open enquiries", value: teacher ? data.counts.pendingResponses : data.counts.openEnquiries, Icon: MessageCircle, tone: "teal" },
              { name: "Awaiting tuition start", value: data.counts.termsPending, Icon: CalendarCheck, tone: "ivory" },
              { name: guardian ? "Active tuitions" : "Active arrangements", value: data.counts.activeArrangements, Icon: GraduationCap, tone: "warm" },
            ].map(({ name, value, Icon, tone }) => (
              <div key={name} className={`overview-stat-card tone-${tone}`}>
                <dt><span className="overview-stat-art" aria-hidden="true"><Icon size={27} /></span><span>{appText(name)}</span></dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>}
          {admin && data.operations ? (
            <AdminQueues operations={data.operations} />
          ) : (
            <>
              <div className="hiring-workspace-grid"><div className="hiring-main-column">
              <section className="care-card hiring-records">
                <Tabs
                  value={section}
                  onValueChange={(v) => {
                    if (locked) return;
                    setSection(v as typeof section);
                    setCursors([]);
                  }}
                >
                  <TabsList
                    className="care-tabs"
                    aria-label={appText("Hiring records")}
                  >
                    <TabsTrigger value="ENQUIRIES" disabled={locked}>
                      {teacher
                        ? appText("Assigned enquiries")
                        : appText(guardian ? "Requests" : "Enquiry progress")}
                    </TabsTrigger>
                    <TabsTrigger value="ARRANGEMENTS" disabled={locked}>
                      {student
                        ? appText("Your teacher")
                        : appText(guardian ? "Tuitions" : "Teaching arrangements")}
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="ENQUIRIES">
                    <div className="hiring-section-heading">
                      <h3>
                        {teacher
                          ? appText("Review your assigned enquiries")
                          : student
                            ? appText("Your teacher search progress")
                            : appText("Your teacher requests")}
                        <span className="hiring-total">{appText("{0} total", [String(data.counts.enquiries)])}</span>
                      </h3>
                      {guardian &&
                        data.gate?.verified &&
                        data.gate.consent &&
                        !data.gate.privacyPaused && (
                          <Link
                            className="inline-link"
                            href="/dashboard/tuitions"
                          >
                            {appText("New tuition enquiry")}{" "}
                          </Link>
                        )}
                    </div>
                    <p className="care-help">
                      {teacher
                        ? appText(
                            "Review each learner’s needs and send your response. Hiring is confirmed separately after both sides accept the terms.",
                          )
                        : appText(
                            "Open an enquiry to see teacher replies, review your options and choose your next step.",
                          )}
                    </p>
                    {!data.enquiries.length ? (
                      <section className="hiring-empty-state">
                        <h4>
                          {teacher
                            ? appText("No current assigned enquiries")
                            : student
                              ? appText("No teacher enquiry recorded yet")
                              : appText("Ready to find your teacher?")}
                        </h4>
                        <p>
                          {teacher
                            ? appText(
                                "Keep your profile and availability current. Enquiries appear when they are presented to you and the family’s permission is active.",
                              )
                            : student
                              ? appText(
                                  "Browse teacher profiles and open your teacher choices. Your current learning permissions determine which actions you can take.",
                                )
                              : appText(
                                  "Browse profiles yourself or share your criteria for a reviewed shortlist.",
                                )}
                        </p>
                        {!teacher && (
                          <Link className="inline-link" href="/teachers">
                            {appText("Explore teacher profiles")}{" "}
                          </Link>
                        )}
                      </section>
                    ) : (
                      <div className="hiring-enquiry-list">
                        {data.enquiries.map((e) => {
                          const needsReply = !!e.candidate && e.candidate.response === "PENDING";
                          const tone = e.status === "OPEN" ? "accent" : e.status === "CLOSED" ? "neutral" : "success";
                          return (
                          <article
                            className="hiring-enquiry"
                            data-needs-reply={needsReply || undefined}
                            key={e.id}
                            aria-label={appText("{0} enquiry{1}", [
                              e.subject,
                              e.learner.alias
                                ? appText(" for ") + e.learner.alias
                                : "",
                            ])}
                          >
                            <details className="hiring-enquiry-fold">
                              <summary className="hiring-enquiry-top">
                                <span className="hiring-enquiry-avatar" aria-hidden="true">{appCurriculum(e.subject).slice(0, 1).toUpperCase()}</span>
                                <span className="hiring-enquiry-title">
                                  <strong>{appCurriculum(e.subject)}</strong>
                                  <small>{e.learner.alias ? e.learner.alias + " · " : ""}{appText(educationLabel(e.learner))}</small>
                                </span>
                                <span className="hiring-enquiry-facts">
                                  <span>{e.discoveryMethod === "MANUAL" ? appText("Manual search") : appText("Let us search for you")}</span>
                                  <span>{e.mode === "HOME" ? appText("At home") : appText("Online")} · {appCurriculum(e.language)}</span>
                                  <span>{appText("Submitted")} {date(e.createdAt, appLocale)}</span>
                                </span>
                                <StatusBadge label={e.status === "OPEN" ? appText("Enquiry open") : appText(label(e.status))} tone={tone} icon={e.status === "OPEN" ? Clock3 : CircleCheck} />
                                <ChevronDown className="hiring-enquiry-chevron" size={18} aria-hidden="true" />
                              </summary>
                              <dl className="hiring-enquiry-details">
                                <div><dt>{appText("Locality")}</dt><dd>{e.locality}</dd></div>
                                {guardian && e.budgetPaise !== undefined && <div><dt>{appText("Monthly budget")}</dt><dd>{money(e.budgetPaise, appLocale)}</dd></div>}
                                <div><dt>{appText("Matching status")}</dt><dd>{appText(label(e.matchStatus))}</dd></div>
                                <div><dt>{appText("Teacher choice")}</dt><dd>
                                  {e.candidate
                                    ? e.candidate.selected
                                      ? appText("Family selected you")
                                      : appText("No selection of you recorded")
                                    : e.hasSelection
                                      ? appText("Choice recorded")
                                      : appText("Not chosen yet")}
                                </dd></div>
                                {e.candidate && <div><dt>{appText("Your response")}</dt><dd>{appText(label(e.candidate.response))}</dd></div>}
                                <div><dt>{appText("Submitted")}</dt><dd>{date(e.createdAt, appLocale)} {appText("IST")}</dd></div>
                              </dl>
                              <Link className="inline-link hiring-enquiry-help" href={`/support?request=${e.id}`}>{appText("Help and case progress for this enquiry")}</Link>
                            </details>
                            <div className="hiring-enquiry-actions">
                            {e.candidate ? (
                              <>
                                <p className="hiring-next">
                                  {e.candidate.response !== "PENDING"
                                    ? appText(
                                        "Your response is recorded. The family reviews their choice and opens hiring terms. Check Teaching arrangements to review and confirm any shared terms.",
                                      )
                                    : !e.candidate.eligible
                                      ? appText(
                                          "Current fit could not be confirmed. Refresh or review your availability before responding.",
                                        )
                                      : appText(
                                          "Review the learner’s needs before expressing interest or declining.",
                                        )}
                                </p>
                                <FilterButton
                                  accent={needsReply}
                                  disabled={
                                    locked ||
                                    !!query.error ||
                                    !e.candidate.eligible ||
                                    e.candidate.response !== "PENDING"
                                  }
                                  onClick={() => {
                                    setSelected(e);
                                    setAck(false);
                                    setResponse("ACCEPTED");
                                  }}
                                >
                                  {appText("Review opportunity response")}
                                </FilterButton>
                              </>
                            ) : guardian ? (
                              <Link
                                className="inline-link"
                                href={`/dashboard/requests?request=${e.id}`}
                              >
                                {appText("Open enquiry & teacher options")}<ArrowRight size={14} aria-hidden="true" />
                              </Link>
                            ) : (
                              <p className="hiring-next">
                                {appText(
                                  "Review your current learning permissions and open your teacher choices.",
                                )}{" "}
                              </p>
                            )}
                            </div>
                          </article>
                          );
                        })}
                      </div>
                    )}
                  </TabsContent>
                  <TabsContent value="ARRANGEMENTS" className="hiring-arrangements-panel">
                    <header className="hiring-arrangements-heading"><div>
                    <h3>
                      {student
                        ? appText("Your teacher arrangements")
                        : appText(guardian ? "Your tuitions" : "Your teaching arrangements")}
                      <span className="hiring-total">{appText("{0} total", [String(data.counts.arrangements ?? data.arrangements.length)])}</span>
                    </h3>
                    <p className="care-help">{appText("Open an arrangement to confirm the tuition, see the first class date and track classes.")}</p>
                    </div><InfoTooltip label={appText("About monthly hiring")} items={[appText("Mutual monthly confirmation does not confirm service start, attendance or payment.")]}/></header>
                    {!data.arrangements.length ? (
                      <section className="hiring-empty-state">
                        <h4>{appText(teacher ? "No arrangement recorded yet" : "No tuition yet")}</h4>
                        <p>
                          {teacher
                            ? appText(
                                "Your assigned enquiries are the next place to review.",
                              )
                            : appText(
                                "A tuition appears here once a teacher accepts your request. Start by finding a teacher.",
                              )}
                        </p>
                        {!teacher && <Link className="inline-link" href="/teachers">{appText("Find a teacher")}<ArrowRight size={14} aria-hidden="true" /></Link>}
                      </section>
                    ) : (
                      <div className="hiring-enquiry-list hiring-arrangement-list">
                        {data.arrangements.map((p) => {
                          const confirmed = p.guardianAccepted && p.teacherAccepted, started = p.guardianStarted && p.teacherReceiptConfirmed;
                          const stateLabel = p.status === "CLOSED" ? "Closed" : started || p.status === "ACTIVE" ? "Active" : confirmed ? "Terms confirmed" : "Terms pending";
                          const tone = p.status === "CLOSED" ? "neutral" : started || p.status === "ACTIVE" ? "success" : confirmed ? "accent" : "warning";
                          const rowLocked = !!monthlyLockedId && monthlyLockedId === p.id;
                          return (
                          <article className="hiring-enquiry hiring-arrangement" key={p.id} aria-label={appText("Arrangement with {0}", [p.teacher.name])}>
                            <details className="hiring-enquiry-fold">
                              <summary className="hiring-enquiry-top" onClick={(event) => { if (rowLocked) event.preventDefault(); }}>
                                <span className="hiring-enquiry-avatar" aria-hidden="true">{p.teacher.name.slice(0, 1).toUpperCase()}</span>
                                <span className="hiring-enquiry-title">
                                  <strong>{p.teacher.name}</strong>
                                  <small>{p.learner.alias} · {appCurriculum(p.subject)}</small>
                                </span>
                                <span className="hiring-enquiry-facts">
                                  <span>{p.mode === "HOME" ? appText("At home") : appText("Online")}</span>
                                  {p.monthlyPaise !== undefined && <span>{appText("{0}/month", [money(p.monthlyPaise, appLocale)])}</span>}
                                  {(started || recorded[p.id]) && <span className="arrangement-start-badge">{appText("Classes started")}</span>}
                                </span>
                                <StatusBadge label={appText(stateLabel)} tone={tone} icon={p.status === "CLOSED" || started ? CircleCheck : Clock3} />
                                <ChevronDown className="hiring-enquiry-chevron" size={18} aria-hidden="true" />
                              </summary>
                              <div className="hiring-arrangement-body">
                                <MonthlyHiring session={session} kind="PLACEMENT" id={p.id}
                                  disabled={!!selected || decision.locked || !!query.error || query.isFetching || !!monthlyLockedId && monthlyLockedId !== p.id}
                                  onLockChange={monthlyLock} onClassRecordedChange={(value) => setRecorded((r) => (!!r[p.id] === value ? r : { ...r, [p.id]: value }))} />
                              </div>
                            </details>
                            <div className="hiring-enquiry-actions hiring-arrangement-links">
                              <Link className="inline-link" href={minimumHref("PLACEMENT", p.id)}>{appText("Minimum tuition and start confirmations")}</Link>
                              <Link className="inline-link" href={`/support?placement=${p.id}`}>{appText("Help and case progress")}</Link>
                              {guardian && <Link className="inline-link" href={`/dashboard/arrangements?placement=${p.id}`}>{appText("Support or replacement")}<ArrowRight size={14} aria-hidden="true" /></Link>}
                            </div>
                          </article>
                          );
                        })}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
                {(data.nextCursor || cursors.length > 0) && (
                  <div className="hiring-pagination">
                    <span className="hiring-pagination-label">{(() => {
                      const shown = section === "ARRANGEMENTS" ? data.arrangements.length : data.enquiries.length, from = cursors.length * 5 + (shown ? 1 : 0);
                      const total = section === "ARRANGEMENTS" ? data.counts.arrangements ?? shown : data.counts.enquiries;
                      return appText("Showing {0}–{1} of {2} · page {3}", [String(from), String(cursors.length * 5 + shown), String(total), String(cursors.length + 1)]);
                    })()}</span>
                    <FilterButtonGroup>
                      <FilterButton
                        disabled={locked || query.isFetching || !!query.error || !cursors.length}
                        onClick={() => setCursors((v) => v.slice(0, -1))}
                      >
                        <ChevronLeft size={16} aria-hidden="true" />{appText("Previous")}
                      </FilterButton>
                      <FilterButton
                        accent
                        disabled={locked || query.isFetching || !!query.error || !data.nextCursor}
                        onClick={() => setCursors((v) => [...v, data.nextCursor!])}
                      >
                        {appText("Next")}<ChevronRight size={16} aria-hidden="true" />
                      </FilterButton>
                    </FilterButtonGroup>
                  </div>
                )}
              </section>
              {selected?.candidate && (
                <section
                  className="care-card hiring-response"
                  aria-label={appText("Opportunity response review")}
                >
                  <h3>{appText("Review your response")}</h3>
                  <p>
                    {appCurriculum(selected.subject)} ·{" "}
                    {appText(educationLabel(selected.learner))} ·{" "}
                    {selected.mode === "HOME"
                      ? appText("At home")
                      : appText("Online")}{" "}
                    · {appCurriculum(selected.language)}
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!ack) {
                        decision.invalid(
                          "Acknowledge the effect before responding.",
                        );
                        return;
                      }
                      void decision.run({
                        path: `/candidates/${selected.candidate!.id}/responses`,
                        body: {
                          response,
                          expectedVersion: selected.candidate!.version,
                        },
                        message: "Your opportunity response was recorded.",
                        onSaved: () => {
                          setSelected(null);
                          setAck(false);
                        },
                      });
                    }}
                  >
                    <div className="field">
                      <label htmlFor="opportunity-response">
                        {appText("Your response")}{" "}
                      </label>
                      <select
                        id="opportunity-response"
                        value={response}
                        disabled={decision.locked}
                        onChange={(e) => {
                          setResponse(e.target.value);
                          setAck(false);
                        }}
                      >
                        <option value="ACCEPTED">
                          {appText("I’m interested in this enquiry")}{" "}
                        </option>
                        <option value="DECLINED">
                          {appText("Decline this opportunity")}{" "}
                        </option>
                      </select>
                    </div>
                    <p className="hiring-next">
                      {response === "ACCEPTED"
                        ? appText(
                            "This records your interest. It does not hire you, create a lesson or confirm payment.",
                          )
                        : appText(
                            "This records a decline for this opportunity. The family may consider another teacher.",
                          )}
                    </p>
                    <label className="care-ack">
                      <input
                        type="checkbox"
                        checked={ack}
                        disabled={decision.locked}
                        onChange={(e) => setAck(e.target.checked)}
                      />{" "}
                      {appText("I understand and confirm this response.")}{" "}
                    </label>
                    <div className="action-row">
                      <Button type="submit" disabled={!ack || decision.locked}>
                        {appText("Confirm opportunity response")}{" "}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={decision.locked}
                        onClick={() => setSelected(null)}
                      >
                        {appText("Cancel review")}{" "}
                      </Button>
                    </div>
                  </form>
                </section>
              )}
              {decision.conflict && !decision.uncertain && (
                <RefreshButton
                  variant="outline"
                  disabled={decision.busy}
                  onClick={() => decision.reload()}
                 label={section === "ARRANGEMENTS"
                    ? appText("Reload current hiring terms")
                    : appText("Reload current enquiries")} />
              )}
              <section className="care-card hiring-help">
                <div className="overview-card-art is-lavender" aria-hidden="true"><LifeBuoy size={30} /></div>
                <h3>{appText("When you need a hand")}</h3>
                <p>
                  {appText(
                    "Questions about teacher fit, a stalled enquiry or an existing arrangement? Contact support. Safety concerns can be reported at any time.",
                  )}{" "}
                </p>
                <Link href="/support" className="inline-link">
                  {appText("Get help & safety support")}{" "}
                </Link>
                {!student && (
                  <Link href="/dashboard/privacy" className="inline-link">
                    {appText("Review your privacy requests")}{" "}
                  </Link>
                )}
              </section>
              </div><aside className="hiring-side-column" aria-label={appText("Profile and help")}>
              {teacher && (
                <section className="care-card hiring-profile">
                  <div className="overview-card-art is-teal" aria-hidden="true"><GraduationCap size={34} /></div>
                  <div className="hiring-section-heading">
                    <h3>{appText("Your teaching application")}</h3>
                    <Link href="/onboarding/teacher" className="inline-link">
                      {appText("Review profile & evidence")}{" "}
                    </Link>
                  </div>
                  {data.profile ? (
                    <>
                      <strong>{data.profile.name}</strong>
                      <p>
                        {data.profile.subjects
                          .map((value) => appCurriculum(value))
                          .join(" & ")}
                      </p>
                      <dl className="hiring-details">
                        <div>
                          <dt>{appText("Application status")}</dt>
                          <dd>{appText(label(data.profile.status))}</dd>
                        </div>
                        <div>
                          <dt>{appText("Screening evidence")}</dt>
                          <dd>
                            {data.profile.screeningComplete &&
                            data.profile.screeningValidUntil &&
                            new Date(data.profile.screeningValidUntil) >
                              new Date()
                              ? appText("Recorded and current")
                              : appText("Pending or needs renewal")}
                          </dd>
                        </div>
                        <div>
                          <dt>{appText("Fee terms")}</dt>
                          <dd>
                            {data.profile.feeTermsAccepted
                              ? appText("Acceptance recorded")
                              : appText("Acceptance pending")}
                          </dd>
                        </div>
                      </dl>
                      <TeacherDashboardProfile session={session} />
                      <p className="care-help">
                        {appText(
                          "Approval, current screening and fit are required for an actionable enquiry. A profile status is not a guarantee of teaching work.",
                        )}{" "}
                      </p>
                    </>
                  ) : (
                    <p>
                      {appText(
                        "No teaching application yet. Create your profile and provide evidence to join the review process.",
                      )}{" "}
                    </p>
                  )}
                </section>
              )}
              {(guardian || student) && (
                <Link href="/dashboard/learners" className="button secondary profile-access-link">
                  {guardian
                    ? appText("Add or view education profiles")
                    : appText("View education profile")}
                </Link>
              )}
              {data.learners.length > 0 && (
                <section className="care-card hiring-learners-card" aria-labelledby="hiring-learners-title">
                  <header className="hiring-learners-head">
                    <h3 id="hiring-learners-title">
                      {student ? appText("Your learner profile") : appText("Your learners")}
                      {!student && <span className="hiring-total">{data.learnersLimited ? appText("20+ total") : appText("{0} total", [String(data.learners.length)])}</span>}
                    </h3>
                    {guardian && <Link href="/dashboard/family" className="inline-link">{appText("Permissions")}<ArrowRight size={14} aria-hidden="true" /></Link>}
                  </header>
                  <ul className="hiring-learners">
                    {(showAllLearners ? data.learners : data.learners.slice(0, 5)).map((c) => (
                      <li key={c.id}>
                        <span className="hiring-learner-avatar" aria-hidden="true">{c.alias.slice(0, 1).toUpperCase()}</span>
                        <div className="hiring-learner-main">
                          <strong>{c.alias}</strong>
                          <small>{[appText(educationLabel(c)), c.schoolName].filter(Boolean).join(" · ")}</small>
                          {!!c.schoolSubjects?.length && (
                            <span className="hiring-learner-subjects" aria-label={appText("{0} class subjects: {1}", [String(c.schoolSubjects.length), c.schoolSubjects.map((value) => appText(value)).join(", ")])}>
                              {c.schoolSubjects.slice(0, 3).map((value) => <span key={value}>{appText(value)}</span>)}
                              {c.schoolSubjects.length > 3 && <span>+{c.schoolSubjects.length - 3}</span>}
                            </span>
                          )}
                        </div>
                        {guardian && (
                          <Link href={`/dashboard/family?learner=${c.id}`} className="hiring-learner-access" aria-label={appText("Manage") + " " + c.alias + appText("’s access")}>
                            <ShieldCheck size={14} aria-hidden="true" />{appText("Access")}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                  {data.learners.length > 5 && (
                    <button type="button" className="hiring-learners-more" aria-expanded={showAllLearners} onClick={() => setShowAllLearners(!showAllLearners)}>
                      {showAllLearners ? appText("Show fewer") : appText("Show all {0}", [String(data.learners.length)])}
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                  )}
                  {data.learnersLimited && (
                    <p className="care-help">
                      {appText(
                        "Showing the first 20 learner profiles. Open learner permissions to review the family list.",
                      )}{" "}
                    </p>
                  )}
                </section>
              )}

              </aside></div>
            </>
          )}
        </>
      )}
    </div>
  );
}
function AdminQueues({
  operations: o,
}: {
  operations: NonNullable<View["operations"]>;
}) {
  const { appText, appError, appLocale, appCurriculum } = useAppTranslation();

  return (
    <>
      <div className="hiring-admin-grid">
        {[
          [
            "Enquiry & matching queues",
            "/dashboard/matching",
            "Review matching",
            o.requests.map((r) => ({
              label: `${appText(label(r.status))} · ${appText(label(r.matchStatus))}`,
              count: r.count,
            })),
          ],
          [
            "Teacher screening",
            "/dashboard/review",
            "Review teacher evidence",
            o.teachers.map((r) => ({
              label: appText(label(r.status)),
              count: r.count,
            })),
          ],
          [
            "Arrangement states",
            "/dashboard/reports",
            "Open operational reports",
            o.arrangements.map((r) => ({
              label: appText(label(r.status)),
              count: r.count,
            })),
          ],
        ].map(([title, href, action, rows]) => (
          <section className="care-card" key={title as string}>
            <h3>{appText(title as string)}</h3>
            {(rows as { label: string; count: number }[]).length ? (
              <dl className="hiring-details">
                {(rows as { label: string; count: number }[]).map((r) => (
                  <div key={r.label}>
                    <dt>{appText(r.label)}</dt>
                    <dd>{r.count}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>{appText("No recorded items in this queue.")}</p>
            )}
            <Link className="inline-link" href={href as string}>
              {appText(action as string)}
            </Link>
          </section>
        ))}
      </div>
      <section className="care-card">
        <h3>{appText("Attention & governance")}</h3>
        <dl className="hiring-details">
          <div>
            <dt>{appText("Open support cases")}</dt>
            <dd>{o.openSupport}</dd>
          </div>
          <div>
            <dt>{appText("Pending privacy requests")}</dt>
            <dd>{o.pendingPrivacy}</dd>
          </div>
          <div>
            <dt>{appText("Unprocessed jobs with five or more attempts")}</dt>
            <dd>{o.failedJobs}</dd>
          </div>
        </dl>
        <div className="hiring-links">
          <Link href="/dashboard/support" className="inline-link">
            {appText("Review support & disputes")}{" "}
          </Link>
          <Link href="/dashboard/admin" className="inline-link">
            {appText("Privacy, people, controls & audit")}{" "}
          </Link>
          <Link href="/dashboard/finance" className="inline-link">
            {appText("Inspect financial records")}{" "}
          </Link>
          <Link href="/dashboard/security" className="inline-link">
            {appText("Authenticator & recovery")}{" "}
          </Link>
        </div>
        <p className="care-help">
          {appText(
            "Queue counts describe recorded state. They do not establish screened supply availability, financial settlement or a live release. Sensitive grants and commercial editing retain their separate approval requirements.",
          )}{" "}
        </p>
      </section>
    </>
  );
}
