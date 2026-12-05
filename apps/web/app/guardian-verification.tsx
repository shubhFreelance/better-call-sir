"use client";
import {StepProgress} from "../components/ui/step-progress";
import { RefreshButton } from "../components/ui/refresh-button";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GuardianSetup } from "./guardian-setup";
import { LearnerProfiles, EducationFields, checkEducation, educationValues } from "./learner-profiles";
import { InvitationRecovery } from "./invitation-recovery";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { Button } from "../components/ui/button";
import { FilterButton, FilterButtonGroup } from "../components/ui/filter-button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { useAppTranslation } from "./locale";
import { useHistory, HistoryPages } from "./history";
import { Feedback, Notice, useDecision } from "./tuition-workflow";
import { InfoTooltip } from "../components/ui/info-tooltip";
import { LearningManagementBadge } from "../components/ui/learning-management-badge";
import { StatusBadge } from "../components/ui/status-controls";
import { GuardianDocumentPreview } from "./guardian-document-preview";
import { CircleCheck, CircleX, Clock3, Eye, Info, LoaderCircle, Pencil, Plus, ShieldCheck, UploadCloud, UserPlus } from "lucide-react";
type Child = components["schemas"]["Child"];
type Verification = components["schemas"]["GuardianVerification"];
type Application = components["schemas"]["GuardianVerificationInput"];
type Invitation = components["schemas"]["GuardianVerificationInvitation"];
export const guardianManagementLabels: Record<string, string> = {
  GUARDIAN_ONLY: "Guardian manages everything",
  SHARED: "Guardian and student manage together",
  STUDENT_LED: "Student manages; guardian follows progress",
};
const statuses: Record<string, string> = {
  DRAFT: "Draft",
  PENDING: "Pending staff review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  REVOKED: "Revoked",
  DELETED: "Deleted",
};
const initialApplication = (): Application => ({
  guardianName: "",
  learnerName: "",
  relationship: "PARENT",
  ageBand: "UNDER_15",
  managementMode: "GUARDIAN_ONLY",
  studentEmail: null,
  acknowledgmentMethod: "STAFF_CALL",
  documentNamesGuardian: true,
  adultDeclaration: true,
  authorityDeclaration: true,
  verificationPermission: true,
  policyVersion: "guardian-verification-v1",
});
const editable = (r: Verification) =>
  ["DRAFT", "CHANGES_REQUESTED"].includes(r.status);
function StudentAccessGuidance({ learnerId, blocked = false }: { learnerId?: string; blocked?: boolean }) {
  const { appText } = useAppTranslation();
  return <ol className="guardian-student-access-options">
    <li><strong>{appText("Sign up or sign in")}</strong><span>{appText("Ask your child to use their own email and confirm the relationship. Enter that same email in this request.")}</span></li>
    <li><strong>{appText("Invitation code — after approval")}</strong><span>{appText("After approval and learner setup, share a student invitation code to link their account. This does not replace relationship confirmation.")}</span>
      {learnerId && !blocked ? <Button asChild variant="outline"><Link href={`/dashboard/family?learner=${encodeURIComponent(learnerId)}#student-invitation`}>{appText("Generate invitation code")}</Link></Button>
        : <Button type="button" variant="outline" disabled title={appText("Available after approval and learner setup")}>{appText("Generate invitation code")}</Button>}
    </li>
  </ol>;
}
/** One card for what a submitted verification is still waiting for. */
function PendingVerificationSteps({ record }: { record: Verification }) {
  const { appText } = useAppTranslation();
  const rows: [string, boolean, string][] = [
    ["Report safety check", record.scanStatus === "CLEARED", record.scanStatus === "CLEARED" ? "Done" : "Checking"],
    ["Student confirmation", !!record.studentAcknowledgedAt, record.studentAcknowledgedAt ? "Done" : record.acknowledgmentMethod === "STUDENT_ACCOUNT" ? "Waiting for sign-in" : "During the staff call"],
    ["Staff review", false, "Waiting"],
  ];
  return <section className="guardian-review-notice" aria-label={appText("Waiting for")}>
    <header><h4 aria-live="polite">{appText("Waiting for")}</h4>
      <InfoTooltip label={appText("Staff review")} items={[appText("Staff will review the report and relationship. If the guardian name is missing or does not match, a video or phone review is required.")]} />
    </header>
    <ul className="guardian-waiting-list">
      {rows.map(([label, done, state]) => <li key={label}><span>{appText(label)}</span><StatusBadge label={appText(state)} tone={done ? "success" : "warning"} icon={done ? CircleCheck : Clock3} /></li>)}
    </ul>
    <p>{appText(record.studentAcknowledgedAt ? "Your child's confirmation is saved. No need to confirm again." : record.acknowledgmentMethod === "STUDENT_ACCOUNT" ? "Ask your child to sign in with the email in this request and confirm you as their guardian." : "Your child must confirm the relationship during the staff video or phone call.")}</p>
    <small>{appText("When staff approve, {0}'s profile is created automatically and you are notified. You can explore teachers while waiting.", [record.learnerName])}</small>
  </section>;
}
export function GuardianVerificationWorkspace({
  session,
  onSessionChange,
  studentView = false,
}: {
  session: Session;
  onSessionChange: (s: Session) => void;
  studentView?: boolean;
}) {
  const { appText } = useAppTranslation();
  if (["ADMIN", "REVIEWER"].includes(session.account.role))
    return <VerificationQueue session={session} />;
  if (!["GUARDIAN", "STUDENT"].includes(session.account.role))
    return (
      <Notice error>
        {appText(
          "Use a guardian or student account for relationship verification.",
        )}
      </Notice>
    );
  return (
    <div className="guardian-verification-workspace">
      <StudentAcknowledgments
        session={session}
        onSessionChange={onSessionChange}
        studentView={studentView}
      />
      {session.account.role === "GUARDIAN" && !studentView && (
        <GuardianRequests session={session} onSessionChange={onSessionChange} />
      )}
    </div>
  );
}
function GuardianRequests({
  session,
  onSessionChange,
}: {
  session: Session;
  onSessionChange: (s: Session) => void;
}) {
  const { appText } = useAppTranslation(),
    heading = useRef<HTMLHeadingElement>(null),
    [selected, setSelected] = useState<Verification | "new" | null>(null),
    [prefill, setPrefill] = useState<Partial<Application>>({});
  // The signed-in guardian is the applicant; names stay editable to match the school report.
  const startNew = (learnerName = "") => {
    setPrefill({ guardianName: session.account.name.split(" · ")[0], learnerName });
    setSelected("new");
  };
  const params = useSearchParams();
  useEffect(() => { if (params.get("new") === "1") startNew(); }, [params]);
  const requestedId=params.get("request");
  const requested=useQuery({queryKey:["guardian-verification",session.account.id,requestedId],queryFn:({signal})=>api<Verification>("/guardian-verifications/"+requestedId,{signal}),enabled:!!requestedId&&/^[0-9a-f-]{36}$/i.test(requestedId),retry:false});
  useEffect(()=>{if(requested.data&&!requested.error)setSelected(requested.data);},[requested.data,requested.error]);
  const history = useHistory<{
    items: Verification[];
    nextCursor: string | null;
  }>({
    queryKey: ["guardian-verifications", session.account.id],
    path: "/guardian-verifications",
  });
  async function refresh() {
    const r = await history.refetch();
    if (r.error) throw new Error("Verification records could not be loaded.");
  }
  return (
    <div className="guardian-requests-layout">
    <section className="care-workspace guardian-requests">
      {requested.error && <Notice error>{appText("Verification records could not be loaded.")}</Notice>}
      <aside className="guardian-registration-note" role="note">
        <UserPlus size={20} aria-hidden="true" />
        <div>
          <strong>{appText("New students are registered here")}</strong>
          <p>{appText("This page is the only place to add a new student. There is no separate student sign-up for children: these three steps verify your relationship and create the student's profile.")}</p>
          <p>{appText("Your child then signs in with their own email to confirm you as their guardian, or joins with the invitation code you share after approval.")}</p>
        </div>
      </aside>
      <header className="staff-heading guardian-verification-intro">
        <div>
          <div className="guardian-verification-title">
          <h2 ref={heading} tabIndex={-1}>
            {appText("How to register a new student")}
          </h2>
          <InfoTooltip label={appText("How to register a new student")} items={[appText("Register each child separately. A child you have already verified does not need to be registered again.")]} />
          </div>
          <p>
            {appText(
              "Three short steps. When staff approve, the student's profile is created automatically and you are notified.",
            )}
          </p>
        </div>
        {!selected && (
          <FilterButton accent
            disabled={!!history.error || history.isPending}
            onClick={() => startNew()}
          >
            <Plus size={16} aria-hidden="true" />
            {appText("Register a new student")}
          </FilterButton>
        )}
      </header>
      {!selected && (
        <ol
          className="guardian-verification-steps"
          aria-label={appText("Guardian verification steps")}
        >
          {verificationSteps.map(([title, description], i) => (
            <li key={title}>
              <span aria-hidden="true">{i + 1}</span>
              <div>
                <strong>{appText(title)}</strong>
                <p>{appText(description)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {history.isPending && (
        <p role="status">{appText("Loading verification requests…")}</p>
      )}
      {history.error && (
        <Notice error>
          {appText("Verification records could not be loaded.")}
          <Button
            variant="outline"
            disabled={!!selected}
            onClick={() => history.refetch()}
          >
            {appText("Retry")}
          </Button>
        </Notice>
      )}
      {selected && (
        <OwnerVerification
          key={selected === "new" ? "new" : selected.id}
          initial={selected === "new" ? null : selected}
          prefill={selected === "new" ? prefill : undefined}
          session={session}
          queueUnavailable={!!history.error}
          refreshQueue={refresh}
          onSessionChange={onSessionChange}
          close={() => {
            setSelected(null);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        />
      )}
      {!history.error && !history.isPending && (
        <>
          <div className="guardian-verification-list">
            {!!history.loadedCount && (
              <h3>{appText("Your verification requests")}</h3>
            )}
            {!history.data?.items.length && !selected && (
              <p className="guardian-verification-ready">
                {appText(
                  "Ready to begin? Start guardian verification, then enter your name and the student’s name as shown on the school report.",
                )}
              </p>
            )}
            {history.data?.items.map((r) => (
              <article key={r.id} className="staff-person">
                <div>
                  <h3>
                    {r.status === "DELETED"
                      ? appText("Deleted learner")
                      : r.learnerName}
                  </h3>
                  <p>
                    {r.status === "DELETED"
                      ? appText("Deleted guardian")
                      : r.guardianName}{" "}
                    · {appText(statuses[r.status])}
                  </p>
                  <LearningManagementBadge label={appText(guardianManagementLabels[r.managementMode])} items={[appText("Relationship approval is separate from learning permission and profile setup.")]} />
                </div>
                <FilterButton
                  disabled={!!selected}
                  onClick={() => setSelected(r)}
                >
                  {appText("View verification")}
                </FilterButton>
              </article>
            ))}
          </div>
          {!!history.loadedCount && (
            <HistoryPages
              label={appText("Guardian verification history")}
              history={history}
              disabled={!!selected}
            />
          )}
        </>
      )}
    </section>
    <LearnerRoster
      session={session}
      verifications={history.error ? [] : history.data?.items ?? []}
      busy={!!selected}
      onOpen={(v) => setSelected(v)}
      onNew={startNew}
    />
    </div>
  );
}
type RosterState = "VERIFIED" | "PROFILE_NEXT" | "IN_PROGRESS" | "IN_REVIEW" | "NOT_RECORDED";
const roster: Record<RosterState, { badge: string; tone: "success" | "accent" | "warning" | "neutral"; detail: string }> = {
  VERIFIED: { badge: "Verified", tone: "success", detail: "You have already verified your relationship with {0}. You don't need to verify again." },
  PROFILE_NEXT: { badge: "Verified · profile next", tone: "accent", detail: "Your relationship with {0} is verified. Create their learner profile to continue." },
  IN_PROGRESS: { badge: "In progress", tone: "warning", detail: "Your verification for {0} is not submitted yet. Continue where you left off." },
  IN_REVIEW: { badge: "Waiting for staff review", tone: "warning", detail: "Staff are reviewing your relationship with {0}. You don't need to start again." },
  NOT_RECORDED: { badge: "Not verified", tone: "warning", detail: "Your relationship with {0} is not verified yet. Verify it before managing their learning." },
};
/** Every learner linked to this guardian, with whether their relationship is already verified. */
function LearnerRoster({ session, verifications, busy, onOpen, onNew }: {
  session: Session; verifications: Verification[]; busy: boolean; onOpen: (v: Verification) => void; onNew: (learnerName?: string) => void;
}) {
  const { appText } = useAppTranslation();
  const children = useQuery({
    queryKey: ["children", session.account.id],
    queryFn: ({ signal }) => api<{ items: Child[] }>("/children", { signal }),
    retry: false,
  });
  const [picked, setPicked] = useState<string | null>(null);
  const rows: { key: string; name: string; state: RosterState; verification?: Verification }[] = [
    ...(children.error ? [] : children.data?.items ?? []).map((c) => {
      const v = verifications.find((item) => item.learnerId === c.id);
      return { key: c.id, name: c.alias, state: (v?.status === "APPROVED" ? "VERIFIED" : "NOT_RECORDED") as RosterState, verification: v };
    }),
    ...verifications
      .filter((v) => !v.learnerId)
      .flatMap((v) => {
        const state: RosterState | null = v.status === "APPROVED" ? "PROFILE_NEXT" : v.status === "PENDING" ? "IN_REVIEW" : ["DRAFT", "CHANGES_REQUESTED"].includes(v.status) ? "IN_PROGRESS" : null;
        return state ? [{ key: v.id, name: v.learnerName, state, verification: v }] : [];
      }),
  ];
  return (
    <aside className="guardian-roster" aria-label={appText("Your learners")}>
      <h3>{appText("Your learners")}</h3>
      <p>{appText("Choose a learner to see whether your relationship is already verified.")}</p>
      {children.isPending && <p role="status">{appText("Loading learner profiles…")}</p>}
      {children.error && (
        <p role="alert">
          {appText("Learner profiles could not be loaded.")}{" "}
          <Button variant="outline" onClick={() => children.refetch()}>{appText("Retry")}</Button>
        </p>
      )}
      {!children.isPending && !rows.length && <p className="guardian-roster-empty">{appText("No learners yet. Verify your first learner to begin.")}</p>}
      <ul>
        {rows.map((r) => {
          const meta = roster[r.state], open = picked === r.key;
          return (
            <li key={r.key}>
              <button type="button" aria-expanded={open} onClick={() => setPicked(open ? null : r.key)}>
                <span>{r.name}</span>
                <StatusBadge label={appText(meta.badge)} tone={meta.tone} icon={r.state === "VERIFIED" || r.state === "PROFILE_NEXT" ? CircleCheck : r.state === "NOT_RECORDED" ? Info : Clock3} />
              </button>
              {open && (
                <div className="guardian-roster-detail" role="status">
                  <p>{appText(meta.detail, [r.name])}</p>
                  {(r.state === "VERIFIED" || r.state === "PROFILE_NEXT") && (
                    <Link className="inline-link" href="/dashboard/learners">
                      {appText(r.state === "VERIFIED" ? "Manage learner profile" : "Create learner profile")}
                    </Link>
                  )}
                  {r.state === "NOT_RECORDED" && (
                    <FilterButton accent disabled={busy} onClick={() => onNew(r.name)}>
                      {appText("Verify {0}", [r.name])}
                    </FilterButton>
                  )}
                  {(r.state === "IN_PROGRESS" || r.state === "IN_REVIEW") && r.verification && (
                    <FilterButton disabled={busy} onClick={() => onOpen(r.verification!)}>
                      {appText(r.state === "IN_PROGRESS" ? "Continue verification" : "View verification")}
                    </FilterButton>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <FilterButton accent disabled={busy} onClick={() => onNew()}>
        <Plus size={16} aria-hidden="true" />
        {appText("Register a new student")}
      </FilterButton>
      <p className="guardian-roster-note">{appText("Only new students need registering. Each student is verified once.")}</p>
    </aside>
  );
}
function ApplicationFields({
  value,
  setValue,
  disabled,
  children,
}: {
  children?: React.ReactNode;
  value: Application;
  setValue: (a: Application) => void;
  disabled: boolean;
}) {
  const { appText } = useAppTranslation();
  const set = <K extends keyof Application>(k: K, v: Application[K]) =>
    setValue({ ...value, [k]: v });
  return (
    <fieldset disabled={disabled} className="guardian-verification-fields">
      <legend>{appText("Relationship details")}</legend>
      {(
        <>
          <div className="guardian-verification-grid">
            <label>
              {appText("Guardian's full name")}
              <Input
                required
                maxLength={100}
                autoComplete="name"
                value={value.guardianName}
                onChange={(e) => set("guardianName", e.target.value)}
              />
            </label>
            <label>
              {appText("Learner's name on the school report")}
              <Input
                required
                maxLength={40}
                value={value.learnerName}
                onChange={(e) => set("learnerName", e.target.value)}
              />
            </label>
            <label>
              {appText("Your relationship")}
              <select
                value={value.relationship}
                onChange={(e) =>
                  set(
                    "relationship",
                    e.target.value as Application["relationship"],
                  )
                }
              >
                <option value="PARENT">{appText("Parent")}</option>
                <option value="SIBLING">{appText("Adult sibling")}</option>
                <option value="OTHER">
                  {appText("Other authorized adult")}
                </option>
              </select>
            </label>
            <label>
              {appText("Learner's age group")}
              <select
                value={value.ageBand}
                onChange={(e) =>
                  set("ageBand", e.target.value as Application["ageBand"])
                }
              >
                <option value="UNDER_15">{appText("Under 15")}</option>
                <option value="15_TO_17">{appText("15–17 years")}</option>
                <option value="18_PLUS">{appText("18 years or older")}</option>
              </select>
            </label>
          </div>
        </>
      )}
      {children}
      {(
        <fieldset className="guardian-management-options">
          <legend>{appText("Who should manage learning?")}</legend>
          {Object.entries(guardianManagementLabels).map(([mode, label]) => (
            <label key={mode} className="guardian-management-option">
              <input
                type="radio"
                name="guardian-management-mode"
                value={mode}
                checked={value.managementMode === mode}
                onChange={() =>
                  set("managementMode", mode as Application["managementMode"])
                }
              />
              <span>
                <strong>{appText(label)}</strong>
                <small>
                  {appText(
                    mode === "GUARDIAN_ONLY"
                      ? "The guardian makes learning and teacher choices."
                      : mode === "SHARED"
                        ? "Both can make learning and teacher choices."
                        : "The student makes everyday learning choices; the guardian keeps oversight.",
                  )}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {(
        <>
          <StudentAccessGuidance />
          <label>
            {appText("How will the student confirm this relationship?")}
            <select
              value={value.acknowledgmentMethod}
              onChange={(e) =>
                setValue({
                  ...value,
                  acknowledgmentMethod: e.target
                    .value as Application["acknowledgmentMethod"],
                  studentEmail:
                    e.target.value === "STAFF_CALL" ? null : value.studentEmail,
                })
              }
            >
              <option value="STAFF_CALL">
                {appText("During a staff video or phone review")}
              </option>
              <option value="STUDENT_ACCOUNT">
                {appText("Using the student's separate email account")}
              </option>
            </select>
          </label>
          {value.acknowledgmentMethod === "STUDENT_ACCOUNT" ? (
            <label>
              {appText("Student's email address")}
              <Input
                type="email"
                required
                maxLength={254}
                autoComplete="off"
                value={value.studentEmail || ""}
                onChange={(e) => set("studentEmail", e.target.value)}
              />
              <small>
                {appText(
                  "Use your child's own email, even if they still need to sign up. They sign in and confirm or decline this relationship. Do not enter your own email.",
                )}
              </small>
            </label>
          ) : (
            <Notice>
              {appText(
                "Student already registered? Choose the email option and use their existing email. If they cannot use email, staff can confirm the relationship with them during a video or phone call.",
              )}
            </Notice>
          )}
          <label className="care-check">
            <input
              type="checkbox"
              checked={value.documentNamesGuardian}
              onChange={(e) => set("documentNamesGuardian", e.target.checked)}
            />
            <span>
              {appText("The school report names me as the parent or guardian.")}
            </span>
          </label>
          {!value.documentNamesGuardian && (
            <Notice>
              {appText(
                "A staff video or phone review is required because the report does not name you. Upload the available school report for context.",
              )}
            </Notice>
          )}
        </>
      )}
    </fieldset>
  );
}
function VerificationSummary({ record: r,
  staff = false,
  action,
}: { record: Verification;
  staff?: boolean;
  action?: React.ReactNode;
}) {
  const { appText } = useAppTranslation();
  const deleted = r.status === "DELETED",
    [scan, scanTone, ScanIcon] = !r.evidence ? ["No image uploaded", "neutral", UploadCloud] as const
      : r.evidence.status === "CLEAN" ? ["Scan cleared", "success", CircleCheck] as const
      : r.evidence.status === "INFECTED" ? ["Unsafe file — replace the image", "danger", CircleX] as const
      : r.evidence.status === "DELETED" ? ["Deleted", "neutral", Info] as const
      : r.scanStatus === "RETRY_REQUIRED" ? ["Safety scan needs recovery", "danger", CircleX] as const
      : ["Scan pending", "warning", Clock3] as const;
  return (
    <>
      <section className="staff-summary verification-summary-card">
        <header className="verification-summary-head">
          <div>
            <h4>{deleted ? appText("Deleted learner") : r.learnerName}</h4>
            <StatusBadge label={appText(statuses[r.status])} tone={r.status === "APPROVED" ? "success" : ["REJECTED", "REVOKED", "CANCELLED"].includes(r.status) ? "danger" : r.status === "DELETED" ? "neutral" : "warning"} icon={r.status === "APPROVED" ? CircleCheck : Clock3} />
          </div>
          {action}
        </header>
        <dl className="verification-summary-fields">
          <div><dt>{appText("Guardian")}</dt><dd>{deleted ? appText("Deleted guardian") : r.guardianName}</dd></div>
          <div><dt>{appText("Learner")}</dt><dd>{deleted ? appText("Deleted learner") : r.learnerName}</dd></div>
          <div className="verification-summary-management"><dt>{appText("Who manages learning")}</dt><dd><LearningManagementBadge label={appText(guardianManagementLabels[r.managementMode])} items={[appText("The student sees this choice before acknowledging the relationship. Management permissions are separate from learning-data consent.")]} /></dd></div>
          <div><dt>{appText("Student acknowledgment")}</dt><dd><StatusBadge label={appText(r.studentAcknowledgedAt ? "Acknowledgment recorded" : "Awaiting student or staff-observed acknowledgment")} tone={r.studentAcknowledgedAt ? "success" : "warning"} icon={r.studentAcknowledgedAt ? CircleCheck : Clock3} /></dd></div>
          <div><dt>{appText("School report")}</dt><dd><span className="evidence-scan-status"><StatusBadge label={appText(scan)} tone={scanTone} icon={ScanIcon} />{r.evidence?.status === "CLEAN" && <GuardianDocumentPreview key={r.evidence.id} evidenceId={r.evidence.id} learnerName={r.learnerName} />}</span></dd></div>
        </dl>
      </section>
      {r.evidence?.status === "QUARANTINED" && (
        <Notice>
          {appText(
            r.scanStatus === "RETRY_REQUIRED"
              ? "Your report is stored privately, but safety scanning needs recovery. An administrator can restore processing and retry this file."
              : "Your report is stored privately and waiting for its safety scan. It becomes available to view after scan clearance.",
          )}
          {staff && (
            <p>
              {appText(
                "If scanning does not finish, check the scanner and worker before retrying. Approval and download remain blocked until clearance.",
              )}
            </p>
          )}
        </Notice>
      )}
      {!staff && editable(r) && r.evidence && (
        <p className="care-help">
          {appText(
            "Uploading saves the file. Select Send for staff review to submit this relationship request.",
          )}
        </p>
      )}
      {r.reason && (
        <Notice>
          <strong>{appText("Staff feedback")}</strong>
          <p>
            {r.reason === "Student declined the guardian relationship."
              ? appText("Student declined the guardian relationship.")
              : r.reason}
          </p>
        </Notice>
      )}
    </>
  );
}
const verificationSteps = [
  ["About your learner", "Both names as on the school report, class and subjects, who manages learning and how the student confirms."],
  ["Report and submit", "Upload the school report and send it. The student is asked to confirm you at the same time."],
  ["Staff review", "Staff check the report and relationship. On approval, the student's profile is created and you are notified."],
];
function VerificationProgress({
  step,
  stopped,
}: {
  step: number;
  stopped: boolean;
}) {
  const { appText } = useAppTranslation();
  return (
    <nav
      className="verification-progress"
      aria-label={appText("Guardian verification progress")}
    >
      <p
        className="verification-progress-status"
        role="status"
        aria-live="polite"
      >
        {stopped
          ? appText("This request is closed. Check its status below.")
          : step >= verificationSteps.length
            ? appText("All steps complete.")
          : appText("Step {0} of {1}: {2}", [
              String(step + 1),
              String(verificationSteps.length),
              appText(verificationSteps[step][0]),
            ])}
      </p>
      <StepProgress steps={verificationSteps.map(([label])=>appText(label))} currentStep={stopped?null:step} label={appText("Guardian verification steps")}/>
      {!stopped && step < verificationSteps.length && (
        <p className="verification-step-hint" key={step}>
          {appText(verificationSteps[step][1])}
        </p>
      )}
    </nav>
  );
}
function OwnerVerification({
  initial,
  session,
  queueUnavailable,
  refreshQueue,
  onSessionChange,
  close,
  prefill,
}: {
  initial: Verification | null;
  prefill?: Partial<Application>;
  session: Session;
  queueUnavailable: boolean;
  refreshQueue: () => Promise<void>;
  onSessionChange: (s: Session) => void;
  close: () => void;
}) {
  const { appText, appError } = useAppTranslation(),
    root = useRef<HTMLElement>(null),
    fileRef = useRef<HTMLInputElement>(null);
  const [invitationLocked, setInvitationLocked] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [id, setId] = useState(initial?.id || ""),
    [application, setApplication] = useState<Application>(
      initial
        ? ({
            ...initial,
            adultDeclaration: true,
            authorityDeclaration: true,
            verificationPermission: true,
            policyVersion: "guardian-verification-v1",
          } as Application)
        : { ...initialApplication(), ...prefill },
    ),
    [editing, setEditing] = useState(!initial),
    [education, setEducation] = useState(() => educationValues(initial?.learnerEducation)),
    [educationErrors, setEducationErrors] = useState<Record<string, string>>({}),
    [learningConsent, setLearningConsent] = useState(false),
    [adult, setAdult] = useState(false),
    [permission, setPermission] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [file, setFile] = useState<{
      mediaType: "image/png" | "image/jpeg";
      contentBase64: string;
    } | null>(null),
    [reading, setReading] = useState(false),
    [discard, setDiscard] = useState(false);
  const detail = useQuery({
    queryKey: ["guardian-verification", session.account.id, id],
    queryFn: ({ signal }) =>
      api<Verification>(`/guardian-verifications/${id}`, { signal }),
    enabled: !!id,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const r = !detail.error ? detail.data : null;
  const children = useQuery({
    queryKey: ["children", session.account.id],
    queryFn: ({ signal }) => api<{ items: Child[] }>("/children", { signal }),
    retry: false,
  });
  const setup = useQuery({
    queryKey: ["guardian-setup", session.account.id],
    queryFn: ({ signal }) => api<{ gate: string }>("/onboarding/guardian", { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const consentActive = setup.data?.gate === "READY";
  // An existing learner with this name is linked on approval, so only new learners need class and subjects.
  const needsEducation = !children.data?.items.some((c) => !c.guardianVerificationId && c.alias.trim().toLowerCase() === application.learnerName.trim().toLowerCase());
  async function refresh() {
    const result = await Promise.all([
      refreshQueue(),
      ...(id ? [detail.refetch()] : []),
    ]);
    if (
      result.some((q) => q && typeof q === "object" && "error" in q && q.error)
    )
      throw new Error("Verification records could not be loaded.");
  }
  const decision = useDecision(session, refresh),
    unavailable = queueUnavailable || !!detail.error,
    locked =
      decision.locked || invitationLocked || reading || unavailable || (!!id && detail.isFetching);
  useEffect(() => {
    if (
      !r ||
      r.evidence?.status !== "QUARANTINED" ||
      editing ||
      file ||
      reading ||
      unavailable ||
      decision.locked
    )
      return;
    const timer = window.setInterval(
      () => {
        if (document.visibilityState === "visible")
          void detail.refetch().then((next) => {
            if (
              next.data &&
              (next.data.version !== r.version ||
                next.data.currentEvidenceId !== r.currentEvidenceId)
            )
              setConfirmed(false);
          });
      },
      r.scanStatus === "RETRY_REQUIRED" ? 15000 : 5000,
    );
    return () => window.clearInterval(timer);
  }, [r, editing, file, reading, unavailable, decision.locked, detail.refetch]);
  const learners = useQuery({
    queryKey: ["guardian-verification-learners", session.account.id],
    queryFn: ({ signal }) => api<{ items: Child[] }>("/children", { signal }),
    enabled: !!r && r.status === "APPROVED" && !r.learnerId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const existing =
    learners.data?.items.filter(
      (c) => c.alias.toLowerCase() === r?.learnerName.toLowerCase(),
    ) || [];
  useEffect(() => {
    root.current?.focus();
  }, [editing]);
  const saved = (value: unknown) => {
    const v = value as Verification;
    setId(v.id);
    setEditing(false);
    setConfirmed(false);
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  };
  async function saveApplication(learnerEducation: Application["learnerEducation"]) {
    if (locked) return;
    const body: Application = {
      guardianName: application.guardianName.trim(),
      learnerName: application.learnerName.trim(),
      relationship: application.relationship,
      ageBand: application.ageBand,
      managementMode: application.managementMode,
      studentEmail:
        application.acknowledgmentMethod === "STUDENT_ACCOUNT"
          ? application.studentEmail?.trim().toLowerCase() || null
          : null,
      acknowledgmentMethod: application.acknowledgmentMethod,
      documentNamesGuardian: application.documentNamesGuardian,
      learnerEducation,
      adultDeclaration: true,
      authorityDeclaration: true,
      verificationPermission: true,
      policyVersion: "guardian-verification-v1",
    };
    await decision.run({
      path: id
        ? `/guardian-verifications/${id}/revisions`
        : "/guardian-verifications",
      body: id ? { expectedVersion: r!.version, application: body } : body,
      message: "Details saved. Next, upload the school report and send it.",
      onSaved: saved,
    });
  }
  async function chooseFile(f: File | undefined) {
    if (!f || locked) return;
    if (
      !["image/png", "image/jpeg"].includes(f.type) ||
      f.size > 5 * 1024 * 1024 ||
      !f.size
    ) {
      setFile(null);
      decision.invalid("Choose a PNG or JPEG image of at most 5 MiB.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setReading(true);
    setFile(null);
    try {
      const result = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });
      setFile({
        mediaType: f.type as "image/png" | "image/jpeg",
        contentBase64: result,
      });
    } catch {
      decision.invalid("The image could not be read. Choose it again.");
    } finally {
      setReading(false);
    }
  }
  return (
    <section
      className="staff-editor guardian-verification-editor"
      tabIndex={-1}
      ref={root}
      aria-label={appText("Guardian verification details")}
    >
      {!unavailable && (!id || r) && (
        <VerificationProgress
          step={
            editing
              ? 0
              : r?.status === "APPROVED"
                ? 3
                : r?.status === "PENDING"
                  ? 2
                  : 1
          }
          stopped={
            !!r &&
            ["REJECTED", "CANCELLED", "REVOKED", "DELETED"].includes(r.status)
          }
        />
      )}
      <h3>
        {appText(
          id
            ? "Your relationship verification"
            : "Student and guardian details",
        )}
      </h3>
      <Feedback decision={decision} floating />
      {(decision.conflict || unavailable || (!!id && !editing)) &&
        !decision.uncertain && (
          <RefreshButton
            variant="outline"
            disabled={decision.busy || detail.isFetching}
            onClick={() => {
              setConfirmed(false);
              decision.reload();
            }}
           label={appText("Refresh verification details")} />
        )}
      {unavailable && (
        <Notice error>
          {appText(
            "Private verification details are unavailable. Refresh before making another change.",
          )}
        </Notice>
      )}
      {!!id && detail.isPending && (
        <p role="status">{appText("Loading verification details…")}</p>
      )}
      {!unavailable && (!id || r) && (
        <>
          {editing ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (!adult || !permission) {
                  decision.invalid("Confirm both permission statements before saving.");
                  return;
                }
                const checked = needsEducation ? checkEducation(education) : { errors: {}, education: undefined };
                setEducationErrors(checked.errors);
                if (Object.keys(checked.errors).length) {
                  document.getElementById("education-" + Object.keys(checked.errors)[0])?.focus();
                  return;
                }
                saveApplication(checked.education ?? null);
              }}
            >
              <ApplicationFields
                value={application}
                setValue={setApplication}
                disabled={locked}
              >
                {needsEducation ? (
                  <fieldset className="learner-education-fields" disabled={locked}>
                    <legend>{appText("Class and subjects")}</legend>
                    <p className="wizard-help">{appText("We create the student's profile from these details when staff approve. You can edit them later.")}</p>
                    <EducationFields
                      values={education}
                      errors={educationErrors}
                      change={(name, v) => {
                        setEducation((current) => ({ ...current, [name]: v }));
                        setEducationErrors((current) => ({ ...current, [name]: "" }));
                      }}
                      onStageChange={() => setEducationErrors({})}
                    />
                  </fieldset>
                ) : (
                  <Notice>{appText("{0} already has a learner profile. Approval links this verification to it.", [application.learnerName.trim()])}</Notice>
                )}
              </ApplicationFields>
              <fieldset disabled={locked}>
                <legend>
                  {appText("Permission for this verification")}
                </legend>
                <label className="care-check">
                  <input
                    type="checkbox"
                    required
                    checked={adult}
                    onChange={(e) => setAdult(e.target.checked)}
                  />
                  <span>
                    {appText(
                      "I am an adult authorized to act for this learner, and I acknowledge this guardian relationship.",
                    )}
                  </span>
                </label>
                <label className="care-check">
                  <input
                    type="checkbox"
                    required
                    checked={permission}
                    onChange={(e) => setPermission(e.target.checked)}
                  />
                  <span>
                    {appText(
                      "I permit private review of these relationship details and the school report for verification. This does not grant learning-data consent.",
                    )}
                  </span>
                </label>
              </fieldset>
              <FilterButtonGroup className="guardian-verification-actions">
                <FilterButton accent type="submit" disabled={locked}>
                  {appText("Save and continue")}
                </FilterButton>
              </FilterButtonGroup>
            </form>
          ) : (
            r && (
              <>
                <VerificationSummary record={r} action={editable(r) && (
                    <FilterButton
                      disabled={locked}
                      onClick={() => {
                        setApplication({
                          ...r,
                          adultDeclaration: true,
                          authorityDeclaration: true,
                          verificationPermission: true,
                          policyVersion: "guardian-verification-v1",
                        } as Application);
                        setEducation(educationValues(r.learnerEducation));
                        setEditing(true);
                        setAdult(false);
                        setPermission(false);
                      }}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      {appText("Edit relationship details")}
                    </FilterButton>
                )} />
                {!r.studentAcknowledgedAt&&editable(r)&&<aside className="guardian-student-confirmation-notice" role="note">
                  <Info size={18} aria-hidden="true"/><div><strong>{appText("Student confirmation required")}</strong><p>{appText(r.acknowledgmentMethod==="STUDENT_ACCOUNT"
                    ? "Ask {0} to sign in and confirm you as their guardian before staff approval."
                    : "Before approval, {0} must confirm you as their guardian during the staff call.",[r.learnerName])}</p></div>
                  {r.acknowledgmentMethod==="STAFF_CALL"&&<InfoTooltip label={appText("Student sign-in confirmation")} items={[appText("To confirm by sign-in instead, choose the student's separate email account in relationship details.")]}/>}
                </aside>}
                {!r.studentAcknowledgedAt&&editable(r)&&<StudentAccessGuidance />}
                {r.status === "APPROVED" && !r.studentAccountId && <StudentAccessGuidance learnerId={r.learnerId || undefined} blocked={locked} />}
                {editable(r) && (
                  <>
                    <section className="guardian-evidence-step guardian-report-upload" aria-busy={reading || uploading}>
                      <header><UploadCloud size={24} aria-hidden="true" /><h4>{appText("Upload the school report")}</h4>
                        <InfoTooltip label={appText("Upload the school report")} items={[appText("Keep the learner and guardian names visible. Crop unrelated grades, identifiers and other pupils. The image stays private and must pass a safety scan.")]} />
                      </header>
                      <p className="guardian-upload-hint">
                        {appText(
                          "PNG or JPEG, up to 5 MiB. Report images are never public.",
                        )}
                      </p>
                      <label>
                        {appText("School marksheet or performance-card image")}
                        <Input
                          ref={fileRef}
                          type="file"
                          accept="image/png,image/jpeg"
                          disabled={locked}
                          onChange={(e) => chooseFile(e.target.files?.[0])}
                        />
                      </label>
                      <FilterButton accent
                        disabled={locked || !file}
                        onClick={async () => {
                          setUploading(true);
                          try { await decision.run({
                            path: `/guardian-verifications/${id}/evidence`,
                            body: { expectedVersion: r.version, ...file },
                            message:
                              "School report uploaded privately. Scan clearance is still required.",
                            onSaved: saved,
                          }); } finally { setUploading(false); }
                        }}
                      >
                        <UploadCloud size={16} aria-hidden="true" />
                        {appText("Upload school report")}
                      </FilterButton>
                      {(reading || uploading) && <div className="report-upload-progress" role="status"><LoaderCircle className="upload-spinner" size={18} aria-hidden="true" />{appText(reading ? "Preparing document…" : "Uploading document…")}<span className="upload-progress-track" aria-hidden="true" /></div>}
                    </section>
                    {!consentActive && (
                      <label className="care-check">
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={learningConsent}
                          onChange={(e) => setLearningConsent(e.target.checked)}
                        />
                        <span>
                          {appText(
                            "Learning permission (optional now): I am the learner's parent or lawful guardian. I agree to the use of education details and tuition needs for tuition matching and learning records. It takes effect only if staff approve, and I can withdraw it in Family access.",
                          )}
                        </span>
                      </label>
                    )}
                    <label className="care-check">
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      <span>
                        {appText(
                          "Send this relationship and its current report to staff for review.",
                        )}
                      </span>
                    </label>
                  </>
                )}
                {r.status === "PENDING" && (
                  <PendingVerificationSteps record={r} />
                )}
                {r.status === "APPROVED" && (
                  <section className="guardian-evidence-step">
                    <h4>
                      {r.learnerId ? appText("{0} is registered", [r.learnerName]) : appText(
                        "Student setup",
                      )} <InfoTooltip label={appText("Student setup")} items={[appText("Complete learning permission and education details here. Student sign-in remains subject to acknowledgment and access permissions.")]} />
                    </h4>
                    <GuardianSetup session={session} onSessionChange={onSessionChange} embeddedChildren={<><LearnerProfiles key={r.id} session={session} targetName={r.learnerName} targetId={r.learnerId || undefined} />{r.learnerId && !r.studentAccountId && <InvitationRecovery session={session} childId={r.learnerId} alias={r.learnerName} blocked={decision.locked || unavailable} consentActive onLockChange={setInvitationLocked} />}</>} />
                    {existing
                      .filter((c) => c.guardianVerificationId !== r.id)
                      .map((c) => (
                        <Button
                          key={c.id}
                          variant="outline"
                          disabled={locked}
                          onClick={() =>
                            decision.run({
                              path: `/children/${c.id}/guardian-verifications`,
                              body: {
                                expectedVersion: c.version,
                                verificationId: r.id,
                                confirmed: true,
                              },
                              message:
                                "The new guardian review is linked to the existing learner.",
                              onSaved: () => {},
                            })
                          }
                        >
                          {appText("Restore verification for {0}", [c.alias])}
                        </Button>
                      ))}
                  </section>
                )}
                {["DRAFT", "PENDING", "CHANGES_REQUESTED"].includes(r.status) && <FilterButtonGroup className="guardian-verification-actions">
                {editable(r) && (
                    <FilterButton accent
                      disabled={
                        locked ||
                        !confirmed ||
                        !r.evidence ||
                        ["INFECTED", "DELETED"].includes(r.evidence.status)
                      }
                      onClick={() =>
                        decision.run({
                          path: `/guardian-verifications/${id}/submissions`,
                          body: { expectedVersion: r.version, confirmed: true, learningConsent: !consentActive && learningConsent },
                          message:
                            "Verification submitted. Follow acknowledgment, scan and staff-review progress here.",
                          onSaved: saved,
                        })
                      }
                    >
                      {appText("Send for staff review")}
                    </FilterButton>
                )}
                  <FilterButton
                    disabled={locked}
                    onClick={() =>
                      decision.run({
                        path: `/guardian-verifications/${id}/cancellations`,
                        body: { expectedVersion: r.version, confirmed: true },
                        message: "Verification cancelled.",
                        onSaved: saved,
                      })
                    }
                  >
                    {appText("Cancel verification request")}
                  </FilterButton>
                </FilterButtonGroup>}
              </>
            )
          )}
        </>
      )}
      <div className="guardian-verification-close">
        {editing && !decision.uncertain && (
          <label className="care-check">
            <input
              type="checkbox"
              checked={discard}
              disabled={decision.busy}
              onChange={(e) => setDiscard(e.target.checked)}
            />
            <span>{appText("Discard unsaved details when closing.")}</span>
          </label>
        )}
        <Button
          variant="ghost"
          disabled={
            decision.busy ||
            decision.uncertain ||
            reading ||
            (editing && !discard)
          }
          onClick={close}
        >
          {appText("Close verification")}
        </Button>
      </div>
    </section>
  );
}
function StudentAcknowledgments({
  session,
  onSessionChange,
  studentView = false,
}: {
  session: Session;
  onSessionChange: (s: Session) => void;
  studentView?: boolean;
}) {
  const { appText, appError } = useAppTranslation(),
    [selected, setSelected] = useState<Invitation | null>(null),
    [action, setAction] = useState("ACKNOWLEDGE"),
    [confirmed, setConfirmed] = useState(false),
    heading = useRef<HTMLHeadingElement>(null);
  const history = useHistory<{
    items: Invitation[];
    nextCursor: string | null;
  }>({
    queryKey: ["guardian-verification-invitations", session.account.id],
    path: "/guardian-verification-invitations",
  });
  async function refresh() {
    const q = await history.refetch();
    if (q.error)
      throw new Error("Acknowledgment requests could not be loaded.");
  }
  const decision = useDecision(session, refresh),
    current = selected && history.data?.items.find((r) => r.id === selected.id),
    ready =
      current &&
      ["DRAFT", "PENDING"].includes(current.status) &&
      !current.studentAcknowledgedAt;
  if (
    !selected &&
    !history.error &&
    !history.isPending &&
    !history.data?.items.length
  )
    return session.account.role === "STUDENT" || studentView ? (
      <Notice>
        {appText("No guardian relationship requests are waiting for you.")}
        {studentView && (
          <p>
            {appText(
              "Ask your guardian to start verification using the same email you used here. Once saved, the relationship request will appear on this page.",
            )}
          </p>
        )}
      </Notice>
    ) : null;
  return (
    <section className="care-workspace guardian-acknowledgment">
      <header className="guardian-ack-heading">
        <ShieldCheck size={20} aria-hidden="true" />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {appText("Your guardian relationship")}
          </h2>
          <p className="guardian-relationship-guidance">
            {appText(
              "Only acknowledge someone you recognize as your guardian. You can decline a relationship that is wrong.",
            )}
          </p>
        </div>
      </header>
      <Feedback decision={decision} floating />
      {decision.conflict && !decision.uncertain && (
        <RefreshButton
          variant="outline"
          disabled={decision.busy}
          onClick={() => {
            setConfirmed(false);
            decision.reload();
          }}
         label={appText("Refresh relationship requests")} />
      )}
      {history.isPending && (
        <p role="status">{appText("Loading acknowledgment requests…")}</p>
      )}
      {history.error ? (
        <Notice error>
          {appText("Acknowledgment requests could not be loaded.")}
          <Button
            variant="outline"
            disabled={decision.locked}
            onClick={() => history.refetch()}
          >
            {appText("Retry")}
          </Button>
        </Notice>
      ) : (
        <>
          {history.data?.items.map((r) => {
            const [badge, tone, icon] = relationshipState(r), waiting = tone === "warning";
            return (
              <article className="staff-person guardian-relationship-card" key={r.id} data-selected={selected?.id === r.id}>
                <div>
                  <strong>
                    {r.status === "DELETED"
                      ? appText("Deleted guardian")
                      : r.guardianName}
                  </strong>
                  <p>
                    {appText("Guardian of {0}", [r.status === "DELETED" ? appText("Deleted learner") : r.learnerName])}
                    {" · "}
                    {appText(relationships[r.relationship] ?? "Other authorized adult")}
                  </p>
                </div>
                <StatusBadge label={appText(badge)} tone={tone} icon={icon} />
                <FilterButton
                  accent={waiting}
                  disabled={!!selected || decision.locked}
                  onClick={() => {
                    setSelected(r);
                    setConfirmed(false);
                    setAction("ACKNOWLEDGE");
                  }}
                >
                  <Eye size={16} aria-hidden="true" />
                  {appText("Review guardian relationship")}
                </FilterButton>
              </article>
            );
          })}
          <HistoryPages
            label={appText("Guardian acknowledgment history")}
            history={history}
            disabled={!!selected || decision.locked}
          />
          {selected && !current && (
            <Notice>
              {appText("This relationship request is no longer available.")}
              <Button
                variant="outline"
                disabled={decision.locked}
                onClick={() => setSelected(null)}
              >
                {appText("Close relationship review")}
              </Button>
            </Notice>
          )}
          {current && (
            <section
              className="guardian-management-summary"
              aria-label={appText("Review guardian relationship")}
            >
              <h3>{appText("Is {0} your guardian?", [current.guardianName])}</h3>
              <dl className="guardian-ack-facts">
                <div><dt>{appText("Guardian")}</dt><dd>{current.guardianName}</dd></div>
                <div><dt>{appText("Learner")}</dt><dd>{current.learnerName}</dd></div>
                <div><dt>{appText("Your relationship")}</dt><dd>{appText(relationships[current.relationship] ?? "Other authorized adult")}</dd></div>
                <div><dt>{appText("Who manages learning")}</dt><dd>{appText(guardianManagementLabels[current.managementMode])}</dd></div>
              </dl>
              <p className="guardian-ack-note">
                <Info size={16} aria-hidden="true" />
                {appText(
                  "Acknowledgment confirms the relationship you recognize. It does not make you an adult or replace separate guardian consent.",
                )}
              </p>
              {ready ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (confirmed && !decision.locked)
                      decision.run({
                        path: `/guardian-verifications/${current.id}/student-acknowledgments`,
                        body: {
                          expectedVersion: current.version,
                          decision: action,
                          confirmed: true,
                        },
                        message:
                          action === "DECLINE"
                            ? "Guardian relationship declined."
                            : "Guardian relationship acknowledgment recorded.",
                      });
                  }}
                >
                  <fieldset disabled={decision.locked} className="guardian-ack-choices">
                    <legend>{appText("Your decision")}</legend>
                    {([["ACKNOWLEDGE", "This is my guardian", CircleCheck], ["DECLINE", "This relationship is incorrect", CircleX]] as const).map(([value, label, Icon]) => (
                      <label key={value} className="guardian-ack-choice" data-tone={value === "DECLINE" ? "danger" : "success"}>
                        <input type="radio" name="guardian-ack-decision" value={value} checked={action === value} onChange={() => setAction(value)} />
                        <Icon size={18} aria-hidden="true" />
                        <span>{appText(label)}</span>
                      </label>
                    ))}
                  </fieldset>
                  <label className="care-check">
                    <input
                      type="checkbox"
                      required
                      disabled={decision.locked}
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    <span>
                      {appText(
                        "I reviewed this person, the management choice and my decision.",
                      )}
                    </span>
                  </label>
                  <FilterButtonGroup>
                    <FilterButton accent type="submit" disabled={!confirmed || decision.locked}>
                      {appText("Confirm relationship decision")}
                    </FilterButton>
                    <FilterButton
                      disabled={decision.busy || decision.uncertain}
                      onClick={() => {
                        setSelected(null);
                        requestAnimationFrame(() => heading.current?.focus());
                      }}
                    >
                      {appText("Close relationship review")}
                    </FilterButton>
                  </FilterButtonGroup>
                </form>
              ) : (
                <FilterButtonGroup>
                  <FilterButton
                    disabled={decision.busy || decision.uncertain}
                    onClick={() => {
                      setSelected(null);
                      requestAnimationFrame(() => heading.current?.focus());
                    }}
                  >
                    {appText("Close relationship review")}
                  </FilterButton>
                </FilterButtonGroup>
              )}
              <div className="guardian-ack-refresh">
                <RefreshButton
                  disabled={decision.locked}
                  onClick={async () => {
                    try {
                      onSessionChange(await api<Session>("/auth/session"));
                    } catch {
                      decision.invalid(
                        "Your account could not be refreshed. Try again.",
                      );
                    }
                  }}
                 label={appText("Refresh account status")} />
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
const relationships: Record<string, string> = { PARENT: "Parent", SIBLING: "Adult sibling", OTHER: "Other authorized adult" };
/** What a guardian relationship request means for the student right now. */
function relationshipState(r: Invitation): [string, "success" | "warning" | "danger" | "neutral", typeof Info] {
  if (r.status === "DELETED") return ["Deleted", "neutral", Info];
  if (["REJECTED", "CANCELLED", "REVOKED"].includes(r.status)) return [statuses[r.status], "danger", CircleX];
  if (r.status === "APPROVED") return ["Approved", "success", CircleCheck];
  if (r.studentAcknowledgedAt) return ["You confirmed", "success", CircleCheck];
  return ["Waiting for you", "warning", Clock3];
}
function VerificationQueue({ session }: { session: Session }) {
  const { appText } = useAppTranslation(),
    [status, setStatus] = useState("PENDING"),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<Verification | null>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const queue = useHistory<{
    items: Verification[];
    nextCursor: string | null;
  }>({
    queryKey: ["guardian-review-queue", session.account.id, status],
    path: "/admin/guardian-verifications?limit=10" + (status ? "&status=" + status : ""),
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil((queue.data?.items.length || 0) / 10) - 1));
  const visible = queue.data?.items.slice(currentPage * 10, (currentPage + 1) * 10) || [];
  const canNext = !!queue.data && (queue.data.items.length > (currentPage + 1) * 10 || queue.hasNextPage);
  async function nextPage() {
    if (queue.isFetching || selected) return;
    if ((currentPage + 1) * 10 >= (queue.data?.items.length || 0)) {
      const result = await queue.fetchNextPage();
      if (result.error) return;
    }
    setPage(currentPage + 1);
    requestAnimationFrame(() => heading.current?.focus());
  }
  return (
    <section className="care-workspace guardian-verification-workspace guardian-staff-queue">
      <header className="guardian-queue-heading">
      <Link className="inline-link" href="/dashboard/security">
        {appText("Authenticator & recovery")}
      </Link>
      <h2 ref={heading} tabIndex={-1}>
        {appText("Review the relationship behind the account.")}
      </h2>
      <InfoTooltip label={appText("Guardian review queue")} items={[appText("A clean school report is evidence for a human review. Check adult status, authority, student acknowledgment and the named relationship separately.")]} />
      </header>
      <label className="guardian-queue-filter">
        {appText("Verification queue status")}
        <select
          disabled={!!selected}
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(0); }}
        >
          <option value="">{appText("All statuses")}</option>
          {Object.entries(statuses).map(([key, label]) => (
            <option key={key} value={key}>
              {appText(label)}
            </option>
          ))}
        </select>
      </label>
      {queue.isPending && (
        <p role="status">{appText("Loading verification requests…")}</p>
      )}
      {queue.error ? (
        <Notice error>
          {appText("Verification records could not be loaded.")}
          <Button disabled={!!selected} onClick={() => queue.refetch()}>
            {appText("Retry")}
          </Button>
        </Notice>
      ) : (
        <>
          {!queue.isPending && !queue.data?.items.length && (
            <Notice>{appText("No guardian requests for this status.")}</Notice>
          )}
          <div className="guardian-queue-list" aria-busy={queue.isFetching}>
          {visible.map((r) => (
            <article className="staff-person guardian-queue-row" key={r.id}>
              <div>
                <h3>
                  {r.status === "DELETED"
                    ? appText("Deleted learner")
                    : r.learnerName}
                </h3>
                <p>
                  {r.status === "DELETED"
                    ? appText("Deleted guardian")
                    : r.guardianName}{" "}
                  · {appText(statuses[r.status])}
                </p>
              </div>
              <FilterButton accent
                disabled={!!selected}
                onClick={() => setSelected(r)}
              >
                {appText("Review guardian evidence")}
              </FilterButton>
            </article>
          ))}
          </div>
        </>
      )}
      <nav className="guardian-queue-pagination" aria-label={appText("Guardian review queue")}>
        <p role="status">{appText("Page {0}", [currentPage + 1])}{" · "}{appText("Showing {0} records.", [visible.length])}</p>
        {queue.looped && <Notice error>{appText("History changed. Reload from the beginning.")}</Notice>}
        <FilterButtonGroup>
          <FilterButton disabled={!!selected || queue.isFetching || !currentPage || !!queue.error} onClick={() => { setPage(currentPage - 1); requestAnimationFrame(() => heading.current?.focus()); }}>{appText("Previous page")}</FilterButton>
          <FilterButton accent disabled={!!selected || queue.isFetching || !canNext || queue.looped || !!queue.error} onClick={() => void nextPage()}>{appText("Next page")}</FilterButton>
          <RefreshButton disabled={!!selected || queue.isFetching} onClick={() => { setPage(0); void queue.restart(); }} label={appText("Reload history")} />
        </FilterButtonGroup>
      </nav>
      {selected && (
        <StaffVerification
          key={selected.id}
          initial={selected}
          session={session}
          queueUnavailable={!!queue.error}
          refreshQueue={async () => {
            const r = await queue.refetch();
            if (r.error)
              throw new Error("Verification records could not be loaded.");
          }}
          close={() => {
            setSelected(null);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        />
      )}
    </section>
  );
}
function StaffVerification({
  initial,
  session,
  queueUnavailable,
  refreshQueue,
  close,
}: {
  initial: Verification;
  session: Session;
  queueUnavailable: boolean;
  refreshQueue: () => Promise<void>;
  close: () => void;
}) {
  const { appText, appError } = useAppTranslation(),
    root = useRef<HTMLElement>(null),
    [outcome, setOutcome] = useState(
      initial.status === "APPROVED" ? "REVOKE" : "APPROVE",
    ),
    [reason, setReason] = useState(""),
    [reference, setReference] = useState(""),
    [adult, setAdult] = useState(false),
    [names, setNames] = useState(false),
    [observed, setObserved] = useState(false),
    [call, setCall] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [saved, setSaved] = useState(false),
    [retryScan, setRetryScan] = useState(false),
    [retryReason, setRetryReason] = useState(""),
    [retryConfirmed, setRetryConfirmed] = useState(false);
  const detail = useQuery({
    queryKey: ["guardian-review", session.account.id, initial.id],
    queryFn: ({ signal }) =>
      api<Verification>(`/guardian-verifications/${initial.id}`, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  async function refresh() {
    const [, r] = await Promise.all([refreshQueue(), detail.refetch()]);
    if (r.error) throw new Error("Verification records could not be loaded.");
  }
  const decision = useDecision(session, refresh),
    r = !detail.error ? detail.data : null,
    unavailable = queueUnavailable || !!detail.error,
    locked = decision.locked || unavailable || detail.isFetching || saved;
  const approvalBlockers =
    r && outcome === "APPROVE"
      ? [
          r.evidence?.status !== "CLEAN" &&
            appText("Wait for the school report to pass its safety scan."),
          !adult &&
            appText(
              "Confirm that you independently checked adult status and authority.",
            ),
          !((r.documentNamesGuardian && names) || call) &&
            appText(
              "Confirm the matching report names, or record a completed phone or video review.",
            ),
          r.acknowledgmentMethod === "STUDENT_ACCOUNT"
            ? !r.studentAcknowledgedAt &&
              appText(
                "The student must confirm this relationship from their own account. A staff call does not replace this confirmation. After they confirm, refresh verification details.",
              )
            : !(call && observed) &&
              appText(
                "Complete a phone or video review and confirm that you observed the student acknowledging this guardian.",
              ),
        ].filter((message): message is string => typeof message === "string")
      : [];
  const decisionBlockers = [
    ...approvalBlockers,
    !reason.trim() && appText("Enter feedback for the guardian."),
    !reference.trim() && appText("Enter a protected review reference."),
    !confirmed &&
      appText(
        "Confirm that you reviewed this learner, guardian, evidence and the exact decision.",
      ),
  ].filter((message): message is string => typeof message === "string");
  useEffect(() => {
    if (
      !r ||
      r.evidence?.status !== "QUARANTINED" ||
      retryScan ||
      unavailable ||
      decision.locked ||
      saved
    )
      return;
    const timer = window.setInterval(
      () => {
        if (document.visibilityState === "visible")
          void detail.refetch().then((next) => {
            if (
              next.data &&
              (next.data.version !== r.version ||
                next.data.evidence?.version !== r.evidence?.version)
            )
              setConfirmed(false);
          });
      },
      r.scanStatus === "RETRY_REQUIRED" ? 15000 : 5000,
    );
    return () => window.clearInterval(timer);
  }, [r, retryScan, unavailable, decision.locked, saved, detail.refetch]);
  useEffect(() => {
    root.current?.focus();
  }, []);
  return (
    <section
      className="staff-editor guardian-verification-editor"
      ref={root}
      tabIndex={-1}
      aria-label={appText("Review guardian evidence")}
    >
      <h3>{appText("Review guardian evidence")}</h3>
      <Feedback decision={decision} floating />
      {!decision.uncertain && (!retryScan || decision.conflict || unavailable) && (
        <RefreshButton
          variant="outline"
          disabled={decision.busy || detail.isFetching}
          onClick={() => {
            setRetryScan(false);
            setRetryConfirmed(false);
            setConfirmed(false);
            decision.reload();
          }}
         label={appText("Refresh verification details")} />
      )}
      {detail.isPending && (
        <p role="status">{appText("Loading verification details…")}</p>
      )}
      {unavailable ? (
        <Notice error>
          {appText(
            "Private verification details are unavailable. Refresh before making another change.",
          )}
        </Notice>
      ) : (
        r && (
          <>
            <VerificationSummary record={r} staff />
            {session.account.role === "ADMIN" &&
              r.scanRetry &&
              r.evidence?.status === "QUARANTINED" && (
                <section className="guardian-scan-recovery">
                  <h4>{appText("Restore report scanning")}</h4>
                  {!retryScan ? (
                    <Button
                      variant="outline"
                      disabled={locked}
                      onClick={() => {
                        setRetryScan(true);
                        setRetryConfirmed(false);
                      }}
                    >
                      {appText("Review scan retry")}
                    </Button>
                  ) : (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const retry = r.scanRetry;
                        if (
                          locked ||
                          !retry ||
                          !retryConfirmed ||
                          !retryReason.trim()
                        )
                          return;
                        decision.run({
                          path: `/admin/jobs/${retry.jobId}/retries`,
                          body: {
                            expectedAttempts: retry.expectedAttempts,
                            reason: retryReason.trim(),
                            confirmed: true,
                          },
                          message:
                            "Safety scan queued again. The report stays blocked until the scanner clears it.",
                          onSaved: () => {
                            setRetryScan(false);
                            setRetryConfirmed(false);
                            setRetryReason("");
                          },
                        });
                      }}
                    >
                      <fieldset disabled={locked}>
                        <legend>
                          {appText("Retry this report scan only")}
                        </legend>
                        <label>
                          {appText("Reason for scan retry")}
                          <Textarea
                            value={retryReason}
                            onChange={(event) =>
                              setRetryReason(event.target.value)
                            }
                            required
                            maxLength={500}
                          />
                        </label>
                        <label className="care-check">
                          <input
                            type="checkbox"
                            checked={retryConfirmed}
                            onChange={(event) =>
                              setRetryConfirmed(event.target.checked)
                            }
                          />
                          <span>
                            {appText(
                              "I checked the scanner and worker and want to retry this file's safety scan.",
                            )}
                          </span>
                        </label>
                      </fieldset>
                      <FilterButtonGroup>
                        <FilterButton accent
                          type="submit"
                          disabled={
                            locked || !retryConfirmed || !retryReason.trim()
                          }
                        >
                          {appText("Retry safety scan")}
                        </FilterButton>
                        <FilterButton
                          type="button"
                          disabled={decision.locked}
                          onClick={() => setRetryScan(false)}
                        >
                          {appText("Go back")}
                        </FilterButton>
                      </FilterButtonGroup>
                    </form>
                  )}
                </section>
              )}
            {r.reviewReference && (
              <p>
                {appText("Protected review reference")}: {r.reviewReference}
              </p>
            )}
            {["PENDING", "APPROVED"].includes(r.status) && !saved && !retryScan && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    locked ||
                    decisionBlockers.length > 0
                  )
                    return;
                  decision.run({
                    path: `/admin/guardian-verifications/${r.id}/decisions`,
                    body: {
                      expectedVersion: r.version,
                      decision: outcome,
                      reason: reason.trim(),
                      reviewReference: reference.trim(),
                      adultAndAuthorityChecked: adult,
                      documentNameMatched: names,
                      studentAcknowledgmentObserved: observed,
                      ...(call ? { callMethod: call } : {}),
                      confirmed: true,
                    },
                    message: "Guardian verification review recorded.",
                    onSaved: () => setSaved(true),
                  });
                }}
              >
                <fieldset disabled={locked}>
                  <legend>{appText("Record the staff decision")}</legend>
                  <label>
                    {appText("Decision")}
                    <select
                      value={outcome}
                      onChange={(e) => {
                        setOutcome(e.target.value);
                        setConfirmed(false);
                      }}
                    >
                      {r.status === "APPROVED" ? (
                        <option value="REVOKE">
                          {appText("Revoke verification")}
                        </option>
                      ) : (
                        <>
                          <option value="APPROVE">
                            {appText("Approve relationship")}
                          </option>
                          <option value="REQUEST_CHANGES">
                            {appText("Request changes")}
                          </option>
                          <option value="REJECT">
                            {appText("Reject relationship")}
                          </option>
                        </>
                      )}
                    </select>
                  </label>
                  {outcome === "APPROVE" && (
                    <>
                      <label className="care-check">
                        <input
                          type="checkbox"
                          checked={adult}
                          onChange={(e) => setAdult(e.target.checked)}
                        />
                        <span>
                          {appText(
                            "I independently checked adult status and authority. A matching report name alone is insufficient.",
                          )}
                        </span>
                      </label>
                      <label className="care-check">
                        <input
                          type="checkbox"
                          checked={names}
                          onChange={(e) => setNames(e.target.checked)}
                        />
                        <span>
                          {appText(
                            "The clean report names this guardian and matches this learner.",
                          )}
                        </span>
                      </label>
                      <label>
                        {appText("Completed call review")}
                        <select
                          value={call}
                          onChange={(e) => setCall(e.target.value)}
                        >
                          <option value="">
                            {appText("No call recorded")}
                          </option>
                          <option value="VIDEO">
                            {appText("Video review completed")}
                          </option>
                          <option value="PHONE">
                            {appText("Phone review completed")}
                          </option>
                        </select>
                      </label>
                      {r.acknowledgmentMethod === "STAFF_CALL" && <label className="care-check">
                        <input
                          type="checkbox"
                          checked={observed}
                          onChange={(e) => setObserved(e.target.checked)}
                        />
                        <span>
                          {appText(
                            "I observed the student acknowledgment during this call.",
                          )}
                        </span>
                      </label>}
                      {(!r.documentNamesGuardian ||
                        !names ||
                        r.acknowledgmentMethod === "STAFF_CALL") && (
                        <Notice>
                          {appText(
                            "Record a completed video or phone review when the guardian name is missing or student acknowledgment is staff-observed.",
                          )}
                        </Notice>
                      )}
                    </>
                  )}
                  <label>
                    {appText("Feedback for the guardian")}
                    <Textarea
                      required
                      minLength={1}
                      maxLength={1000}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <label>
                    {appText("Protected review reference")}
                    <Input
                      aria-label={appText("Protected review reference")}
                      aria-describedby="guardian-review-reference-help"
                      required
                      maxLength={200}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                    />
                    <small id="guardian-review-reference-help">
                      {appText(
                        "Use a private review-record reference. Do not enter identity numbers, document contents or secrets.",
                      )}
                    </small>
                  </label>
                  <label className="care-check">
                    <input
                      type="checkbox"
                      required
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    <span>
                      {appText(
                        "I reviewed this learner, guardian, evidence and the exact decision.",
                      )}
                    </span>
                  </label>
                  <section className="guardian-decision-readiness" id="guardian-decision-readiness" aria-live="polite" aria-atomic="true">
                    <h4>{decisionBlockers.length ? appText("Before you can record this decision") : appText("Ready to record this decision")}</h4>
                    {decisionBlockers.length > 0 && <ul>{decisionBlockers.map((message) => <li key={message}>{message}</li>)}</ul>}
                  </section>
                  <Button
                    type="submit"
                    aria-describedby="guardian-decision-readiness"
                    disabled={decisionBlockers.length > 0}
                  >
                    {appText("Record verification decision")}
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )
      )}
      <Button
        variant="ghost"
        disabled={decision.busy || decision.uncertain}
        onClick={close}
      >
        {appText("Close evidence review")}
      </Button>
    </section>
  );
}
