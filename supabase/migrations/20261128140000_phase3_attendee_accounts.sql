-- Phase 3 (attendee accounts): link registrations to auth users, track
-- check-ins and reminder sends, and let users read their own rows.
--
-- Writes still go through server functions (service role). The SELECT policy
-- below exposes only rows linked to the signed-in user.

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS registrations_user_id_idx
  ON public.registrations (user_id);
CREATE INDEX IF NOT EXISTS registrations_ticket_code_idx
  ON public.registrations (ticket_code);

-- One-time backfill: link past registrations to accounts with the same email.
-- (Ongoing linking happens at registration time + via the claim call.)
UPDATE public.registrations AS r
SET user_id = u.id
FROM auth.users AS u
WHERE r.user_id IS NULL
  AND u.email IS NOT NULL
  AND lower(u.email) = lower(r.email);

-- Authenticated users can read their own registrations (others stay hidden).
DROP POLICY IF EXISTS "Users can view own registrations" ON public.registrations;
CREATE POLICY "Users can view own registrations" ON public.registrations
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Attendees can also read the (possibly code-locked) tiers they hold tickets for.
DROP POLICY IF EXISTS "Attendees can view their tiers" ON public.ticket_tiers;
CREATE POLICY "Attendees can view their tiers" ON public.ticket_tiers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.registrations AS r
      WHERE r.tier_id = ticket_tiers.id
        AND r.user_id = auth.uid()
    )
  );
