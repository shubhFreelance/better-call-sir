"use client";
import { useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { BookOpen, CalendarCheck, ChevronDown, CircleCheck, Clock3, GraduationCap, KeyRound, Plus, Search, UserCog } from "lucide-react";
import { useAppTranslation } from "./locale";
import { educationLabel } from "./learner-education";
import { educationComplete } from "./get-started";
import { useTuitionClasses } from "./my-classes";
import { Notice } from "./tuition-workflow";
import { StatusBadge } from "../components/ui/status-controls";
import { FilterButton } from "../components/ui/filter-button";

type Child = components["schemas"]["Child"];
type Spaces = components["schemas"]["LearnerSpaces"];
const deciders: Record<string, string> = { GUARDIAN_ONLY: "You decide", SHARED: "You decide together", STUDENT_LED: "Student leads, you stay involved" };
const FIRST = 6;

/** One card per child: what is set up, what is missing, and a direct link to each child's pages. */
export function MyChildren({ session }: { session: Session }) {
  const { appText, appCurriculum } = useAppTranslation();
  const children = useQuery({ queryKey: ["family-children", session.account.id], queryFn: () => api<{ items: Child[] }>("/children"), retry: false, refetchOnWindowFocus: false });
  const kids = children.data?.items ?? [];
  const [all, setAll] = useState(false);
  const shown = all ? kids : kids.slice(0, FIRST);
  const spaces = useQueries({ queries: shown.map((c) => ({ queryKey: ["learner-spaces", session.account.id, c.id], queryFn: ({ signal }: { signal: AbortSignal }) => api<Spaces>(`/children/${c.id}/learning-spaces`, { signal }), retry: false, refetchOnWindowFocus: false })) });
  const classes = useTuitionClasses(session);
  const classItems = classes.data?.summary ? classes.data.items : [];
  return (
    <section className="my-children" aria-labelledby="my-children-title">
      <header className="my-children-head">
        <div>
          <h2 id="my-children-title">{appText("All children")}{!!kids.length && <span className="hiring-total">{appText("{0} total", [String(kids.length)])}</span>}</h2>
          <p>{appText("Open a child to update their details, subjects, student login or who makes decisions.")}</p>
        </div>
        <FilterButton asChild accent><Link href="/guardian-verification"><Plus size={16} aria-hidden="true" />{appText("Register a new child")}</Link></FilterButton>
      </header>
      {children.isPending && <p role="status">{appText("Loading your children…")}</p>}
      {children.error && <Notice error>{appText("Your children could not be loaded.")}</Notice>}
      {children.data && !kids.length && (
        <div className="my-children-empty">
          <p>{appText("No children yet. Register your child to verify you are their parent and set up their profile.")}</p>
        </div>
      )}
      <div className="my-children-grid">
        {shown.map((c, i) => {
          const subjects = spaces[i]?.data?.spaces ?? [];
          const schoolDone = educationComplete(c), subjectsDone = subjects.length > 0;
          const mine = classItems.filter((x) => x.learnerName === c.alias);
          const ongoing = mine.filter((x) => x.state === "ONGOING").length, upcoming = mine.filter((x) => x.state === "UPCOMING").length;
          const ready = schoolDone && subjectsDone;
          return (
            <article key={c.id} className="my-child" aria-label={c.alias}>
              <header>
                <span className="house-select-avatar my-child-avatar" aria-hidden="true">{c.alias.slice(0, 1).toUpperCase()}</span>
                <div>
                  <h3>{c.alias}</h3>
                  <p>{[appText(educationLabel(c)), c.schoolName].filter(Boolean).join(" · ")}</p>
                </div>
                <StatusBadge label={appText(ready ? "Ready" : !schoolDone ? "Needs school details" : "Needs subjects")} tone={ready ? "success" : "warning"} icon={ready ? CircleCheck : Clock3} />
              </header>
              <dl className="my-child-facts">
                <div><dt><BookOpen size={14} aria-hidden="true" />{appText("Subjects")}</dt>
                  <dd>{spaces[i]?.isPending ? "…" : subjects.length ? <span className="hiring-learner-subjects">{subjects.slice(0, 4).map((s) => <span key={s.subject}>{appCurriculum(s.subject)}</span>)}{subjects.length > 4 && <span>+{subjects.length - 4}</span>}</span> : appText("None yet")}</dd></div>
                <div><dt><CalendarCheck size={14} aria-hidden="true" />{appText("Tuitions")}</dt>
                  <dd>{ongoing || upcoming ? appText("{0} ongoing · {1} upcoming", [String(ongoing), String(upcoming)]) : appText("None yet")}</dd></div>
                <div><dt><KeyRound size={14} aria-hidden="true" />{appText("Student login")}</dt>
                  <dd>{c.studentAccessRevokedAt ? appText("Access revoked") : c.studentAccountId ? appText("Active") : appText("Not set up")}</dd></div>
                <div><dt><UserCog size={14} aria-hidden="true" />{appText("Who decides")}</dt>
                  <dd>{appText(deciders[c.learningManagementMode ?? "GUARDIAN_ONLY"] ?? "You decide")}</dd></div>
              </dl>
              <nav className="my-child-links" aria-label={appText("{0}'s pages", [c.alias])}>
                <Link href="/dashboard/learners" data-todo={!schoolDone || undefined}><GraduationCap size={14} aria-hidden="true" />{appText("School details")}</Link>
                <Link href={`/dashboard/learning-preferences?learner=${c.id}`} data-todo={!subjectsDone || undefined}><BookOpen size={14} aria-hidden="true" />{appText("Subjects")}</Link>
                <Link href={`/dashboard/family?learner=${c.id}`}><KeyRound size={14} aria-hidden="true" />{appText("Login & devices")}</Link>
                <Link href={`/dashboard/learning-management?learner=${c.id}`}><UserCog size={14} aria-hidden="true" />{appText("Who decides")}</Link>
              </nav>
              <Link className="get-started-cta my-child-cta" href={`/teachers?learner=${c.id}`}><Search size={14} aria-hidden="true" />{appText("Find a teacher for {0}", [c.alias])}</Link>
            </article>
          );
        })}
      </div>
      {kids.length > FIRST && (
        <button type="button" className="hiring-learners-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? appText("Show fewer") : appText("Show all {0}", [String(kids.length)])}<ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
