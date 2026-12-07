"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api, type Session, type components } from "@bcs/api-client";
import { ArrowRight, BookOpen, CalendarCheck, Check, GraduationCap, Handshake, Play, Search, ShieldCheck, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { useTuitionClasses } from "./my-classes";

type Child = components["schemas"]["Child"];
type Spaces = components["schemas"]["LearnerSpaces"];
type Verification = components["schemas"]["GuardianVerification"];
type Step = { key: string; icon: LucideIcon; title: string; detail: string; done: boolean; waiting?: boolean; href: string; action: string };
const HIDE_KEY = "bcs.get-started.hidden", PLAYED_KEY = "bcs.get-started.played";

/** School details are complete when the stage-specific fields a teacher needs are present. */
export const educationComplete = (c: Child) =>
  c.educationStage === "COLLEGE" ? !!c.courseName : c.educationStage === "EARLY_YEARS" ? !!c.earlyYearsLevel : !!c.grade && !!c.board;

/** Works out the six steps of a family's journey from records the dashboard already reads. */
function useJourney(session: Session) {
  const { appText } = useAppTranslation();
  const children = useQuery({ queryKey: ["family-children", session.account.id], queryFn: () => api<{ items: Child[] }>("/children"), retry: false, refetchOnWindowFocus: false });
  const kids = (children.data?.items ?? []).slice(0, 10);
  const spaces = useQueries({ queries: kids.map((c) => ({ queryKey: ["learner-spaces", session.account.id, c.id], queryFn: ({ signal }: { signal: AbortSignal }) => api<Spaces>(`/children/${c.id}/learning-spaces`, { signal }), retry: false, refetchOnWindowFocus: false })) });
  const verifications = useQuery({ queryKey: ["get-started-verifications", session.account.id], queryFn: ({ signal }) => api<{ items: Verification[] }>("/guardian-verifications?limit=50", { signal }), retry: false, refetchOnWindowFocus: false });
  const hiring = useQuery({ queryKey: ["hiring-dashboard", session.account.id, "section=ENQUIRIES&limit=5"], queryFn: ({ signal }) => api<components["schemas"]["HiringDashboard"]>("/dashboard/hiring?section=ENQUIRIES&limit=5", { signal }), retry: false, refetchOnWindowFocus: false });
  const direct = useQuery({ queryKey: ["direct-enquiries", session.account.id, undefined, null, "ALL"], queryFn: ({ signal }) => api<{ counts: Record<string, number> }>("/direct-enquiries?limit=10", { signal }), retry: false, refetchOnWindowFocus: false });
  const classes = useTuitionClasses(session);
  const loading = children.isPending || verifications.isPending || hiring.isPending || direct.isPending || classes.isPending || spaces.some((q) => q.isPending);
  const failed = !!(children.error || verifications.error || hiring.error || direct.error || classes.error);

  const pendingReview = (verifications.data?.items ?? []).find((v) => v.status === "PENDING");
  const missingSchool = kids.find((c) => !educationComplete(c));
  const missingSubjects = kids.find((c, i) => spaces[i]?.data && !spaces[i].data!.spaces.length);
  const requests = (hiring.data?.counts.enquiries ?? 0) + Object.values(direct.data?.counts ?? {}).reduce((n, v) => n + v, 0);
  const items = classes.data?.summary ? classes.data.items : [];
  const confirmed = items.some((i) => i.confirmed && i.state !== "REPLACED");
  const tracking = items.some((i) => i.state === "ONGOING" || i.state === "COMPLETED");

  const steps: Step[] = [
    { key: "register", icon: ShieldCheck, title: "Register your child", done: kids.length > 0, waiting: !kids.length && !!pendingReview,
      detail: pendingReview ? appText("Staff are checking {0}'s school report. You'll be told when it's approved.", [pendingReview.learnerName]) : "Verify that you are the parent and add your child in three short steps.",
      href: pendingReview ? "/guardian-verification?request=" + pendingReview.id : "/guardian-verification", action: pendingReview ? "View request" : "Register a child" },
    { key: "school", icon: GraduationCap, title: "Add school details", done: kids.length > 0 && !missingSchool,
      detail: missingSchool ? appText("Add {0}'s class, board and school so teachers know their level.", [missingSchool.alias]) : "Class, board and school help teachers prepare.",
      href: "/dashboard/learners", action: missingSchool ? appText("Complete {0}'s details", [missingSchool.alias]) : "Add school details" },
    { key: "subjects", icon: BookOpen, title: "Choose subjects", done: kids.length > 0 && !missingSubjects && spaces.every((q) => !!q.data),
      detail: missingSubjects ? appText("Pick the subjects {0} needs help with.", [missingSubjects.alias]) : "Pick the subjects each child needs help with.",
      href: "/dashboard/learning-preferences" + (missingSubjects ? "?learner=" + missingSubjects.id : ""), action: missingSubjects ? appText("Choose {0}'s subjects", [missingSubjects.alias]) : "Choose subjects" },
    { key: "teacher", icon: Search, title: "Find a teacher", done: requests > 0,
      detail: "Browse screened teachers and send one a request, or let us shortlist for you.", href: "/teachers", action: "Find a teacher" },
    { key: "confirm", icon: Handshake, title: "Confirm the tuition", done: confirmed,
      detail: "When a teacher accepts, check the first class date and fees and confirm once.", href: "/dashboard/arrangements", action: "Review tuition" },
    { key: "track", icon: CalendarCheck, title: "Track classes", done: tracking,
      detail: "See upcoming, ongoing and completed classes in one place.", href: "/dashboard/classes", action: "Open My classes" },
  ];
  return { steps, loading, failed, retry: () => { void children.refetch(); void verifications.refetch(); void hiring.refetch(); void direct.refetch(); void classes.refetch(); } };
}

/** Plays the whole journey once, then settles on where this family is now. */
function JourneyAnimation({ steps, current, replay }: { steps: Step[]; current: number; replay: number }) {
  const { appText } = useAppTranslation();
  const root = useRef<HTMLDivElement>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const [caption, setCaption] = useState(current);
  const playing = useRef(false);
  // Without an animation running, the journey simply shows where the family is now.
  useEffect(() => {
    const el = root.current;
    if (!el || playing.current) return;
    const fill = el.querySelector<HTMLElement>(".journey-fill");
    if (fill) fill.style.transform = "";
    el.style.setProperty("--journey-fill", String(current / (steps.length - 1)));
    el.dataset.settled = "true";
    setCaption(current);
  }, [current, steps.length]);
  // The full walkthrough plays once per device, and again only when the parent presses Replay.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const seen = localStorage.getItem(PLAYED_KEY) === "1";
    if ((replay === 0 && seen) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let killed = false, tl: { kill: () => void } | null = null;
    playing.current = true;
    delete el.dataset.settled;
    const finish = () => {
      playing.current = false;
      const fill = el.querySelector<HTMLElement>(".journey-fill");
      if (fill) fill.style.transform = "";
      el.style.setProperty("--journey-fill", String(currentRef.current / (steps.length - 1)));
      el.dataset.settled = "true";
      setCaption(currentRef.current);
    };
    void import("gsap").then(({ gsap }) => {
      if (killed || !root.current) return;
      const nodes = el.querySelectorAll<HTMLElement>(".journey-dot"), fill = el.querySelector<HTMLElement>(".journey-fill");
      const t = gsap.timeline({ onComplete: () => { localStorage.setItem(PLAYED_KEY, "1"); finish(); } });
      // Scale and fill only: text keeps full contrast at every frame.
      t.set(fill, { scaleX: 0 }).set(nodes, { scale: 0.75 });
      nodes.forEach((node, i) => {
        t.call(() => setCaption(i))
          .to(fill, { scaleX: i / (nodes.length - 1), duration: i ? 0.5 : 0.01, ease: "power2.inOut" })
          .to(node, { scale: 1.12, duration: 0.22, ease: "back.out(3)" }, "<0.3")
          .to(node, { scale: 1, duration: 0.2, clearProps: "transform" }, ">0.3");
      });
      tl = t;
    });
    return () => { killed = true; tl?.kill(); if (playing.current) finish(); };
  }, [replay, steps.length]);
  const shown = steps[Math.max(0, caption)];
  return (
    <div className="journey" ref={root} role="img" aria-label={appText("How it works: register your child, add school details, choose subjects, find a teacher, confirm the tuition and track classes.")}>
      <div className="journey-track" aria-hidden="true">
        <span className="journey-fill" />
        <ol>
          {steps.map((s, i) => {
            const Icon = s.done ? Check : s.icon;
            return (
              <li key={s.key} className="journey-node" data-done={s.done || undefined} data-current={i === current || undefined}>
                <span className="journey-dot"><Icon size={18} /></span>
                <small>{appText(s.title)}</small>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="journey-caption" aria-hidden="true" key={caption}>
        {caption >= 0 && <><strong>{appText("Step {0}", [String(caption + 1)])}</strong> {appText(shown.title)}</>}
      </p>
    </div>
  );
}

/** Guardian home: a guided path through setup, with the next step always one click away. */
export function GetStarted({ session }: { session: Session }) {
  const { appText } = useAppTranslation();
  const { steps, loading, failed, retry } = useJourney(session);
  const [hidden, setHidden] = useState(false), [replay, setReplay] = useState(0);
  useEffect(() => setHidden(localStorage.getItem(HIDE_KEY) === "1"), []);
  const doneCount = steps.filter((s) => s.done).length, current = Math.max(0, steps.findIndex((s) => !s.done)), allDone = doneCount === steps.length;
  const toggle = (value: boolean) => { setHidden(value); localStorage.setItem(HIDE_KEY, value ? "1" : "0"); };
  if (hidden || (allDone && !loading))
    return (
      <p className="get-started-collapsed">
        {allDone ? appText("Setup complete. Every step is done.") : appText("Getting started guide hidden.")}{" "}
        <button type="button" onClick={() => toggle(false)}>{appText(allDone ? "See how it works" : "Show the guide")}</button>
      </p>
    );
  return (
    <section className="get-started" aria-labelledby="get-started-title">
      <header className="get-started-head">
        <div>
          <h2 id="get-started-title">{appText("Get started")}</h2>
          <p>{appText("Six steps from signing up to your child's first class. We'll show the next one each time.")}</p>
        </div>
        <div className="get-started-tools">
          <button type="button" className="get-started-replay" onClick={() => setReplay((n) => n + 1)}><Play size={14} aria-hidden="true" />{appText("Replay")}</button>
          <Link href="/how-it-works">{appText("How it works")}</Link>
          <button type="button" className="get-started-hide" onClick={() => toggle(true)}>{appText("Hide")}</button>
        </div>
      </header>
      <JourneyAnimation steps={steps} current={current} replay={replay} />
      <div className="get-started-progress" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label={appText("Setup progress")}>
        <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <p className="get-started-count">{loading ? appText("Checking your progress…") : appText("{0} of {1} done", [String(doneCount), String(steps.length)])}</p>
      {failed && <p className="get-started-error" role="alert">{appText("Some steps could not be checked.")} <button type="button" onClick={retry}>{appText("Try again")}</button></p>}
      <ol className="get-started-list">
        {steps.map((s, i) => {
          const Icon = s.icon, isCurrent = !loading && i === current;
          return (
            <li key={s.key} data-state={s.done ? "done" : isCurrent ? "current" : "todo"}>
              <span className="get-started-mark" aria-hidden="true">{s.done ? <Check size={16} /> : <Icon size={16} />}</span>
              <div>
                <strong>{appText(s.title)}{s.done && <span className="sr-only"> · {appText("Done")}</span>}</strong>
                {(isCurrent || s.waiting) && <p>{appText(s.detail)}</p>}
              </div>
              {isCurrent && !s.waiting && <Link className="get-started-cta" href={s.href}>{appText(s.action)}<ArrowRight size={14} aria-hidden="true" /></Link>}
              {s.waiting && <span className="get-started-waiting">{appText("Waiting for review")}</span>}
              {!isCurrent && !s.done && <Link className="get-started-skip" href={s.href} aria-label={appText("{0}: open", [appText(s.title)])}>{appText("Open")}</Link>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
