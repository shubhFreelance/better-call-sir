"use client";
import { useState } from "react";
import { type Session, type components } from "@bcs/api-client";
import { CircleCheck, CircleX, Clock3, Eye, FileCheck, Gavel, Info, Monitor, Smartphone } from "lucide-react";
import { useAppTranslation } from "./locale";
import { useHistory, HistoryPages } from "./history";
import { Notice } from "./tuition-workflow";
import { GuardianDocumentPreview } from "./guardian-document-preview";
import { PageBanner } from "../components/ui/page-banner";
import { RefreshButton } from "../components/ui/refresh-button";
import { StatusBadge } from "../components/ui/status-controls";
import { InfoTooltip } from "../components/ui/info-tooltip";
type View = components["schemas"]["EvidenceView"];
type Page = components["schemas"]["EvidenceViewPage"];
type Log = components["schemas"]["EvidenceAccessLog"];
type Decisions = components["schemas"]["GuardianVerificationDecisions"];
const when = (v: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
const decisionNames: Record<string, string> = { APPROVED: "Approved", REJECTED: "Rejected", CHANGES_REQUESTED: "Changes requested", REVOKED: "Revoked" };

/** Whether a scan was really looked at: the image loaded and the preview was closed normally. */
function viewState(v: View): [string, "success" | "warning" | "neutral", typeof Info] {
  if (!v.closedAt) return ["Close not recorded", "neutral", Info];
  return v.imageLoaded ? ["Viewed fully", "success", CircleCheck] : ["Image did not load", "warning", CircleX];
}
const duration = (seconds: number) => seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
function ViewRow({ v, all }: { v: View; all: boolean }) {
  const { appText, appLocale } = useAppTranslation();
  const [label, tone, icon] = viewState(v), decision = v.verification.decidedBy, decidedAt = v.verification.decidedAt;
  const Device = /Android|iOS/.test(v.browser) ? Smartphone : Monitor;
  return (
    <article className="evidence-view-row">
      <div className="evidence-view-who">
        <h4>{v.verification.learnerName ?? appText("Deleted learner")}</h4>
        <p>{appText("Guardian: {0}", [v.verification.guardianName ?? appText("Deleted guardian")])}</p>
        <div className="evidence-view-chips">
          {decision && decidedAt
            ? <span className="evidence-view-chip"><Gavel size={12} aria-hidden="true" />{appText("{0} by {1} · {2}", [appText(decisionNames[v.verification.status ?? ""] ?? v.verification.status ?? ""), decision.name ?? appText("Former staff"), when(decidedAt, appLocale)])}</span>
            : <span className="evidence-view-chip" data-tone="muted">{appText("No decision recorded yet")}</span>}
          {decidedAt && new Date(v.openedAt) > new Date(decidedAt) && (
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
        <StatusBadge label={appText(label)} tone={tone} icon={icon} />
        {all && v.verification.currentEvidence && <GuardianDocumentPreview evidenceId={v.evidenceId} learnerName={v.verification.learnerName ?? ""} />}
      </div>
    </article>
  );
}
function Summary({ summary }: { summary: Page["summary"] }) {
  const { appText } = useAppTranslation();
  return (
    <dl className="evidence-view-summary">
      <div><Eye size={18} aria-hidden="true" /><dt>{appText("Scans opened")}</dt><dd>{summary.views}</dd></div>
      <div><FileCheck size={18} aria-hidden="true" /><dt>{appText("Requests reviewed")}</dt><dd>{summary.requests}</dd></div>
      <div><CircleCheck size={18} aria-hidden="true" /><dt>{appText("Viewed fully")}</dt><dd>{summary.completed}</dd></div>
    </dl>
  );
}

/** The signed-in staff member's own record of which guardian report scans they opened. */
export function MyEvidenceViews({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  const history = useHistory<Page>({ queryKey: ["evidence-views", session.account.id], path: "/staff/evidence-views?limit=20" });
  return (
    <section className="staff-workspace evidence-views">
      <PageBanner icon={Eye} title={appText("Scans you reviewed")} description={appText("Every guardian report scan you opened, with the time, how long it stayed open and the browser used. This record cannot be edited.")} />
      <header className="evidence-view-heading">
        <div>
          <h3>{appText("Your scan history")}</h3>
          <p>{appText("“Viewed fully” means the image loaded and you closed the preview normally.")}</p>
        </div>
        {history.data && <Summary summary={history.data.summary} />}
      </header>
      {history.isPending && <p role="status">{appText("Loading scan history…")}</p>}
      {history.error && <Notice error>{appText("Scan history could not be loaded.")}</Notice>}
      {history.data && !history.data.items.length && <p className="staff-empty">{appText("You have not opened any guardian report scans yet.")}</p>}
      {history.data?.items.map((v) => <ViewRow key={v.id} v={v} all={false} />)}
      {!!history.loadedCount && <HistoryPages label={appText("Scan history pages")} history={history} />}
    </section>
  );
}

/** Super admin: every staff opening of a report scan and every relationship decision. */
export function EvidenceAccessLog({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  const [viewer, setViewer] = useState("");
  const log = useHistory<Log>({ queryKey: ["evidence-access-log", session.account.id, viewer], path: "/admin/evidence-views?limit=20" + (viewer ? "&viewerId=" + viewer : "") });
  const decisions = useHistory<Decisions>({ queryKey: ["guardian-decisions", session.account.id], path: "/admin/guardian-verification-decisions?limit=20" });
  if (!session.account.superAdmin) return <Notice>{appText("Only a super admin can see every staff member's evidence access.")}</Notice>;
  return (
    <section className="staff-workspace admin-pane evidence-views" aria-label={appText("Evidence access")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("Who opened which scan")}</h3>
          <p>{appText("Every staff opening of a guardian report scan and every relationship decision, with time and browser. Records cannot be edited or deleted.")}</p>
        </div>
        <RefreshButton label={appText("Refresh evidence access")} disabled={log.isFetching || decisions.isFetching} onClick={() => { log.restart(); decisions.restart(); }} />
      </header>
      <div className="staff-list-heading">
        <div>
          <h4>{appText("Scan openings")}</h4>
          <p>{appText("Choose a staff member to see only their openings.")}</p>
        </div>
        <label className="evidence-view-filter">
          {appText("Staff member")}
          <select value={viewer} onChange={(e) => setViewer(e.target.value)}>
            <option value="">{appText("Everyone")}</option>
            {log.data?.viewers.map((p) => (
              <option key={p.id} value={p.id}>{appText("{0} · {1} scans", [p.name ?? appText("Former staff"), String(p.views)])}</option>
            ))}
          </select>
        </label>
      </div>
      {log.isPending && <p role="status">{appText("Loading evidence access…")}</p>}
      {log.error && <Notice error>{appText("Evidence access could not be loaded.")}</Notice>}
      {log.data && <div className="evidence-view-heading"><Summary summary={log.data.summary} /></div>}
      {log.data && !log.data.items.length && <p className="staff-empty">{appText("No scan openings recorded yet.")}</p>}
      {log.data?.items.map((v) => <ViewRow key={v.id} v={v} all />)}
      {!!log.loadedCount && <HistoryPages label={appText("Evidence access pages")} history={log} />}
      <div className="staff-list-heading">
        <div>
          <h4>{appText("Relationship decisions")}</h4>
          <p>{appText("Who approved, rejected or revoked each guardian relationship, and when.")}</p>
        </div>
      </div>
      {decisions.error && <Notice error>{appText("Decisions could not be loaded.")}</Notice>}
      {decisions.data && !decisions.data.items.length && <p className="staff-empty">{appText("No relationship decisions recorded yet.")}</p>}
      {decisions.data?.items.map((d) => (
        <article key={d.id} className="evidence-view-row evidence-decision-row">
          <div>
            <h4>{d.learnerName ?? appText("Deleted learner")}</h4>
            <p>{appText("Guardian: {0}", [d.guardianName ?? appText("Deleted guardian")])}</p>
            <p className="evidence-view-meta">
              <strong>{d.staff.name ?? appText("Former staff")}</strong> · {appText("{0} IST", [when(d.decidedAt, appLocale)])}{d.browser && <> · {d.browser}</>}
            </p>
            <p className="evidence-view-meta">{d.reason}</p>
          </div>
          <div className="evidence-view-actions">
            <StatusBadge label={appText(decisionNames[d.decision])} tone={d.decision === "APPROVED" ? "success" : d.decision === "CHANGES_REQUESTED" ? "warning" : "danger"} icon={d.decision === "APPROVED" ? Gavel : d.decision === "CHANGES_REQUESTED" ? Clock3 : CircleX} />
          </div>
        </article>
      ))}
      {!!decisions.loadedCount && <HistoryPages label={appText("Decision pages")} history={decisions} />}
    </section>
  );
}
