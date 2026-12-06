"use client";
import { RefreshButton } from "../components/ui/refresh-button";
import { CommercialConfiguration } from "./commercial-configuration";
import { StaffAdministration } from "./staff-administration";
import { EvidenceAccessLog } from "./evidence-views";
import { useHistory, HistoryPages } from "./history";
import { useAppTranslation } from "./locale";
import { educationLabel } from "./learner-education";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { ShieldCheck, CircleCheck, CirclePause, CircleX, Clock3, Eye, RotateCcw } from "lucide-react";
import { Button } from "../components/ui/button";
import { FilterButton } from "../components/ui/filter-button";
import { InfoTooltip } from "../components/ui/info-tooltip";
import { StatusBadge } from "../components/ui/status-controls";
import { Input } from "../components/ui/input";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/ui/tabs";
import { Notice, Feedback, useDecision } from "./tuition-workflow";
type Console = components["schemas"]["AdminConsole"];
type Privacy = components["schemas"]["PrivacyRequest"];
type Flag = components["schemas"]["ConsoleFlag"];
type Job = components["schemas"]["JobQueue"]["items"][number];
type Deletion = components["schemas"]["DeletionRecord"];
type Action =
  | { kind: "flag"; item: Flag }
  | { kind: "privacy"; item: Privacy }
  | { kind: "job"; item: Job }
  | { kind: "replay"; item: Deletion };
const label = (v: string) =>
  v === "guardian-evidence.scan_requested"
    ? "Guardian report scan"
    : v === "privacy.guardian_evidence_delete_requested"
      ? "Guardian report deletion"
      : v.toLowerCase().replaceAll("_", " ");
const when = (v: string, locale = "en-IN") =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(v));
const money = (v: number, locale = "en-IN") =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(v / 100);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Visible text shows the first 8 characters; full identifiers stay in titles and screen-reader text.
const shortId = (v: string) => (uuid.test(v) ? v.slice(0, 8) : v);
const flagNames: Record<string, string> = { ai: "AI ranking", checkout: "Checkout", proCalls: "Masked calls", revision: "Revision sessions" };
const flagName = (name: string) => flagNames[name] || (name.startsWith("teacherProPreview:") ? "Teacher Pro preview" : label(name));
const adminTabs = [
  ["overview", "Overview & controls", "See the platform at a glance: feature switches, teacher supply by region, current fees and release status."],
  ["people", "People & linkage", "Look up an account and see which learners, guardians and teacher profiles it is linked to. Read-only."],
  ["staff", "Staff access", "Add staff and approve or change staff access. Every change needs a second administrator."],
  ["commercial", "Fees & coverage", "Propose hiring fee and service region changes. Another administrator approves them before they apply."],
  ["privacy", "Privacy review", "Review correction and deletion requests from families and teachers, and record a decision."],
  ["recovery", "Recovery & backups", "Retry background jobs that failed repeatedly, and replay deletions after a backup restore."],
  ["audit", "Audit history", "Search the permanent record of staff actions and reads, with the reason for each."],
  ["health", "System health", "Check the API, database and background jobs: response times, error rates and queue backlog."],
  ["evidence", "Evidence access", "Super admin only: who opened each guardian report scan, when, for how long and in which browser, and who decided each relationship."],
] as const;
/** Hover/focus explanation beside a tab trigger; kept outside the trigger so the tab's accessible name stays exact. */
function TabHint({ id, text, children }: { id: string; text: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="admin-tab"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
    >
      {children}
      <div role="tooltip" id={id} className="info-tooltip-box admin-tab-tip" hidden={!open}>{text}</div>
    </div>
  );
}
/** Panel heading in the Staff access style: title, one short line, optional detail tooltip and control. */
function PanelHeading({ title, text, more, children }: { title: string; text: string; more?: string[]; children?: ReactNode }) {
  const { appText } = useAppTranslation();
  return (
    <header className="staff-list-heading">
      <div>
        <h4>{title}{more && <InfoTooltip label={appText("More about {0}", [title])} items={more} />}</h4>
        <p>{text}</p>
      </div>
      {children}
    </header>
  );
}
export function AdminConsole({ session }: { session: Session }) {
  const { appText, appError, appLocale } = useAppTranslation();

  if (session.account.role !== "ADMIN")
    return (
      <Notice error>
        {appText("Administrator access is required for this console.")}
      </Notice>
    );
  return <ConsoleWorkspace session={session} />;
}
function ConsoleWorkspace({ session }: { session: Session }) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [staffLocked, setStaffLocked] = useState(false);
  const [commercialLocked, setCommercialLocked] = useState(false);
  const requestedTab = useSearchParams().get("tab");
  const router = useRouter();
  const [tab, setTab] = useState(requestedTab === "staff" ? "staff" : "overview"),
    [selected, setSelected] = useState<Action | null>(null);
  useEffect(() => {
    if (requestedTab === "staff" && !selected && !staffLocked && !commercialLocked) setTab("staff");
  }, [requestedTab]);
  const current = useQuery({
    queryKey: ["admin-console", session.account.id],
    queryFn: ({ signal }) => api<Console>("/admin/console", { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  async function refresh() {
    const q = await current.refetch();
    if (q.error) throw q.error;
  }
  return (
    <div className="care-workspace admin-workspace">
      <div className="staff-security-guidance admin-guidance">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          {appText("Every change here needs a reason and is recorded in Audit history.")}{" "}
          <Link href="/guardian-verification" className="inline-link">
            {appText("Review guardian relationships")}
          </Link>
        </p>
        <InfoTooltip
          label={appText("About the administrator console")}
          items={[
            appText("Private administrator workspace. Staff access, hiring fee and coverage changes require independent review. Live release retains its separate qualification requirements."),
            appText("Use Staff access and Fees & coverage for independently reviewed changes. Live provider delivery, backup restore and operational release acceptance remain separate."),
          ]}
        />
      </div>
      <h2 className="sr-only">{appText("Administrator workspaces")}</h2>
      <Tabs
        value={tab}
        onValueChange={(v) => {
          if (!selected && !staffLocked && !commercialLocked) {
            setTab(v);
            if (v === "staff") router.replace("/dashboard/admin?tab=staff", {scroll:false});
            else if (requestedTab === "staff") router.replace("/dashboard/admin", {scroll:false});
          }
        }}
      >
        <TabsList
          className="care-tabs admin-tabs"
          aria-label={appText("Administrator workspaces")}
        >
          {adminTabs.filter(([v]) => v !== "evidence" || session.account.superAdmin).map(([v, n, hint]) => (
            <TabHint key={v} id={`admin-tab-hint-${v}`} text={appText(hint)}>
              <TabsTrigger
                value={v}
                aria-describedby={`admin-tab-hint-${v}`}
                disabled={!!selected || staffLocked || commercialLocked}
              >
                {appText(n)}
              </TabsTrigger>
            </TabHint>
          ))}
        </TabsList>
        <TabsContent value="commercial">
          <CommercialConfiguration
            session={session}
            onLockChange={setCommercialLocked}
          />
        </TabsContent>
        <TabsContent value="evidence">
          <EvidenceAccessLog session={session} />
        </TabsContent>
        <TabsContent value="staff">
          <StaffAdministration
            session={session}
            onLockChange={setStaffLocked}
          />
        </TabsContent>
        <TabsContent value="overview">
          {current.isPending && (
            <p role="status">{appText("Loading console state…")}</p>
          )}
          {current.error && (
            <Notice error>
              {appText("Console state could not be loaded.")}{" "}
              <Button
                variant="outline"
                disabled={!!selected}
                onClick={() => current.refetch()}
              >
                {appText("Retry console state")}{" "}
              </Button>
            </Notice>
          )}
          {current.data && !current.error && (
            <section className="staff-workspace admin-pane" aria-label={appText("Overview & controls")}>
              <header className="staff-heading">
                <div>
                  <h3>{appText("Platform at a glance")}</h3>
                  <p>{appText("Current switches, teacher supply, fees and release status. Every change on this page goes through a recorded review.")}</p>
                </div>
                <RefreshButton label={appText("Refresh console state")} disabled={!!selected || current.isFetching} onClick={() => current.refetch()} />
              </header>
              <dl className="admin-facts">
                <div><dt>{appText("Recorded")}</dt><dd>{when(current.data.asOf, appLocale)} {appText("IST")}</dd></div>
                <div><dt>{appText("Mode")}</dt><dd>{appText(label(current.data.mode))}</dd></div>
                <div><dt>{appText("Accounts")}</dt><dd>{current.data.accounts}</dd></div>
                <div><dt>{appText("Privacy requests waiting")}</dt><dd>{current.data.pendingPrivacy}</dd></div>
              </dl>
              <div className="staff-columns">
                <section className="care-card" aria-labelledby="admin-feature-controls">
                  <header className="staff-list-heading">
                    <div>
                      <h4 id="admin-feature-controls">{appText("Feature controls")}</h4>
                      <p>{appText("Turn platform features on or off. Paused features stay blocked until provider and release evidence is reviewed.")}</p>
                    </div>
                    <InfoTooltip label={appText("About feature controls")} items={[appText("A flag change does not authorize release or prove provider readiness.")]} />
                  </header>
                  {current.data.flags.map((f) => (
                    <article className="staff-person admin-row" key={f.name}>
                      <div className="staff-row-heading">
                        <div>
                          <h5>{appText(flagName(f.name))}</h5>
                          <p>
                            {appText("Version {0}", [f.version])}
                            {f.name.startsWith("teacherProPreview:") && <> · {appText("Teacher")} <span title={f.name.split(":")[1]}>{shortId(f.name.split(":")[1] || "")}</span></>}
                          </p>
                        </div>
                        <StatusBadge label={f.enabled ? appText("Enabled") : appText("Paused")} tone={f.enabled ? "success" : "neutral"} icon={f.enabled ? CircleCheck : CirclePause} />
                      </div>
                      {!f.enabled && f.name !== "revision" && (
                        <p className="admin-row-note">{appText("Activation is blocked until reviewed provider/release evidence exists.")}</p>
                      )}
                      <FilterButton
                        className="admin-row-action"
                        disabled={!!selected || (!f.enabled && f.name !== "revision")}
                        onClick={() => setSelected({ kind: "flag", item: f })}
                      >
                        {f.enabled ? appText("Review pause") : appText("Review enable")}
                        <span className="sr-only"> {f.name}</span>
                      </FilterButton>
                    </article>
                  ))}
                </section>
                <section className="care-card">
                  <PanelHeading
                    title={appText("Regional supply snapshot")}
                    text={appText("Teacher profiles by region and review status.")}
                    more={[appText("Recorded teacher profile statuses, grouped by region. Approval status alone does not prove current screening, available capacity or a qualified pilot supply.")]}
                  />
                  {current.data.supply.length ? (
                    <table className="admin-table">
                      <thead><tr><th scope="col">{appText("Region")}</th><th scope="col">{appText("Status")}</th><th scope="col">{appText("Profiles")}</th></tr></thead>
                      <tbody>
                        {current.data.supply.map((r) => (
                          <tr key={r.region + r.status}>
                            <th scope="row">{r.region}</th>
                            <td>{appText(label(r.status))}</td>
                            <td>{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="staff-empty">{appText("No supply records.")}</p>
                  )}
                  <p className="admin-row-note">
                    {appText("Up to")} {current.data.supplyLimit}{" "}
                    {appText("region/status groups. Region and service configuration changes remain pending.")}
                  </p>
                </section>
              </div>
              <div className="staff-columns">
                <section className="care-card">
                  <PanelHeading
                    title={appText("Current commercial rules")}
                    text={appText("Fee examples from the current pricing rules. Change them in Fees & coverage.")}
                    more={[appText("Read-only examples from the code's current pricing functions. Accepted terms remain immutable; policy editing, history and rollback require the separate configuration workflow.")]}
                  />
                  <div className="admin-policy">
                    <div>
                      <h5>{appText("Placement fee examples")}</h5>
                      <ul>
                        {current.data.commercial.placementExamples.map((p) => (
                          <li key={p.monthlyPaise}>
                            {money(p.monthlyPaise, appLocale)} {appText("monthly tuition →")}{" "}
                            <strong>{money(p.feePaise, appLocale)}</strong> {appText("platform fee")}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h5>{appText("Revision prices")}</h5>
                      <ul>
                        {current.data.commercial.revisionPrices.map((p) => (
                          <li key={p.minutes}>
                            {p.minutes} {appText("minutes ·")} {money(p.amountPaise, appLocale)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
                <section className="care-card">
                  <PanelHeading
                    title={appText("Integration and release state")}
                    text={appText("Configured provider modes and the release gate.")}
                    more={[appText("These are configured modes, not uptime checks or qualification. Current live adapters remain unqualified.")]}
                  />
                  <dl className="admin-modes">
                    {current.data.integrations.map((i) => (
                      <div key={i.name}><dt>{i.name}</dt><dd>{appText(label(i.mode))}</dd></div>
                    ))}
                  </dl>
                  <Notice error>
                    {appText("Live release:")} {appText(label(current.data.release.status))}
                    {appText(". Provider qualification:")}{" "}
                    {appText(label(current.data.release.providerQualification))}
                    {appText(". This console cannot override the release verifier.")}
                  </Notice>
                </section>
              </div>
              <section className="care-card admin-links">
                <PanelHeading title={appText("Specialist workspaces")} text={appText("Dedicated pages for screening, matching, support, reports and finance.")} />
                <nav aria-label={appText("Specialist workspaces")}>
                  <Link href="/dashboard/review">{appText("Teacher screening & private evidence")}</Link>
                  <Link href="/dashboard/matching">{appText("Matching & publication")}</Link>
                  <Link href="/dashboard/support">{appText("Support & disputes")}</Link>
                  <Link href="/dashboard/reports">{appText("Operational reports & cohorts")}</Link>
                  <Link href="/dashboard/finance">{appText("Finance & recorded obligations")}</Link>
                </nav>
              </section>
            </section>
          )}
          {selected?.kind === "flag" && (
            <AdminDecision
              key={selected.item.name}
              action={{
                kind: "flag",
                item:
                  current.data?.flags.find(
                    (f) => f.name === selected.item.name,
                  ) || selected.item,
              }}
              session={session}
              readError={!!current.error}
              refresh={refresh}
              onClose={() => setSelected(null)}
            />
          )}
        </TabsContent>
        <TabsContent value="people">
          <People session={session} />
        </TabsContent>
        <TabsContent value="privacy">
          <PrivacyReview
            session={session}
            selected={selected?.kind === "privacy" ? selected : null}
            select={(a) => setSelected(a)}
          />
        </TabsContent>
        <TabsContent value="recovery">
          <Recovery
            session={session}
            selected={
              selected && ["job", "replay"].includes(selected.kind)
                ? selected
                : null
            }
            select={(a) => setSelected(a)}
          />
        </TabsContent>
        <TabsContent value="health">
          <SystemHealth session={session} />
        </TabsContent>
        <TabsContent value="audit">
          <AuditHistory session={session} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
function People({ session }: { session: Session }) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [role, setRole] = useState(""),
    [draft, setDraft] = useState(""),
    [id, setId] = useState(""),
    [selected, setSelected] = useState(""),
    [error, setError] = useState("");
  const list = useInfiniteQuery({
    queryKey: ["admin-accounts", session.account.id, role, id],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<components["schemas"]["AdminAccountList"]>(
        `/admin/accounts?${new URLSearchParams({ limit: "20", ...(role ? { role } : {}), ...(id ? { id } : {}), ...(pageParam ? { cursor: pageParam } : {}) })}`,
        { signal },
      ),
    getNextPageParam: (p) => p.nextCursor || undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const detail = useHistory<components["schemas"]["AdminLinkage"]>({
    queryKey: ["admin-linkage", session.account.id, selected],
    path: `/admin/accounts/${selected}/linkage`,
    enabled: !!selected,
    arrayKeys: ["children"],
  });
  const accounts = list.error ? [] : list.data?.pages.flatMap((p) => p.items) || [];
  return (
    <section className="staff-workspace admin-pane" aria-label={appText("People & linkage")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("People & supervised linkage")}</h3>
          <p>{appText("Find an account and inspect its learner, guardian and teacher links. This view is read-only.")}</p>
        </div>
        <InfoTooltip
          label={appText("About people & linkage")}
          items={[appText("Minimal account status and supervised learner/teacher links. Contact details, notes, feedback, session credentials and impersonation are excluded.")]}
        />
      </header>
      <form
        className="staff-list-heading admin-filters"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim() && !uuid.test(draft.trim())) {
            setError("Enter a complete account UUID.");
            return;
          }
          setError("");
          setId(draft.trim());
          setSelected("");
        }}
      >
        <label className="field">
          <span>{appText("Account role")}</span>
          <select
            id="admin-role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setSelected("");
            }}
          >
            <option value="">{appText("All roles")}</option>
            {["GUARDIAN", "STUDENT", "TEACHER", "OPERATOR", "REVIEWER", "FINANCE", "TUITION_MANAGER", "ADMIN"].map((r) => (
              <option key={r} value={r}>
                {appText(label(r))}
              </option>
            ))}
          </select>
        </label>
        <label className="field admin-filter-grow">
          <span>{appText("Exact account ID (optional)")}</span>
          <Input id="admin-account-id" value={draft} placeholder={appText("Paste a full account ID")} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <FilterButton type="submit" accent>{appText("Apply account ID")}</FilterButton>
      </form>
      {error && <Notice error>{appError(error)}</Notice>}
      <div className="staff-columns">
        <section className="care-card" aria-label={appText("Accounts")}>
          <PanelHeading title={appText("Accounts")} text={appText("Choose an account to inspect its links.")} />
          {list.isPending && <p role="status">{appText("Loading account directory…")}</p>}
          {list.error && (
            <Notice error>
              {appText("Account directory unavailable.")}{" "}
              <Button variant="outline" onClick={() => list.refetch()}>
                {appText("Retry account directory")}
              </Button>
            </Notice>
          )}
          {!list.isPending && !list.error && !accounts.length && (
            <p className="staff-empty">{appText("No accounts match these filters.")}</p>
          )}
          {accounts.map((a) => (
            <article className={"staff-person admin-row" + (selected === a.id ? " is-selected" : "")} key={a.id}>
              <div className="staff-row-heading">
                <div>
                  <h5>{a.name}</h5>
                  <p>
                    {appText(label(a.role))} · {a.region} · <span title={a.id}>{shortId(a.id)}</span>
                  </p>
                </div>
                <div className="admin-row-side">
                  <div className="admin-badges">
                    <StatusBadge label={a.disabled ? appText("Disabled") : appText("Enabled")} tone={a.disabled ? "danger" : "success"} icon={a.disabled ? CircleX : CircleCheck} />
                    <StatusBadge label={a.verified ? appText("Verified") : appText("Unverified")} tone={a.verified ? "accent" : "neutral"} icon={a.verified ? ShieldCheck : Clock3} />
                  </div>
                  <FilterButton className="admin-row-action" aria-pressed={selected === a.id} onClick={() => setSelected(a.id)}>
                    <Eye size={14} aria-hidden="true" />
                    {appText("Inspect linkage")}
                    <span className="sr-only"> {a.id.slice(0, 8)}</span>
                  </FilterButton>
                </div>
              </div>
            </article>
          ))}
          {!list.error && list.hasNextPage && (
            <div className="staff-directory-pages">
              <FilterButton disabled={list.isFetching} onClick={() => list.fetchNextPage()}>
                {appText("Load more accounts")}
              </FilterButton>
            </div>
          )}
        </section>
        <section className="care-card admin-detail" aria-label={appText("Recorded account linkage")}>
          <PanelHeading title={appText("Recorded account linkage")} text={appText("Learners, guardians and teacher profile linked to the selected account.")} />
          {!selected && <p className="staff-empty">{appText("Select an account to see its links.")}</p>}
          {selected && detail.isPending && <p role="status">{appText("Loading supervised linkage…")}</p>}
          {selected && <HistoryPages history={detail} label="Account learner linkage" />}
          {selected && detail.error && (
            <Notice error>
              {appText("Linkage unavailable.")}{" "}
              <Button variant="outline" onClick={() => detail.refetch()}>
                {appText("Retry account linkage")}
              </Button>
            </Notice>
          )}
          {selected && detail.data && !detail.error && (
            <>
              <dl className="admin-modes">
                <div><dt>{appText("Account")}</dt><dd>{detail.data.account.name}</dd></div>
                <div><dt>{appText("Account ID")}</dt><dd className="admin-id">{detail.data.account.id}</dd></div>
              </dl>
              {detail.data.children.length ? (
                <ul className="admin-linkage">
                  {detail.data.children.map((c) => (
                    <li key={c.id}>
                      <strong>
                        {c.alias} ·{" "}
                        {c.grade === null ? appText(educationLabel(c)) : appText("Class {0}, {1}", [c.grade, c.board])}
                      </strong>
                      <dl className="admin-modes">
                        <div><dt>{appText("Learner")}</dt><dd className="admin-id">{c.id}</dd></div>
                        <div><dt>{appText("Guardian")}</dt><dd className="admin-id">{c.guardianId}</dd></div>
                        <div>
                          <dt>{appText("Student account")}</dt>
                          <dd>
                            {c.studentAccountId
                              ? appText("Student {0} · {1}", [
                                  c.studentAccountId,
                                  c.studentAccessRevokedAt
                                    ? appText("Access revoked")
                                    : appText("Access link recorded; consent must also remain active"),
                                ])
                              : appText("No student account link")}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="staff-empty">{appText("No guardian/student learner links recorded.")}</p>
              )}
              {detail.data.teacher && (
                <dl className="admin-modes">
                  <div><dt>{appText("Teacher profile")}</dt><dd className="admin-id">{detail.data.teacher.id}</dd></div>
                  <div><dt>{appText("Status")}</dt><dd>{appText(label(detail.data.teacher.status))} · {detail.data.teacher.region}</dd></div>
                  <div><dt>{appText("Profile revision")}</dt><dd>{detail.data.teacher.profileRevision}</dd></div>
                </dl>
              )}
              <p className="admin-row-note">
                {appText("Latest")} {detail.data.limit}{" "}
                {appText("linkage records. Staff grants, verification and account changes require their separate approved workflow.")}
              </p>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
function PrivacyReview({
  session,
  selected,
  select,
}: {
  session: Session;
  selected: Extract<Action, { kind: "privacy" }> | null;
  select: (a: Action | null) => void;
}) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [status, setStatus] = useState("PENDING");
  const list = useInfiniteQuery({
    queryKey: ["admin-privacy", session.account.id, status],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<components["schemas"]["AdminPrivacyQueue"]>(
        `/admin/privacy-requests?${new URLSearchParams({ status, limit: "20", ...(pageParam ? { cursor: pageParam } : {}) })}`,
        { signal },
      ),
    getNextPageParam: (p) => p.nextCursor || undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = list.error ? [] : list.data?.pages.flatMap((p) => p.items) || [];
  async function refresh() {
    const q = await list.refetch();
    if (q.error) throw q.error;
  }
  return (
    <section className="staff-workspace admin-pane" aria-label={appText("Privacy review")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("Private correction & deletion review")}</h3>
          <p>{appText("Requests from families and teachers to correct or delete their data. Review the request and policy, then record a decision.")}</p>
        </div>
        <InfoTooltip
          label={appText("About privacy review")}
          items={[appText("Review the recorded request and policy before acting. Rejecting a deletion request does not automatically restore consent, student access or teacher approval.")]}
        />
      </header>
      <section className="care-card" aria-label={appText("Privacy requests")}>
        <PanelHeading title={appText("Privacy requests")} text={appText("Pending requests need a decision. Your own requests are reviewed by another administrator.")}>
          <label className="field">
            <span>{appText("Privacy request status")}</span>
            <select id="admin-privacy-status" value={status} disabled={!!selected} onChange={(e) => setStatus(e.target.value)}>
              {["PENDING", "COMPLETED", "REJECTED"].map((s) => (
                <option key={s} value={s}>
                  {appText(label(s))}
                </option>
              ))}
            </select>
          </label>
        </PanelHeading>
        {list.isPending && <p role="status">{appText("Loading privacy requests…")}</p>}
        {list.error && (
          <Notice error>
            {appText("Privacy queue unavailable.")}{" "}
            <Button variant="outline" disabled={!!selected} onClick={() => list.refetch()}>
              {appText("Retry privacy queue")}
            </Button>
          </Notice>
        )}
        {!list.isPending && !list.error && !rows.length && (
          <p className="staff-empty">{appText("No privacy requests in this status.")}</p>
        )}
        {rows.map((p) => (
          <article className="staff-person admin-row" key={p.id}>
            <div className="staff-row-heading">
              <div>
                <h5>{appText(label(p.kind))} · {appText(label(p.scope))}</h5>
                <p>
                  {when(p.createdAt, appLocale)} {appText("IST")} · {appText("Version {0}", [p.version])} · <span title={p.id}>{shortId(p.id)}</span>
                </p>
              </div>
              <StatusBadge
                label={appText(label(p.status))}
                tone={p.status === "PENDING" ? "warning" : p.status === "COMPLETED" ? "success" : "neutral"}
                icon={p.status === "PENDING" ? Clock3 : p.status === "COMPLETED" ? CircleCheck : CircleX}
              />
            </div>
            <p className="staff-request-next">{p.reason}</p>
            {p.resolution && (
              <p>
                {appText("Recorded outcome:")} {p.resolution} {appText("· Policy")} {p.policyVersion}
              </p>
            )}
            {p.accountId === session.account.id && <p className="admin-row-note">{appText("Another administrator must review your request.")}</p>}
            <FilterButton
              className="admin-row-action"
              disabled={!!selected || !!list.error || p.status !== "PENDING" || p.accountId === session.account.id}
              onClick={() => select({ kind: "privacy", item: p })}
            >
              {appText("Review privacy request")}
              <span className="sr-only"> {p.id.slice(0, 8)}</span>
            </FilterButton>
          </article>
        ))}
        {!list.error && list.hasNextPage && (
          <div className="staff-directory-pages">
            <FilterButton disabled={!!selected || list.isFetching} onClick={() => list.fetchNextPage()}>
              {appText("Load more privacy requests")}
            </FilterButton>
          </div>
        )}
      </section>
      {selected && (
        <AdminDecision
          key={selected.item.id}
          action={{
            kind: "privacy",
            item: rows.find((p) => p.id === selected.item.id) || selected.item,
          }}
          available={rows.some((p) => p.id === selected.item.id && p.status === "PENDING")}
          session={session}
          readError={!!list.error}
          refresh={refresh}
          onClose={() => select(null)}
        />
      )}
    </section>
  );
}
function Recovery({
  session,
  selected,
  select,
}: {
  session: Session;
  selected: Action | null;
  select: (a: Action | null) => void;
}) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [status, setStatus] = useState("FAILED");
  const jobs = useHistory<components["schemas"]["JobQueue"]>({
    queryKey: ["admin-jobs", session.account.id, status],
    path: `/admin/jobs?status=${status}`,
  });
  const ledger = useInfiniteQuery({
    queryKey: ["admin-ledger", session.account.id],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<components["schemas"]["DeletionLedger"]>(
        `/admin/privacy/deletion-ledger${pageParam ? "?cursor=" + pageParam : ""}`,
        { signal },
      ),
    getNextPageParam: (p) => p.nextCursor || undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  async function refresh() {
    const a = await jobs.refetch();
    if (a.error) throw a.error;
    const b = await ledger.refetch();
    if (b.error) throw b.error;
  }
  const ledgerRows = ledger.error
    ? []
    : ledger.data?.pages.flatMap((p) => p.items) || [];
  const current =
    selected?.kind === "job"
      ? {
          kind: "job" as const,
          item:
            jobs.data?.items.find((j) => j.id === selected.item.id) ||
            selected.item,
        }
      : selected?.kind === "replay"
        ? {
            kind: "replay" as const,
            item:
              ledgerRows.find((r) => r.id === selected.item.id) ||
              selected.item,
          }
        : null;
  return (
    <section className="staff-workspace admin-pane" aria-label={appText("Recovery & backups")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("Recovery & backups")}</h3>
          <p>{appText("Retry background jobs that stopped after repeated failures, and replay recorded deletions after a verified backup restore.")}</p>
        </div>
      </header>
      <div className="staff-columns">
        <section className="care-card" aria-label={appText("Recovery queue")}>
          <PanelHeading
            title={appText("Recovery queue")}
            text={appText("Unprocessed background jobs, oldest first.")}
            more={[appText("Sanitized unprocessed jobs, oldest first. Load more records to continue. Only exhausted private scan/deletion jobs have this reviewed retry; payment, meeting and delivery jobs require their dedicated recovery workflow. A queued retry does not prove processing.")]}
          >
            <label className="field">
              <span>{appText("Recovery job filter")}</span>
              <select id="admin-job-status" value={status} disabled={!!selected} onChange={(e) => setStatus(e.target.value)}>
                <option value="FAILED">{appText("Exhausted attempts")}</option>
                <option value="PENDING">{appText("All unprocessed (including exhausted)")}</option>
              </select>
            </label>
          </PanelHeading>
          {jobs.isPending && <p role="status">{appText("Loading recovery jobs…")}</p>}
          <HistoryPages history={jobs} label="Recovery jobs" disabled={!!selected} />
          {jobs.error && (
            <Notice error>
              {appText("Recovery jobs unavailable.")}{" "}
              <Button variant="outline" disabled={!!selected} onClick={() => jobs.refetch()}>
                {appText("Retry recovery queue")}
              </Button>
            </Notice>
          )}
          {jobs.data && !jobs.error && !jobs.data.items.length && (
            <p className="staff-empty">{appText("No recovery jobs in this filter.")}</p>
          )}
          {jobs.data?.items.map((j) => (
            <article className="staff-person admin-row" key={j.id}>
              <div className="staff-row-heading">
                <div>
                  <h5>{appText(label(j.type))}</h5>
                  <p>
                    {when(j.createdAt, appLocale)} {appText("IST")} · {appText("Resource")} <span title={j.aggregateId}>{shortId(j.aggregateId)}</span>
                  </p>
                </div>
                <StatusBadge label={appText("{0} attempts", [j.attempts])} tone={j.attempts >= 5 ? "danger" : "warning"} icon={RotateCcw} />
              </div>
              <FilterButton
                className="admin-row-action"
                disabled={
                  !!selected ||
                  !!jobs.error ||
                  j.attempts < 5 ||
                  j.attempts > 50 ||
                  !["evidence.scan_requested", "privacy.evidence_delete_requested", "guardian-evidence.scan_requested", "privacy.guardian_evidence_delete_requested"].includes(j.type)
                }
                onClick={() => select({ kind: "job", item: j })}
              >
                {appText("Review retry")}
                <span className="sr-only"> {j.id.slice(0, 8)}</span>
              </FilterButton>
            </article>
          ))}
        </section>
        <section className="care-card" aria-label={appText("Backup deletion replay ledger")}>
          <PanelHeading
            title={appText("Backup deletion replay ledger")}
            text={appText("Permanent deletion markers to re-apply after a backup restore.")}
            more={[appText("Immutable deletion markers preserve policy and retention exceptions. Replay after a separately verified restore to reapply application scrubbing. This does not perform or qualify a backup restore, erase external backups or verify private-file delivery.")]}
          />
          {ledger.isPending && <p role="status">{appText("Loading deletion ledger…")}</p>}
          {ledger.error && (
            <Notice error>
              {appText("Deletion ledger unavailable.")}{" "}
              <Button variant="outline" disabled={!!selected} onClick={() => ledger.refetch()}>
                {appText("Retry deletion ledger")}
              </Button>
            </Notice>
          )}
          {!ledger.isPending && !ledger.error && !ledgerRows.length && (
            <p className="staff-empty">{appText("No deletion markers recorded.")}</p>
          )}
          {ledgerRows.map((r) => (
            <article className="staff-person admin-row" key={r.id}>
              <div className="staff-row-heading">
                <div>
                  <h5>{appText(label(r.scope))} · <span title={r.id}>{shortId(r.id)}</span></h5>
                  <p>
                    {appText("Policy")} {r.policyVersion} · {when(r.createdAt, appLocale)} {appText("IST")}
                  </p>
                </div>
              </div>
              <p className="staff-request-next">{r.retentionReason}</p>
              <FilterButton className="admin-row-action" disabled={!!selected || !!ledger.error} onClick={() => select({ kind: "replay", item: r })}>
                {appText("Review replay")}
                <span className="sr-only"> {r.id.slice(0, 8)}</span>
              </FilterButton>
            </article>
          ))}
          {!ledger.error && ledger.hasNextPage && (
            <div className="staff-directory-pages">
              <FilterButton disabled={!!selected || ledger.isFetching} onClick={() => ledger.fetchNextPage()}>
                {appText("Load more deletion markers")}
              </FilterButton>
            </div>
          )}
        </section>
      </div>
      {current && (
        <AdminDecision
          key={current.item.id}
          action={current}
          available={current.kind !== "job" || !!jobs.data?.items.some((j) => j.id === current.item.id && j.attempts >= 5 && j.attempts <= 50)}
          session={session}
          readError={current.kind === "job" ? !!jobs.error : !!ledger.error}
          refresh={refresh}
          onClose={() => select(null)}
        />
      )}
    </section>
  );
}
function AuditHistory({ session }: { session: Session }) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [draft, setDraft] = useState(""),
    [action, setAction] = useState("");
  const list = useInfiniteQuery({
    queryKey: ["admin-audit", session.account.id, action],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<components["schemas"]["AdminAuditList"]>(
        `/admin/audit?${new URLSearchParams({ limit: "20", ...(action ? { action } : {}), ...(pageParam ? { cursor: pageParam } : {}) })}`,
        { signal },
      ),
    getNextPageParam: (p) => p.nextCursor || undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const records = list.error ? [] : list.data?.pages.flatMap((p) => p.items) || [];
  return (
    <section className="staff-workspace admin-pane" aria-label={appText("Audit history")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("Append-only audit history")}</h3>
          <p>{appText("Every staff action and private read, newest first, with the reason recorded at the time. Records cannot be edited or deleted.")}</p>
        </div>
        <InfoTooltip
          label={appText("About audit history")}
          items={[appText("Recorded actions, resources and reasons. Raw before/after payloads and actor credentials are excluded. Reads are audited too.")]}
        />
      </header>
      <form
        className="staff-list-heading admin-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setAction(draft.trim());
        }}
      >
        <label className="field admin-filter-grow">
          <span>{appText("Exact audit action (optional)")}</span>
          <Input id="admin-audit-action" value={draft} maxLength={80} placeholder={appText("For example ADMIN_CONSOLE_READ")} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <FilterButton type="submit" accent>{appText("Apply audit action")}</FilterButton>
      </form>
      <section className="care-card" aria-label={appText("Audit records")}>
        {list.isPending && <p role="status">{appText("Loading audit history…")}</p>}
        {list.error && (
          <Notice error>
            {appText("Audit history unavailable.")}{" "}
            <Button variant="outline" onClick={() => list.refetch()}>
              {appText("Retry audit history")}
            </Button>
          </Notice>
        )}
        {!list.isPending && !list.error && !records.length && (
          <p className="staff-empty">{appText("No audit records match this action.")}</p>
        )}
        <ol className="admin-audit">
          {records.map((a) => (
            <li key={a.id}>
              <div className="staff-row-heading">
                <strong>{appText(label(a.action))}</strong>
                <time dateTime={a.createdAt}>{when(a.createdAt, appLocale)} {appText("IST")}</time>
              </div>
              <p>{a.reason}</p>
              <small>
                {appText("Resource")} <span className="admin-id">{a.aggregateId}</span>
              </small>
            </li>
          ))}
        </ol>
        {!list.error && list.hasNextPage && (
          <div className="staff-directory-pages">
            <FilterButton disabled={list.isFetching} onClick={() => list.fetchNextPage()}>
              {appText("Load earlier audit records")}
            </FilterButton>
          </div>
        )}
      </section>
    </section>
  );
}
type Health = components["schemas"]["SystemHealth"];
type HealthStatus = Health["overall"];
const healthTone = (s: HealthStatus) => (s === "OK" ? "success" : s === "DEGRADED" ? "warning" : "danger");
const healthIcon = (s: HealthStatus) => (s === "OK" ? CircleCheck : s === "DEGRADED" ? Clock3 : CircleX);
const healthLabel = (s: HealthStatus) => (s === "OK" ? "Healthy" : s === "DEGRADED" ? "Degraded" : "Down");
/** Compact elapsed time: 45s, 12m, 3h 5m, 2d 4h. */
const duration = (seconds: number | null) => {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
};
function HealthCard({ title, status, about, rows }: { title: string; status: HealthStatus; about: string[]; rows: [string, ReactNode][] }) {
  const { appText } = useAppTranslation();
  return (
    <section className="care-card admin-health-card" aria-label={title}>
      <header className="staff-row-heading">
        <h4>{title}<InfoTooltip label={appText("More about {0}", [title])} items={about} /></h4>
        <StatusBadge label={appText(healthLabel(status))} tone={healthTone(status)} icon={healthIcon(status)} />
      </header>
      <dl className="admin-modes">
        {rows.map(([name, value]) => (
          <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </section>
  );
}
function SystemHealth({ session }: { session: Session }) {
  const { appText, appLocale } = useAppTranslation();
  // Each read is audited, so this refreshes on request rather than polling.
  const health = useQuery({
    queryKey: ["admin-system-health", session.account.id],
    queryFn: ({ signal }) => api<Health>("/admin/system-health", { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const h = health.error ? undefined : health.data, ms = (v: number | null) => (v === null ? "—" : `${v} ms`);
  return (
    <section className="staff-workspace admin-pane" aria-label={appText("System health")}>
      <header className="staff-heading">
        <div>
          <h3>{appText("System health")}</h3>
          <p>{appText("Live checks of the API, database and background work. Each check is recorded in Audit history.")}</p>
        </div>
        <RefreshButton label={appText("Check system health again")} disabled={health.isFetching} onClick={() => health.refetch()} />
      </header>
      {health.isPending && <p role="status">{appText("Checking system health…")}</p>}
      {health.error && (
        <Notice error>
          {appText("System health could not be checked.")}{" "}
          <Button variant="outline" disabled={health.isFetching} onClick={() => health.refetch()}>
            {appText("Retry health check")}
          </Button>
        </Notice>
      )}
      {h && (
        <>
          <div className={`admin-health-overall is-${h.overall.toLowerCase()}`} role="status">
            <StatusBadge label={appText(healthLabel(h.overall))} tone={healthTone(h.overall)} icon={healthIcon(h.overall)} />
            <p>
              <strong>
                {appText(h.overall === "OK" ? "All systems are working normally." : h.overall === "DEGRADED" ? "Some parts are slow or failing. Check the cards below." : "A service is down or stalled. Check the cards below.")}
              </strong>{" "}
              {appText("Checked {0} IST", [when(h.checkedAt, appLocale)])}
            </p>
          </div>
          <div className="admin-health-grid">
            <HealthCard
              title={appText("API")}
              status={h.api.status}
              about={[appText("Degraded when more than 5% of the last 15 minutes of requests fail, the slowest 5% take over 1.5 seconds, or the server is overloaded.")]}
              rows={[
                [appText("Requests (15 min)"), `${h.api.requests.total} · ${appText("{0}/min", [h.api.requests.perMinute])}`],
                [appText("Server errors"), `${h.api.requests.serverErrors} · ${h.api.requests.errorRatePercent}%`],
                [appText("Client errors"), String(h.api.requests.clientErrors)],
                [appText("Response time p50 / p95 / p99"), `${ms(h.api.requests.p50Ms)} / ${ms(h.api.requests.p95Ms)} / ${ms(h.api.requests.p99Ms)}`],
                [appText("Server load (event-loop delay p99)"), `${h.api.eventLoopDelayMs.p99} ms`],
                [appText("Memory in use"), `${h.api.memory.rssMb} MB`],
                [appText("Running for"), duration(h.api.uptimeSeconds)],
                [appText("Runtime"), `Node ${h.api.nodeVersion}`],
              ]}
            />
            <HealthCard
              title={appText("Database")}
              status={h.database.status}
              about={[appText("Measures one round trip to PostgreSQL. Degraded above 1 second.")]}
              rows={[[appText("Round-trip time"), ms(h.database.latencyMs)]]}
            />
            <HealthCard
              title={appText("Background jobs")}
              status={h.queue.status}
              about={[appText("The worker checks for jobs every two seconds. A job waiting over 3 minutes or any permanently failed job means Degraded; over 15 minutes means the worker has stopped.")]}
              rows={[
                [appText("Waiting jobs"), String(h.queue.backlog)],
                [appText("Failed after retries"), String(h.queue.failed)],
                [appText("Oldest waiting"), duration(h.queue.oldestPendingSeconds)],
                [appText("Last job finished"), h.queue.lastProcessedAt ? `${when(h.queue.lastProcessedAt, appLocale)} ${appText("IST")}` : "—"],
              ]}
            />
            <HealthCard
              title={appText("Email queue")}
              status={h.email.status}
              about={[appText("Sign-in codes and notifications waiting to send. Failed counts cover the last 24 hours.")]}
              rows={[
                [appText("Waiting emails"), String(h.email.pending)],
                [appText("Failed (24 hours)"), String(h.email.failedLastDay)],
                [appText("Oldest waiting"), duration(h.email.oldestPendingSeconds)],
              ]}
            />
          </div>
          <p className="admin-row-note">{appText("Request figures cover this API server since it started, up to the last 15 minutes. External uptime monitoring uses the public health/ready check.")}</p>
        </>
      )}
    </section>
  );
}
function AdminDecision({
  action,
  session,
  refresh,
  onClose,
  available = true,
  readError = false,
}: {
  action: Action;
  session: Session;
  refresh: () => Promise<void>;
  onClose: () => void;
  available?: boolean;
  readError?: boolean;
}) {
  const { appText, appError, appLocale } = useAppTranslation();

  const [choice, setChoice] = useState(""),
    [reason, setReason] = useState(""),
    [policy, setPolicy] = useState(""),
    [retention, setRetention] = useState(""),
    [restore, setRestore] = useState(""),
    [review, setReview] = useState(false),
    [agreed, setAgreed] = useState(false),
    [saved, setSaved] = useState(false),
    [flagTarget] = useState(
      action.kind === "flag" ? !action.item.enabled : false,
    ),
    sending = useRef(false);
  const identity = action.kind === "flag" ? action.item.name : action.item.id;
  const decision = useDecision(session, refresh, (value) => {
    if (!value || typeof value !== "object") return false;
    if (action.kind === "flag")
      return (
        "name" in value &&
        value.name === identity &&
        "version" in value &&
        typeof value.version === "number" &&
        value.version > 0 &&
        "enabled" in value &&
        value.enabled === flagTarget
      );
    if (action.kind === "replay")
      return (
        "deletionRecordId" in value &&
        value.deletionRecordId === identity &&
        "status" in value &&
        value.status === "REPLAYED"
      );
    return "id" in value && value.id === identity;
  });
  const title =
    action.kind === "flag"
      ? "Review feature change"
      : action.kind === "privacy"
        ? "Review privacy decision"
        : action.kind === "job"
          ? "Review recovery retry"
          : "Review deletion replay";
  function operation() {
    const trimmed = reason.trim();
    if (
      !available ||
      !trimmed ||
      trimmed.length >
        (action.kind === "privacy" || action.kind === "replay" ? 1000 : 500)
    ) {
      decision.invalid(
        "Load the current record and add a reason within its limit.",
      );
      return null;
    }
    if (action.kind === "flag" && action.item.enabled === flagTarget) {
      decision.invalid(
        "This flag already matches your intended state. Discard this draft and inspect the current control.",
      );
      return null;
    }
    if (action.kind === "flag")
      return {
        path: `/admin/flags/${identity}`,
        body: {
          enabled: flagTarget,
          expectedVersion: action.item.version,
          reason: trimmed,
          confirmed: true,
        },
      };
    if (action.kind === "job")
      return {
        path: `/admin/jobs/${identity}/retries`,
        body: {
          expectedAttempts: action.item.attempts,
          reason: trimmed,
          confirmed: true,
        },
      };
    if (action.kind === "replay") {
      if (!restore.trim()) {
        decision.invalid("Record the separately verified restore reference.");
        return null;
      }
      return {
        path: `/admin/privacy/deletion-ledger/${identity}/replays`,
        body: {
          restoreReference: restore.trim(),
          reason: trimmed,
          confirmed: true,
        },
      };
    }
    if (
      !choice ||
      !policy.trim() ||
      (choice === "FULFIL" &&
        action.item.kind === "DELETION" &&
        !retention.trim())
    ) {
      decision.invalid(
        "Choose a decision, record its policy and the deletion retention exception when fulfilling.",
      );
      return null;
    }
    return {
      path: `/admin/privacy-requests/${identity}/reviews`,
      body: {
        expectedVersion: action.item.version,
        action: choice,
        reason: trimmed,
        policyVersion: policy.trim(),
        ...(choice === "FULFIL" && action.item.kind === "DELETION"
          ? { retentionReason: retention.trim() }
          : {}),
        confirmed: true,
      },
    };
  }
  async function save() {
    if (decision.locked || sending.current || !agreed) return;
    const op = operation();
    if (!op) return;
    sending.current = true;
    try {
      await decision.run({
        ...op,
        message:
          action.kind === "job"
            ? "Retry queued; worker processing is not confirmed."
            : action.kind === "replay"
              ? "Application deletion replay recorded; external backups and private files remain separate."
              : "Reviewed decision recorded.",
        onSaved: () => {
          setSaved(true);
          setReview(false);
          setAgreed(false);
        },
      });
    } finally {
      sending.current = false;
    }
  }
  if (readError)
    return (
      <section className="care-card care-editor">
        <Feedback decision={decision} />
        <Notice error>
          {appText("Records are unavailable. Refresh before continuing.")}
        </Notice>
        <RefreshButton
          variant="outline"
          disabled={decision.busy || decision.uncertain}
          onClick={() => decision.reload()}
         label={appText(
            decision.conflict
              ? "Refresh administrator review"
              : "Reload current decision record",
          )} />
        <Button variant="ghost" disabled={decision.locked} onClick={onClose}>
          {saved
            ? appText("Close recorded decision")
            : appText("Discard decision draft")}
        </Button>
      </section>
    );
  return (
    <section className="care-card care-editor">
      <h3>{appText(title)}</h3>
      <p>
        {appText("Record")} {identity}
        {"version" in action.item
          ? appText(" · Version {0}", [action.item.version])
          : ""}
      </p>
      {action.kind === "privacy" && (
        <>
          <p>
            {appText("Account")} {action.item.accountId} ·{" "}
            {appText(label(action.item.scope))} {action.item.resourceId}
          </p>
          <p>
            {appText("Owner request:")} {action.item.reason}
          </p>
          {action.item.correction && (
            <p>
              {appText("Proposed correction:")} {action.item.correction}
            </p>
          )}
          <Notice>
            {action.item.kind === "DELETION"
              ? appText(
                  "Deletion scrubs the selected scope while retaining financial, learning, safety and audit evidence under the recorded exception. Private-file processing and backup replay remain separate. Rejection does not restore paused consent or approval.",
                )
              : action.item.scope === "NOTE"
                ? appText(
                    "Fulfilment applies the recorded note correction, returns the note to private and clears previous acknowledgement. Rejection records the assessment without applying the proposed correction.",
                  )
                : appText(
                    "Fulfilment applies the recorded name correction in its owned scope. Verification, consent and approval remain separate; rejection leaves the proposed correction unapplied.",
                  )}
          </Notice>
        </>
      )}
      {action.kind === "flag" && (
        <Notice>
          {flagTarget ? appText("Enable") : appText("Pause")}{" "}
          {appText(action.item.name)}
          {appText(
            ". Existing financial/service evidence is preserved. This does not authorize a production cohort or override the release gate.",
          )}{" "}
        </Notice>
      )}
      {action.kind === "job" && (
        <Notice>
          {appText("Retry")} {appText(label(action.item.type))}{" "}
          {appText("for resource")} {action.item.aggregateId}
          {appText(
            ". The server rechecks its current private-media state. Payment, meeting and notification recovery are not performed by this action.",
          )}{" "}
        </Notice>
      )}
      {action.kind === "replay" && (
        <Notice>
          {appText("Reapply application scrubbing for")}{" "}
          {appText(label(action.item.scope))} {action.item.resourceId}
          {appText(". Retention policy")} {action.item.policyVersion}:{" "}
          {action.item.retentionReason}
          {appText(
            ". Restore validation and external-backup erasure are separate.",
          )}{" "}
        </Notice>
      )}
      {!available && !saved && (
        <Notice error>
          {appText(
            "This record is no longer actionable in the current queue. Close this review and inspect its recorded outcome.",
          )}{" "}
        </Notice>
      )}
      {decision.error && <Notice error>{appError(decision.error)}</Notice>}
      {decision.success && <Notice>{appText(decision.success)}</Notice>}
      {!saved && !review && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (decision.locked) return;
            if (operation()) {
              setReview(true);
              setAgreed(false);
            }
          }}
        >
          <fieldset disabled={decision.locked || !available}>
            {action.kind === "privacy" && (
              <>
                <div>
                  <label htmlFor="admin-decision">
                    {appText("Privacy decision")}
                  </label>
                  <select
                    id="admin-decision"
                    value={choice}
                    onChange={(e) => setChoice(e.target.value)}
                  >
                    <option value="">
                      {appText("Choose after reviewing")}
                    </option>
                    <option value="FULFIL">{appText("Fulfil request")}</option>
                    <option value="REJECT">
                      {appText("Reject with recorded reason")}
                    </option>
                  </select>
                </div>
                <div>
                  <label htmlFor="admin-policy">
                    {appText("Reviewed policy version")}
                  </label>
                  <Input
                    id="admin-policy"
                    value={policy}
                    maxLength={100}
                    onChange={(e) => setPolicy(e.target.value)}
                  />
                </div>
                {choice === "FULFIL" && action.item.kind === "DELETION" && (
                  <div>
                    <label htmlFor="admin-retention">
                      {appText("Approved retention exception")}{" "}
                    </label>
                    <Input
                      id="admin-retention"
                      value={retention}
                      maxLength={1000}
                      onChange={(e) => setRetention(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}
            {action.kind === "replay" && (
              <div>
                <label htmlFor="admin-restore">
                  {appText("Verified restore reference")}{" "}
                </label>
                <Input
                  id="admin-restore"
                  value={restore}
                  maxLength={200}
                  onChange={(e) => setRestore(e.target.value)}
                />
              </div>
            )}
            <div>
              <label htmlFor="admin-reason">
                {appText("Reason for this decision")}
              </label>
              <Input
                id="admin-reason"
                value={reason}
                maxLength={
                  action.kind === "privacy" || action.kind === "replay"
                    ? 1000
                    : 500
                }
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <Button type="submit">
              {appText("Review effects and reason")}
            </Button>
          </fieldset>
        </form>
      )}
      {!saved && review && (
        <>
          <div className="care-review">
            <p>{reason}</p>
            {action.kind === "privacy" && (
              <p>
                {appText("Decision:")} {appText(label(choice))}{" "}
                {appText("· Policy")} {policy}
                {retention
                  ? appText(" · Retention exception: {0}", [retention])
                  : ""}
              </p>
            )}
            {action.kind === "replay" && (
              <p>
                {appText("Verified restore reference:")} {restore}
              </p>
            )}
            <label className="care-check">
              <input
                type="checkbox"
                checked={agreed}
                disabled={decision.locked}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              {appText(
                "I reviewed this evidence, reason and effects, and want to record this decision.",
              )}{" "}
            </label>
          </div>
          <div className="care-actions">
            <Button
              variant="outline"
              disabled={decision.locked}
              onClick={() => {
                setReview(false);
                setAgreed(false);
              }}
            >
              {appText("Back to decision details")}{" "}
            </Button>
            <Button
              disabled={decision.locked || !agreed || !available}
              onClick={save}
            >
              {appText("Confirm reviewed decision")}{" "}
            </Button>
          </div>
        </>
      )}
      {decision.uncertain && (
        <Button disabled={decision.busy} onClick={() => decision.run()}>
          {appText("Retry identical administrator decision")}{" "}
        </Button>
      )}
      {decision.conflict && (
        <RefreshButton
          disabled={decision.busy}
          onClick={async () => {
            await decision.reload();
            setReview(false);
            setAgreed(false);
          }}
         label={appText("Refresh administrator review")} />
      )}
      <div className="care-actions">
        {!saved && !decision.conflict && (
          <RefreshButton
            variant="outline"
            disabled={decision.busy || decision.uncertain}
            onClick={async () => {
              await decision.reload();
              setReview(false);
              setAgreed(false);
            }}
           label={appText("Reload current decision record")} />
        )}
        <Button variant="outline" disabled={decision.locked} onClick={onClose}>
          {saved
            ? appText("Close recorded decision")
            : appText("Discard decision draft")}
        </Button>
      </div>
    </section>
  );
}
