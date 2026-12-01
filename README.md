# BUDDY · 포털 옆에서 돕는 AI 행정업무 워크스페이스

대학 장학 업무는 학교 통합정보시스템(포털) 안에서 손으로 이뤄집니다. BUDDY는 포털을 바꾸지 않고 그 옆에서 준비와 확인 작업(원자료 선별, 명단 검증, 누락 추적, 기한 관리)을 대신해 주는 3인 캡스톤 프로젝트입니다.

**전부 가상 대학 "머전대학교" 안에서 도는 데모입니다.** 실제 학교 시스템과 연동하지 않습니다. 포털을 본뜬 모의 포털, BUDDY, 둘이 함께 보는 가짜 데이터 DB를 직접 만들어 "연동됐다면 이렇게 일한다"를 보여 줍니다.

## 지금 상태 (2026-12-01)

| 부분 | 상태 |
|---|---|
| 공통 업무 공간(홈, AI 채팅, 업무 카드, 캘린더, 문서 드라이브) | 동작. 데모 DB에 부서 단위로 저장되어 같은 부서 계정이 함께 본다 |
| 부서 명단 검증 | 동작. BUDDY가 타 부서 명단 7개를 검사하고 코드를 제안, 포털 "기타 장학생 등재"에서 담당자가 저장 |
| AI 채팅 | 동작. `apps/api/.env`에 `OPENAI_API_KEY`가 있으면 OpenAI 모델이 질문을 이해해 기능을 고르고, 없으면 기본 규칙으로 답한다. 모델에는 건수와 합계만 가고 학생 정보는 가지 않는다 |
| 데모 DB(가상 "머전대학교"의 가짜 데이터) | 만들어짐. `pnpm.cmd demo:build`로 생성, 검증 64개 통과 |
| 로그인 | BUDDY는 "머전대학교 포털 계정으로 계속하기"로 들어간다. 교직원 계정만, 비밀번호 없는 시연용(인증 아님). API가 켜져 있어야 한다 |
| 모의 포털(`/portal`) | 계정 고르기, 역할별 메뉴, 조회 화면 15개, 지출결의서 양식, BUDDY 연계함·장학생 생성·일괄 등록·교직원 계정 추가 |
| 연계 읽기(BUDDY가 포털 자료를 가져옴) | 동작. 장학 담당 계정만, 읽은 건수를 기록 |
| 지역인재 선별(BUDDY의 학생지원팀 메뉴) | 동작. 포털 연계 방식과 엑셀·CSV 파일 방식 |
| BUDDY → 포털 | 동작. 선별 명단을 포털 연계함에 올리고, 포털에서 담당자가 가져오기 → 저장 → 일괄 등록 |
| 지출결의 | 동작. BUDDY가 결의서 초안을 쓰고, 포털에서 담당자가 확인·수정·저장·상신. 결재와 재무팀 지급은 만들지 않음 |
| 계좌 미입력 | 동작. 학과별 묶음과 안내 문안 초안. 학생이 포털에 계좌를 입력하면 목록에서 빠짐 |
| 재처리 | 동작. 국가장학금 금액이 바뀌어 등록금 범위를 넘은 학생의 초과액·계산식·회수 제안. 금액 수정과 마이너스 결의는 포털에서 사람이 |
| 지급 기한 | 동작. 결의별 기한(입금 후 3주), 진행 단계, 막힌 이유 |
| 학기 설정 | 동작. 학과명 매핑·새 장학금 명칭·이수 자료의 초안을 포털로 보내고, 포털에서 담당자가 저장 |
| 변동 알림 | 동작. 포털의 계좌 입력·금액 수정·결의 상신이 BUDDY 화면에 반영됨 |
| 결재·지급 처리, 실제 인증, 실제 AI, 실제 포털 연동 | **없음.** 만들지 않았다 |

- 설계와 구현 순서: [docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md](docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md)
- 근거가 된 인터뷰: [docs/planning/20_장학담당자_인터뷰_정리.md](docs/planning/20_장학담당자_인터뷰_정리.md)
- 지금 화면의 사용법과 한계: [docs/workspace.md](docs/workspace.md)
- 설치·실행·협업: [docs/guides/development.md](docs/guides/development.md)

## 구성

| 위치 | 내용 |
|---|---|
| `apps/web` | Next.js 16 / React 19 / TypeScript / Tailwind 4 / HeroUI 3. BUDDY 화면(`/`)과 모의 포털(`/portal`) |
| `apps/api` | FastAPI / Python 3.14 / uv. 데모 DB(SQLite)의 스키마·생성·검증(`app/demo`)이 있다. 모의 포털 API(`/api/v1/portal`), 연계 읽기(`/api/v1/link`), 지역인재 선별(`/api/v1/buddy`)이 있다 |
| `packages/contracts` | 웹과 API가 함께 쓰는 타입. 지금은 비어 있음 |
| `scripts` | 설치·진단 스크립트와 웹 로직 테스트 |
| `docs` | 기획(`planning`), 개발 안내(`guides`), 화면 조사(`research`), 현재 화면 설명(`workspace.md`) |
| `.devcontainer`, `.github`, `.vscode` | 개발 컨테이너, CI와 PR 양식, 편집기 작업 |

## 빠른 시작 · Windows PowerShell

Git, Node 24, Python 3.14, pnpm 12.9.1, uv 0.12.17이 필요합니다. Docker는 필요 없습니다.

```powershell
git clone https://github.com/buddy-capstone/buddy-workspace.git
cd buddy-workspace
npm.cmd install --global pnpm@12.9.1
python -m pip install --user uv==0.12.17
pnpm.cmd env:setup      # 의존성 설치, 없는 환경파일만 생성
pnpm.cmd env:doctor     # 진단만 함
pnpm.cmd dev:web        # http://localhost:3000
pnpm.cmd demo:build     # 데모 DB 만들기 (처음 한 번)
pnpm.cmd dev:api        # http://localhost:8000/docs
# 모의 포털: http://localhost:3000/portal (API와 웹을 둘 다 켜야 함)
```

Linux와 Dev Container에서는 `pnpm.cmd` 대신 `pnpm`을 씁니다.

## 검증

```powershell
pnpm.cmd test:web        # 웹 로직 테스트
pnpm.cmd typecheck:web
pnpm.cmd lint:web
pnpm.cmd build:web
pnpm.cmd lint:api
pnpm.cmd test:api
pnpm.cmd test:connected  # build:web 뒤에. 웹 프록시 → API 연결 검사
pnpm.cmd demo:build      # 데모 DB를 처음부터 다시 만들고 검증
pnpm.cmd demo:verify     # 데모 DB 검증만
```

CI는 PR과 main push에서 웹 검사와 API 검사를 돌립니다.

## 지키는 것

- 합성자료만 씁니다. 실제 학생자료, 실제 학교 이름·로고, secret을 저장소에 넣지 않습니다.
- AI는 분류·추출·요약·초안만 합니다. 선별·금액·판정은 결정적 코드가 계산하고, 확정은 사람이 포털에서 합니다.
- 구현하지 않은 것(포털 연동, 로그인, 실제 AI)을 구현한 것처럼 설명하지 않습니다.

작업 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.
