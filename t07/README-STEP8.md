# The Morgan Times — T07 STEP 8 (방안 A)

## 범위
- 이전 STEP 7 로그인/방문 애니메이션, 다이어리 UI 및 D1 소유권 정책 유지. 과제 7 검증용 안내 문구만 변경.
- 기존 과제 6 Worker(the-morgan-times-api), GitHub Pages, D1 및 STEP 7 로컬 기록은 변경하지 않음. 신규 Worker `the-morgan-times-t07`, 신규 DB `the-morgan-times-t07-db` 사용.
- 운영 주소는 `https://the-morgan-times-t07.<workers-subdomain>.workers.dev`만 허용. HTTPS Secure/HttpOnly/SameSite=Lax 쿠키, 24시간 세션, 고정 Origin, no-store, HSTS, 프레임 차단, 요청 제한(Cloudflare 위치별 IP당 15회/60초; 정확한 전역 제한은 아님), 미인증/타 계정의 접근 차단. preview URL 비활성화.
- 이메일 소유 확인 및 비밀번호 재설정은 포함되지 않음. 공개 회원가입 검증용이며 실제 개인 정보 또는 평소 사용하는 비밀번호를 입력하지 말 것. 무료 Worker CPU 제한에서 비밀번호 해싱이 성공하는지는 운영 테스트 필요. 과금되는 플랜으로 자동 변경하지 않음.
- STEP 7과 달리 운영 DB는 클라우드에 생성됩니다. 로컬 테스트 기록과 회원 데이터는 자동 이전되지 않습니다.

## 8-1. 준비 및 로컬 확인 (PowerShell)
1. 기존 STEP 7의 `npm run dev` 창에서 Ctrl+C. ZIP을 새 폴더에 풀고 `package.json` 위치에서 실행. 경로에 `&` 사용 금지.
2. `npm ci`
3. `npm run test:security` → `STEP 8 production-mode local checks: PASS` (실제 HTTPS 전송이 아니라 Node Request/Response + SQLite + 모의 rate limiter로 운영 코드 검사)
4. 필요하면 `npm run test`, `npm run test:ownership`, `npm run test:diary`도 실행 가능.
5. `npx wrangler whoami`로 로그인/계정 확인. 로그인 안 되어 있으면 `npx wrangler login`.

## 8-2. 신규 원격 DB 만들기
먼저 Cloudflare Dashboard > Workers & Pages에서 `the-morgan-times-t07`라는 Worker가 없는지 확인하고, D1에서 `the-morgan-times-t07-db`라는 DB가 없는지 확인합니다. 이미 있으면 덮어쓰거나 새로 만들지 말고 중단하십시오.

```powershell
npx wrangler d1 create the-morgan-times-t07-db --location apac --update-config=false --config wrangler.step8.local.jsonc
```

출력의 새 database_id를 확인합니다. Cloudflare Workers & Pages 화면의 workers.dev subdomain(예: 계정 도메인이 `example.workers.dev`이면 `example`)도 확인합니다. ID/주소는 비밀번호가 아니지만, 토큰·시크릿은 절대 공유하지 않습니다.

## 8-3. 운영 설정 생성 및 마이그레이션
아래 두 값을 직접 바꿉니다. `YOUR_SUBDOMAIN`에 `.workers.dev`까지 넣지 않습니다.

```powershell
npm run prepare:production -- YOUR_SUBDOMAIN NEW_DATABASE_UUID
```

생성된 `wrangler.step8.production.jsonc`의 `name`, `database_name`, `database_id`, `AUTH_BASE_URL`이 신규 자원과 일치하는지 반드시 확인합니다. 생성기는 이미 존재하는 설정을 덮어쓰지 않습니다. 기존 과제 6 DB UUID를 절대 사용하지 마십시오.

```powershell
npx wrangler d1 migrations list DB --remote --config wrangler.step8.production.jsonc
npx wrangler d1 migrations apply DB --remote --config wrangler.step8.production.jsonc
```

0001~0004 모두 성공해야 합니다. 기존 원격 DB에 적용되는 내용이 아닌지 확인한 후 yes를 입력합니다.

## 8-4. 신규 Worker 최초 배포
시크릿은 임시 JSON 파일을 통해 업로드하며 출력하지 않습니다. 이 블록은 신규 Worker를 최초 배포할 때 한 번만 실행합니다. 이후에는 기존 시크릿을 유지하고 배포합니다. 임시 파일 삭제는 이 블록이 생성한 파일만 대상으로 합니다.

```powershell
$secretFile = Join-Path ([System.IO.Path]::GetTempPath()) ('morgan-step8-' + [guid]::NewGuid().ToString() + '.json')
try {
    $secret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
    if ($LASTEXITCODE -ne 0 -or $secret -notmatch '^[0-9a-f]{64}$') { throw 'Secret generation failed' }
    @{ BETTER_AUTH_SECRET = $secret } | ConvertTo-Json -Compress | Set-Content -LiteralPath $secretFile -Encoding ascii
    npx wrangler deploy --config wrangler.step8.production.jsonc --secrets-file $secretFile
    if ($LASTEXITCODE -ne 0) { throw 'Deployment failed' }
} finally {
    Remove-Variable secret -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $secretFile) { Remove-Item -LiteralPath $secretFile }
}
```

출력된 URL이 `AUTH_BASE_URL`과 정확히 일치해야 합니다. 배포 성공 후 health 확인:

```powershell
$base = 'https://the-morgan-times-t07.YOUR_SUBDOMAIN.workers.dev'
Invoke-RestMethod "$base/api/health"
```

기대값: ok=True, stage=T07-STEP8-PRODUCTION. 이 health 응답 자체는 인증/DB 전체의 동작 검증을 의미하지 않습니다.

## 8-5. 배포 환경 검증
직전 로그인/회원가입 시도 후 최소 60초 기다려 아래 명령을 실행합니다. 테스트가 실제 원격 DB에 임시 사용자 및 기록을 생성합니다. 기존 데이터는 수정하지 않으며 테스트 레코드는 남습니다. 암호, 쿠키, 인증 시크릿은 출력하지 않습니다.

```powershell
npm run test:security:live -- $base --create-test-records
```

기대값: `STEP 8 deployed HTTPS checks: PASS`. 회원 A/B 격리, 읽기/수정/내보내기, 세션, Secure/HttpOnly/SameSite, HSTS, 비로그인 차단 및 UI 핸들러가 함께 검증됩니다. 이 테스트의 UI 검증은 DOM 모의 검사이며 실제 브라우저도 확인합니다.

선택적인 실제 요청 제한 확인(본인 앱에만 실행):

```powershell
npm run test:limit:live -- $base --test-rate-limit
```

최대 24회의 잘못된 JSON 요청을 전송하고 첫 429에서 즉시 중단합니다. 계정이나 비밀번호는 사용하지 않습니다. `STEP 8 edge rate limit: PASS`를 확인한 후 최소 60초 기다립니다. 429가 없으면 추가 요청하지 말고 결과를 확인합니다.

브라우저 시크릿 창에서 새 URL 접속 → 테스트용 이메일/비밀번호로 회원가입 → 문 열림/다이어리 화면 확인 → 새 계획 저장 → 새로고침 및 재로그인 → 로그아웃 후 `/diary` 직접 접근 차단 확인. 실제 비밀번호나 쿠키는 캡처하지 않습니다.

## GitHub Pages 및 기존 공개 사이트
과제 7의 접속 주소는 새 Worker의 HTTPS 주소입니다. 과제 6 GitHub Pages 및 기존 API는 그대로 남습니다(기존 공개 특성도 그대로). 과제 6을 비공개로 전환하거나 새 주소로 리디렉션하는 것은 별도의 승인 후 진행합니다. 운영용 Worker 코드를 GitHub Pages 정적 파일로 올리면 안 됩니다. 소스 제출 시 `.dev.vars`, `.env*`, `.wrangler`, 실제 시크릿과 `node_modules`를 절대 업로드하지 않습니다.

## 현재 검사 결과
STEP 4 인증·해싱, STEP 6 소유권(로컬 95개 HTTP assertion), STEP 7 UI 연동, STEP 8 HTTPS 모드(모의) 모두 통과. Wrangler 4.176.1 production config dry-run 빌드 성공(가짜 DB UUID, 미배포). 실제 Cloudflare 운영 기능, 원격 D1 마이그레이션, 실제 요청 제한 및 브라우저 체크는 미검증. 원격 검증 완료 후 STEP 9 관찰 단계 진행.
