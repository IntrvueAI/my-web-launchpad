-- pg_cron was enabled by 20261129000001_uptime_check_cron.sql, so the manual-dashboard step
-- described in 20260906000002_app_logs_cleanup_fn.sql is no longer necessary: schedule it here,
-- keeping technical logs within the Privacy Policy's "no more than 90 days" promise.
select
  cron.schedule(
    'cleanup-app-logs',
    '0 3 * * *',
    $$select public.cleanup_old_app_logs(60);$$
  );
