// send-reminders: hourly cron worker that emails confirmed attendees of events
// starting in ~24h. Triggered by pg_cron (see README.md). Runs on Deno.
//
// Shares pure builders with the web app via relative imports (these modules
// must stay dependency-free: no @/ aliases, no npm imports).

import { createClient } from "jsr:@supabase/supabase-js@2";
import { reminderHtml, reminderSubject } from "../../../src/lib/confirmation-email.ts";
import { formatEventDateTime } from "../../../src/lib/event-datetime.ts";
import { reminderWindow } from "../../../src/lib/reminders.ts";

const MAX_EVENTS_PER_RUN = 50;
const MAX_REGISTRATIONS_PER_EVENT = 500;

interface ReminderEvent {
  id: string;
  title: string;
  location: string | null;
  date_time: string;
  ends_at: string | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function sendResendEmail({
  apiKey,
  from,
  to,
  subject,
  html,
}: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!res.ok) {
      console.error("Resend error:", res.status, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (err) {
    console.error("Resend threw:", err);
    return false;
  }
}

Deno.serve(async () => {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("EMAIL_FROM");
    const site = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");

    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: "Missing Supabase environment." }, 500);
    }
    if (!resendKey || !from) {
      return json({ ok: true, sent: 0, skipped: "Email not configured." });
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { fromISO, toISO } = reminderWindow(new Date());

    const { data: events, error: eventsErr } = await admin
      .from("events")
      .select("id, title, location, date_time, ends_at")
      .gt("date_time", fromISO)
      .lte("date_time", toISO)
      .in("status", ["upcoming", "live"])
      .limit(MAX_EVENTS_PER_RUN);
    if (eventsErr) throw new Error(eventsErr.message);

    let sent = 0;
    let failed = 0;
    for (const event of (events ?? []) as ReminderEvent[]) {
      const { data: regs, error: regsErr } = await admin
        .from("registrations")
        .select("id, email, full_name, ticket_code, ticket_tiers(name)")
        .eq("event_id", event.id)
        .eq("status", "confirmed")
        .is("reminder_sent_at", null)
        .limit(MAX_REGISTRATIONS_PER_EVENT);
      if (regsErr) {
        console.error("Registrations query failed:", event.id, regsErr.message);
        failed++;
        continue;
      }
      for (const reg of regs ?? []) {
        const tierName = (reg.ticket_tiers as { name: string } | null)?.name ?? null;
        const ok = await sendResendEmail({
          apiKey: resendKey,
          from,
          to: reg.email as string,
          subject: reminderSubject(event),
          html: reminderHtml({
            name: reg.full_name as string,
            event,
            when: formatEventDateTime(event.date_time),
            eventUrl: site ? `${site}/events/${event.id}` : null,
            ticketsUrl: site ? `${site}/tickets` : null,
            ticketCode: reg.ticket_code as string,
            tierName,
          }),
        });
        if (!ok) {
          failed++;
          continue;
        }
        sent++;
        await admin
          .from("registrations")
          .update({ reminder_sent_at: new Date().toISOString() })
          .eq("id", reg.id as string);
      }
    }

    return json({ ok: true, sent, failed, window: { fromISO, toISO } });
  } catch (err) {
    console.error("send-reminders failed:", err);
    return json({ ok: false, error: String(err) }, 500);
  }
});
