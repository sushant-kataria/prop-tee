-- Run ONCE in the Supabase SQL editor, only after the setup in WHATSAPP_REMINDERS.md is done.
-- Calls the rent-reminders function every day at 9:30 AM India time (04:00 UTC).
-- Replace <CRON_SECRET> with the same value as the REMINDERS_CRON_SECRET function secret.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'rent_reminders_cron_secret');

select cron.schedule(
  'rent-reminders-daily',
  '0 4 * * *',
  $$
  select net.http_post(
    url := 'https://wlqvbkkokxwthbvwhkcu.supabase.co/functions/v1/rent-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rent_reminders_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To stop it: select cron.unschedule('rent-reminders-daily');
