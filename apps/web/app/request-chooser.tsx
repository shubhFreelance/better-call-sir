"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type Child, type Session, type TuitionRequest, type components } from "@bcs/api-client";
import { ListChecks, Repeat, Search, UserPlus } from "lucide-react";
import { useAppTranslation } from "./locale";
import { useTuitionClasses } from "./my-classes";
import { CurriculumChoice, subjectSuggestions } from "./curriculum-choice";
import { FilterButton, FilterButtonGroup } from "../components/ui/filter-button";
import { Notice } from "./tuition-workflow";

type Spaces = components["schemas"]["LearnerSpaces"];
const NEW = "__NEW__";

/** Step 1 of Tuitions: who it is for, which subject (with what already exists), and how to find the teacher. */
export function RequestChooser({ session, blocked, onShortlist }: { session: Session; blocked: boolean; onShortlist: (child: Child, subject: string) => void }) {
  const { appText, appError, appCurriculum } = useAppTranslation();
  const router = useRouter(), client = useQueryClient();
  const children = useQuery({ queryKey: ["children", session.account.id], queryFn: ({ signal }) => api<{ items: Child[] }>("/children", { signal }), retry: false });
  const kids = children.data?.items ?? [];
  const [picked, setPicked] = useState(""), [choice, setChoice] = useState(""), [other, setOther] = useState(""), [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const child = kids.find((k) => k.id === picked) ?? (kids.length === 1 ? kids[0] : undefined);
  const spaces = useQuery({ queryKey: ["learner-spaces", session.account.id, child?.id], queryFn: ({ signal }) => api<Spaces>(`/children/${child!.id}/learning-spaces`, { signal }), enabled: !!child, retry: false });
  const open = useQuery({ queryKey: ["guardian-subject-enquiries", session.account.id, child?.id, "open"], queryFn: ({ signal }) => api<{ items: TuitionRequest[] }>(`/requests?status=OPEN&limit=50&childId=${child!.id}`, { signal }), enabled: !!child, retry: false });
  const classes = useTuitionClasses(session);
  const same = (a?: string | null, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  // shortcut: classes are matched to the child by display name, as My children does; upgrade when tuition-classes returns the learner id.
  const tuitionFor = (subject: string) => (classes.data?.summary ? classes.data.items : []).find((c) => c.learnerName === child?.alias && same(c.subject, subject) && (c.state === "ONGOING" || c.state === "UPCOMING"));
  const status = (subject: string) => {
    const t = tuitionFor(subject);
    if (t) return appText(t.state === "ONGOING" ? "Ongoing with {0}" : "Starting soon with {0}", [t.teacherName]);
    return (open.data?.items ?? []).some((r) => same(r.subject, subject)) ? appText("Waiting for teacher replies") : appText("No tuition yet");
  };
  const saved = spaces.data?.spaces ?? [];
  const subject = choice === NEW ? other : choice;
  const isNew = choice === NEW && !!other && !saved.some((s) => same(s.subject, other));
  const existing = subject ? tuitionFor(subject) : undefined;
  const ready = !!child && !!subject && (!existing || extra);
  const pickChild = (id: string) => { setPicked(id); setChoice(""); setOther(""); setExtra(false); setError(""); };
  const pickSubject = (s: string) => { setChoice(s); setExtra(false); setError(""); };

  async function browse() {
    if (!child || !subject) return;
    setError("");
    // Teacher search only runs on a saved subject, so a new one is added first.
    if (isNew) {
      setBusy(true);
      try {
        const result = await api<Spaces>(`/children/${child.id}/learning-spaces`, { method: "POST", csrf: session.csrfToken, key: crypto.randomUUID(), body: { expectedVersion: spaces.data!.version, educationVersion: spaces.data!.learner.version, confirmed: true, spaces: [...saved, { subject }] } });
        client.setQueryData(["learner-spaces", session.account.id, child.id], result);
      } catch (e) {
        setBusy(false);
        setError(e instanceof ApiError ? e.message : "We couldn’t add this subject. Try again.");
        return;
      }
    }
    router.push(`/teachers?learner=${child.id}&subject=${encodeURIComponent(subject)}`);
  }

  if (children.isPending) return <p role="status">{appText("Loading your children…")}</p>;
  if (children.error) return <Notice error>{appText("Your children could not be loaded.")}</Notice>;
  if (!kids.length) return (
    <section className="request-chooser" aria-labelledby="request-chooser-title">
      <h2 id="request-chooser-title">{appText("Start a new request")}</h2>
      <p>{appText("Register your child first. Then choose a subject and how to find a teacher.")}</p>
      <FilterButtonGroup><FilterButton asChild accent><Link href="/guardian-verification"><UserPlus size={16} aria-hidden="true" />{appText("Register a child")}</Link></FilterButton></FilterButtonGroup>
    </section>
  );
  return (
    <section className="request-chooser" aria-labelledby="request-chooser-title">
      <h2 id="request-chooser-title">{appText("Start a new request")}</h2>
      {kids.length > 1 && (
        <fieldset>
          <legend><span className="tuitions-hub-step" aria-hidden="true">1</span>{appText("Who is it for?")}</legend>
          <div className="request-chooser-options">
            {kids.map((k) => (
              <label key={k.id} className="request-chooser-option">
                <input type="radio" name="request-child" value={k.id} checked={child?.id === k.id} onChange={() => pickChild(k.id)} />
                <span className="house-select-avatar" aria-hidden="true">{k.alias.slice(0, 1).toUpperCase()}</span>
                <strong>{k.alias}</strong>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {child && (
        <fieldset>
          <legend><span className="tuitions-hub-step" aria-hidden="true">{kids.length > 1 ? 2 : 1}</span>{appText("Which subject?")}</legend>
          {spaces.isPending ? <p role="status">{appText("Loading subjects…")}</p> : spaces.error ? <Notice error>{appError(spaces.error.message)}</Notice> : (
            <div className="request-chooser-options">
              {saved.map((s) => (
                <label key={s.subject} className="request-chooser-option">
                  <input type="radio" name="request-subject" value={s.subject} checked={choice === s.subject} onChange={() => pickSubject(s.subject)} />
                  <strong>{appCurriculum(s.subject)}</strong><small>{status(s.subject)}</small>
                </label>
              ))}
              <label className="request-chooser-option">
                <input type="radio" name="request-subject" value={NEW} checked={choice === NEW} onChange={() => pickSubject(NEW)} />
                <strong>{appText("Another subject")}</strong><small>{appText("It will be added to {0}'s subjects", [child.alias])}</small>
              </label>
            </div>
          )}
          {choice === NEW && (
            <div className="request-chooser-other">
              <label htmlFor="request-other-subject">{appText("Subject")}</label>
              <CurriculumChoice id="request-other-subject" value={other} onChange={(v) => { setOther(v); setExtra(false); }} suggestions={subjectSuggestions.filter((s) => !saved.some((x) => same(x.subject, s)))} customLabel={appText("Subject name")} />
            </div>
          )}
        </fieldset>
      )}
      {existing && !extra && (
        <div className="request-chooser-existing" role="status">
          <p>{appText("{0} already has a {1} tuition with {2}. Do you want to replace this teacher or add another one?", [child!.alias, appCurriculum(subject), existing.teacherName])}</p>
          <FilterButtonGroup>
            <FilterButton asChild><Link href={`/dashboard/arrangements?placement=${existing.id}`}><Repeat size={16} aria-hidden="true" />{appText("Replace this teacher")}</Link></FilterButton>
            <FilterButton type="button" accent onClick={() => setExtra(true)}>{appText("Add another {0} teacher", [appCurriculum(subject)])}</FilterButton>
          </FilterButtonGroup>
        </div>
      )}
      {ready && (
        <fieldset>
          <legend><span className="tuitions-hub-step" aria-hidden="true">{kids.length > 1 ? 3 : 2}</span>{appText("How do you want to find a teacher?")}</legend>
          <ul className="request-chooser-paths">
            <li><Search size={18} aria-hidden="true" /><div><strong>{appText("I'll choose a teacher")}</strong><p>{appText("Browse screened {0} teachers for {1} and send a request to the one you like.", [appCurriculum(subject), child!.alias])}</p></div></li>
            <li><ListChecks size={18} aria-hidden="true" /><div><strong>{appText("Shortlist for me")}</strong><p>{appText("Tell us the format, budget and times. We review teachers and send you options to choose from.")}</p></div></li>
          </ul>
          {blocked && <p className="request-chooser-note">{appText("You have an unfinished request. Resume or discard it below before shortlisting another.")}</p>}
          <FilterButtonGroup>
            <FilterButton type="button" disabled={busy} onClick={() => void browse()}><Search size={16} aria-hidden="true" />{appText(busy ? "Adding subject…" : "I'll choose a teacher")}</FilterButton>
            <FilterButton type="button" accent disabled={busy || blocked} onClick={() => onShortlist(child!, subject)}><ListChecks size={16} aria-hidden="true" />{appText("Shortlist for me")}</FilterButton>
          </FilterButtonGroup>
          {error && <Notice error>{appError(error)}</Notice>}
        </fieldset>
      )}
    </section>
  );
}
