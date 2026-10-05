# BUDDY · User-Controlled AI Administrative Workspace

대학 장학금 지급 준비 업무를 대표 적용 분야로 하는 웹 중심 캡스톤 MVP입니다.
이 bootstrap은 개발환경만 구성합니다. 실제 학생자료, 실제 지급, 외부 AI 연동은 없습니다.

## 구성과 버전

- `apps/web`: Next.js 16.3.8 / React 19.2.8 / TypeScript / Tailwind 4
- `apps/api`: FastAPI / Python 3.14 / uv 0.12.17
- 루트 pnpm workspace: pnpm 12.9.1 / Node 24.21.0
- `supabase`: CLI 2.119.0 / migration / 합성 seed
- `packages/contracts`: 향후 공유 API 계약 위치
- `tests/fixtures/synthetic`: 합성 fixture
- `.devcontainer`, `.github`: 개발환경 / CI / PR 규칙

## 새 팀원 설치 · Windows PowerShell

Git, Node 24.21.0, Python 3.14, uv 0.12.17, pnpm 12.9.1을 준비합니다.
DB와 Dev Container에는 Docker Desktop(WSL2 backend)이 추가로 필요합니다.
Docker는 이 저장소가 자동 설치하지 않습니다.

```powershell
git clone https://github.com/buddy-capstone/buddy-workspace.git
cd buddy-workspace
git switch main
git switch -c feat/your-name-your-task
npm.cmd install --global pnpm@12.9.1
python -m pip install --user uv==0.12.17
pnpm.cmd env:setup
pnpm.cmd env:doctor
```

`env:setup`은 고정 의존성을 설치하고 없는 환경파일만 예제에서 생성합니다.
기존 환경파일은 보존하며 Docker 설치나 DB reset은 하지 않습니다.
설치 없이 환경파일만 준비하려면 `pnpm.cmd env:init`을 사용합니다.
Linux/컨테이너에서는 `pnpm.cmd` 대신 `pnpm`, `Copy-Item` 대신 `cp`를 씁니다.
실행 정책을 변경하지 않아도 Windows에서는 `pnpm.cmd`로 실행할 수 있습니다.

## 실행

서로 다른 터미널에서 루트 기준으로 실행합니다.

```powershell
pnpm.cmd dev:web
pnpm.cmd dev:api
```

웹: http://localhost:3000 · API: http://localhost:8000/docs

```powershell
Invoke-RestMethod http://localhost:8000/health
```

정상 결과는 `status: ok`입니다. API는 DB가 없어도 실행할 수 있습니다.
`uv run --project apps/api api`도 API 패키지 진입점으로 사용할 수 있습니다.
세 서비스를 켠 뒤 `pnpm.cmd env:doctor --live`로 웹/API/Studio를 함께 확인할 수 있습니다.
VS Code의 Terminal → Run Task에서도 BUDDY 설치·진단·앱 실행 작업을 선택할 수 있습니다.

## 환경변수

루트 `.env.example`은 항목 목록입니다. 실제 로딩 경로는 다음과 같습니다.

| 위치 | 항목 | 동작 |
|---|---|---|
| `apps/web/.env.local` | `NEXT_PUBLIC_API_BASE_URL` | 향후 웹 API 클라이언트용; 현재 기본 페이지는 사용하지 않음 |
| `apps/api/.env` | `APP_ENV`, `DATA_MODE`, `API_CORS_ORIGINS` | Settings에서 로딩; synthetic 이외의 데이터 모드는 거부 |
| `apps/api/.env` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | 향후 DB 연동 예약 항목; 현재 API는 DB에 연결하지 않음 |

CORS는 JSON 배열을 사용합니다. 서버 키는 `NEXT_PUBLIC_*`에 넣지 않습니다.
모든 실제 환경 파일은 Git에서 제외하며 `.env.example`만 추적 가능합니다.

## Supabase · Docker 준비 후

Docker Desktop을 설치하고 WSL2 backend로 실행한 뒤 `docker version`으로
Client와 Server를 확인합니다. VS Code Dev Containers 확장도 설치합니다.

```powershell
pnpm.cmd db:start
pnpm.cmd db:status
# 본인 로컬 합성 DB를 재생성합니다. 기존 로컬 데이터가 삭제됩니다.
pnpm.cmd db:reset
pnpm.cmd db:test
pnpm.cmd exec supabase migration list --local
pnpm.cmd db:stop
```

Studio: http://localhost:54323. `demo_organizations`에 합성 기관 1개가 생성되는지
확인합니다. 사용자 역할에는 접근 권한을 아직 부여하지 않았습니다.
`db:test`는 로컬 DB의 합성 seed, RLS, 사용자 접근 거부와 비합성 행 거부를
검증하며 변경을 rollback합니다. 선택 Analytics는 Logflare 초기화 오류 때문에 비활성화했습니다.
seed 중복 방지 검증은 `pnpm.cmd db:test --replay-seed`로 실행합니다.
PowerShell에서 SQL을 직접 파이프로 보내면 한글 인코딩이 바뀔 수 있으므로
이 UTF-8 전송 스크립트를 사용합니다.
필요한 로컬 키는 로컬 환경 파일에만 입력하고 출력 결과를 PR에 붙이지 않습니다.

DB 변경은 `pnpm.cmd exec supabase migration new change_name`으로 파일을 만들고
SQL 수정 후 본인 로컬 DB에서 reset으로 검증합니다. Dashboard 변경만 남기지 않습니다.
다른 팀원의 DB나 원격 DB를 reset하지 않습니다.

## 검증

```powershell
pnpm.cmd lint:web
pnpm.cmd typecheck:web
pnpm.cmd build:web
pnpm.cmd lint:api
pnpm.cmd test:api
pnpm.cmd build:api
```

웹 typecheck는 먼저 Next route 타입을 생성하므로 새 clone에서도 실행 가능합니다.
웹 build는 기존 Google Fonts 설정 때문에 네트워크 접근이 필요합니다.
API 테스트는 health, 허용·거부 CORS, 합성자료 모드 제한을 확인합니다.
pytest에서 기존 Starlette/HTTPX 의존성의 deprecation 경고가 발생할 수 있습니다.

루트 `pnpm-lock.yaml`과 `apps/api/uv.lock`이 설치 기준입니다.
기존 `apps/web/pnpm-lock.yaml`과 workspace 파일은 초기 자료로 보존하며,
현재 설치에는 루트 설정을 사용합니다. 앱 디렉터리에서 별도 lockfile을 갱신하지 않습니다.

## Dev Container · Codespaces

VS Code에서 **Dev Containers: Reopen in Container**를 실행합니다.
Codespaces는 최신 main 또는 본인 기능 브랜치에서 생성하면 같은 `.devcontainer/devcontainer.json`을 사용합니다.
초기 설치 후 위의 실행·검증 명령을 동일하게 실행합니다. DB는 별도로 시작합니다.
컨테이너의 node_modules, API .venv, Next build 캐시는 전용 Docker 볼륨에
저장하므로 Windows의 기존 의존성과 섞이지 않습니다.
컨테이너 내부 전체 검증 명령은 `bash .devcontainer/verify.sh`입니다.
내부 Docker의 독립 DB 검증은 `bash .devcontainer/verify-db.sh`이며,
이 내부 로컬 합성 DB를 reset한 뒤 검증하고 중지합니다. Windows DB에는 영향을 주지 않습니다.
Dev Container Feature의 버전과 digest는 `devcontainer-lock.json`으로 기록합니다.
첫 생성은 Python 소스 빌드와 이미지 다운로드로 시간이 걸릴 수 있습니다.
포트 3000 / 8000 / 54321 / 54323을 전달하며 공유 포트는 private로 유지합니다.
웹에서 다른 호스트의 API를 연결할 때에는 API의 CORS에 실제 웹 origin을 등록해야 합니다.
현재 웹 페이지는 API 연결 기능을 아직 구현하지 않았습니다.

## 3인 협업 · GitHub · Preview

각자 clone 또는 Codespace를 사용하고 `feat/<이름>-<작업>` 브랜치에서 작업합니다.
main을 직접 수정하지 않습니다. 작은 PR을 올리고 web/api/database CI 통과 후 merge합니다.
현재 개인 환경을 검증한 개발자는 전지민(`aksen1351`)입니다. 혼자 작업하는 동안 필수 리뷰 승인은 설정하지 않고,
PR 변경 내용을 직접 확인합니다. GitHub에서는 작성자가 자신의 PR을 승인할 수 없습니다.
팀원이 합류하면 다른 팀원 1명의 리뷰 승인을 필수로 전환합니다.

- CODEOWNERS 기본 담당자는 `@aksen1351`, 프런트는 Write 권한을 확인한 `@slavehyeon`입니다.
  서버 담당은 Write 권한을 확인한 `@b0h3m3`이며 DB·공유 계약·환경 설정은 서버/AI가 함께 검토합니다.
  자동 리뷰 요청과 강제 여부는 요금제 기능에 따라 달라지므로 현재는 리뷰어를 수동 지정합니다.
- GitHub 설정에서 main 직접 push 금지와 CI(`web`, `api`, `database`) 필수를 설정합니다.
  단독 개발 중에는 필수 승인 및 code owner 승인 요구를 끄고, 팀원 합류 후 리뷰 1명으로 전환합니다.
  저장소 파일만으로 보호 규칙이 활성화되지는 않습니다.
  현재 비공개 저장소의 요금제에서는 보호 규칙 API가 403을 반환하므로 적용하지 못했습니다.
  지금은 PR의 세 CI 결과를 확인한 뒤 merge하고, 요금제 또는 공개 범위 변경은 별도로 결정합니다.
- Vercel에서 GitHub 저장소를 연결하고 Root Directory를 `apps/web`로 설정합니다.
  Next.js preset과 pnpm을 사용하고 Preview 환경변수에 합성 개발 API 주소를 지정합니다.
  API는 별도 호스팅이 필요하며 Preview에서 localhost:8000은 외부 API 주소가 아닙니다.
- 실제 계정 연결, OAuth, Preview 배포는 아직 수행하지 않았습니다.
  Vercel Hobby는 비공개 저장소의 팀 협업을 지원하지 않으므로,
  계정·비용 선택 전에 [Preview 준비안](docs/preview-plan.md)을 확인합니다.

CI는 PR 및 main/bootstrap push에서 고정 설치·웹 검증·API 검증과
Docker 기반 로컬 DB 시작·reset·`db:test`를 실행합니다. DB 변경 PR은 검증 결과를 제출합니다.

작업 종료 전 `git status`, `git diff --check`와 변경 내용을 확인하고 합성자료 여부를 검토합니다.
bootstrap 변경은 사용자 검토 후 `chore/bootstrap`에서 commit/push하고 PR로 반영합니다.

개발자료 원칙: [합성자료 정책](docs/security/synthetic-data.md)
최종 검증 기록: [bootstrap 검증](docs/bootstrap-validation.md)
팀 역할·온보딩·리뷰 규칙: [팀 협업 운영](docs/team-workflow.md)
사용자와 Codex의 다음 단계: [단계별 진행표](docs/user-actions.md)
진행 상황: [비공개 BUDDY 개발 보드](https://github.com/orgs/buddy-capstone/projects/1)
