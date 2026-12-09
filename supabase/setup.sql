-- Supabase SQL Editor 에서 실행한다. <WATCHDOG_KEY>·<프로젝트ref> 는 실제 값으로 바꾼다(값은 저장소에 쓰지 않는다).
-- 1) 확장 켜기
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- 2) 10분마다 Edge Function(watchdog) 호출
select cron.schedule(
  'watchdog-10min', '*/10 * * * *',
  $$select net.http_post(
      url := 'https://<프로젝트ref>.supabase.co/functions/v1/watchdog',
      headers := jsonb_build_object('x-cron-key', '<WATCHDOG_KEY>'),
      body := '{}'::jsonb,
      timeout_milliseconds := 100000)$$);

-- 확인: 실행 기록과 응답
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--   select status_code, left(content, 200), created from net._http_response order by created desc limit 5;
-- 끄기: select cron.unschedule('watchdog-10min');
