# BUDDY 개발 설명서 시작점

기준일: 2026-10-06. 이 설명서는 현재 저장소의 구현과 확인된 환경을 기준으로 작성했다.
계정별 사용량, 서비스 요금제와 UI는 달라질 수 있다. 무료 조건을 확인할 수 없는 클라우드 작업은 진행하지 않는다.

## 1. 어떤 문서를 읽나

| 지금 하려는 일 | 문서 | 읽고 나면 가능한 일 |
|---|---|---|
| 팀원 Windows에 아무것도 설치되지 않음 | [팀원 PC 설치·실행 검증](team-pc-setup.md) | 각자 설치, clone, 컨테이너, Codex 로그인, 웹/API/DB 실행, 첫 PR |
| Vercel이 왜 미연결인지, 향후 어떻게 연결할지 | [Preview와 Vercel](preview-and-vercel.md) | 현재 무료 공유 사용, 향후 배포 준비·검증·롤백 |
| 실제 로그인·DB 저장·AI 기능을 개발하려 함 | [서비스 기능 개발](service-development.md) | 단계별 계약·권한·DB·AI·통합 작업과 완료 조건 설계 |
| 매일 어디서 개발하고 무엇을 켜는지 궁금함 | [개발 위치·연결 구조·Codex](development-and-codex.md) | 작업 시작/종료, 실행 구조, Git 반영, Codex 요청·인수인계 |
| 현재 문서함·AI 패널과 검증 범위를 확인하려 함 | [워크스페이스 구현·검증](../web-workspace-validation.md) | 화면 내 템플릿과 실제 서비스의 차이, 시각 토큰, 실행한 검사 |

처음 참여한 팀원은 설치 설명서 → 개발/Codex 설명서 → 담당 기능 개발 설명서 순서로 읽는다.
이미 준비된 전지민은 기존 도구를 재설치하지 않고 개발/Codex 설명서부터 읽는다.
Vercel 문서의 조건부 배포 절차는 지금 실행하는 설치 지시가 아니다.

## 2. 현재 완료와 남은 일

| 항목 | 상태 | 판정 근거 |
|---|---|---|
| 전지민 로컬 환경 | 검증 완료 | 웹/API/로컬 Supabase, Dev Container 검사 |
| GitHub 협업 기반 | 구성 완료 | private monorepo, 역할·CODEOWNERS·PR 양식·CI·보드 |
| 웹 → FastAPI 연결 | 구현·검증 완료 | health와 합성 WorkProfile 미리보기, 연결 통합 테스트 |
| 문서함·오른쪽 AI 패널 | 합성 화면 구현·검증 | 문서 선택·템플릿·작성·폴더·일정, 화면 내 상태만 유지 |
| 시각 스타일·폰트 | 구현·검증 완료 | 공통 CSS 토큰, 로컬 Pretendard·JetBrains Mono, 데스크톱·모바일 확인 |
| Codespaces 합성 웹 공유 | 검증 완료 | 웹 3000 공개, API/DB 비공개, 재시작 자동 서버 실행 검증 |
| 노예현·송준혁 PC | 각자 검증 필요 | 저장소 참여 완료와 PC 설치 완료는 별도 |
| Vercel 자동 Preview | 무료 방침에 따라 보류 | private 조직 저장소의 Hobby 직접 연결 제약 |
| 실제 AI/로그인/업무 DB 저장 | 후속 기능 개발 | 현재 미리보기는 저장 없는 고정 합성 템플릿 |

현재 공유 Codespace는 임시 환경이다. 무료 사용량이 없거나 중지·삭제되면 URL도 실행되지 않는다.
문서를 Git에 넣었다는 것은 팀원이 clone/pull해 같은 문서를 읽을 수 있다는 뜻이며, 팀원 PC가 자동 설치되는 뜻은 아니다.

## 3. 공통 용어

| 용어 | 뜻 |
|---|---|
| 저장소 / repository | 코드·설명서·변경 이력을 보관하는 Git 프로젝트 |
| clone | GitHub 저장소를 내 PC에 처음 복사 |
| branch | 다른 사람의 작업과 분리해 수정하는 작업 흐름 |
| commit | 선택한 파일 변경을 로컬 Git 이력으로 기록 |
| push | 로컬 commit을 GitHub로 전송 |
| PR | 작업 브랜치를 main에 합치기 전 검토·CI를 받는 요청 |
| merge | 검토된 PR의 변경을 main에 합침 |
| pull | 원격 변경을 현재 로컬 브랜치에 가져와 반영 |
| CI | GitHub가 별도 임시 환경에서 실행하는 자동 검사 |
| Dev Container | Docker 안에 고정 도구를 준비한 개발환경 |
| Codespace | GitHub 클라우드에서 실행하는 별도 개발환경 |
| Preview | 구현 중인 화면을 확인하는 실행 URL |
| migration / seed | DB 구조 변경 기록 / 가상 초기 데이터 |
| 인증 / 인가 | 사용자가 누구인지 확인 / 그 사용자가 할 수 있는 작업 확인 |
| RLS | DB 행마다 조회·변경 권한을 제한하는 정책 |
| 계약 / schema | 요청·응답·데이터가 따라야 하는 형태와 제한 |

## 4. 팀과 저장소

- GitHub: https://github.com/buddy-capstone/buddy-workspace
- 보드: https://github.com/orgs/buddy-capstone/projects/1 → `개발 보드`
- 전지민 `aksen1351`: AI·규칙·평가. 노예현 `slavehyeon`: 프런트·UX. 송준혁 `b0h3m3`: 서버·통합·QA.
- 소스와 규칙은 Git으로 공유한다. 각자의 대화 이력, 로그인, PC, DB는 자동 공유되지 않는다.
- 루트 [AGENTS.md](../../AGENTS.md)는 다른 팀원의 Codex에도 전달되는 공통 작업 지침이다.
