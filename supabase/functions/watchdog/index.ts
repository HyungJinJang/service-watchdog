// Supabase Edge Function: 서비스 응답을 확인하고, 없으면 클라우드타입에서 다시 배포(켜기)한다.
// pg_cron 이 10분마다 pg_net 으로 호출한다(supabase/setup.sql). 점검 규칙은 watchdog.mjs 와 같다.
// 비밀값은 Supabase secret 에만 둔다: CLOUDTYPE_TOKEN(목록 조회·배포만 되는 API 키), WATCHDOG_KEY(호출 확인용 값).
// 서비스 목록은 services.json 과 같게 유지한다.
const CFG = { scope: 'dgtk0000', project: 'football', stage: 'main' };
const SERVICES = [
  { name: 'brand-commerce-api', url: 'https://port-0-brand-commerce-api-muukgog91846b6ec.sel3.cloudtype.app', path: '/healthz', expect: 'ok' },
  { name: 'football-api-production', url: 'https://port-0-football-api-production-muukgog91846b6ec.sel3.cloudtype.app', path: '/healthz', anyStatus: true },
];
const API = 'https://api.cloudtype.io/api';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Svc = { name: string; url: string; path: string; expect?: string; anyStatus?: boolean };

// 중지된 서비스는 게이트웨이가 빈 본문(또는 오류 페이지)을 돌려준다. 본문이 있어야 살아 있는 것으로 본다
async function alive(s: Svc): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(s.url + s.path, { signal: AbortSignal.timeout(12000) });
      const body = (await r.text()).trim();
      const statusOk = s.anyStatus ? r.status < 500 : r.status === 200;
      if (statusOk && body && !body.startsWith('<!DOCTYPE html>') && (!s.expect || body.includes(s.expect))) return true;
    } catch { /* 다시 시도 */ }
    await sleep(4000);
  }
  return false;
}

async function cloudtype(token: string, method: string, path: string, body?: unknown) {
  const r = await fetch(API + path, {
    method, signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json: unknown = text; try { json = JSON.parse(text); } catch { /* 문자열 그대로 */ }
  return { status: r.status, json };
}

async function redeploy(token: string, s: Svc): Promise<string> {
  const base = `/project/${CFG.scope}/${CFG.project}/stage/${CFG.stage}`;
  const list = await cloudtype(token, 'GET', `${base}/deployment`);
  if (list.status !== 200 || !Array.isArray(list.json)) return `목록 조회 실패(${list.status})`;
  const dep = (list.json as { name: string; request: unknown }[]).find((d) => d.name === s.name);
  if (!dep) return '목록에 서비스가 없음';
  const put = await cloudtype(token, 'PUT', `${base}/deployment/${s.name}`, { request: dep.request });
  return put.status < 300 ? '재배포 요청함' : `재배포 실패(${put.status})`;
}

Deno.serve(async (req) => {
  const key = Deno.env.get('WATCHDOG_KEY'), token = Deno.env.get('CLOUDTYPE_TOKEN');
  if (!key || !token || req.headers.get('x-cron-key') !== key) return new Response('unauthorized', { status: 401 });
  // 서비스마다 동시에 점검한다. 켜지는 데 몇 분 걸리므로 기다리지 않고, 다음 실행(10분 뒤)이 다시 확인한다
  const results = await Promise.all(SERVICES.map(async (s) => {
    if (await alive(s)) return { name: s.name, state: '정상' };
    try { return { name: s.name, state: '응답 없음', action: await redeploy(token, s) }; }
    catch (e) { return { name: s.name, state: '응답 없음', action: `오류: ${(e as Error).name}` }; }
  }));
  console.log(JSON.stringify(results));
  return Response.json({ at: new Date().toISOString(), results });
});
