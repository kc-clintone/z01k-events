# send-reminders

Hourly worker that emails confirmed attendees of events starting in about 24 hours.
Runs as a Supabase Edge Function, triggered by `pg_cron`.

## How it works

1. Finds events with `date_time` between +23h and +25h from now (`upcoming`/`live`).
2. For each, finds `confirmed` registrations with `reminder_sent_at IS NULL`.
3. Sends a reminder via Resend and stamps `reminder_sent_at` so nobody is emailed twice.

Only confirmed attendees are emailed — pending and waitlisted registrations are skipped.

## One-time setup

```bash
# 1. Deploy the function
supabase functions deploy send-reminders

# 2. Set secrets (SUPABASE_URL / SERVICE_ROLE_KEY are provided automatically)
supabase secrets set RESEND_API_KEY=re_your-key
supabase secrets set EMAIL_FROM="Zone01 Events <events@yourdomain.com>"
supabase secrets set SITE_URL=https://yourdomain.com
```

3. In the dashboard, open **Database → Extensions** and enable `pg_cron` and `pg_net`.

4. In the **SQL editor**, schedule the hourly run. Get the service-role key from
   **Project Settings → API** (it stays server-side inside Postgres):

```sql
select cron.schedule(
  'send-reminders-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://fjxhoshbnyxbdmmbgxgr.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer PASTE_SERVICE_ROLE_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);
```

To pause it later: `select cron.unschedule('send-reminders-hourly');`

## Testing

Trigger a manual run without waiting for the cron slot:

```bash
curl -i -X POST https://fjxhoshbnyxbdmmbgxgr.supabase.co/functions/v1/send-reminders \
  -H "Authorization: Bearer PASTE_ANON_KEY_HERE" \
  -H "Content-Type: application/json" \
  -d '{}'
```

Expect `{"ok":true,"sent":N,"failed":0,...}`. To see a real send, temporarily create
a test event starting ~24h out with a confirmed registration to your own email,
run the curl above, then delete the test event.

Logs live under **Edge Functions → send-reminders → Logs** in the dashboard, and
cron history in `select * from cron.job_run_details order by start_time desc limit 10;`.
