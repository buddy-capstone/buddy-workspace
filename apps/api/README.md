# BUDDY API

루트 README의 설치·실행·검증 절차를 사용합니다.
실행: `uv run --project apps/api uvicorn app.main:app --app-dir apps/api --reload`
환경 파일: `apps/api/.env`. `/health`는 DB 없이 `{ "status": "ok" }`를 반환합니다.
설치 패키지는 `app`을 포함합니다. 기존 `src/api` 초기 샘플은 보존되어 있지만
현재 패키지 진입점은 `app.cli:main`입니다.

현재 업무 endpoint는 `POST /work-profiles/preview`입니다. role `intake`/`review`, 문서 종류 `application`/`enrollment`/`transcript`, ai_mode `metadata_only`/`read_organize`를 검증하고 고정 합성 초안을 반환합니다. 웹은 업무 설정 메뉴에서 Next의 고정 프록시로 이 endpoint와 health를 호출합니다.

문서함·오른쪽 AI 패널·작성·폴더·일정은 브라우저의 합성 템플릿입니다. 범용 요청이나 파일을 이 API에 전달해 실제 AI 분석·업로드·저장을 하는 구조는 아직 없습니다. 로그인·DB 업무 저장·승인 실행·과금도 후속 범위입니다. [워크스페이스 기록](../../docs/web-workspace-validation.md)을 확인합니다.
