"use client";
import Link from "next/link";
import type React from "react";
import { BookOpen, CalendarCheck, ClipboardList, GraduationCap, Handshake, KeyRound, LayoutGrid, PlusCircle, ShieldCheck, UserCog, Users, type LucideIcon } from "lucide-react";
import { useAppTranslation } from "./locale";

type Section = [href: string, label: string, hint: string, icon: LucideIcon];
type Group = { nav: string; title: string; description: string; icon: LucideIcon; numbered: boolean; sections: Section[] };

/** Parent areas that gather several existing pages; each section keeps its own address so old links keep working. */
export const parentGroups: Group[] = [
  { nav: "/dashboard/tuitions", title: "Tuitions", description: "Everything about finding, confirming and tracking a tuition, in four steps.", icon: BookOpen, numbered: true, sections: [
    ["/dashboard/tuitions", "Start a request", "Pick a learner and subject", PlusCircle],
    ["/dashboard/requests", "Requests & replies", "Teacher replies and your choice", ClipboardList],
    ["/dashboard/arrangements", "Active tuitions", "Confirm, get help or replace", Handshake],
    ["/dashboard/classes", "Classes", "Upcoming, ongoing and completed", CalendarCheck],
  ] },
  { nav: "/dashboard/children", title: "My children", description: "Each child's school details, subjects, student login and who makes decisions.", icon: Users, numbered: false, sections: [
    ["/dashboard/children", "All children", "One card per child", LayoutGrid],
    ["/dashboard/learners", "School details", "Class, board and school", GraduationCap],
    ["/dashboard/learning-preferences", "Subjects", "Subjects and how they learn", BookOpen],
    ["/dashboard/family", "Login & devices", "Student invitation and devices", KeyRound],
    ["/dashboard/learning-management", "Who decides", "You, together or the student", UserCog],
  ] },
  { nav: "/dashboard/privacy", title: "Account", description: "Your privacy requests and adult students you support.", icon: ShieldCheck, numbered: false, sections: [
    ["/dashboard/privacy", "Privacy & data", "Corrections and deletion", ShieldCheck],
    ["/dashboard/supported-students", "Supported students", "Adult students who invited you", Users],
  ] },
];
export const parentGroupFor = (tab: string) => parentGroups.find((g) => g.sections.some(([href]) => href === tab));

export function SectionHub({ tab }: { tab: string }) {
  const { appText } = useAppTranslation();
  const group = parentGroupFor(tab);
  if (!group) return null;
  const Icon = group.icon;
  return (
    <section className="tuitions-hub" data-numbered={group.numbered || undefined} aria-labelledby="section-hub-title">
      <header>
        <span aria-hidden="true"><Icon size={20} /></span>
        <div>
          <h1 id="section-hub-title">{appText(group.title)}</h1>
          <p>{appText(group.description)}</p>
        </div>
      </header>
      <nav aria-label={appText("{0} sections", [appText(group.title)])}>
        <ol style={{ "--sections": group.sections.length } as React.CSSProperties}>
          {group.sections.map(([href, label, hint, SectionIcon], i) => (
            <li key={href}>
              <Link href={href} aria-current={tab === href ? "page" : undefined}>
                {group.numbered ? <span className="tuitions-hub-step" aria-hidden="true">{i + 1}</span> : <span aria-hidden="true" />}
                <SectionIcon size={16} aria-hidden="true" />
                <span className="tuitions-hub-text"><strong>{appText(label)}</strong><small>{appText(hint)}</small></span>
              </Link>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
