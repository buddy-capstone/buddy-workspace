# 개발 안내: 설치, 실행, 협업

기준일: 2026-12-01. 10월에 쓴 설치·검증 기록과 Vercel·Codespaces 안내서를 이 문서 하나로 합쳤다. 이전 문서는 Git 이력에 있다.

## 1. 준비물

| 도구 | 버전 | 용도 |
|---|---|---|
| Git | 최신 | 저장소 |
| Node | 24 | 웹, 스크립트 |
| pnpm | 12.9.1 | 웹 의존성 (`npm.cmd install --global pnpm@12.9.1`) |
| Python | 3.14 | API |
| uv | 0.12.17 | API 의존성 (`python -m pip install --user uv==0.12.17`) |

Docker는 필요 없다. 데모 DB는 SQLite 파일이라 따로 띄울 서버가 없다.

## 2. 처음 한 번

```powershell
git clone https://github.com/buddy-capstone/buddy-workspace.git
cd buddy-workspace
pnpm.cmd env:setup
pnpm.cmd env:doctor
pnpm.cmd demo:build   # 데모 DB 만들기 (apps/api/.data/demo.sqlite3)
```

- `env:setup`은 잠금 파일대로 의존성을 설치하고, 없는 환경파일만 예제에서 만든다. 있는 환경파일은 건드리지 않는다.
- `env:doctor`는 진단만 한다. 환경파일의 값은 출력하지 않는다. 웹과 API를 켠 뒤 `pnpm.cmd env:doctor --live`를 돌리면 실제 응답까지 확인한다.
- Linux와 Dev Container에서는 `pnpm.cmd` 대신 `pnpm`을 쓴다.

## 3. 실행

터미널 두 개에서 저장소 맨 위 기준으로 실행한다.

```powershell
pnpm.cmd dev:web   # http://localhost:3000
pnpm.cmd dev:api   # http://localhost:8000/docs
```

- BUDDY 화면(`http://localhost:3000`)은 API 없이도 동작한다. 모의 포털(`http://localhost:3000/portal`)은 API와 데모 DB가 있어야 한다.
- 브라우저는 API를 직접 부르지 않는다. 웹 서버의 `/api/backend/...`가 API로 전달한다(`apps/web/src/lib/backend.ts`).
- VS Code의 Terminal → Run Task에서 `BUDDY: setup`, `doctor`, `web`, `api`, `local apps`를 고를 수도 있다.

### 환경파일

| 파일 | 항목 | 뜻 |
|---|---|---|
| `apps/web/.env.local` | `API_INTERNAL_BASE_URL` | 웹 서버가 부를 API 주소. 기본 `http://127.0.0.1:8000` |
| `apps/api/.env` | `APP_ENV`, `DATA_MODE`, `API_CORS_ORIGINS` | `DATA_MODE`는 `synthetic`만 허용한다 |

환경파일은 Git에 넣지 않는다. 예제 파일(`.env.example`)만 넣는다.

### 이 저장소에서 자주 막히는 곳 (Windows)

- 스마트 앱 컨트롤이 켜진 PC는 venv의 `pytest.exe`, `uvicorn.exe`를 막는다. `uv run --project apps/api python -m pytest apps/api/tests -q`, `uv run --project apps/api python -m uvicorn app.main:app --app-dir apps/api`처럼 `python -m`으로 실행한다.
- 화면 파일을 지운 뒤 타입 검사가 `.next/dev/types`에서 실패하면 dev 서버를 끄고 `apps/web/.next/dev` 폴더를 지운다.
- PowerShell의 기본 파이프 인코딩으로 한글을 API에 보내면 깨진다. 스크립트 파일로 보낸다.
- Python으로 파일을 쓰면 줄 끝이 CRLF가 된다. `newline=''`을 쓰고 `git diff --check`로 확인한다.

## 4. 검사

```powershell
pnpm.cmd test:web        # 웹 로직 테스트 (scripts/test-*.mjs)
pnpm.cmd typecheck:web
pnpm.cmd lint:web
pnpm.cmd build:web
pnpm.cmd lint:api
pnpm.cmd test:api
pnpm.cmd build:api
pnpm.cmd test:connected  # build:web 뒤에. 3107, 8107 포트가 비어 있어야 한다
pnpm.cmd demo:verify     # 데모 DB 검증 64개
```

바꾼 부분과 관련된 검사만 돌린다. CI(`.github/workflows/ci.yml`)는 PR과 main push에서 `web`, `api` 두 작업을 돌린다.

## 5. 담당과 공유 파일

| 담당 | GitHub | 주 영역 |
|---|---|---|
| 송준혁 | `b0h3m3` | `apps/api`, 데모 DB, 포털 연계 계층, 계정·권한, CI |
| 노예현 | `slavehyeon` | `apps/web`, BUDDY와 모의 포털의 화면 |
| 전지민 | `aksen1351` | 선별·검증 규칙, AI 입출력, 평가 |

- 역할은 접근 금지 규칙이 아니라 협업 기준이다.
- 공유 파일: `packages/contracts`, 데모 DB 스키마와 생성 스크립트, 루트 잠금 파일(`pnpm-lock.yaml`, `apps/api/uv.lock`), CI, Dev Container. 바꾸기 전에 영향을 알리고 다른 영역 담당자 한 명과 맞춘다.

## 6. 작업 흐름

1. 변경이 없는 작업 폴더에서 최신 main을 받아 짧은 브랜치를 만든다.
2. 고치고 관련 검사를 돌린다.
3. `git status`, `git diff --check`로 포함 파일을 확인하고 커밋한다.
4. push와 PR은 팀이 정한 범위에서 한다. 다른 영역 담당자 한 명이 리뷰하고, CI의 `web`, `api`가 통과한 뒤 merge한다.

```powershell
git fetch origin
git switch -c feat/your-id-topic origin/main
# 변경과 검사 후
git add <확인한 경로>
git commit -m "feat: describe the change"
```

- main에 직접 push하거나 force push하지 않는다. 지금 요금제에서는 보호 규칙이 걸리지 않아 팀 규칙으로 지킨다.
- CI 실패를 이유 없이 건너뛰지 않는다. 다른 팀원의 작업을 임의로 지우지 않는다.
- 진행 상황은 [비공개 개발 보드](https://github.com/orgs/buddy-capstone/projects/1)에서 관리한다.

## 7. 데이터와 공개 범위

- 개발, 테스트, 시연에는 만든 가짜 자료만 쓴다. 실제 학생자료, 학번, 연락처, 계좌, 성적, 학교 내부 문서와 secret을 저장하지 않는다.
- 가짜 데이터는 씨앗값이 고정된 생성 스크립트로 만든다. DB 파일(`apps/api/.data/`)은 Git에 넣지 않는다.
- 외부에 공개할 수 있는 것은 합성 웹뿐이다. API와 DB 파일은 공개하지 않는다.
- 유료 플랜, 결제수단, 유료 AI 호출, 저장소 공개 전환은 사용자 승인 없이 하지 않는다.

## 8. Dev Container (선택)

VS Code에서 **Dev Containers: Reopen in Container**를 고르면 같은 버전의 Node, Python, pnpm, uv가 든 컨테이너가 열린다. Codespaces도 같은 설정을 쓰고, 시작할 때 웹과 API를 자동으로 켠다. 컨테이너 안의 전체 검사는 `bash .devcontainer/verify.sh`다. 이 설정은 2026-12-01에 Supabase 관련 부분을 뺀 뒤 컨테이너에서 다시 확인하지 않았다.
