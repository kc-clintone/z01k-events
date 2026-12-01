// All public event times are rendered in Africa/Nairobi with an explicit label,
// so "2:00 PM" is never ambiguous for attendees in other time zones.

export const EVENT_TIME_ZONE = "Africa/Nairobi";
export const EVENT_TIME_ZONE_LABEL = "EAT";

function parts(iso: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatPart[] {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EVENT_TIME_ZONE,
    ...options,
  }).formatToParts(new Date(iso));
}

function pick(iso: string, type: Intl.DateTimeFormatPartTypes): string {
  return (
    parts(iso, {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).find((p) => p.type === type)?.value ?? ""
  );
}

/** "Saturday, November 28, 2026 at 2:00 PM EAT" — for event detail pages. */
export function formatEventDateTime(iso: string): string {
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: EVENT_TIME_ZONE,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso));
  return `${date} at ${formatEventTime(iso)} ${EVENT_TIME_ZONE_LABEL}`;
}

/** "Sat, 28 Nov 2026" — compact date for cards and lists. */
export function formatEventDate(iso: string): string {
  return `${pick(iso, "weekday")}, ${pick(iso, "day")} ${pick(iso, "month")} ${pick(iso, "year")}`;
}

/** "2:00 PM" in Africa/Nairobi. */
export function formatEventTime(iso: string): string {
  const parsed = parts(iso, { hour: "numeric", minute: "2-digit" });
  const hour = parsed.find((p) => p.type === "hour")?.value ?? "";
  const minute = parsed.find((p) => p.type === "minute")?.value ?? "";
  const dayPeriod = parsed.find((p) => p.type === "dayPeriod")?.value ?? "";
  return `${hour}:${minute} ${dayPeriod}`.trim();
}

/** "2:00 to 4:00 PM EAT", or just the start time when there is no end. */
export function formatEventTimeRange(startIso: string, endIso: string | null): string {
  if (!endIso) return `${formatEventTime(startIso)} ${EVENT_TIME_ZONE_LABEL}`;
  const start = new Intl.DateTimeFormat("en-US", {
    timeZone: EVENT_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(startIso));
  return `${start.replace(/\s?[AP]M$/i, "")} to ${formatEventTime(endIso)} ${EVENT_TIME_ZONE_LABEL}`;
}

/** Month/day fragments for a Luma-style calendar badge. */
export function getDateBadgeParts(iso: string): { month: string; day: string } {
  return {
    month: pick(iso, "month").toUpperCase(),
    day: pick(iso, "day"),
  };
}
