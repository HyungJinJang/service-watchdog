// services.json 의 서비스를 확인해서 응답이 없으면 클라우드타입 CLI 로 다시 켠다.
// 토큰은 환경변수 CLOUDTYPE_TOKEN(GitHub Actions 시크릿)으로만 받고, 출력하지 않는다.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const services = JSON.parse(fs.readFileSync(new URL('./services.json', import.meta.url), 'utf8'));
const mode = process.env.MODE || 'check';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mask = (s) => String(s).split(process.env.CLOUDTYPE_TOKEN || '\u0000').join('***');

async function alive(s) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(s.url + s.path, { signal: AbortSignal.timeout(15000) });
      if (r.status === 200) return true;
    } catch { /* 다시 시도 */ }
    await sleep(5000);
  }
  return false;
}

function ctype(args) {
  const r = spawnSync('ctype', args, { encoding: 'utf8', timeout: 120000 });
  const out = mask((r.stdout || '') + (r.stderr || '')).trim();
  console.log(`$ ctype ${args[0] === 'login' ? 'login -t ***' : args.join(' ')}\n${out.slice(0, 1500)}`);
  return r.status === 0;
}

if (!process.env.CLOUDTYPE_TOKEN) { console.log('CLOUDTYPE_TOKEN 이 없습니다'); process.exit(1); }
ctype(['login', '-t', process.env.CLOUDTYPE_TOKEN]);

if (mode === 'diag') {
  ctype(['whoami']);
  ctype(['ls']);
  ctype(['stage', 'ls']);
  ctype(['update', '--help']);
  process.exit(0);
}

let bad = 0;
for (const s of services) {
  if (await alive(s)) { console.log(`${s.name}: 정상`); continue; }
  console.log(`${s.name}: 응답 없음 → 다시 켜는 중`);
  if (!ctype(['update', s.name])) ctype(['update', s.name, '-t', 'main']);
  await sleep(120000); // 시작될 시간을 준다
  if (await alive(s)) console.log(`${s.name}: 다시 켜졌습니다`);
  else { console.log(`${s.name}: 아직 응답이 없습니다`); bad++; }
}
process.exit(bad ? 1 : 0);
