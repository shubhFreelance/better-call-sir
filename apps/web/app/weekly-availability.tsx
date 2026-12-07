"use client";
import { useAppTranslation } from "./locale";
import type { components } from "@bcs/api-client";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
export type Weekly = components["schemas"]["WeeklyPreferences"];
export type WeeklyRange = { weekday: string; start: string; end: string };
export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const hindiDays = [
  "रविवार",
  "सोमवार",
  "मंगलवार",
  "बुधवार",
  "गुरुवार",
  "शुक्रवार",
  "शनिवार",
];
export const clock = (minute: number) =>
  minute === 1440
    ? "00:00"
    : `${Math.floor(minute / 60)}`.padStart(2, "0") +
      ":" +
      `${minute % 60}`.padStart(2, "0");
export const emptyWeekly = () => [
  { weekday: "", start: "16:00", end: "20:00" },
];
export const weeklyRows = (p: Weekly) =>
  p.weekly.map((w) => ({
    weekday: String(w.weekday),
    start: clock(w.startMinute),
    end: clock(w.endMinute),
  }));
export function weeklyPreferences(rows: WeeklyRange[]): Weekly | null {
  const minute = (s: string) =>
    /^\d{2}:\d{2}$/.test(s) &&
    Number(s.slice(0, 2)) < 24 &&
    Number(s.slice(3)) < 60
      ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
      : NaN;
  const weekly = rows
    .map((r) => ({
      weekday: r.weekday === "" ? NaN : Number(r.weekday),
      startMinute: minute(r.start),
      endMinute: r.end === "00:00" ? 1440 : minute(r.end),
    }))
    .sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  if (
    !weekly.length ||
    weekly.length > 14 ||
    weekly.some(
      (w, i) =>
        !Number.isInteger(w.weekday) ||
        w.weekday < 0 ||
        w.weekday > 6 ||
        !Number.isFinite(w.startMinute) ||
        !Number.isFinite(w.endMinute) ||
        w.endMinute - w.startMinute < 20 ||
        (i > 0 &&
          weekly[i - 1].weekday === w.weekday &&
          weekly[i - 1].endMinute > w.startMinute),
    )
  )
    return null;
  return { timezone: "Asia/Kolkata", weekly };
}
export function WeeklySummary({
  preferences,
  hindi = false,
  week = false,
}: {
  preferences: Weekly;
  hindi?: boolean;
  /** Show all seven days Monday first, so wide screens get a week view. */
  week?: boolean;
}) {
  const { appText, appError, appLocale } = useAppTranslation();
  const range = (w: Weekly["weekly"][number]) => `${clock(w.startMinute)}–${w.endMinute === 1440 ? "24:00" : clock(w.endMinute)}`;
  if (week)
    return (
      <ul className="weekly-week">
        {[1, 2, 3, 4, 5, 6, 0].map((day) => {
          const ranges = preferences.weekly.filter((w) => w.weekday === day);
          return (
            <li key={day} data-empty={!ranges.length || undefined}>
              <strong>{appText((hindi ? hindiDays : weekdays)[day])}</strong>
              {ranges.length ? ranges.map((w, i) => <span key={i}>{range(w)} {appText("IST")}</span>) : <small>{appText("No time")}</small>}
            </li>
          );
        })}
      </ul>
    );
  return (
    <ul className="tuition-windows">
      {preferences.weekly.map((w, i) => (
        <li key={i}>
          {appText((hindi ? hindiDays : weekdays)[w.weekday])} ·{" "}
          {clock(w.startMinute)}–
          {w.endMinute === 1440 ? "24:00" : clock(w.endMinute)}{" "}
          {appText("IST")}{" "}
        </li>
      ))}
    </ul>
  );
}
export function AvailabilityMode({
  weekly,
  onChange,
}: {
  weekly: boolean;
  onChange: (v: boolean) => void;
}) {
  const { appText, appError, appLocale } = useAppTranslation();

  return (
    <fieldset className="availability-mode">
      <legend>{appText("How would you like to share availability?")}</legend>
      <label>
        <input
          type="radio"
          name="availability-mode"
          checked={weekly}
          onChange={() => onChange(true)}
        />{" "}
        {appText("Weekly preferences")}{" "}
      </label>
      <label>
        <input
          type="radio"
          name="availability-mode"
          checked={!weekly}
          onChange={() => onChange(false)}
        />{" "}
        {appText("Specific dates (optional)")}{" "}
      </label>
    </fieldset>
  );
}
export function WeeklyAvailability({
  rows,
  onChange,
  hindi = false,
}: {
  rows: WeeklyRange[];
  hindi?: boolean;
  onChange: (rows: WeeklyRange[]) => void;
}) {
  const { appText, appError, appLocale } = useAppTranslation();

  return (
    <div className="weekly-availability">
      <p>
        {hindi
          ? "भारतीय समय के अनुसार सुविधाजनक दिन और समय चुनें। इनसे शिक्षक खोजने में मदद मिलेगी; कक्षा बुक या अवधि तय नहीं होगी।"
          : appText(
              "Choose suitable weekdays and broad time ranges in India Standard Time. These help us find a teacher; they do not book classes or set a lesson length.",
            )}
      </p>
      {rows.map((r, i) => (
        <div className="weekly-range" key={i}>
          <div className="field">
            <label htmlFor={`weekly-day-${i}`}>
              {hindi ? "पसंदीदा दिन" : appText("Preferred day")} {i + 1}
            </label>
            <select
              id={`weekly-day-${i}`}
              value={r.weekday}
              onChange={(e) =>
                onChange(
                  rows.map((v, n) =>
                    n === i ? { ...v, weekday: e.target.value } : v,
                  ),
                )
              }
            >
              <option value="">
                {hindi ? "दिन चुनें" : appText("Choose a day")}
              </option>
              {(hindi ? hindiDays : weekdays).map((d, n) => (
                <option key={d} value={n}>
                  {appText(d)}
                </option>
              ))}
            </select>
          </div>
          {(["start", "end"] as const).map((key) => (
            <div className="field" key={key}>
              <label htmlFor={`weekly-${key}-${i}`}>
                {key === "start"
                  ? hindi
                    ? "कब से उपलब्ध"
                    : appText("Available from")
                  : hindi
                    ? "कब तक उपलब्ध"
                    : appText("Available until")}{" "}
                {i + 1} {appText("(IST)")}{" "}
              </label>
              <Input
                id={`weekly-${key}-${i}`}
                type="time"
                value={r[key]}
                onChange={(e) =>
                  onChange(
                    rows.map((v, n) =>
                      n === i ? { ...v, [key]: e.target.value } : v,
                    ),
                  )
                }
              />
            </div>
          ))}
          {rows.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onChange(rows.filter((_, n) => n !== i))}
              aria-label={`${hindi ? "समय हटाएँ" : "Remove weekly range"} ${i + 1}`}
            >
              {hindi ? "हटाएँ" : appText("Remove")}
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={rows.length >= 14}
        onClick={() => onChange([...rows, ...emptyWeekly()])}
      >
        {hindi ? "एक और दिन/समय जोड़ें" : appText("Add another day/time range")}
      </Button>
      <p className="wizard-help">
        {hindi
          ? "एक दिन के समय आपस में नहीं टकराने चाहिए। दिन के अंत की मध्यरात्रि के लिए 00:00 चुनें।"
          : appText(
              "Ranges must not overlap on the same day. Use 00:00 as the end time for midnight at the end of that day.",
            )}
      </p>
    </div>
  );
}
