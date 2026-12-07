"use client";
import { useQuery } from "@tanstack/react-query";
import { api, type Session, type paths } from "@bcs/api-client";
import { StepProgress } from "../components/ui/step-progress";
import { useAppTranslation } from "./locale";
import { useMonthlyBooking } from "./monthly-hiring";

type Enquiries = paths["/direct-enquiries"]["get"]["responses"][200]["content"]["application/json"];
type Enquiry = Enquiries["items"][number];
type Booking = paths["/tuition-bookings/{kind}/{id}"]["get"]["responses"][200]["content"]["application/json"];

/** Where a direct request stands, and whose move it is, for the family (or adult student) and the teacher. */
export function journeyStage(item: Enquiry, booking: Booking | undefined, teacher: boolean, date: (d: string) => string): { step: number | null; next: string; values?: string[] } {
  const proposed = item.proposal?.proposedBy === "FAMILY";
  if (item.status === "DECLINED") return { step: null, next: teacher ? "You declined this request." : "The teacher declined this request. You can choose another teacher." };
  if (!item.sourceOpen && item.status !== "ACCEPTED") return { step: null, next: "This request is closed." };
  if (item.status === "PENDING") return item.proposal?.familyConfirmed
    ? { step: 1, next: teacher ? "The family confirmed your suggested time. Accept to continue." : "You confirmed the new time. Waiting for the teacher to accept." }
    : { step: 1, next: teacher ? "Reply to this request: accept, suggest another time or decline." : "Waiting for the teacher to reply. You will get a notification." };
  if (item.status === "PROPOSED") return proposed
    ? { step: 1, next: teacher ? "The family suggested another time. Agree or suggest another." : "Waiting for the teacher to answer the time you suggested." }
    : { step: 1, next: teacher ? "Waiting for the family to answer the time you suggested." : "The teacher suggested another time. Confirm it or suggest another." };
  if (!booking) return { step: 2, next: "Both of you confirm the first class date and fees." };
  if (booking.closed) return { step: null, next: "This tuition is closed." };
  if (booking.started) return { step: 3, next: "Classes have started." };
  if (booking.agreed) return booking.startDate ? { step: 3, next: "Tuition confirmed. First class on {0}.", values: [date(booking.startDate)] } : { step: 3, next: "Tuition confirmed." };
  const mine = teacher ? booking.teacherAgreed : booking.familyAgreed, theirs = teacher ? booking.familyAgreed : booking.teacherAgreed;
  if (mine && !theirs) return { step: 2, next: teacher ? "You confirmed. Waiting for the family to confirm." : "You confirmed. Waiting for the teacher to confirm." };
  return { step: 2, next: teacher ? "Confirm the first class date and fees." : "Review and confirm the first class date and fees." };
}

export function TuitionJourney({ session, item }: { session: Session; item: Enquiry }) {
  const { appText, appLocale } = useAppTranslation();
  const teacher = session.account.role === "TEACHER";
  const booking = useMonthlyBooking(session, item.kind === "GUARDIAN" ? "PLACEMENT" : "INDEPENDENT", item.arrangementId ?? "", item.status === "ACCEPTED");
  const date = (d: string) => new Intl.DateTimeFormat(appLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
  const stage = journeyStage(item, booking.error ? undefined : booking.data, teacher, date);
  return (
    <div className="tuition-journey">
      <StepProgress label={appText("Where this request stands")} currentStep={stage.step}
        steps={[appText("Request sent"), appText(item.status === "ACCEPTED" ? "Teacher accepted" : "Teacher replies"), appText("Confirm tuition"), appText(booking.data?.started ? "Classes ongoing" : "Classes start")]} />
      <p className="tuition-journey-next"><strong>{appText(stage.step === null ? "Status:" : "Next:")}</strong> {appText(stage.next, stage.values)}</p>
    </div>
  );
}

/** The same strip on the family's request page, which only knows the enquiry id. */
export function TuitionJourneyFor({ session, enquiryId }: { session: Session; enquiryId: string }) {
  const query = useQuery({ queryKey: ["direct-enquiries", session.account.id, undefined, enquiryId, "ALL"], queryFn: ({ signal }) => api<Enquiries>("/direct-enquiries?limit=10&id=" + encodeURIComponent(enquiryId), { signal }), retry: false, staleTime: 0 });
  const item = !query.error && query.data?.items.find((row) => row.id === enquiryId);
  return item ? <TuitionJourney session={session} item={item} /> : null;
}
