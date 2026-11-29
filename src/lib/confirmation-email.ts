// Pure, server-safe builders for registration emails.

export interface ConfirmationEvent {
  title: string;
  date_time: string;
  ends_at: string | null;
  location: string | null;
}

export type ConfirmationStatus = "confirmed" | "pending" | "waitlisted";

export function confirmationSubject(event: ConfirmationEvent, status: ConfirmationStatus): string {
  switch (status) {
    case "pending":
      return `Request received: ${event.title}`;
    case "waitlisted":
      return `You're on the waitlist: ${event.title}`;
    default:
      return `You're registered: ${event.title}`;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shell(inner: string): string {
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#0a0f1e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
      <div style="background-color:#111a33;border:1px solid:#243056;border-radius:16px;padding:32px;">
        <div style="font-size:13px;letter-spacing:0.2em;text-transform:uppercase;color:#7dd3fc;margin-bottom:12px;">Zone01 Kisumu Events</div>
        ${inner}
      </div>
    </div>
  </body>
</html>`;
}

export function confirmationHtml({
  name,
  event,
  when,
  eventUrl,
  ticketCode,
  tierName,
  status,
  waitlistPosition,
}: {
  name: string;
  event: ConfirmationEvent;
  /** Pre-formatted date line, e.g. "Saturday, November 28, 2026 at 2:00 PM EAT". */
  when: string;
  eventUrl: string | null;
  ticketCode: string;
  tierName: string | null;
  status: ConfirmationStatus;
  waitlistPosition: number | null;
}): string {
  const safeName = escapeHtml(name);
  const safeTitle = escapeHtml(event.title);
  const safeWhen = escapeHtml(when);
  const safeLocation = event.location ? escapeHtml(event.location) : null;

  const headline =
    status === "pending"
      ? `Thanks, ${safeName} — request received!`
      : status === "waitlisted"
        ? `You're on the waitlist, ${safeName}.`
        : `You're in, ${safeName}!`;

  const body =
    status === "pending"
      ? `Your request to join <strong style="color:#e2e8f0;">${safeTitle}</strong> is in. The organizers will review it and we'll email you as soon as there's a decision.`
      : status === "waitlisted"
        ? `This event is full, so you're <strong style="color:#e2e8f0;">#${waitlistPosition ?? "?"} on the waitlist</strong> for <strong style="color:#e2e8f0;">${safeTitle}</strong>. We'll email you immediately if a spot opens up.`
        : `Your spot is reserved for <strong style="color:#e2e8f0;">${safeTitle}</strong>.`;

  const ticketLine =
    tierName != null
      ? `<div style="font-size:14px;color:#e2e8f0;">🎟️ ${escapeHtml(tierName)} · ${escapeHtml(ticketCode)}</div>`
      : `<div style="font-size:14px;color:#e2e8f0;">🎟️ Ticket ${escapeHtml(ticketCode)}</div>`;

  return shell(`
    <h1 style="margin:0 0 8px;font-size:24px;color:#f1f5f9;">${headline}</h1>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#94a3b8;">${body}</p>
    <div style="background-color:#0a0f1e;border:1px solid:#243056;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <div style="font-size:14px;color:#e2e8f0;margin-bottom:6px;">📅 ${safeWhen}</div>
      ${safeLocation ? `<div style="font-size:14px;color:#e2e8f0;margin-bottom:6px;">📍 ${safeLocation}</div>` : ""}
      ${ticketLine}
    </div>
    ${
      status === "confirmed"
        ? `<p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94a3b8;">A calendar invite (.ics) is attached — open it to add the event to your calendar. Keep your ticket code; you'll need it at check-in.</p>`
        : ""
    }
    ${
      eventUrl
        ? `<a href="${escapeHtml(eventUrl)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 28px;border-radius:10px;">View event details</a>`
        : ""
    }
    <p style="margin:24px 0 0;font-size:12px;color:#64748b;">Can't make it anymore? Just reply to this email and we'll free up your spot.</p>
  `);
}

export function reminderSubject(event: ConfirmationEvent): string {
  return `Tomorrow: ${event.title}`;
}

export function reminderHtml({
  name,
  event,
  when,
  eventUrl,
  ticketsUrl,
  ticketCode,
  tierName,
}: {
  name: string;
  event: ConfirmationEvent;
  when: string;
  eventUrl: string | null;
  ticketsUrl: string | null;
  ticketCode: string;
  tierName: string | null;
}): string {
  const safeName = escapeHtml(name);
  const safeTitle = escapeHtml(event.title);
  const safeWhen = escapeHtml(when);
  const safeLocation = event.location ? escapeHtml(event.location) : null;
  const ticketLine =
    tierName != null
      ? `🎟️ ${escapeHtml(tierName)} · ${escapeHtml(ticketCode)}`
      : `🎟️ Ticket ${escapeHtml(ticketCode)}`;

  return shell(`
    <h1 style="margin:0 0 8px;font-size:24px;color:#f1f5f9;">See you tomorrow, ${safeName}!</h1>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#94a3b8;">
      A quick reminder that <strong style="color:#e2e8f0;">${safeTitle}</strong> is happening soon.
    </p>
    <div style="background-color:#0a0f1e;border:1px solid:#243056;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <div style="font-size:14px;color:#e2e8f0;margin-bottom:6px;">📅 ${safeWhen}</div>
      ${safeLocation ? `<div style="font-size:14px;color:#e2e8f0;margin-bottom:6px;">📍 ${safeLocation}</div>` : ""}
      <div style="font-size:14px;color:#e2e8f0;">${ticketLine}</div>
    </div>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94a3b8;">
      Have your ticket QR ready at the door — you'll find it on your tickets page.
    </p>
    ${
      ticketsUrl
        ? `<a href="${escapeHtml(ticketsUrl)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 28px;border-radius:10px;">View my ticket</a>`
        : eventUrl
          ? `<a href="${escapeHtml(eventUrl)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 28px;border-radius:10px;">View event details</a>`
          : ""
    }
  `);
}

export function cancellationHtml({
  name,
  event,
  when,
}: {
  name: string;
  event: ConfirmationEvent;
  when: string;
}): string {
  return shell(`
    <h1 style="margin:0 0 8px;font-size:24px;color:#f1f5f9;">Registration cancelled</h1>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#94a3b8;">
      Hi ${escapeHtml(name)}, your registration for
      <strong style="color:#e2e8f0;">${escapeHtml(event.title)}</strong>
      (${escapeHtml(when)}) has been cancelled. If this was a mistake, just register again while spots last.
    </p>
  `);
}
