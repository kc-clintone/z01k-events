import { createServerFn } from "@tanstack/react-start";
import { getRequestIP, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { buildIcs } from "@/lib/calendar";
import { confirmationHtml, confirmationSubject } from "@/lib/confirmation-email";
import { formatEventDateTime } from "@/lib/event-datetime";

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
});

const registrationSchema = z.object({
  event_id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(255),
  phone: z.string().trim().min(7).max(30),
  github_url: z.string().trim().url().max(255).optional().or(z.literal("")),
  linkedin_url: z.string().trim().url().max(255).optional().or(z.literal("")),
});

function clientIp(): string {
  return (
    getRequestIP({ xForwardedFor: true }) ||
    getRequestHeader("cf-connecting-ip") ||
    getRequestHeader("x-real-ip") ||
    "unknown"
  );
}

async function enforceLimit(bucket: string, max: number, windowSeconds: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("check_rate_limit", {
    _bucket: bucket,
    _max: max,
    _window: `${windowSeconds} seconds`,
  });
  if (error) throw new Error("Rate limit check failed");
  if (!data) throw new Error("Too many requests. Please try again in a few minutes.");
}

export const subscribeNewsletter = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => newsletterSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`newsletter:ip:${ip}`, 5, 60 * 60);
    await enforceLimit(`newsletter:email:${data.email}`, 3, 24 * 60 * 60);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("newsletter_subscribers")
      .insert({ email: data.email });
    if (error && !/duplicate|unique/i.test(error.message)) {
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const registerForEvent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => registrationSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`register:ip:${ip}`, 10, 60 * 60);
    await enforceLimit(`register:email:${data.email}`, 5, 60 * 60);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: event, error: eventErr } = await supabaseAdmin
      .from("events")
      .select("id, title, description, location, date_time, ends_at, status, capacity, updated_at")
      .eq("id", data.event_id)
      .maybeSingle();
    if (eventErr) throw new Error(eventErr.message);
    if (!event) throw new Error("Event not found");
    if (event.status === "cancelled") throw new Error("This event has been cancelled.");
    if (event.status === "completed") throw new Error("This event has ended.");

    if (event.capacity != null) {
      const { count, error: countErr } = await supabaseAdmin
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", data.event_id);
      // NOTE: count-before-insert can overbook under heavy concurrent load.
      // Good enough for free community events; use a Postgres lock or a
      // capacity-checking RPC if exact caps ever matter.
      if (countErr) throw new Error(countErr.message);
      if ((count ?? 0) >= event.capacity) {
        throw new Error("This event is full. Join the waitlist by contacting the organizers.");
      }
    }

    const { error } = await supabaseAdmin.from("registrations").insert({
      event_id: data.event_id,
      full_name: data.full_name,
      email: data.email,
      phone: data.phone,
      github_url: data.github_url || null,
      linkedin_url: data.linkedin_url || null,
    });
    if (error) {
      if ((error as { code?: string }).code === "23505" || /duplicate|unique/i.test(error.message)) {
        throw new Error("This email is already registered for this event.");
      }
      throw new Error(error.message);
    }

    const emailSent = await sendConfirmationEmail({
      to: data.email,
      name: data.full_name,
      event: {
        id: event.id,
        title: event.title,
        description: event.description,
        location: event.location,
        date_time: event.date_time,
        ends_at: event.ends_at,
        updated_at: event.updated_at ?? new Date().toISOString(),
      },
    }).catch((err) => {
      console.error("Confirmation email failed:", err);
      return false;
    });

    return { ok: true, emailSent };
  });

// --- Confirmation email (Resend) ----------------------------------------------

interface EmailEvent {
  id: string;
  title: string;
  description: string;
  location: string | null;
  date_time: string;
  ends_at: string | null;
  updated_at: string;
}

function siteBaseUrl(): string | null {
  const explicit = process.env.SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const host = getRequestHeader("x-forwarded-host") || getRequestHeader("host") || "";
  if (!host) return null;
  const proto = getRequestHeader("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

function toBase64(value: string): string {
  const maybeBuffer = (globalThis as { Buffer?: typeof Buffer }).Buffer;
  if (maybeBuffer) return maybeBuffer.from(value, "utf8").toString("base64");
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Send the confirmation email with a calendar invite attached.
 * Returns false (instead of throwing) when email is not configured or the
 * provider fails, so registration still succeeds.
 */
async function sendConfirmationEmail({
  to,
  name,
  event,
}: {
  to: string;
  name: string;
  event: EmailEvent;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return false;

  const baseUrl = siteBaseUrl();
  const eventUrl = baseUrl ? `${baseUrl}/events/${event.id}` : null;
  const ics = buildIcs(event, eventUrl ? { eventUrl } : undefined);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject: confirmationSubject(event),
      html: confirmationHtml({
        name,
        event,
        when: formatEventDateTime(event.date_time),
        eventUrl,
      }),
      attachments: [
        {
          filename: "event.ics",
          content: toBase64(ics),
          content_type: "text/calendar",
        },
      ],
    }),
  });

  if (!res.ok) {
    console.error("Resend error:", res.status, await res.text().catch(() => ""));
    return false;
  }
  return true;
}
