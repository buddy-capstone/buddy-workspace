# Bootstrap 검증 기록 · 2026-10-05

> 아래는 bootstrap 당시의 기록입니다. Google Fonts 네트워크 제한 등의 과거 결과는 그대로 보존합니다. 현재 로컬 폰트·문서함·AI 패널과 검증 범위는 [워크스페이스 기록](web-workspace-validation.md)을 확인합니다.

작업 브랜치: `chore/bootstrap`. 아래는 commit/push 전 로컬 검증 기록입니다.
사용자 승인에 따라 이 브랜치를 commit/push하고 `main` 대상 PR을 생성합니다.
이후 사용자 승인으로 세 CI 통과 확인 후 merge까지 진행하는 범위로 확장했습니다.

## 성공

| 명령 또는 검사 | 결과 |
|---|---|
| `pnpm.cmd install --frozen-lockfile` | 루트 workspace 설치 성공 |
| 임시 폴더의 manifest + lockfile 고정 설치 | 기존 node_modules 없이 361개 패키지 설치 성공 |
| `pnpm.cmd lint:web` | ESLint 통과 |
| `pnpm.cmd typecheck:web` | Next route 타입 생성과 tsc 통과 |
| `pnpm.cmd build:web` | production build 통과 |
| `uv sync --project apps/api --locked` | 고정 설치 성공 |
| `pnpm.cmd lint:api` | Ruff 통과 |
| `pnpm.cmd test:api` | 4 passed |
| `pnpm.cmd build:api` | sdist와 wheel 생성 성공 |
| 실제 Uvicorn HTTP health | 격리된 빈 포트에서 HTTP 200, status=ok; 종료 후 프로세스 정리 |
| wheel 내용 확인 | app/main.py, app/core/config.py 포함 |
| JSON/TOML 파싱 | package, container, fixture, API 및 Supabase 설정 정상 |
| YAML 파싱 | CI/workspace 설정과 lockfile의 apps/web importer 확인 |
| Git ignore | 실제 env, venv, Next build 제외; env example 추적 가능 |
| `git diff --check` | 오류 없음; README의 LF 정규화 안내만 발생 |
| Docker Server | Docker Desktop 4.94.0 / Engine 29.8.2 정상 연결 |
| `pnpm.cmd db:start` | Analytics 비활성화 후 전체 로컬 서비스 시작 성공 |
| `pnpm.cmd db:reset` | 로컬 DB 재생성, migration 및 합성 seed 재적용 성공 |
| `pnpm.cmd db:test` | seed, RLS, anon/authenticated 접근 차단, 비합성 행 거부 통과 |
| `pnpm.cmd db:test --replay-seed` 2회 | UTF-8 한글 seed 재실행 후 기관 1개 유지 |
| local migration list | 20261005000000 적용 확인; 원격 DB 연결 없음 |
| Supabase Studio HTTP | 리다이렉트 후 200, health check 서비스 모두 healthy |
| Windows 웹/API 재검증 | lint/typecheck/Ruff/pytest 4개 재통과 |
| Dev Container CLI up | 이미지 빌드·실행·setup.sh 고정 설치 성공 |
| Linux 도구 버전 | Node 24.21.0 / Python 3.14.8 / pnpm 12.9.1 / uv 0.12.17 |
| Linux 웹 | lint/typecheck/production build 통과 |
| Linux API | Ruff / pytest 4개 / sdist·wheel / 실제 HTTP health 통과 |
| 컨테이너 내부 Docker | Docker-in-Docker 엔진 29.8.2-1 응답 확인 |
| 컨테이너 내부 Supabase | 독립 Docker에서 start/reset/seed 재실행/권한 검증 통과; 검증 후 내부 스택 중지 |
| Windows 환경 보존 | 호스트 Python 3.14.7 및 pnpm 12.9.1 정상; Linux 의존성은 볼륨에 분리 |

## 실패 원인과 처리

- 최초 API pytest: 테스트가 없어 no tests ran. 회귀 테스트 추가 후 4개 통과.
- 최초 웹 build: 샌드박스 Google Fonts 접근 제한. 네트워크 허용 후 통과.
- 최초 pnpm/uv/CLI: 사용자 캐시·설정 쓰기 제한. 권한 허용 후 설치·검증 통과.
- 최초 Supabase status: Docker와 Podman 명령 없음. DB 시작·reset은 보류.
- Docker 설치 후 재확인: Docker CLI 29.8.2 확인. Desktop 시작 후 엔진은
  `unable to start`를 반환합니다. backend 로그의 직접 원인은
  `Virtual Machine Platform not enabled`입니다. WSL 상태 조회에서도
  `Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG`가 발생했습니다.
  사용자의 Windows 기능/WSL 복구 및 재부팅 이후 엔진 연결을 확인했습니다.
- 첫 전체 Supabase 시작은 선택 Analytics(Logflare)의 `No Free Plan created yet`
  오류로 health check가 실패했습니다. bootstrap 범위 밖 Analytics를 config에서
  비활성화하고 전체 서비스 시작·reset·DB 검사를 재검증했습니다.
- PowerShell의 SQL 직접 파이프에서 한글이 변형됐습니다. Node 기반 UTF-8
  전송으로 seed를 복원했으며, 반복 실행 후 내용과 개수를 SQL로 확인했습니다.
- CLI 첫 이미지 metadata 조회가 실패했으나 Docker manifest 조회에서 태그가
  정상임을 확인했습니다. 기반 이미지 직접 pull 후 Dev Container 빌드 성공.
- Linux Ruff는 Windows bind mount가 Python 파일을 실행 가능으로 표시해
  EXE002를 보고했습니다. app/src/tests의 Python 모듈에 이 검사만 예외를
  두었으며, Windows와 Linux에서 Ruff·pytest를 재검증했습니다.

## 미검증 및 팀 설정

- 실제 GitHub Codespaces에서의 재현 (로컬 Dev Container 검증과 구분)
- GitHub Actions: 초기 bootstrap 커밋의 PR/push 실행 모두 web/api/database 성공.
  이후 커밋도 merge 직전에 현재 SHA의 CI를 확인합니다.
- main 보호 규칙: 비공개 저장소 요금제 제한으로 GitHub API 403. 유료 전환이나 공개 전환은 수행하지 않음
- CODEOWNERS 자동 리뷰: `@aksen1351`의 admin/write 권한 확인. 단독 작성자의 자기 리뷰 승인은 불가
- Vercel OAuth 및 Preview 배포, 외부 API 호스팅 연결

## 개인 개발환경 마무리

- VS Code Dev Containers 설치 확인; Ruff, ESLint, Tailwind 확장 설치 완료.
- `apps/api/.env`, `apps/web/.env.local`을 예제에서 생성; secret은 비워 두고 Git ignore 확인.
- 개인 API 환경파일 적용 후 pytest 4개 재통과.
- 로컬 Supabase 서비스 healthy 확인. 애플리케이션의 실제 Supabase 연동 구현은 기능 개발 범위.
- bootstrap PR: https://github.com/buddy-capstone/buddy-workspace/pull/1
- Codespaces와 외부 Preview 호스팅은 로컬 개발 시작의 필수 조건이 아니며 실제 클라우드 검증은 별도.

Docker Desktop과 WSL은 사용자가 준비했습니다. 로컬 DB는 실행 중이며
http://localhost:54323 에서 Studio를 확인할 수 있습니다.

경고: 기존 Starlette/HTTPX 테스트 클라이언트 deprecation 1건.
기존 웹 내부 workspace 파일을 보존했기 때문에 pnpm은 루트 설정만 사용한다는
안내를 출력합니다. 이는 실패가 아니며 버전 변경은 하지 않았습니다.

## 이 작업에서 변경한 기존 파일

- `README.md`: 팀원 설치·실행·검증·PR·Preview 절차
- `apps/web/.gitignore`: env example 예외
- `apps/web/next.config.ts`: monorepo Turbopack root 명시
- `apps/web/pnpm-workspace.yaml`: 보존용 안내; active 설정은 루트
- `apps/api/pyproject.toml`: app 패키징, 진입점, pytest/Ruff 설정
- `apps/api/app/main.py`: settings와 health router 분리
- `apps/api/README.md`: 실제 실행·환경 경로 설명

## 이 작업에서 생성한 파일

- 루트: `.gitignore`, `.gitattributes`, `.env.example`, `package.json`,
  `pnpm-workspace.yaml`, `pnpm-lock.yaml`
- 웹/API: 각각 `.env.example`
- API: `app/cli.py`, `app/core/__init__.py`, `app/core/config.py`,
  `app/routers/__init__.py`, `app/routers/health.py`, `app/services/__init__.py`,
  `app/models/__init__.py`, `tests/test_health.py`
- Supabase: `.gitignore`, `config.toml`, `seed.sql`,
  `migrations/20261005000000_create_demo_organizations.sql`
- 컨테이너: `.devcontainer/devcontainer.json`, `.devcontainer/setup.sh`
  및 `.devcontainer/verify.sh`, `verify-api.sh`, `verify-db.sh`.
  플랫폼별 의존성은 4개 전용 볼륨으로 분리합니다.
  CLI가 `.devcontainer/devcontainer-lock.json`을 생성해 Feature 버전과 digest를 고정했습니다.
- GitHub: `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`,
  `.github/workflows/ci.yml`
- 문서·fixture: `docs/security/synthetic-data.md`, 이 검증 기록,
  `packages/contracts/README.md`, `tests/fixtures/synthetic/organizations.json`
- DB 검증: `supabase/tests/bootstrap.sql`, `scripts/db-test.mjs`.
  루트 `db:test`와 CI database job에 연결했습니다.

삭제한 기존 파일: 없음. 웹 화면·레이아웃과 버전은 유지했습니다.
`apps/api/src/api` 초기 샘플도 보존하고 실제 진입점만 app으로 지정했습니다.

Git은 기존 apps까지 미추적 상태였으므로 `git diff`에는 추적 중인 README만
표시됩니다. 전체 후보 파일은 `git ls-files --others --exclude-standard`로 확인합니다.
