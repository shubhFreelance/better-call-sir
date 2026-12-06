"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { type Session, type components } from "@bcs/api-client";
import { CircleCheck, CircleX, Clock3, Download, Eye, FileCheck, Gavel, Info, Monitor, Smartphone, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { useHistory, HistoryPages } from "./history";
import { Notice } from "./tuition-workflow";
import { GuardianDocumentPreview } from "./guardian-document-preview";
import { PageBanner } from "../components/ui/page-banner";
import { StatusBadge } from "../components/ui/status-controls";
import { InfoTooltip } from "../components/ui/info-tooltip";
import { PrivateDocumentPreview } from "../components/ui/private-document-preview";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
type View = components["schemas"]["EvidenceView"];
type Page = components["schemas"]["EvidenceViewPage"];
type Log = components["schemas"]["EvidenceAccessLog"];
type Decisions = components["schemas"]["GuardianVerificationDecisions"];
type Subject = "GUARDIAN" | "TEACHER";
const when = (v: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
const label = (s: string) => s.toLowerCase().replaceAll("_", " ").replace(/^./, (v) => v.toUpperCase());
const duration = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);
/** Wording that differs between guardian report scans and teacher screening documents; the layout is shared. */
const copy = {
  GUARDIAN: { tab: "Guardians", opened: "Scans opened", reviewed: "Requests reviewed", empty: "You have not opened any guardian report scans yet.", noun: "guardian report scans" },
  TEACHER: { tab: "Teachers", opened: "Documents opened", reviewed: "Teachers reviewed", empty: "You have not opened any teacher documents yet.", noun: "teacher documents" },
} as const;
const subjectParam = (v: string | null): Subject => (v === "teachers" ? "TEACHER" : "GUARDIAN");

/** Whether a document was really looked at: it loaded and the preview was closed normally. PDFs are downloaded instead. */
function viewState(v: View): [string, "success" | "warning" | "neutral", LucideIcon] {
  if (v.mediaType === "application/pdf" && !v.closedAt) return ["Downloaded", "neutral", Download];
  if (!v.closedAt) return ["Close not recorded", "neutral", Info];
  return v.imageLoaded ? ["Viewed fully", "success", CircleCheck] : ["Image did not load", "warning", CircleX];
}
function ViewRow({ v, all }: { v: View; all: boolean }) {
  const { appText, appLocale } = useAppTranslation();
  const [state, tone, icon] = viewState(v), teacher = v.subject === "TEACHER";
  const Device = /Android|iOS/.test(v.browser) ? Smartphone : Monitor;
  return (
    <article className="evidence-view-row">
      <div className="evidence-view-who">
        <h4>{v.subjectName ?? appText(teacher ? "Removed teacher" : "Deleted learner")}</h4>
        <p>{teacher ? appText("Document: {0}", [appText(label(v.documentKind ?? "Document"))]) : appText("Guardian: {0}", [v.guardianName ?? appText("Deleted guardian")])}</p>
        <div className="evidence-view-chips">
          {v.decidedBy && v.decidedAt
            ? <span className="evidence-view-chip"><Gavel size={12} aria-hidden="true" />{appText("{0} by {1} · {2}", [appText(label(v.status ?? "Reviewed")), v.decidedBy.name ?? appText("Former staff"), when(v.decidedAt, appLocale)])}</span>
            : <span className="evidence-view-chip" data-tone="muted">{appText("No decision recorded yet")}</span>}
          {v.decidedAt && new Date(v.openedAt) > new Date(v.decidedAt) && (
            <span className="evidence-view-chip" data-tone="warning"><Clock3 size={12} aria-hidden="true" />{appText("Opened after the decision")}</span>
          )}
        </div>
      </div>
      <dl className="evidence-view-facts">
        {all && <div><dt>{appText("Opened by")}</dt><dd>{v.viewer.name ?? appText("Former staff")} <small>{appText(v.viewer.role === "ADMIN" ? "Administrator" : "Reviewer")}</small></dd></div>}
        <div><dt>{appText("Opened")}</dt><dd>{when(v.openedAt, appLocale)} <small>{appText("IST")}</small></dd></div>
        <div><dt>{appText("Time open")}</dt><dd>{v.secondsOpen === null ? "—" : duration(v.secondsOpen)}</dd></div>
        <div><dt>{appText("Browser")}</dt><dd className="evidence-view-browser"><Device size={14} aria-hidden="true" />{v.browser}{all && <InfoTooltip label={appText("Full browser details")} items={[v.userAgent || appText("Not reported")]} />}</dd></div>
      </dl>
      <div className="evidence-view-actions">
        <StatusBadge label={appText(state)} tone={tone} icon={icon} />
        {all && v.currentEvidence && (teacher
          ? <PrivateDocumentPreview evidenceId={v.evidenceId} mediaType={v.mediaType ?? "image/png"} kind={appText(label(v.documentKind ?? "Document"))} />
          : <GuardianDocumentPreview evidenceId={v.evidenceId} learnerName={v.subjectName ?? ""} />)}
      </div>
    </article>
  );
}
function Summary({ summary, subject }: { summary: Page["summary"]; subject: Subject }) {
  const { appText } = useAppTranslation();
  return (
    <dl className="evidence-view-summary">
      <div><Eye size={18} aria-hidden="true" /><dt>{appText(copy[subject].opened)}</dt><dd>{summary.views}</dd></div>
      <div><FileCheck size={18} aria-hidden="true" /><dt>{appText(copy[subject].reviewed)}</dt><dd>{summary.reviewed}</dd></div>
      <div><CircleCheck size={18} aria-hidden="true" /><dt>{appText("Viewed fully")}</dt><dd>{summary.completed}</dd></div>
    </dl>
  );
}
/** Guardians/Teachers tabs kept in the address so the sidebar sub-menu and the tabs stay in step. */
function SubjectTabs({ label: name, children }: { label: string; children: (subject: Subject) => React.ReactNode }) {
  const { appText } = useAppTranslation();
  const params = useSearchParams(), router = useRouter(), subject = subjectParam(params.get("subject"));
  return (
    <Tabs value={subject} onValueChange={(v) => { const next = new URLSearchParams(params); next.set("subject", v === "TEACHER" ? "teachers" : "guardians"); router.replace("?" + next.toString(), { scroll: false }); }}>
      <TabsList className="care-tabs evidence-view-tabs" aria-label={name}>
        {(["GUARDIAN", "TEACHER"] as const).map((s) => <TabsTrigger key={s} value={s}>{appText(copy[s].tab)}</TabsTrigger>)}
      </TabsList>
      {(["GUARDIAN", "TEACHER"] as const).map((s) => <TabsContent key={s} value={s}>{subject === s && children(s)}</TabsContent>)}
    </Tabs>
  );
}

function MyHistory({ session, subject }: { session: Session; subject: Subject }) {
  const { appText } = useAppTranslation();
  const history = useHistory<Page>({ queryKey: ["evidence-views", session.account.id, subject], path: "/staff/evidence-views?limit=20&subject=" + subject });
  return (
    <div className="evidence-view-list">
      <header className="evidence-view-heading">
        <div>
          <h3>{appText(subject === "TEACHER" ? "Teacher documents you opened" : "Guardian scans you opened")}</h3>
          <p>{appText("“Viewed fully” means the document loaded and you closed the preview normally.")}</p>
        </div>
        {history.data && <Summary summary={history.data.summary} subject={subject} />}
      </header>
      {history.isPending && <p role="status">{appText("Loading scan history…")}</p>}
      {history.error && <Notice error>{appText("Scan history could not be loaded.")}</Notice>}
      {history.data && !history.data.items.length && <p className="staff-empty">{appText(copy[subject].empty)}</p>}
      {history.data?.items.map((v) => <ViewRow key={v.id} v={v} all={false} />)}
      {!!history.loadedCount && <HistoryPages label={appText("Scan history pages")} history={history} />}
    </div>
  );
}
/** Staff see their own record of opened guardian scans and teacher documents; super admins see every staff member's, with decisions. */
export function MyEvidenceViews({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  const all = !!session.account.superAdmin;
  return (
    <section className="staff-workspace evidence-views">
      <PageBanner icon={Eye} title={appText(all ? "Scans reviewed by staff" : "Scans you reviewed")} description={appText(all
        ? "Every guardian report scan and teacher document any staff member opened, who approved what, when and in which browser. These records cannot be edited."
        : "Every guardian report scan and teacher document you opened, with the time, how long it stayed open and the browser used. This record cannot be edited.")} />
      <SubjectTabs label={appText(all ? "Scans reviewed by staff" : "Scans you reviewed")}>{(subject) => all ? <AccessLog session={session} subject={subject} /> : <MyHistory session={session} subject={subject} />}</SubjectTabs>
    </section>
  );
}

function AccessLog({ session, subject }: { session: Session; subject: Subject }) {
  const { appText, appLocale } = useAppTranslation();
  const [viewer, setViewer] = useState("");
  const log = useHistory<Log>({ queryKey: ["evidence-access-log", session.account.id, subject, viewer], path: "/admin/evidence-views?limit=20&subject=" + subject + (viewer ? "&viewerId=" + viewer : "") });
  const decisions = useHistory<Decisions>({ queryKey: ["evidence-decisions", session.account.id, subject], path: "/admin/guardian-verification-decisions?limit=20&subject=" + subject });
  const teacher = subject === "TEACHER";
  return (
    <div className="evidence-view-list">
      <div className="staff-list-heading">
        <div>
          <h4>{appText(teacher ? "Teacher document openings" : "Scan openings")}</h4>
          <p>{appText("Choose a staff member to see only their openings.")}</p>
        </div>
        <label className="evidence-view-filter">
          {appText("Staff member")}
          <select value={viewer} onChange={(e) => setViewer(e.target.value)}>
            <option value="">{appText("Everyone")}</option>
            {log.data?.viewers.map((p) => <option key={p.id} value={p.id}>{appText("{0} · {1} opened", [p.name ?? appText("Former staff"), String(p.views)])}</option>)}
          </select>
        </label>
      </div>
      {log.isPending && <p role="status">{appText("Loading evidence access…")}</p>}
      {log.error && <Notice error>{appText("Evidence access could not be loaded.")}</Notice>}
      {log.data && <div className="evidence-view-heading"><Summary summary={log.data.summary} subject={subject} /></div>}
      {log.data && !log.data.items.length && <p className="staff-empty">{appText("No openings recorded yet.")}</p>}
      {log.data?.items.map((v) => <ViewRow key={v.id} v={v} all />)}
      {!!log.loadedCount && <HistoryPages label={appText("Evidence access pages")} history={log} />}
      <div className="staff-list-heading">
        <div>
          <h4>{appText(teacher ? "Teacher screening decisions" : "Relationship decisions")}</h4>
          <p>{appText(teacher ? "Who approved, rejected or suspended each teacher, and when." : "Who approved, rejected or revoked each guardian relationship, and when.")}</p>
        </div>
      </div>
      {decisions.error && <Notice error>{appText("Decisions could not be loaded.")}</Notice>}
      {decisions.data && !decisions.data.items.length && <p className="staff-empty">{appText("No decisions recorded yet.")}</p>}
      {decisions.data?.items.map((d) => (
        <article key={d.id} className="evidence-view-row evidence-decision-row">
          <div className="evidence-view-who">
            <h4>{d.subjectName ?? appText(teacher ? "Removed teacher" : "Deleted learner")}</h4>
            {!teacher && <p>{appText("Guardian: {0}", [d.guardianName ?? appText("Deleted guardian")])}</p>}
            <p><strong>{d.staff.name ?? appText("Former staff")}</strong> · {when(d.decidedAt, appLocale)} {appText("IST")}{d.browser && <> · {d.browser}</>}</p>
            <p>{d.reason}</p>
          </div>
          <div className="evidence-view-actions">
            <StatusBadge label={appText(label(d.decision))} tone={d.decision === "APPROVED" ? "success" : d.decision === "CHANGES_REQUESTED" ? "warning" : "danger"} icon={d.decision === "APPROVED" ? Gavel : d.decision === "CHANGES_REQUESTED" ? Clock3 : CircleX} />
          </div>
        </article>
      ))}
      {!!decisions.loadedCount && <HistoryPages label={appText("Decision pages")} history={decisions} />}
    </div>
  );
}
/** Super admin: every staff opening of a guardian scan or teacher document, and every decision. */
export function EvidenceAccessLog({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  if (!session.account.superAdmin) return <Notice>{appText("Only a super admin can see every staff member's evidence access.")}</Notice>;
  return (
    <section className="staff-workspace admin-pane evidence-views" aria-label={appText("Evidence access")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("Who opened which document")}</h3>
          <p>{appText("Every staff opening of a guardian report scan or teacher document, and every decision, with time and browser. Records cannot be edited or deleted.")}</p>
        </div>
      </header>
      <SubjectTabs label={appText("Evidence access")}>{(subject) => <AccessLog session={session} subject={subject} />}</SubjectTabs>
    </section>
  );
}
