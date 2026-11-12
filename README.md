# BUDDY · User-Controlled AI Administrative Workspace

## 로컬 Ollama 에이전트 추가

**BUDDY AI** 또는 `/agent`에서
합성 신청 5건을 모델 도구 호출로 검토할 수 있습니다. 보완 업무는 초안 확인 후
로컬 API에 저장합니다. 기본 비활성이고 기존 문서함 수정값·실제 학생자료는
사용하지 않습니다. [설치·실행·검증과 한계](docs/ollama-agent.md)를 확인하세요.

> **2026-11-04 최신 화면:** 기본 페이지는 **인터뷰 전 업무 가설을 보여주는 장학행정 워크스페이스**입니다. 공모전 입상 학과추천 장학금 1종과 합성 5건으로 추천·증빙 보완·검토·모의 결재·지급 인계·결과 확인을 이어 봅니다. 학생·추천 부서·장학·결재·지급·감사 역할의 화면을 전환할 수 있으며 문서 업로드·원문·분류·채팅도 유지합니다. 파일과 업무 상태·사유는 IndexedDB에 보관합니다. 역할 전환은 실제 로그인이 아니며 AI 모델·학교 API·서버 DB·실제 승인 및 지급은 미연결입니다. [현재 사용법과 한계](docs/scholarship-workspace.md) · [업무 가설과 인터뷰 확인표](docs/interview-workflow-hypotheses.md) · [스타일 키트 분석](docs/ui-kit-analysis.md) · [보류 기능 기록](docs/deferred-features.md).
>
> 아래 범용 업무 공간 소개는 이전 화면의 개발 기록이며, 최신 화면 동작은 위 문서를 우선합니다. 환경 설치·API·DB 실행 안내는 계속 사용할 수 있습니다.

## 이전 범용 화면 소개 — 보존 기록

문서와 요청에서 시작해 업무 정리·작성·일정·폴더 관리로 이어가는 웹 중심 캡스톤입니다. 장학금은 회의·행사와 함께 제공하는 합성 업무 예시입니다.
현재 문서함·오른쪽 AI 패널과 화면 내 템플릿 흐름이 구현됐고, 업무 설정 메뉴에서 기존 웹·API 합성 미리보기를 사용합니다. 실제 업로드·AI 호출·로그인·업무 DB 저장·승인·지급·과금은 후속 구현입니다.
화면과 검증 범위는 [워크스페이스 구현 기록](docs/web-workspace-validation.md), 조작 방법은 [웹 README](apps/web/README.md)를 확인합니다. 화면 내 변경은 새로고침하면 초기화됩니다.

## 상세 설명서 · 여기부터 읽기

팀원 모두 VS Code Codex로 개발합니다. [전체 설명서 목차](docs/guides/README.md)에서 현재 상태와 읽는 순서를 확인합니다.

1. [팀원 PC 설치·실행 검증](docs/guides/team-pc-setup.md): Windows 최초 설치부터 Codex·웹/API/DB·첫 PR까지
2. [무료 Preview 및 Vercel](docs/guides/preview-and-vercel.md): 현재 공유 URL, 무료 운영, 보류 사유와 향후 배포 절차
3. [실제 서비스 기능 개발](docs/guides/service-development.md): 로그인·인가·DB·AI·규칙·승인·평가의 단계별 설계
4. [개발 위치·실행·연결·Codex](docs/guides/development-and-codex.md): 매일 무엇을 켜는지, Git 반영과 인수인계

루트 [AGENTS.md](AGENTS.md)에 Codex 공통 작업 지침을 기록합니다. 개인 인증·사용 한도·대화 이력은 각자 관리합니다.

## 구성과 버전

- `apps/web`: Next.js 16.3.8 / React 19.2.8 / TypeScript / Tailwind 4
- `apps/api`: FastAPI / Python 3.14 / uv 0.12.17
- 루트 pnpm workspace: pnpm 12.9.1 / Node 24.21.0
- `supabase`: CLI 2.119.0 / migration / 합성 seed
- `packages/contracts`: 합성 WorkProfile 공유 타입 계약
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
| `apps/web/.env.local` | `API_INTERNAL_BASE_URL` | Next 서버 전용 FastAPI 주소; 브라우저는 같은 origin의 `/api/backend` 사용 |
| `apps/api/.env` | `APP_ENV`, `DATA_MODE`, `API_CORS_ORIGINS` | Settings에서 로딩; synthetic 이외의 데이터 모드는 거부 |
| `apps/api/.env` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | 향후 DB 연동 예약 항목; 현재 Settings/서비스에서 DB 연결에 사용하지 않음 |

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
웹 폰트는 Pretendard·JetBrains Mono를 프로젝트에 포함해 `next/font/local`로 제공합니다. 폰트 CDN 접근 없이 build할 수 있습니다. 의존성 최초 설치에는 별도 네트워크가 필요합니다.
API 테스트는 health, 허용·거부 CORS, 합성자료 모드 제한을 확인합니다.
추가로 합성 WorkProfile 입력·응답을 검사합니다. `pnpm.cmd build:web` 후 `pnpm.cmd test:connected`는
실제 웹 프록시 → API 성공·입력 거부·API 중단을 검사합니다. 3107/8107 테스트 포트가 비어 있어야 합니다.
pytest에서 기존 Starlette/HTTPX 의존성의 deprecation 경고가 발생할 수 있습니다.

루트 `pnpm-lock.yaml`과 `apps/api/uv.lock`이 설치 기준입니다.
기존 `apps/web/pnpm-lock.yaml`과 workspace 파일은 초기 자료로 보존하며,
현재 설치에는 루트 설정을 사용합니다. 앱 디렉터리에서 별도 lockfile을 갱신하지 않습니다.

## Dev Container · Codespaces

VS Code에서 **Dev Containers: Reopen in Container**를 실행합니다.
Codespaces는 최신 main 또는 본인 기능 브랜치에서 생성하면 같은 `.devcontainer/devcontainer.json`을 사용합니다.
초기 설치 후 로컬 컨테이너는 위의 실행·검증 명령을 사용합니다. Codespaces는 시작 시 웹·API를 자동 실행합니다. DB는 별도로 시작합니다.
컨테이너의 node_modules, API .venv, Next build 캐시는 전용 Docker 볼륨에
저장하므로 Windows의 기존 의존성과 섞이지 않습니다.
컨테이너 내부 전체 검증 명령은 `bash .devcontainer/verify.sh`입니다.
내부 Docker의 독립 DB 검증은 `bash .devcontainer/verify-db.sh`이며,
이 내부 로컬 합성 DB를 reset한 뒤 검증하고 중지합니다. Windows DB에는 영향을 주지 않습니다.
Dev Container Feature의 버전과 digest는 `devcontainer-lock.json`으로 기록합니다.
첫 생성은 Python 소스 빌드와 이미지 다운로드로 시간이 걸릴 수 있습니다.
포트 3000 / 8000 / 54321 / 54323을 전달합니다. 현재 승인된 합성 Codespace의 웹 3000만 공개하며 API/DB는 private입니다.
웹은 Next 서버의 고정 프록시로 FastAPI를 호출합니다. 브라우저 직접 다른 origin 호출을 추가할 때만 해당 CORS 정책을 별도 검토합니다.
실제 연결·공유·재시작 절차는 [연결 기록](docs/connected-development.md)과 [상세 운영 설명서](docs/guides/development-and-codex.md)를 따릅니다.

## 3인 협업 · GitHub · Preview

각자 clone 또는 Codespace를 사용하고 `feat/<이름>-<작업>` 브랜치에서 작업합니다.
main을 직접 수정하지 않습니다. 작은 PR을 올리고 web/api/database CI 통과 후 merge합니다.
현재 개인 환경을 검증한 개발자는 전지민(`aksen1351`)이며 두 팀원은 저장소 참여를 완료했습니다.
두 팀원의 PC는 각자 검증해야 합니다. 팀 기능 PR은 다른 영역 담당자 1명이 리뷰합니다.
GitHub에서는 작성자가 자신의 PR을 승인할 수 없고, 현재 무료 private 저장소에서는 리뷰 규칙을 수동 운영합니다.

- CODEOWNERS 기본 담당자는 `@aksen1351`, 프런트는 Write 권한을 확인한 `@slavehyeon`입니다.
  서버 담당은 Write 권한을 확인한 `@b0h3m3`이며 DB·공유 계약·환경 설정은 서버/AI가 함께 검토합니다.
  자동 리뷰 요청과 강제 여부는 요금제 기능에 따라 달라지므로 현재는 리뷰어를 수동 지정합니다.
- 팀 규칙은 main 직접 push 금지, CI(`web`, `api`, `database`) 성공, 다른 영역 리뷰입니다.
  저장소 파일만으로 보호 규칙이 활성화되지는 않습니다.
  현재 비공개 저장소의 요금제에서는 보호 규칙 API가 403을 반환하므로 적용하지 못했습니다.
  지금은 PR의 세 CI 결과를 확인한 뒤 merge하고, 요금제 또는 공개 범위 변경은 별도로 결정합니다.
- Codespaces 합성 웹 공유와 웹/API 응답은 검증됐습니다. 사용 후 Stop하며 현재 중지 후 24시간 보존 설정이므로 먼저 push합니다.
- Vercel 자동 Preview는 무료 방침으로 보류했습니다. 향후 조건이 충족되면 Root Directory `apps/web`,
  서버 env `API_INTERNAL_BASE_URL`과 별도 배포 API를 사용합니다. localhost:8000은 배포 API 주소가 아닙니다.
  [상세 Vercel 설명서](docs/guides/preview-and-vercel.md)를 먼저 확인합니다.

CI는 PR 및 main/bootstrap push에서 고정 설치·웹 검증·API 검증과
Docker 기반 로컬 DB 시작·reset·`db:test`를 실행합니다. DB 변경 PR은 검증 결과를 제출합니다.

작업 종료 전 `git status`, `git diff --check`와 변경 내용을 확인하고 합성자료 여부를 검토합니다.
bootstrap은 main에 병합됐습니다. 새 작업은 최신 main 기준 기능 브랜치에서 commit/push하고 PR로 반영합니다.

개발자료 원칙: [합성자료 정책](docs/security/synthetic-data.md)
최종 검증 기록: [bootstrap 검증](docs/bootstrap-validation.md)
팀 역할·온보딩·리뷰 규칙: [팀 협업 운영](docs/team-workflow.md)
사용자와 Codex의 다음 단계: [단계별 진행표](docs/user-actions.md)
진행 상황: [비공개 BUDDY 개발 보드](https://github.com/orgs/buddy-capstone/projects/1)
