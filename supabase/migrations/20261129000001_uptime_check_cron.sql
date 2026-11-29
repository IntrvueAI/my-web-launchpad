-- Daily uptime check: calls the uptime-check edge function at midnight UTC, which
-- pings intrvue.ai and mmipractice.co.uk and emails founders@intrvue.ai if either is down.
-- The shared secret it sends is stored in Vault as 'uptime_cron_secret' (set via
-- `supabase db query --remote` when this was set up), never committed here.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select
  cron.schedule(
    'daily-uptime-check',
    '0 0 * * *',
    $$
    select
      net.http_post(
        url := 'https://taomiruvnsmfbncxpodd.supabase.co/functions/v1/uptime-check',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'uptime_cron_secret'
          )
        ),
        body := '{}'::jsonb
      );
    $$
  );
