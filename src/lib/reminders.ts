// Reminder scheduling helpers. Pure (no I/O) so the edge function and
// local probes can share them.

/** Events starting between +23h and +25h are due for their 24h reminder. */
export const REMINDER_LEAD_MIN_HOURS = 23;
export const REMINDER_LEAD_MAX_HOURS = 25;

export function reminderWindow(now: Date = new Date()): { fromISO: string; toISO: string } {
  const from = new Date(now.getTime() + REMINDER_LEAD_MIN_HOURS * 3_600_000).toISOString();
  const to = new Date(now.getTime() + REMINDER_LEAD_MAX_HOURS * 3_600_000).toISOString();
  return { fromISO: from, toISO: to };
}

export function isReminderDue(eventStartISO: string, now: Date = new Date()): boolean {
  // Numeric comparison: ISO strings with and without millis don't order
  // correctly as strings ("…00Z" sorts after "…00.000Z").
  const start = new Date(eventStartISO).getTime();
  const from = now.getTime() + REMINDER_LEAD_MIN_HOURS * 3_600_000;
  const to = now.getTime() + REMINDER_LEAD_MAX_HOURS * 3_600_000;
  return start > from && start <= to;
}
