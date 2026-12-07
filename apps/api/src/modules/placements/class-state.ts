/** What families, students and teachers call a class: one tuition, reduced to upcoming, ongoing or completed. */
export const classState = (r: { stage: string; replaced: boolean }) =>
  r.stage === "CLOSED" ? (r.replaced ? "REPLACED" : "COMPLETED") : r.stage === "STARTED" || r.stage === "PAUSED" ? "ONGOING" : "UPCOMING";
const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
/** Months taught so far, counting the starting month; zero before the first class. */
export function monthsTaught(startedOn: string | null, closedAt: Date | null, today = istToday()) {
  if (!startedOn || startedOn > today) return 0;
  const end = closedAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(closedAt) : today;
  return Math.floor((Date.parse(end + "T00:00:00Z") - Date.parse(startedOn + "T00:00:00Z")) / (30 * 86400000)) + 1;
}
