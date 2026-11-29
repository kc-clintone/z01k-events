-- Phase 2 (ticketing): ticket tiers, promo codes, waitlist/approval statuses,
-- per-event custom questions, and ticket codes.
--
-- Design notes:
--   * Events WITHOUT tiers keep the legacy behavior (event.capacity governs).
--   * Events WITH tiers are governed by tier quantities (+ event.capacity if set).
--   * price_cents/currency/discount_percent are schema-ready for paid tickets
--     (Phase 3); all tiers are free until payments land.
--   * Promo codes are never publicly readable; validation happens server-side.
--   * Tiers linked to a promo code are hidden from public reads until unlocked.

-- 1. Registration status -------------------------------------------------------

CREATE TYPE public.registration_status AS ENUM ('pending', 'confirmed', 'waitlisted', 'cancelled');

-- 2. Promo codes ----------------------------------------------------------------

CREATE TABLE public.promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  discount_percent INTEGER CHECK (discount_percent IS NULL OR (discount_percent >= 0 AND discount_percent <= 100)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS promo_codes_event_code_unique
  ON public.promo_codes (event_id, lower(code));
CREATE INDEX IF NOT EXISTS promo_codes_event_id_idx
  ON public.promo_codes (event_id);

GRANT ALL ON public.promo_codes TO authenticated;
GRANT ALL ON public.promo_codes TO service_role;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage promo codes" ON public.promo_codes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'admin'::public.app_role
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'admin'::public.app_role
    )
  );

-- 3. Ticket tiers ---------------------------------------------------------------

CREATE TABLE public.ticket_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  quantity INTEGER CHECK (quantity IS NULL OR quantity >= 0),
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  sale_start TIMESTAMPTZ,
  sale_end TIMESTAMPTZ,
  promo_code_id UUID REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ticket_tiers_event_id_idx
  ON public.ticket_tiers (event_id);

GRANT SELECT ON public.ticket_tiers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ticket_tiers TO authenticated;
GRANT ALL ON public.ticket_tiers TO service_role;
ALTER TABLE public.ticket_tiers ENABLE ROW LEVEL SECURITY;

-- Public sees only tiers that don't require a promo code. Code-locked tiers
-- are revealed through the server-side validate-promo-code call.
CREATE POLICY "Anyone can view public tiers" ON public.ticket_tiers
  FOR SELECT TO anon, authenticated
  USING (promo_code_id IS NULL);

CREATE POLICY "Admins can manage tiers" ON public.ticket_tiers
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'admin'::public.app_role
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'admin'::public.app_role
    )
  );

-- 4. Registrations: status, tier, answers, ticket code ---------------------------

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS status public.registration_status NOT NULL DEFAULT 'confirmed',
  ADD COLUMN IF NOT EXISTS tier_id UUID REFERENCES public.ticket_tiers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ticket_code TEXT;

ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_ticket_code_unique UNIQUE (ticket_code);

-- Backfill ticket codes for pre-existing rows.
DO $$
DECLARE
  r RECORD;
  new_code TEXT;
BEGIN
  FOR r IN SELECT id FROM public.registrations WHERE ticket_code IS NULL LOOP
    LOOP
      new_code := 'Z01K-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
      BEGIN
        UPDATE public.registrations SET ticket_code = new_code WHERE id = r.id;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        -- Collision: regenerate.
      END;
    END LOOP;
  END LOOP;
END $$;

ALTER TABLE public.registrations
  ALTER COLUMN ticket_code SET NOT NULL;

CREATE INDEX IF NOT EXISTS registrations_tier_id_idx
  ON public.registrations (tier_id);
CREATE INDEX IF NOT EXISTS registrations_status_idx
  ON public.registrations (event_id, status);

-- 5. Events: approval flow + custom questions ------------------------------------

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_questions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 6. Counts: exclude cancelled registrations --------------------------------------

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
    AND status <> 'cancelled'
$$;

CREATE OR REPLACE FUNCTION public.event_registration_counts()
RETURNS TABLE (event_id uuid, registered_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.event_id, COUNT(*)::bigint
  FROM public.registrations AS r
  WHERE r.status <> 'cancelled'
  GROUP BY r.event_id
$$;

-- Per-tier availability for the ticket selector.
CREATE OR REPLACE FUNCTION public.tier_registration_counts(_event_id uuid)
RETURNS TABLE (tier_id uuid, registered_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.tier_id, COUNT(*)::bigint
  FROM public.registrations AS r
  WHERE r.event_id = _event_id
    AND r.status <> 'cancelled'
    AND r.tier_id IS NOT NULL
  GROUP BY r.tier_id
$$;

REVOKE ALL ON FUNCTION public.tier_registration_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tier_registration_counts(uuid)
  TO anon, authenticated, service_role;
