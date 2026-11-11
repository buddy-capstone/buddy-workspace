# 팀 온보딩 변경의 로컬 검증 · 2026-10-05

> 아래는 온보딩 변경 당시의 검증입니다. 현재 문서함·AI 패널·로컬 폰트의 구현과 실제 실행 검사는 [워크스페이스 기록](web-workspace-validation.md)에 별도로 정리합니다.

작업 브랜치: chore/team-onboarding. 서비스 기능과 데이터베이스 스키마는 변경하지 않았습니다.
기존 Next/FastAPI 동작을 유지하면서 팀 참여 절차와 도구를 추가했습니다.

| 검증 | 결과 |
|---|---|
| env-init/setup/doctor Node 문법 | 모두 통과 |
| Windows env:setup | frozen pnpm/locked uv 성공, 기존 env 보존 |
| Linux Dev Container env:setup | frozen pnpm/locked uv 성공, 기존 env 보존 |
| Windows env:doctor --live | 13개 검사 통과; web/API/Studio 모두 200 |
| Linux env:doctor | 10개 검사 통과; 내부 Docker 응답 확인 |
| 임시 폴더 env 초기화 | 파일 최초 생성 및 반복 실행 후 기존 바이트 보존 확인 |
| 컨테이너 setup.sh | 실행 성공 및 bash -n 통과 |
| JSON/YAML | package/tasks/extensions/Issue 템플릿/CI 파싱 성공 |
| API Ruff/pytest | 통과, 4 passed; 기존 deprecation 경고 1개 |
| Git diff --check | 오류 없음; 기존 CRLF→LF 정규화 안내만 발생 |

pnpm 내장 `setup`/`doctor`와의 충돌을 피하도록 새 명령은 `env:setup`/`env:doctor`로 지정했습니다.
Linux bind mount는 Git의 dubious ownership 오류를 유발하여 컨테이너 초기화에
현재 workspace 경로만 safe.directory로 추가했습니다. wildcard 신뢰는 추가하지 않았습니다.

추가 확인은 해당 변경 PR의 현재 commit에서 web/api/database CI를 확인합니다.
다른 두 팀원의 PC, 실제 Codespaces, Vercel/OAuth와 외부 API 배포는 이 로컬 검증 결과에 포함하지 않습니다.
사용자가 초대한 slavehyeon의 Write 권한 수락을 조회로 확인했습니다.
이후 사용자의 송준혁 참여 완료 안내에 따라 b0h3m3의 Write 및 조직 참여도 확인했습니다.
Codex는 추가 초대를 보내지 않았습니다. 두 팀원의 기기 실행은 아직 미검증입니다.
