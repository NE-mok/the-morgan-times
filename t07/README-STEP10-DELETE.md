# The Morgan Times T07 — STEP 10 계정 삭제 검증판

## 범위
과제 7 STEP 8/9 소스(276000dd16b2a6154bf5dd39f4139dda5ecf2885)를 기반으로 C134를 위한 계정 삭제 기능을 추가합니다. 기존 T06 및 T07 운영 Worker, 운영 D1, Git 브랜치, 기존 백업 파일은 수정하지 않았습니다. 신규 로컬 D1 경로와 ID를 사용합니다. 5일 관찰/통계 기능은 이 패키지에 포함되지 않습니다.

- 계정 삭제 UI: 로그인 후 우측 상단. 백업 권장, 현재 비밀번호, `계정 삭제` 입력, 영구 삭제 확인.
- POST /api/account/delete: 동일 Origin, 세션 및 X-Morgan-User 확인, Better Auth 비밀번호 검증, 계정 ID는 서버 세션에서만 결정. 운영 환경에서는 기존 AUTH_LIMITER 적용.
- 0005_account_delete.sql: 원자적 사용자 삭제 trigger. 계획/이력/할 일(삭제 포함)/실행/완료(취소 포함)/회고를 제거한 후 사용자 삭제. FK cascade로 session/account 제거. 기존 계획 번호 카운터는 유지. migration 적용 자체로 삭제되는 데이터 없음.
- T06 원본과 별도 다운로드한 백업은 삭제하지 않음. Cloudflare 플랫폼 백업·복구 보존 기간에는 별도 보존본이 존재할 수 있음.

## 로컬 실행 (Windows PowerShell)
ZIP을 기존 폴더와 겹치지 않는 새 폴더에 압축 해제. package.json이 보이는 위치로 이동. 기존 8787 서버가 실행 중이면 직접 종료 후 시작. 이 명령은 로컬에만 실행합니다.

```powershell
npm ci
npm run test:delete
npm run test:security
npm run db:local
```

새 폴더에서만 .dev.vars를 새로 작성합니다. 출력에 시크릿을 노출하지 마세요.

```powershell
if (-not (Test-Path -LiteralPath '.dev.vars')) {
  $secret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
  if ($LASTEXITCODE -ne 0 -or $secret -notmatch '^[0-9a-f]{64}$') { throw 'Secret generation failed' }
  ('BETTER_AUTH_SECRET=' + $secret) | Set-Content -LiteralPath '.dev.vars' -Encoding ascii
  Remove-Variable secret
}
npm run dev
```

새 PowerShell에서 같은 폴더에 들어간 뒤:

```powershell
npm run test:delete:live -- http://127.0.0.1:8787 --disposable-only
```

기대 결과: `STEP 10 account deletion checks: PASS (43 HTTP assertions; credentials masked; disposable A/B only)`.
메모리 테스트는 46개 HTTP assertion + 실제 DB 행 삭제, FK 무결성/강제 실패 rollback 검증. 기존 test:security는 전체 회귀 검사. 위 live 검사는 테스트가 직접 생성한 임시 A/B 계정에만 쓰고 삭제합니다.

## 브라우저 검증
시크릿 창으로 http://127.0.0.1:8787 접속. 새로운 테스트 전용 이메일과 다회용이 아닌 임의 비밀번호로 가입. 계획과 할 일 1개 이상 작성. 우측 상단 계정 삭제 버튼 클릭 후 안내 확인. 취소하면 계정/자료 유지. 다시 열고 현재 비밀번호와 `계정 삭제` 문구 입력 후 영구 삭제. 로그인 화면으로 복귀, 동일 계정 로그인 실패 확인. 개인 계정/실제 비밀번호는 사용하지 마세요. 비밀번호 입력 장면은 제출 증빙에 포함하지 마세요.

## 검증 결과 및 한계
- 메모리 SQLite + 모의 HTTPS: 46 HTTP assertions PASS, 일부 삭제 실패 시 전체 rollback, 실제 레코드 및 자격 증명/세션 삭제, FK 검사 PASS.
- 기존 STEP 4~8 보안 회귀 검사 PASS.
- 실제 Wrangler 로컬 D1 migrations 0001~0005 완료 및 43 HTTP assertions PASS.
- 브라우저 실제 버튼 조작 및 원격 운영 배포/검사는 사용자 확인 후 별도로 진행해야 함. 로컬 migration은 원격 T07 DB에 적용하지 마세요.
- 현재 단계에서는 GitHub 반영이나 Cloudflare 배포를 하지 않습니다. 이후 운영 배포 전에 본인 JSON 백업 및 별도 원격 D1 백업/바인딩 확인, 신규 migration만 적용, 기존 Secret 유지, 재배포 후 테스트 계정 검증을 진행합니다. 운영 환경에는 실제 사용자 비밀번호나 인증키를 제출하지 않습니다.
