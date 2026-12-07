"use client";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarCheck, GraduationCap, Handshake, Search, ShieldCheck, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";
import { PageBanner } from "../components/ui/page-banner";

const steps: [LucideIcon, string, string][] = [
  [ShieldCheck, "Register your child", "We check that you are the parent or guardian. This keeps every child's details safe."],
  [GraduationCap, "Add school details", "Class, board and school help us show teachers who teach at the right level."],
  [BookOpen, "Choose subjects", "Pick the subjects your child needs help with and how they like to learn."],
  [Search, "Find a teacher", "Browse screened teachers and send one a request, or ask us to shortlist for you."],
  [Handshake, "Confirm the tuition", "When a teacher accepts, check the first class date and fees and confirm once."],
  [CalendarCheck, "Track classes", "See upcoming, ongoing and completed classes in one place."],
];
const words: [string, string][] = [
  ["Request", "A message you send a teacher asking them to teach your child a subject."],
  ["Tuition", "A teacher and your child agreed to work together. It continues until you close it."],
  ["Class", "Each tuition shows as a class: upcoming, ongoing or completed."],
];

/** Plain-language explainer of the parent journey, open to everyone. */
export function HowItWorks() {
  const { appText } = useAppTranslation();
  return (
    <main className="container section how-it-works">
      <PageBanner icon={BookOpen} title={appText("How it works")} description={appText("Six steps from signing up to your child's first class.")} />
      <ol className="how-it-works-steps">
        {steps.map(([Icon, title, detail], i) => (
          <li key={title}>
            <span className="tuitions-hub-step" aria-hidden="true">{i + 1}</span>
            <Icon size={18} aria-hidden="true" />
            <div><h2>{appText(title)}</h2><p>{appText(detail)}</p></div>
          </li>
        ))}
      </ol>
      <section className="how-it-works-words" aria-labelledby="how-words-title">
        <h2 id="how-words-title">{appText("Words we use")}</h2>
        <dl>{words.map(([w, d]) => <div key={w}><dt>{appText(w)}</dt><dd>{appText(d)}</dd></div>)}</dl>
      </section>
      <Link className="get-started-cta" href="/onboarding/parent">{appText("Get started")}<ArrowRight size={14} aria-hidden="true" /></Link>
    </main>
  );
}
