import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

export type Event = Tables<"events">;
export type EventInsert = TablesInsert<"events">;
export type EventUpdate = TablesUpdate<"events">;
export type GalleryImage = Tables<"gallery_images">;

export const categoryLabel: Record<Event["category"], string> = {
  workshop: "Workshop",
  mini_conference: "Mini Conference",
  meetup: "Meetup",
};

// --- Structured JSONB columns ------------------------------------------------

export const agendaItemSchema = z.object({
  time: z.string(),
  title: z.string(),
  description: z.string().optional(),
});
export type AgendaItem = z.infer<typeof agendaItemSchema>;

export const speakerSchema = z.object({
  name: z.string(),
  role: z.string().optional(),
  avatar_url: z.string().optional(),
});
export type Speaker = z.infer<typeof speakerSchema>;

/** Parse JSONB defensively — unknown shapes become an empty list. */
export function parseAgenda(value: unknown): AgendaItem[] {
  const parsed = z.array(agendaItemSchema).safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.filter((item) => item.time.trim() || item.title.trim());
}

export function parseSpeakers(value: unknown): Speaker[] {
  const parsed = z.array(speakerSchema).safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.filter((speaker) => speaker.name.trim());
}

// --- Queries -----------------------------------------------------------------

export async function fetchEvents(): Promise<Event[]> {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .order("date_time", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function fetchGallery(): Promise<GalleryImage[]> {
  const { data, error } = await supabase
    .from("gallery_images")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Privacy-safe registration counts via SECURITY DEFINER RPCs.
 * Registration rows themselves stay admin-only; only aggregates are public.
 */
export async function fetchRegistrationCount(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc("event_registration_count", {
    _event_id: eventId,
  });
  if (error) throw error;
  return data ?? 0;
}

export async function fetchRegistrationCounts(): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("event_registration_counts");
  if (error) throw error;
  const map = new Map<string, number>();
  for (const row of data ?? []) {
    map.set(row.event_id, Number(row.registered_count));
  }
  return map;
}

export function spotsLeft(event: Event, registered: number): number | null {
  if (event.capacity == null) return null;
  return Math.max(0, event.capacity - registered);
}
