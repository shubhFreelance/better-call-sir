"use client";
import Link from "next/link";
import { BookOpen, CalendarCheck, ClipboardList, Handshake, PlusCircle, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";

/** One place for a family's tuitions: each tab is an existing page, so old links keep working. */
export const tuitionTabs: [string, string, string, LucideIcon][] = [
  ["/dashboard/tuitions", "Start a request", "Pick a learner and subject", PlusCircle],
  ["/dashboard/requests", "Requests & replies", "Teacher replies and your choice", ClipboardList],
  ["/dashboard/arrangements", "Active tuitions", "Confirm, get help or replace", Handshake],
  ["/dashboard/classes", "Classes", "Upcoming, ongoing and completed", CalendarCheck],
];
export const tuitionPaths = tuitionTabs.map(([href]) => href);

export function TuitionsTabs({ tab }: { tab: string }) {
  const { appText } = useAppTranslation();
  return (
    <section className="tuitions-hub" aria-labelledby="tuitions-hub-title">
      <header>
        <span aria-hidden="true"><BookOpen size={20} /></span>
        <div>
          <h1 id="tuitions-hub-title">{appText("Tuitions")}</h1>
          <p>{appText("Everything about finding, confirming and tracking a tuition, in four steps.")}</p>
        </div>
      </header>
      <nav aria-label={appText("Tuition sections")}>
        <ol>
          {tuitionTabs.map(([href, label, hint, Icon], i) => (
            <li key={href}>
              <Link href={href} aria-current={tab === href ? "page" : undefined}>
                <span className="tuitions-hub-step" aria-hidden="true">{i + 1}</span>
                <Icon size={16} aria-hidden="true" />
                <span className="tuitions-hub-text"><strong>{appText(label)}</strong><small>{appText(hint)}</small></span>
              </Link>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
