import { createServerFn } from "@tanstack/react-start";
import { getRequestIP, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { buildIcs } from "@/lib/calendar";
import {
  cancellationHtml,
  confirmationHtml,
  confirmationSubject,
  type ConfirmationStatus,
} from "@/lib/confirmation-email";
import { formatEventDateTime } from "@/lib/event-datetime";
import { parseCustomQuestions } from "@/lib/questions";
import type { Database, Tables } from "@/integrations/supabase/types";

type RegistrationStatus = Database["public"]["Enums"]["registration_status"];
type TierRow = Tables<"ticket_tiers">;

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
});

const registrationSchema = z.object({
  event_id: z.string().uuid(),
  tier_id: z.string().uuid().optional(),
  promo_code: z.string().trim().max(64).optional(),
  full_name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(255),
  phone: z.string().trim().min(7).max(30),
  answers: z.record(z.string(), z.string().max(2000)).optional().default({}),
  access_token: z.string().min(1).optional(),
});

const promoValidationSchema = z.object({
  event_id: z.string().uuid(),
  code: z.string().trim().min(1).max(64),
});

const adminStatusSchema = z.object({
  registration_id: z.string().uuid(),
  action: z.enum(["approve", "promote", "cancel"]),
  access_token: z.string().min(1),
});

const claimSchema = z.object({
  access_token: z.string().min(1),
});

const cancelMineSchema = z.object({
  registration_id: z.string().uuid(),
  access_token: z.string().min(1),
});

const checkInSchema = z.object({
  ticket_code: z.string().trim().min(4).max(32),
  action: z.enum(["checkin", "undo"]),
  access_token: z.string().min(1),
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

// --- Ticketing ---------------------------------------------------------------

const TICKET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function generateTicketCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (const byte of bytes) suffix += TICKET_ALPHABET[byte % TICKET_ALPHABET.length];
  return `Z01K-${suffix}`;
}

function isUniqueViolation(error: { code?: string }): boolean {
  return error.code === "23505";
}

async function nonCancelledCount(
  eventId: string,
  opts?: { tierId?: string | null; excludeRegistrationId?: string },
): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin
    .from("registrations")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .neq("status", "cancelled");
  if (opts?.tierId) query = query.eq("tier_id", opts.tierId);
  if (opts?.excludeRegistrationId) query = query.neq("id", opts.excludeRegistrationId);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

function tierOnSale(tier: TierRow, now: Date): boolean {
  if (tier.sale_start && new Date(tier.sale_start) > now) return false;
  if (tier.sale_end && new Date(tier.sale_end) < now) return false;
  return true;
}

export const registerForEvent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => registrationSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`register:ip:${ip}`, 10, 60 * 60);
    await enforceLimit(`register:email:${data.email}`, 5, 60 * 60);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Link the ticket to the signed-in account when a session token is sent.
    // Guests (no token) can still register; they claim tickets by email later.
    let userId: string | null = null;
    if (data.access_token) {
      const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(
        data.access_token,
      );
      if (authErr || !authData.user) {
        throw new Error("Your session expired. Please sign in again.");
      }
      userId = authData.user.id;
    }

    const { data: event, error: eventErr } = await supabaseAdmin
      .from("events")
      .select(
        "id, title, description, location, date_time, ends_at, status, capacity, updated_at, requires_approval, custom_questions",
      )
      .eq("id", data.event_id)
      .maybeSingle();
    if (eventErr) throw new Error(eventErr.message);
    if (!event) throw new Error("Event not found");
    if (event.status === "cancelled") throw new Error("This event has been cancelled.");
    if (event.status === "completed") throw new Error("This event has ended.");

    const { data: tiers, error: tiersErr } = await supabaseAdmin
      .from("ticket_tiers")
      .select("*")
      .eq("event_id", data.event_id)
      .order("sort_order", { ascending: true });
    if (tiersErr) throw new Error(tiersErr.message);

    // Resolve + validate the tier.
    let tier: TierRow | null = null;
    if (tiers.length > 0) {
      if (!data.tier_id) throw new Error("Please select a ticket tier.");
      tier = tiers.find((t) => t.id === data.tier_id) ?? null;
      if (!tier) throw new Error("Selected ticket tier is not available.");
      if (!tierOnSale(tier, new Date())) {
        throw new Error(`Ticket tier "${tier.name}" is not on sale right now.`);
      }
    } else if (data.tier_id) {
      throw new Error("This event has no ticket tiers.");
    }

    // Validate the promo code when the tier requires one.
    let promoId: string | null = null;
    if (tier?.promo_code_id) {
      const code = (data.promo_code ?? "").trim().toLowerCase();
      if (!code) throw new Error(`Ticket tier "${tier.name}" requires a promo code.`);
      const { data: promo, error: promoErr } = await supabaseAdmin
        .from("promo_codes")
        .select("id, code, max_uses, used_count")
        .eq("id", tier.promo_code_id)
        .maybeSingle();
      if (promoErr) throw new Error(promoErr.message);
      if (!promo || promo.code.toLowerCase() !== code) {
        throw new Error("Invalid promo code for this ticket tier.");
      }
      if (promo.max_uses != null && promo.used_count >= promo.max_uses) {
        throw new Error("This promo code has reached its usage limit.");
      }
      promoId = promo.id;
    }

    // Validate custom-question answers; drop unknown question ids.
    const questions = parseCustomQuestions(event.custom_questions);
    const answers: Record<string, string> = {};
    for (const q of questions) {
      const value = (data.answers[q.id] ?? "").trim();
      if (q.required && !value) throw new Error(`"${q.label}" is required.`);
      if (value && q.type === "select" && q.options && !q.options.includes(value)) {
        throw new Error(`Invalid answer for "${q.label}".`);
      }
      if (value) answers[q.id] = value;
    }

    // Determine status: approval events always start as pending; otherwise a
    // full tier/event lands on the waitlist instead of erroring.
    // NOTE: count-before-insert can overbook under heavy concurrent load.
    // Good enough for free community events.
    let status: RegistrationStatus;
    if (event.requires_approval) {
      status = "pending";
    } else {
      const [tierCount, eventCount] = await Promise.all([
        tier ? nonCancelledCount(event.id, { tierId: tier.id }) : Promise.resolve(0),
        event.capacity != null ? nonCancelledCount(event.id) : Promise.resolve(0),
      ]);
      const tierFull = tier?.quantity != null && tierCount >= tier.quantity;
      const eventFull = event.capacity != null && eventCount >= event.capacity;
      status = tierFull || eventFull ? "waitlisted" : "confirmed";
    }

    // Insert (or revive a cancelled registration), retrying ticket-code collisions.
    let registrationId: string | null = null;
    let registeredAt: string | null = null;
    let ticketCode = generateTicketCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: inserted, error } = await supabaseAdmin
        .from("registrations")
        .insert({
          event_id: data.event_id,
          tier_id: tier?.id ?? null,
          user_id: userId,
          full_name: data.full_name,
          email: data.email,
          phone: data.phone,
          answers,
          status,
          ticket_code: ticketCode,
        })
        .select("id, created_at")
        .single();
      if (!error) {
        registrationId = inserted.id;
        registeredAt = inserted.created_at;
        break;
      }
      if (isUniqueViolation(error)) {
        if (/ticket_code/i.test(error.message)) {
          ticketCode = generateTicketCode();
          continue;
        }
        // Email already registered: revive when the old row was cancelled,
        // otherwise it's a genuine duplicate.
        const { data: existing, error: existingErr } = await supabaseAdmin
          .from("registrations")
          .select("id, status")
          .eq("event_id", data.event_id)
          .eq("email", data.email)
          .maybeSingle();
        if (existingErr) throw new Error(existingErr.message);
        if (existing && existing.status === "cancelled") {
          const { data: revived, error: reviveErr } = await supabaseAdmin
            .from("registrations")
            .update({
              tier_id: tier?.id ?? null,
              ...(userId ? { user_id: userId } : {}),
              full_name: data.full_name,
              phone: data.phone,
              answers,
              status,
              ticket_code: ticketCode,
            })
            .eq("id", existing.id)
            .select("id, created_at")
            .single();
          if (reviveErr) {
            if (isUniqueViolation(reviveErr) && /ticket_code/i.test(reviveErr.message)) {
              ticketCode = generateTicketCode();
              continue;
            }
            throw new Error(reviveErr.message);
          }
          registrationId = revived.id;
          registeredAt = revived.created_at;
          break;
        }
        throw new Error("This email is already registered for this event.");
      }
      throw new Error(error.message);
    }
    if (!registrationId || !registeredAt) {
      throw new Error("Could not generate a ticket. Please try again.");
    }

    if (promoId) {
      // Best-effort usage counting (see overbooking note above).
      const { data: promo } = await supabaseAdmin
        .from("promo_codes")
        .select("used_count")
        .eq("id", promoId)
        .single();
      if (promo) {
        await supabaseAdmin
          .from("promo_codes")
          .update({ used_count: promo.used_count + 1 })
          .eq("id", promoId);
      }
    }

    let waitlistPosition: number | null = null;
    if (status === "waitlisted") {
      const { count } = await supabaseAdmin
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", data.event_id)
        .eq("status", "waitlisted")
        .lte("created_at", registeredAt);
      waitlistPosition = count ?? 1;
    }

    const emailSent = await sendStatusEmail({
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
      ticketCode,
      tierName: tier?.name ?? null,
      status,
      waitlistPosition,
    }).catch((err) => {
      console.error("Registration email failed:", err);
      return false;
    });

    return { ok: true, emailSent, status, ticketCode, waitlistPosition };
  });

export const validatePromoCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => promoValidationSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`promo:ip:${ip}`, 20, 60 * 60);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: codes, error } = await supabaseAdmin
      .from("promo_codes")
      .select("id, code, max_uses, used_count")
      .eq("event_id", data.event_id);
    if (error) throw new Error(error.message);
    const match = codes.find((c) => c.code.toLowerCase() === data.code.toLowerCase());
    if (!match) throw new Error("Invalid promo code.");
    if (match.max_uses != null && match.used_count >= match.max_uses) {
      throw new Error("This promo code has reached its usage limit.");
    }
    const { data: tiers, error: tiersErr } = await supabaseAdmin
      .from("ticket_tiers")
      .select("*")
      .eq("event_id", data.event_id)
      .eq("promo_code_id", match.id)
      .order("sort_order", { ascending: true });
    if (tiersErr) throw new Error(tiersErr.message);
    return { code: match.code, tiers };
  });

async function requireAdmin(accessToken: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user) throw new Error("Not authorized.");
  const { data: role, error: roleErr } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (roleErr) throw new Error(roleErr.message);
  if (role?.role !== "admin") throw new Error("Not authorized.");
  return data.user.id;
}

export const adminSetRegistrationStatus = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => adminStatusSchema.parse(input))
  .handler(async ({ data }) => {
    await requireAdmin(data.access_token);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: reg, error: regErr } = await supabaseAdmin
      .from("registrations")
      .select("id, event_id, tier_id, status, email, full_name, ticket_code")
      .eq("id", data.registration_id)
      .maybeSingle();
    if (regErr) throw new Error(regErr.message);
    if (!reg) throw new Error("Registration not found.");

    const { data: event, error: eventErr } = await supabaseAdmin
      .from("events")
      .select("id, title, description, location, date_time, ends_at, capacity, updated_at")
      .eq("id", reg.event_id)
      .maybeSingle();
    if (eventErr) throw new Error(eventErr.message);
    if (!event) throw new Error("Event not found.");

    // Re-bind after the null checks so closures below see non-null types.
    const registration = reg;
    const targetEvent = event;

    let tier: TierRow | null = null;
    if (registration.tier_id) {
      const { data: tierRow, error: tierErr } = await supabaseAdmin
        .from("ticket_tiers")
        .select("*")
        .eq("id", registration.tier_id)
        .maybeSingle();
      if (tierErr) throw new Error(tierErr.message);
      tier = tierRow;
    }

    async function hasSpace(): Promise<boolean> {
      if (tier?.quantity != null) {
        const count = await nonCancelledCount(registration.event_id, {
          tierId: tier.id,
          excludeRegistrationId: registration.id,
        });
        if (count >= tier.quantity) return false;
      }
      if (targetEvent.capacity != null) {
        const count = await nonCancelledCount(registration.event_id, {
          excludeRegistrationId: registration.id,
        });
        if (count >= targetEvent.capacity) return false;
      }
      return true;
    }

    let next: RegistrationStatus;
    if (data.action === "approve") {
      if (reg.status !== "pending") throw new Error("Only pending requests can be approved.");
      next = (await hasSpace()) ? "confirmed" : "waitlisted";
    } else if (data.action === "promote") {
      if (reg.status !== "waitlisted") {
        throw new Error("Only waitlisted registrations can be promoted.");
      }
      if (!(await hasSpace())) throw new Error("No open spots. The event or tier is still full.");
      next = "confirmed";
    } else {
      if (reg.status === "cancelled") throw new Error("Registration is already cancelled.");
      next = "cancelled";
    }

    const { error: updateErr } = await supabaseAdmin
      .from("registrations")
      .update({ status: next })
      .eq("id", reg.id);
    if (updateErr) throw new Error(updateErr.message);

    const becameConfirmed = next === "confirmed" && reg.status !== "confirmed";
    if (becameConfirmed) {
      await sendStatusEmail({
        to: reg.email,
        name: reg.full_name,
        event: {
          id: event.id,
          title: event.title,
          description: event.description,
          location: event.location,
          date_time: event.date_time,
          ends_at: event.ends_at,
          updated_at: event.updated_at ?? new Date().toISOString(),
        },
        ticketCode: reg.ticket_code,
        tierName: tier?.name ?? null,
        status: "confirmed",
        waitlistPosition: null,
      }).catch((err) => console.error("Approval email failed:", err));
    }
    if (next === "cancelled") {
      await sendCancellationEmail({
        to: reg.email,
        name: reg.full_name,
        event: {
          title: event.title,
          date_time: event.date_time,
          ends_at: event.ends_at,
          location: event.location,
        },
      }).catch((err) => console.error("Cancellation email failed:", err));
    }

    return { ok: true, status: next };
  });

// --- Attendee accounts ------------------------------------------------------------

async function getUserFromToken(accessToken: string): Promise<{ id: string; email: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user?.email) throw new Error("Not authorized.");
  return { id: data.user.id, email: data.user.email.toLowerCase() };
}

/** Link past guest registrations with a matching email to the signed-in user. */
export const claimMyRegistrations = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => claimSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`claim:ip:${ip}`, 10, 60 * 60);
    const user = await getUserFromToken(data.access_token);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: claimed, error } = await supabaseAdmin
      .from("registrations")
      .update({ user_id: user.id })
      .is("user_id", null)
      .eq("email", user.email)
      .select("id");
    if (error) throw new Error(error.message);
    return { ok: true, claimed: claimed.length };
  });

export const cancelMyRegistration = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => cancelMineSchema.parse(input))
  .handler(async ({ data }) => {
    const ip = clientIp();
    await enforceLimit(`cancel:ip:${ip}`, 10, 60 * 60);
    const user = await getUserFromToken(data.access_token);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: reg, error: regErr } = await supabaseAdmin
      .from("registrations")
      .select("id, user_id, email, status, full_name")
      .eq("id", data.registration_id)
      .maybeSingle();
    if (regErr) throw new Error(regErr.message);
    if (!reg) throw new Error("Registration not found.");
    const owns =
      reg.user_id === user.id || (reg.user_id === null && reg.email.toLowerCase() === user.email);
    if (!owns) throw new Error("Not authorized.");
    if (reg.status === "cancelled") throw new Error("This registration is already cancelled.");

    const { data: event, error: eventErr } = await supabaseAdmin
      .from("registrations")
      .select("events(title, date_time, ends_at, location)")
      .eq("id", reg.id)
      .single();
    if (eventErr) throw new Error(eventErr.message);

    const { error: updateErr } = await supabaseAdmin
      .from("registrations")
      .update({
        status: "cancelled",
        ...(reg.user_id ? {} : { user_id: user.id }),
      })
      .eq("id", reg.id);
    if (updateErr) throw new Error(updateErr.message);

    const joined = event.events as unknown as {
      title: string;
      date_time: string;
      ends_at: string | null;
      location: string | null;
    } | null;
    if (joined) {
      await sendCancellationEmail({
        to: reg.email,
        name: reg.full_name,
        event: joined,
      }).catch((err) => console.error("Self-cancel email failed:", err));
    }

    return { ok: true };
  });

// --- Door check-in (admin) ------------------------------------------------------

export const checkInRegistration = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => checkInSchema.parse(input))
  .handler(async ({ data }) => {
    await requireAdmin(data.access_token);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: reg, error } = await supabaseAdmin
      .from("registrations")
      .select(
        "id, full_name, email, status, ticket_code, checked_in_at, events(title, date_time), ticket_tiers(name)",
      )
      .eq("ticket_code", data.ticket_code.trim().toUpperCase())
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!reg) throw new Error("No registration found for this ticket code.");

    const info = {
      id: reg.id,
      full_name: reg.full_name,
      email: reg.email,
      status: reg.status,
      ticket_code: reg.ticket_code,
      event_title: reg.events?.title ?? "Unknown event",
      event_date_time: reg.events?.date_time ?? null,
      tier_name: reg.ticket_tiers?.name ?? null,
    };

    if (data.action === "undo") {
      const { error: undoErr } = await supabaseAdmin
        .from("registrations")
        .update({ checked_in_at: null })
        .eq("id", reg.id);
      if (undoErr) throw new Error(undoErr.message);
      return { ...info, checked_in_at: null, already: false };
    }

    if (reg.status === "cancelled") {
      throw new Error(`${reg.full_name}'s registration was cancelled.`);
    }
    if (reg.checked_in_at) {
      return { ...info, checked_in_at: reg.checked_in_at, already: true };
    }
    const checkedInAt = new Date().toISOString();
    const { error: updateErr } = await supabaseAdmin
      .from("registrations")
      .update({ checked_in_at: checkedInAt })
      .eq("id", reg.id);
    if (updateErr) throw new Error(updateErr.message);
    return { ...info, checked_in_at: checkedInAt, already: false };
  });

// --- Emails (Resend) ------------------------------------------------------------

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

async function sendEmail({
  to,
  subject,
  html,
  ics,
}: {
  to: string;
  subject: string;
  html: string;
  ics?: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return false;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject,
      html,
      ...(ics
        ? {
            attachments: [
              { filename: "event.ics", content: toBase64(ics), content_type: "text/calendar" },
            ],
          }
        : {}),
    }),
  });

  if (!res.ok) {
    console.error("Resend error:", res.status, await res.text().catch(() => ""));
    return false;
  }
  return true;
}

/**
 * Status-aware registration email. The calendar invite is attached only for
 * confirmed registrations — pending/waitlisted attendees get one when admitted.
 */
async function sendStatusEmail({
  to,
  name,
  event,
  ticketCode,
  tierName,
  status,
  waitlistPosition,
}: {
  to: string;
  name: string;
  event: EmailEvent;
  ticketCode: string;
  tierName: string | null;
  status: ConfirmationStatus;
  waitlistPosition: number | null;
}): Promise<boolean> {
  const baseUrl = siteBaseUrl();
  const eventUrl = baseUrl ? `${baseUrl}/events/${event.id}` : null;
  const mailStatus: ConfirmationStatus =
    status === "confirmed" || status === "pending" || status === "waitlisted"
      ? status
      : "confirmed";
  return sendEmail({
    to,
    subject: confirmationSubject(event, mailStatus),
    html: confirmationHtml({
      name,
      event,
      when: formatEventDateTime(event.date_time),
      eventUrl,
      ticketCode,
      tierName,
      status: mailStatus,
      waitlistPosition,
    }),
    ics:
      mailStatus === "confirmed" ? buildIcs(event, eventUrl ? { eventUrl } : undefined) : undefined,
  });
}

async function sendCancellationEmail({
  to,
  name,
  event,
}: {
  to: string;
  name: string;
  event: { title: string; date_time: string; ends_at: string | null; location: string | null };
}): Promise<boolean> {
  return sendEmail({
    to,
    subject: `Registration cancelled: ${event.title}`,
    html: cancellationHtml({ name, event, when: formatEventDateTime(event.date_time) }),
  });
}
