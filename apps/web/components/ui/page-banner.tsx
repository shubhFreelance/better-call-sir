import type { ReactNode, Ref } from "react";
import type { LucideIcon } from "lucide-react";

/** Teal dashboard page heading: icon, page h1 and one-line description. Callers pass translated text. */
export function PageBanner({ icon: Icon, title, description, headingRef, lang }: {
  icon: LucideIcon; title: ReactNode; description?: ReactNode; headingRef?: Ref<HTMLHeadingElement>; lang?: string;
}) {
  return <header className="page-banner" lang={lang}>
    <Icon size={24} aria-hidden="true" />
    <div><h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h1>{description && <p>{description}</p>}</div>
  </header>;
}
