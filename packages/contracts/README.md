# Shared contracts

현재 `work-profile.ts`에 합성 장학 WorkProfile 미리보기의 `DocumentType`, `PreviewRequest`, `PreviewResponse` 타입이 있습니다. 웹의 `@buddy/contracts`는 `apps/web/tsconfig.json`의 경로 별칭으로 이 파일을 참조합니다. 독립 package.json이나 자동 생성 코드는 아직 없습니다.

서버 런타임 검증은 `apps/api/app/routers/work_profiles.py`의 Pydantic 모델이 담당합니다. 계약을 바꿀 때 TypeScript·Python 모델·연결 검사를 함께 맞추고 웹/서버/AI 담당자가 검토합니다.

문서함·AI 패널·작성·폴더·일정의 화면 전용 타입은 `apps/web/src/lib/`에 있습니다. 이들은 서버 저장 계약이나 인증·권한 증명이 아닙니다. [현재 구현·검증](../../docs/web-workspace-validation.md)을 참고합니다.
