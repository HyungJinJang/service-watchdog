# service-watchdog
클라우드타입 서비스가 죽어 있으면 10분마다 확인해 다시 켜는 점검 스크립트

## 점검 방식
Supabase `pg_cron`이 10분마다 Edge Function `watchdog`(`supabase/functions/watchdog/index.ts`)을 호출한다. 설정 SQL은 `supabase/setup.sql`. 비밀값(`CLOUDTYPE_TOKEN`, `WATCHDOG_KEY`)은 Supabase Secrets에만 둔다.

GitHub Actions 워크플로(`.github/workflows/watchdog.yml`)는 예약 실행이 10분 주기로 돌지 않아 꺼 둔 상태다(수동 실행용으로만 남김). 서비스를 추가하면 `services.json`과 함수 안의 `SERVICES`를 함께 고친다.
