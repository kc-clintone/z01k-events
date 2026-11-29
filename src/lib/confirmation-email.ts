// Pure, server-safe builders for the registration confirmation email.

export interface ConfirmationEvent {
  title: string;
  date_time: string;
  ends_at: string | null;
  location: string | null;
}

export function confirmationSubject(event: ConfirmationEvent): string {
  return `You're registered: ${event.title}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function confirmationHtml({
  name,
  event,
  when,
  eventUrl,
}: {
  name: string;
  event: ConfirmationEvent;
  /** Pre-formatted date line, e.g. "Saturday, November 28, 2026 at 2:00 PM EAT". */
  when: string;
  eventUrl: string | null;
}): string {
  const safeName = escapeHtml(name);
  const safeTitle = escapeHtml(event.title);
  const safeWhen = escapeHtml(when);
  const safeLocation = event.location ? escapeHtml(event.location) : null;

  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#0a0f1e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
      <div style="background-color:#111a33;border:1px solid:#243056;border-radius:16px;padding:32px;">
        <div style="font-size:13px;letter-spacing:0.2em;text-transform:uppercase;color:#7dd3fc;margin-bottom:12px;">Zone01 Kisumu Events</div>
        <h1 style="margin:0 0 8px;font-size:24px;color:#f1f5f9;">You're in, ${safeName}!</h1>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#94a3b8;">
          Your spot is reserved for <strong style="color:#e2e8f0;">${safeTitle}</strong>.
        </p>
        <div style="background-color:#0a0f1e;border:1px solid:#243056;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
          <div style="font-size:14px;color:#e2e8f0;margin-bottom:6px;">📅 ${safeWhen}</div>
          ${safeLocation ? `<div style="font-size:14px;color:#e2e8f0;">📍 ${safeLocation}</div>` : ""}
        </div>
        <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94a3b8;">
          A calendar invite (.ics) is attached — open it to add the event to your calendar.
        </p>
        ${
          eventUrl
            ? `<a href="${escapeHtml(eventUrl)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 28px;border-radius:10px;">View event details</a>`
            : ""
        }
        <p style="margin:24px 0 0;font-size:12px;color:#64748b;">
          Can't make it anymore? Just reply to this email and we'll free up your spot.
        </p>
      </div>
    </div>
  </body>
</html>`;
}
