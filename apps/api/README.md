# BUDDY API

루트 README의 설치·실행·검증 절차를 사용합니다.
실행: `uv run --project apps/api uvicorn app.main:app --app-dir apps/api --reload`
환경 파일: `apps/api/.env`. `/health`는 DB 없이 `{ "status": "ok" }`를 반환합니다.
설치 패키지는 `app`을 포함합니다. 기존 `src/api` 초기 샘플은 보존되어 있지만
현재 패키지 진입점은 `app.cli:main`입니다.
