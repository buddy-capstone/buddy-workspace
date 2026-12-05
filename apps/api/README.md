# BUDDY API
> `/api/v1/buddy/intake`: 공문 한 건을 읽어 프로젝트 초안을 준다(`POST`), 프로젝트로 만들 수 있는 기금 공문 목록(`GET /notices`). 테스트 `tests/test_intake.py`.

FastAPI 앱입니다. 데모 DB(가상 "머전대학교"의 가짜 데이터)의 스키마·생성·검증이 `app/demo`에 있고, 모의 포털의 조회 API가 `/api/v1/portal`에, BUDDY가 포털 자료를 읽는 연계 계층이 `/api/v1/link`에, 지역인재 선별이 `/api/v1/buddy`에 있습니다. BUDDY가 명단을 포털 연계함에 올리는 것은 `POST /api/v1/link/inbox`(`app/link/inbox.py`)이고, 포털에서 사람이 누르는 가져오기·저장·일괄 등록·계정 추가는 `app/portal/writes.py`에 있습니다. BUDDY 쪽 코드는 `portal_*` 표에 쓰지 않습니다. 설계는 [docs/planning/21](../../docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md)의 §5~§10을 봅니다.

## 실행 (저장소 맨 위에서)

```powershell
pnpm.cmd dev:api    # http://localhost:8000/docs
pnpm.cmd lint:api
pnpm.cmd test:api
pnpm.cmd build:api
pnpm.cmd demo:build    # apps/api/.data/demo.sqlite3 를 처음부터 다시 만들고 검증
pnpm.cmd demo:verify   # 검증만
```

- 환경파일은 `apps/api/.env`입니다. `DATA_MODE`는 `synthetic`만 허용합니다.
- 스마트 앱 컨트롤이 켜진 Windows에서는 `uv run --project apps/api python -m pytest apps/api/tests -q`처럼 `python -m`으로 실행합니다.

## 코드 위치

```
app/
├─ main.py        앱과 CORS
├─ cli.py         패키지 진입점(`uv run --project apps/api api`)
├─ core/          config(환경 설정), db(데모 DB 연결), errors(공통 오류 규격)
├─ routers/       경로: health, portal, buddy(link와 buddy)
├─ demo/          데모 DB: schema(표 정의), generate(생성), verify(검증 67개)
├─ portal/        모의 포털 조회 화면 정의(조건·열·쿼리·부서 범위), 지출결의서
├─ link/          연계 읽기 R1~R9, 연계함 W1~W3, 변동 알림 E1~E4. BUDDY가 포털 자료에 닿는 유일한 곳
├─ buddy/         BUDDY 기능: regional(지역인재 선별 규칙), files(엑셀·CSV 읽기). portal_* 표를 직접 조회하지 않음
├─ models/        요청·응답 모델이 들어갈 자리
└─ services/      포털 연계 계층과 규칙이 들어갈 자리
tests/            pytest
```

DB 파일은 Git에 넣지 않습니다. 새로 받은 저장소에서는 `demo:build`를 먼저 돌립니다. 다시 만들면 화면에서 바꾼 내용은 사라집니다. 같은 씨앗값이면 항상 같은 DB가 나옵니다. 서버를 켠 채로 되돌리려면 `POST /api/v1/buddy/demo/reset`(교직원 계정, 화면의 "시연 처음으로 되돌리기" 버튼)을 씁니다. 되돌린 시각은 `GET /api/v1/buddy/demo/state`가 줍니다.
