# The Morgan Times — STEP 4 Workers API

기존 D1용 7개 테이블과 스키마 v2를 유지합니다. DB 접속 비밀번호나 토큰은 포함하지 않았습니다. wrangler.jsonc에는 사용자 화면에서 확인된 D1 UUID와 배포 이름이 설정되어 있습니다. UUID는 접속 비밀번호가 아닙니다.

## Windows / PowerShell 설치 및 배포

1. 이 ZIP을 기존 morgan-times-db-setup 폴더에 풀거나 별도의 새 프로젝트 폴더에 풉니다. 기존 사용자 파일은 백업해 두십시오. 기존 migrations/0001_initial.sql과 contracts/pds-schema-v2.json은 이전 배포용과 동일합니다.
2. wrangler.jsonc가 있는 폴더에서 PowerShell 실행. npm -v과 node -v 확인.
3. 다음 명령을 차례로 실행합니다. PowerShell 정책 오류가 있으면 npm 대신 npm.cmd, npx 대신 npx.cmd를 사용합니다.

    npm install
    npm test
    npx wrangler whoami
    npx wrangler d1 migrations list DB --remote

4. 원격 마이그레이션 목록에 새 마이그레이션이 없다는 점을 확인합니다. 원격 DB에 계획 테이블이 이미 만들어져 있으므로 초기 SQL을 직접 다시 실행하거나 DB를 새로 만들지 마십시오. 만약 초기 migration이 미적용 상태로 표시되면 작업을 중지하고 화면을 공유해 주십시오.
5. 선택적 실제 로컬 D1 확인 (원격 데이터에는 영향 없음):

    npm run db:local
    npm run dev

    표시된 로컬 URL에 /api/health를 붙여 열고 ok=true, table_count=7인지 확인합니다. Ctrl+C로 종료합니다.
6. 원격 Worker 배포:

    npm run deploy

   또는 npx wrangler deploy. workers.dev 서브도메인 생성 요청이 뜨면 Cloudflare 화면의 안내를 따릅니다. 원격 DB를 조회하는 실제 API가 공개됩니다. 아직 로그인/접근 제어가 없으므로 민감한 데이터는 입력하지 마십시오.
7. 출력된 https://...workers.dev 주소 뒤에 /api/health를 붙여 브라우저에서 엽니다. 예:

    {"ok":true,"database":"connected","schema_version":2,"table_count":7,"tables":["completions","executions","id_sequences","plan_versions","plans","reviews","todos"]}

   /api/state에서도 여섯 사용자 데이터 배열을 확인할 수 있습니다. 기존 DB가 비어 있다면 모두 빈 배열입니다.
8. Worker URL과 health 화면을 전달해 주시면 STEP 5에서 기존 The Morgan Times_v4.html의 화면 디자인을 유지하면서 연결합니다.

## 파일
- src/index.ts: Workers API (TypeScript, 별도 실행 서버 없음).
- wrangler.jsonc: Worker 이름/DB binding/공개 CORS origin.
- migrations/0001_initial.sql: 기존 스키마 원본. 이번에 새 마이그레이션 없음.
- contracts/pds-schema-v2.json: 기존 DB 계약.
- contracts/api-v1.md: 프런트엔드 연결용 API 명세.
- tests/api.test.mjs: Node 내장 SQLite 기반 API 통합 테스트 (격리된 임시 DB).
- package.json: Wrangler 버전 고정, npm install 시 package-lock.json 생성.
- .gitignore: 로컬 데이터와 비밀 설정 제외.

## 보안 및 확인 범위
- 아직 사용자 인증이 없으므로 API URL을 아는 사람은 데이터를 조회/쓰기할 수 있습니다. CORS origin 설정은 브라우저 요청을 제한할 뿐 접근 제어가 아닙니다. GitHub Pages 최종 도메인이 다르면 ALLOWED_ORIGINS를 수정해야 합니다. 복수 origin은 쉼표로 구분합니다.
- 공개용 무해한 실제 기록만 입력합니다. DB 인증 정보는 HTML에 넣지 않습니다.
- SQL 입력값은 바인딩, ID 발급과 기록 생성·완료 취소는 D1 batch 원자적 처리, 입력값 검증, 오류 응답에서 SQL 오류 상세 숨김.
- 서버는 JSON으로 사용자 문자열을 반환합니다. 프런트엔드에서 textContent 또는 적절한 이스케이프를 적용해야 XSS 방지가 완성됩니다. STEP 5에서 점검합니다.
- 테스트는 기존 SQL을 실제 SQLite에 적용하고 Worker fetch 함수를 호출합니다. Cloudflare 원격 DB를 변경하지 않았고, 이 환경에서 Wrangler 실행/배포는 하지 않았습니다. 실제 D1 런타임과 브라우저 연동은 위 절차로 추가 검증합니다.
- 현재 구현은 계획의 생성/조회/수정 이력, 할 일의 CRUD/완료 취소, 실행의 생성/조회/수정, 회고의 생성/수정 및 조회를 지원합니다. 계획 및 실행의 삭제는 현재 과제 카드에 요구되지 않아 제공하지 않습니다.
