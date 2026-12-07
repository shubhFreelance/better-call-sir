"use client";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { Archive, BookOpen, CircleCheck, CirclePause, Clock3, Handshake, Monitor, NotebookPen, Phone, Search, Settings2, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { useHistory, HistoryPages } from "./history";
import { Notice } from "./tuition-workflow";
import { Kpi } from "./admin-overview";
import { PageBanner } from "../components/ui/page-banner";
import { RefreshButton } from "../components/ui/refresh-button";
import { FilterButton, FilterButtonGroup } from "../components/ui/filter-button";
import { Modal } from "../components/ui/modal";
import { StatusBadge, StatusFilters } from "../components/ui/status-controls";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
type Page = components["schemas"]["TuitionRegisterPage"];
type Item = components["schemas"]["TuitionRegisterItem"];
type Detail = components["schemas"]["TuitionRegisterDetail"];
type Contacts = components["schemas"]["TuitionContacts"];
type Stage = Item["stage"];
const stages: Record<Stage, { label: string; tone: "warning" | "accent" | "success" | "neutral"; icon: LucideIcon }> = {
  AWAITING: { label: "Upcoming · awaiting confirmation", tone: "warning", icon: Clock3 },
  CONFIRMED: { label: "Upcoming · confirmed", tone: "accent", icon: Handshake },
  STARTED: { label: "Ongoing", tone: "success", icon: CircleCheck },
  PAUSED: { label: "Paused", tone: "warning", icon: CirclePause },
  CLOSED: { label: "Completed", tone: "neutral", icon: Archive },
};
// Plain-language names for the recorded actions staff are most likely to meet; anything else falls back to its code.
const actions: Record<string, string> = {
  DIRECT_ENQUIRY_ACCEPT: "Teacher accepted the enquiry", DIRECT_ENQUIRY_DECLINE: "Teacher declined the enquiry", DIRECT_ENQUIRY_PROPOSE: "Teacher suggested another time",
  DIRECT_ENQUIRY_ACCEPT_PROPOSAL: "Family accepted the suggested time", DIRECT_ENQUIRY_COUNTER_PROPOSE: "Family suggested another time", DIRECT_ENQUIRY_DECLINE_PROPOSAL: "Family declined the suggestion",
  PLACEMENT_TERMS_REQUESTED: "Family opened tuition terms", PLACEMENT_LEARNING_TERMS_ACCEPTED: "Tuition terms accepted", STUDENT_TERMS_ACCEPTED: "Tuition terms accepted",
  TUITION_MONTH_CONFIRMED: "Tuition confirmed", TUITION_AGREED: "Tuition agreed", REQUEST_SCHEDULE_CONFIRMED: "Weekly availability confirmed", STUDENT_ENQUIRY_SUBMITTED: "Enquiry submitted",
  PLACEMENT_CLOSED: "Tuition closed", STUDENT_ARRANGEMENT_CLOSED: "Tuition closed", PLACEMENT_REMATCH_REQUESTED: "Replacement requested", STUDENT_REPLACEMENT_REQUESTED: "Replacement requested",
  TUITION_CONTACTS_READ: "Staff viewed contact details", TUITION_STAFF_NOTE_ADDED: "Staff added a private note",
  TUITION_STAFF_PAUSE: "Staff paused the tuition", TUITION_STAFF_RESUME: "Staff resumed the tuition", TUITION_STAFF_CLOSE: "Staff closed the tuition", TUITION_STAFF_REPLACE: "Staff started a teacher replacement",
};
const roles: Record<string, string> = { GUARDIAN: "Guardian", STUDENT: "Student", INDEPENDENT_STUDENT: "Adult student", TEACHER: "Teacher", ADMIN: "Administrator", TUITION_MANAGER: "Tuition manager", OPERATOR: "Operator", REVIEWER: "Reviewer", FINANCE: "Finance" };
const label = (s: string) => s.toLowerCase().replaceAll("_", " ").replace(/^./, (v) => v.toUpperCase());
const when = (v: string, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
const day = (v: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(v + "T00:00:00Z"));
const rupees = (paise: number | null, locale: string) => (paise === null ? "—" : new Intl.NumberFormat(locale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100));

type Action = "PAUSE" | "RESUME" | "CLOSE" | "REPLACE";
// What each staff action does, shown before it is confirmed.
const actionCopy: Record<Action, { button: string; title: string; effect: string; confirm: string }> = {
  PAUSE: { button: "Pause", title: "Pause this tuition", effect: "Marks the tuition as paused in the register, for example during a family break. Nothing else changes and you can resume it later.", confirm: "Pause tuition" },
  RESUME: { button: "Resume", title: "Resume this tuition", effect: "Ends the pause. The tuition returns to its previous stage.", confirm: "Resume tuition" },
  CLOSE: { button: "Close tuition", title: "Close this tuition", effect: "Ends the tuition for the family and the teacher. Future scheduled classes are cancelled and a support case is opened for follow-up. This cannot be undone.", confirm: "Close tuition" },
  REPLACE: { button: "Start replacement", title: "Start a teacher replacement", effect: "Closes this tuition and opens a new assisted enquiry with the same learner needs, so staff can shortlist another teacher. A replacement support case is opened. This cannot be undone.", confirm: "Close and start replacement" },
};
/** Staff-only changes to a tuition; each needs a reason and is recorded with the time and browser. */
function StaffActions({ session, item }: { session: Session; item: Item }) {
  const { appText } = useAppTranslation();
  const client = useQueryClient();
  const [action, setAction] = useState<Action | null>(null), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (item.stage === "CLOSED") return <p className="tuition-record-closed">{appText("This tuition is closed. Its record stays here for reference.")}</p>;
  const paused = item.stage === "PAUSED", copy = action ? actionCopy[action] : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!action) return;
    setBusy(true); setError("");
    try {
      await api(`/staff/tuitions/${item.kind}/${item.id}/actions`, { method: "POST", csrf: session.csrfToken, key: crypto.randomUUID(), body: { action, reason: reason.trim(), confirmed: true } });
      setAction(null); setReason("");
      await client.invalidateQueries({ queryKey: ["tuition-register"] });
    } catch (x) { setError(x instanceof Error ? x.message : appText("That did not work. Try again.")); } finally { setBusy(false); }
  };
  return (
    <section className="tuition-record-actions" aria-label={appText("Staff actions")}>
      <h5><Settings2 size={16} aria-hidden="true" />{appText("Staff actions")}</h5>
      {paused && <p>{appText("Paused: {0}", [item.pauseReason ?? ""])}</p>}
      <FilterButtonGroup>
        <FilterButton type="button" accent onClick={() => setAction(paused ? "RESUME" : "PAUSE")}>{appText(paused ? "Resume" : "Pause")}</FilterButton>
        <FilterButton type="button" onClick={() => setAction("CLOSE")}>{appText("Close tuition")}</FilterButton>
        <FilterButton type="button" onClick={() => setAction("REPLACE")}>{appText("Start replacement")}</FilterButton>
      </FilterButtonGroup>
      <Modal open={!!action} closeDisabled={busy} onOpenChange={(open) => { if (!open && !busy) { setAction(null); setError(""); } }} title={appText(copy?.title ?? "")} description={appText(copy?.effect ?? "")}>
        <form onSubmit={submit} className="tuition-action-form">
          <p><strong>{item.learnerName}</strong> · {appText("Teacher: {0}", [item.teacherName])}</p>
          <label htmlFor={`reason-${item.id}`}>{appText("Reason (recorded and shown to staff)")}</label>
          <Textarea id={`reason-${item.id}`} required value={reason} maxLength={1000} rows={3} onChange={(e) => setReason(e.target.value)} />
          {error && <Notice error>{error}</Notice>}
          <FilterButtonGroup>
            <FilterButton type="button" disabled={busy} onClick={() => setAction(null)}>{appText("Cancel")}</FilterButton>
            <FilterButton type="submit" accent disabled={busy || !reason.trim()}>{appText(copy?.confirm ?? "")}</FilterButton>
          </FilterButtonGroup>
        </form>
      </Modal>
    </section>
  );
}
function Contact({ who, person }: { who: string; person: Contacts["family"] }) {
  const { appText } = useAppTranslation();
  return (
    <div>
      <dt>{appText(who)}</dt>
      <dd><strong>{person.name ?? "—"}</strong><span>{person.phone ?? appText("No phone recorded")}</span><span>{person.email ?? appText("No email recorded")}</span></dd>
    </div>
  );
}
/** The full record: agreed terms, contact details on request, every recorded action and private notes. */
function Record({ session, item }: { session: Session; item: Item }) {
  const { appText, appLocale } = useAppTranslation();
  const client = useQueryClient(), key = ["tuition-register", item.kind, item.id];
  // Each opening is recorded, so do not refetch in the background.
  const detail = useQuery({ queryKey: key, queryFn: ({ signal }) => api<Detail>(`/staff/tuitions/${item.kind}/${item.id}`, { signal }), staleTime: Infinity, refetchOnWindowFocus: false, retry: false });
  const [contacts, setContacts] = useState<Contacts | null>(null), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); await client.invalidateQueries({ queryKey: key }); } catch (e) { setError(e instanceof Error ? e.message : appText("That did not work. Try again.")); } finally { setBusy(false); }
  };
  const addNote = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(`/staff/tuitions/${item.kind}/${item.id}/notes`, { method: "POST", csrf: session.csrfToken, key: crypto.randomUUID(), body: { body: note.trim() } }); setNote(""); }); };
  const d = detail.data;
  return (
    <div className="tuition-record">
      {detail.isPending && <p role="status">{appText("Loading the tuition record…")}</p>}
      {detail.error && <Notice error>{appText("This tuition record could not be loaded.")}</Notice>}
      {error && <Notice error>{error}</Notice>}
      {d && (
        <>
          <StaffActions session={session} item={item} />
          <section className="tuition-record-contacts" aria-label={appText("Contact details")}>
            <header>
              <h5><Phone size={16} aria-hidden="true" />{appText("Contact details")}</h5>
              {!contacts && <FilterButton disabled={busy} onClick={() => void run(async () => setContacts(await api<Contacts>(`/staff/tuitions/${item.kind}/${item.id}/contacts`)))}>{appText("Show contact details")}</FilterButton>}
            </header>
            {contacts
              ? <dl><Contact who={item.kind === "INDEPENDENT" ? "Student" : "Guardian"} person={contacts.family} /><Contact who="Teacher" person={contacts.teacher} /></dl>
              : <p>{appText("Hidden until you need them. Each time staff view them, it is recorded with the time and browser.")}</p>}
          </section>
          <div className="tuition-record-columns">
            <section aria-label={appText("History")}>
              <h5>{appText("History")}</h5>
              {!d.timeline.length && <p className="staff-empty">{appText("Nothing recorded yet.")}</p>}
              <ol className="tuition-timeline">
                {d.timeline.map((e) => (
                  <li key={e.id}>
                    <strong>{appText(actions[e.action] ?? label(e.action))}</strong>
                    <span>{e.actor.name ?? appText("Deleted account")}{e.actor.role && <> · {appText(roles[e.actor.role] ?? label(e.actor.role))}</>}</span>
                    <small>{when(e.at, appLocale)} {appText("IST")}{e.browser && <> · <Monitor size={12} aria-hidden="true" /> {e.browser}</>}</small>
                  </li>
                ))}
              </ol>
            </section>
            <section aria-label={appText("Private staff notes")}>
              <h5><NotebookPen size={16} aria-hidden="true" />{appText("Private staff notes")}</h5>
              <form onSubmit={addNote} className="tuition-note-form">
                <label className="sr-only" htmlFor={`note-${item.id}`}>{appText("New note")}</label>
                <Textarea id={`note-${item.id}`} value={note} maxLength={2000} rows={3} placeholder={appText("Only staff can see notes. They cannot be edited later.")} onChange={(e) => setNote(e.target.value)} />
                <FilterButton type="submit" accent disabled={busy || !note.trim()}>{appText("Add note")}</FilterButton>
              </form>
              <ul className="tuition-notes">
                {d.notes.map((n) => <li key={n.id}><p>{n.body}</p><small>{n.author.name ?? appText("Former staff")} · {when(n.at, appLocale)} {appText("IST")}</small></li>)}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
function Row({ session, item }: { session: Session; item: Item }) {
  const { appText, appLocale } = useAppTranslation();
  const [open, setOpen] = useState(false), stage = stages[item.stage], adult = item.kind === "INDEPENDENT";
  const tick = (done: boolean) => appText(done ? "Confirmed" : "Waiting");
  return (
    <article className="tuition-register-row" data-open={open || undefined}>
      <div className="tuition-register-who">
        <h4>{item.learnerName}{adult && <span className="evidence-view-chip">{appText("Adult student")}</span>}</h4>
        <p>{adult ? appText("Own account") : appText("Guardian: {0}", [item.familyName])}</p>
        <p>{appText("Teacher: {0}", [item.teacherName])}</p>
      </div>
      <dl className="tuition-register-facts">
        <div><dt>{appText("Subject")}</dt><dd>{item.subject ?? "—"}{item.mode && <small>{appText(label(item.mode))}</small>}</dd></div>
        <div><dt>{appText("Monthly fee")}</dt><dd>{rupees(item.monthlyPaise, appLocale)}{item.placementFeePaise !== null && <small>{appText("Platform fee {0}", [rupees(item.placementFeePaise, appLocale)])}</small>}</dd></div>
        <div><dt>{appText(item.startedOn ? "Started on" : "Opened")}</dt><dd>{day(item.startedOn ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(item.createdAt)), appLocale)}</dd></div>
        <div><dt>{appText("Confirmations")}</dt><dd className="tuition-register-ticks"><span data-done={item.familyConfirmed || undefined}>{appText(adult ? "Student" : "Family")}: {tick(item.familyConfirmed)}</span><span data-done={item.teacherConfirmed || undefined}>{appText("Teacher")}: {tick(item.teacherConfirmed)}</span></dd></div>
      </dl>
      <div className="tuition-register-actions">
        <StatusBadge label={appText(stage.label)} tone={stage.tone} icon={stage.icon} />
        <FilterButton aria-expanded={open} onClick={() => setOpen(!open)}>{appText(open ? "Hide record" : "Open record")}</FilterButton>
      </div>
      {open && <Record session={session} item={item} />}
    </article>
  );
}

/** Who teaches whom: every guardian and adult-student tuition, its stage and full history. Tuition managers see their region. */
export function TuitionRegister({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  const [stage, setStage] = useState<Stage | "ALL">("ALL"), [draft, setDraft] = useState(""), [search, setSearch] = useState("");
  const path = "/staff/tuitions?limit=20" + (stage === "ALL" ? "" : "&stage=" + stage) + (search ? "&search=" + encodeURIComponent(search) : "");
  const list = useHistory<Page>({ queryKey: ["tuition-register", session.account.id, stage, search], path });
  const s = list.data?.summary;
  return (
    <section className="staff-workspace tuition-register">
      <PageBanner icon={BookOpen} title={appText("Tuition register")} description={appText("Every tuition from the teacher's acceptance to its close: who teaches whom, the agreed fee, both confirmations and every recorded action with time and browser.")} />
      <header className="staff-list-heading">
        <div>
          <h3>{list.data?.region ? appText("Tuitions in {0}", [list.data.region]) : appText("Tuitions in all regions")}</h3>
          <p>{appText("Choose a stage or search by learner, guardian, teacher or subject.")}</p>
        </div>
        <RefreshButton label={appText("Refresh tuition register")} disabled={list.isFetching} onClick={() => void list.refetch()} />
      </header>
      {s && (
        <dl className="admin-kpis tuition-register-kpis">
          {(Object.keys(stages) as Stage[]).map((k) => <Kpi key={k} icon={stages[k].icon} name={appText(stages[k].label)} value={s[k.toLowerCase() as keyof typeof s]} tone={k === "AWAITING" && s.awaiting ? "attention" : "default"} />)}
        </dl>
      )}
      <div className="tuition-register-filters">
        <StatusFilters label={appText("Stage")} value={stage} onChange={setStage}
          options={[{ value: "ALL" as const, label: appText("All") }, ...(Object.keys(stages) as Stage[]).map((k) => ({ value: k, label: appText(stages[k].label) }))]} />
        <form role="search" onSubmit={(e) => { e.preventDefault(); setSearch(draft.trim()); }}>
          <label className="sr-only" htmlFor="tuition-register-search">{appText("Search tuitions")}</label>
          <Input id="tuition-register-search" value={draft} maxLength={80} placeholder={appText("Learner, guardian, teacher or subject")} onChange={(e) => setDraft(e.target.value)} />
          <FilterButton type="submit" aria-label={appText("Search")}><Search size={16} aria-hidden="true" /></FilterButton>
        </form>
      </div>
      {list.isPending && <p role="status">{appText("Loading the tuition register…")}</p>}
      {list.error && <Notice error>{appText("The tuition register could not be loaded.")}</Notice>}
      {list.data && !list.data.items.length && <p className="staff-empty">{appText(search ? "No tuitions match this search." : "No tuitions at this stage yet.")}</p>}
      <div className="tuition-register-list">{list.data?.items.map((item) => <Row key={item.kind + item.id} session={session} item={item} />)}</div>
      {!!list.loadedCount && <HistoryPages label={appText("Tuition register pages")} history={list} />}
    </section>
  );
}
