-- Phase 1 (Luma-like enrichment): richer event pages + public registration counts.
--
-- New columns on events:
--   capacity  — max registrations (NULL = unlimited)
--   map_url   — link to the venue on Google/Apple Maps
--   agenda    — JSONB array of { time, title, description? }
--   speakers  — JSONB array of { name, role?, avatar_url? }
--
-- registrations rows stay admin-only; the two RPCs below expose only
-- aggregate counts so the public site can show "X going / Y spots left".

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS capacity integer
    CHECK (capacity IS NULL OR capacity >= 0),
  ADD COLUMN IF NOT EXISTS map_url text,
  ADD COLUMN IF NOT EXISTS agenda jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS speakers jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Single-event count (used by the event detail page).
CREATE OR REPLACE FUNCTION public.event_registration_count(_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::int
  FROM public.registrations
  WHERE event_id = _event_id
$$;

REVOKE ALL ON FUNCTION public.event_registration_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_registration_count(uuid)
  TO anon, authenticated, service_role;

-- All-events counts in one round trip (used by event cards / discovery).
CREATE OR REPLACE FUNCTION public.event_registration_counts()
RETURNS TABLE (event_id uuid, registered_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.event_id, COUNT(*)::bigint
  FROM public.registrations AS r
  GROUP BY r.event_id
$$;

REVOKE ALL ON FUNCTION public.event_registration_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_registration_counts()
  TO anon, authenticated, service_role;
