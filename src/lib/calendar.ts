import type { Event } from "./events-api";

const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;

function endDate(event: Pick<Event, "date_time" | "ends_at">): Date {
  if (event.ends_at) return new Date(event.ends_at);
  return new Date(new Date(event.date_time).getTime() + DEFAULT_DURATION_MS);
}

/** Google Calendar uses `YYYYMMDDTHHMMSSZ/YYYYMMDDTHHMMSSZ`. */
function toCalendarStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function foldIcsLine(line: string): string {
  // RFC 5545: lines longer than 75 octets are folded. For our ASCII-heavy
  // content, folding by characters is a safe approximation.
  if (line.length <= 75) return line;
  const chunks = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) {
    chunks.push(` ${line.slice(i, i + 74)}`);
  }
  return chunks.join("\r\n");
}

export function googleCalendarUrl(
  event: Pick<Event, "title" | "description" | "location" | "date_time" | "ends_at">,
): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${toCalendarStamp(new Date(event.date_time))}/${toCalendarStamp(endDate(event))}`,
    details: event.description,
    location: event.location ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function outlookCalendarUrl(
  event: Pick<Event, "title" | "description" | "location" | "date_time" | "ends_at">,
): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: event.title,
    body: event.description,
    startdt: new Date(event.date_time).toISOString(),
    enddt: endDate(event).toISOString(),
    location: event.location ?? "",
  });
  return `https://outlook.live.com/calendar/0/deeplinks/compose?${params.toString()}`;
}

/**
 * Build an RFC 5545 event file. Pure string building (no DOM), so it is safe
 * to import from server functions — used for the email ICS attachment.
 */
export function buildIcs(
  event: Pick<
    Event,
    "id" | "title" | "description" | "location" | "date_time" | "ends_at" | "updated_at"
  >,
  opts?: { eventUrl?: string },
): string {
  const description = opts?.eventUrl
    ? `${event.description}\n\n${opts.eventUrl}`
    : event.description;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Zone01 Kisumu//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.id}@zone01-events`,
    `DTSTAMP:${toCalendarStamp(new Date())}`,
    `DTSTART:${toCalendarStamp(new Date(event.date_time))}`,
    `DTEND:${toCalendarStamp(endDate(event))}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    ...(opts?.eventUrl ? [`URL:${opts.eventUrl}`] : []),
    `SEQUENCE:${Math.floor(new Date(event.updated_at).getTime() / 1000)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** Client-side download of the .ics file (works with Apple Calendar & Outlook). */
export function downloadIcs(
  event: Pick<
    Event,
    "id" | "title" | "description" | "location" | "date_time" | "ends_at" | "updated_at"
  >,
  opts?: { eventUrl?: string },
): void {
  const blob = new Blob([buildIcs(event, opts)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${
    event.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "event"
  }.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
