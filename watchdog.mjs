// services.json 의 서비스를 확인해서 응답이 없으면 클라우드타입에서 다시 배포(= 다시 켜기)한다.
// 클라우드타입 API 키는 "서비스 목록 조회와 배포"만 허용되므로, 목록에서 현재 배포 설정(request)을 읽어 그대로 다시 배포한다.
// (설정의 환경변수 값은 서버가 '****'로 가려서 주고, 다시 배포해도 기존 값이 유지된다)
// 토큰은 환경변수 CLOUDTYPE_TOKEN(GitHub Actions 시크릿)으로만 받고, 출력하지 않는다.
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync(new URL('./services.json', import.meta.url), 'utf8'));
const API = 'https://api.cloudtype.io/api';
const TOKEN = process.env.CLOUDTYPE_TOKEN;
const mode = process.env.MODE || 'check';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!TOKEN) { console.log('CLOUDTYPE_TOKEN 이 없습니다'); process.exit(1); }

async function api(method, path, body) {
  const r = await fetch(API + path, {
    method, signal: AbortSignal.timeout(60000),
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
}

async function alive(s) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(s.url + s.path, { signal: AbortSignal.timeout(15000) });
      // 중지된 서비스는 게이트웨이가 200 과 빈 본문을 돌려준다. 본문이 있어야 살아 있는 것으로 본다(expect 가 있으면 그 글자도 포함해야 함)
      const body = (await r.text()).trim();
      // anyStatus: 점검용 주소가 없는 서비스는 앱이 응답한 것(5xx 아님, 본문 있음)만으로 살아 있다고 본다
      if ((s.anyStatus ? r.status < 500 : r.status === 200) && body && (!s.expect || body.includes(s.expect))) return true;
    } catch { /* 다시 시도 */ }
    await sleep(5000);
  }
  return false;
}

const base = `/project/${cfg.scope}/${cfg.project}/stage/${cfg.stage}`;

// 같은 프로젝트·배포환경의 배포 목록에서 서비스의 현재 설정을 찾아 다시 배포한다
async function redeploy(s) {
  const list = await api('GET', `${base}/deployment`);
  if (list.status !== 200 || !Array.isArray(list.json)) throw new Error(`목록 조회 실패 (${list.status})`);
  const dep = list.json.find((d) => d.name === s.name);
  if (!dep) throw new Error('목록에 서비스가 없습니다');
  const put = await api('PUT', `${base}/deployment/${s.name}`, { request: dep.request });
  if (put.status >= 300) throw new Error(`재배포 실패 (${put.status}) ${typeof put.json === 'string' ? '' : String(put.json.message || '').slice(0, 200)}`);
}

if (mode === 'diag') { // 재시작은 하지 않고 조회만
  const list = await api('GET', `${base}/deployment`);
  for (const s of cfg.services) {
    const dep = Array.isArray(list.json) && list.json.find((d) => d.name === s.name);
    console.log(`${s.name}: 목록 ${list.status}, 설정 ${dep ? '있음(' + (dep.request && dep.request.app) + ')' : '없음'}, 응답 ${(await alive(s)) ? '정상' : '없음'}`);
  }
  process.exit(0);
}

let bad = 0;
for (const s of cfg.services) {
  if (await alive(s)) { console.log(`${s.name}: 정상`); continue; }
  console.log(`${s.name}: 응답 없음 → 다시 배포(켜기) 요청`);
  try { await redeploy(s); } catch (e) { console.log(`${s.name}: ${e.message}`); bad++; continue; }
  for (let i = 0; i < 12; i++) { // 최대 6분 기다린다
    await sleep(30000);
    if (await alive(s)) { console.log(`${s.name}: 다시 켜졌습니다`); break; }
    if (i === 11) { console.log(`${s.name}: 아직 응답이 없습니다`); bad++; }
  }
}
process.exit(bad ? 1 : 0);
