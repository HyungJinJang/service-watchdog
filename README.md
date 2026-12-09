# service-watchdog
클라우드타입 서비스가 죽어 있으면 10분마다 확인해 다시 켜는 점검 스크립트

## 점검 방식 (두 가지)
- GitHub Actions: `.github/workflows/watchdog.yml` (예약 실행이 드물게 돌 수 있어 보조로 둔다)
- Supabase: `pg_cron`이 10분마다 Edge Function `watchdog`(`supabase/functions/watchdog/index.ts`)을 호출한다. 설정 SQL은 `supabase/setup.sql`. 비밀값(`CLOUDTYPE_TOKEN`, `WATCHDOG_KEY`)은 Supabase Secrets에만 둔다.
