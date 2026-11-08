# BUDDY 웹 워크스페이스

> **현재 기본 화면 (2026-11-04):** 인터뷰 전 예상 업무 흐름을 구현한 장학행정 워크스페이스입니다. 대학의 확정된 운영 절차가 아니며 공모전 입상 학과추천 장학금 1종·합성 5건으로 구성했습니다. [현재 사용법과 한계](../../docs/scholarship-workspace.md), [업무 가설·인터뷰 확인표](../../docs/interview-workflow-hypotheses.md), [스타일 분석](../../docs/ui-kit-analysis.md), [보류 기능](../../docs/deferred-features.md)을 참고하세요.

## 현재 화면 실행과 사용

저장소 루트에서 `pnpm.cmd dev:web`를 실행하고 `http://localhost:3000`을 엽니다. 현재 기본 화면은 API·DB 없이 동작합니다.

1. **장학행정 업무함**의 진행 전·진행 중·완료 보드에서 장학금별 카드를 확인합니다. 각 열 안에서 독립적으로 스크롤하며 카드를 누르면 학생 목록, 학생 이름을 누르면 기존 업무 상세가 열립니다. 기본 자료는 장학금 1종·학생 5명입니다.
2. 왼쪽 아래 **프로필 → 계정 → 업무 역할**에서 학생·추천 부서·장학 담당자·결재권자·지급 담당자·감사 담당자를 선택합니다. 프로필과 설정도 이 메뉴에서 변경합니다. 실제 계정 인증이 아닙니다.
3. **접수·검토**에서 건을 열어 예시 필수서류와 원문 근거를 확인합니다. 학생 화면은 예시 학생 A의 수상 증빙 제출을, 추천 부서는 소속 학과의 추천·서류 연결을 중심으로 제공합니다.
4. 장학 담당자는 검토 근거를 남기고 보완·학적 대조·중복수혜 확인·모의 승인 요청을 기록합니다. 결재권자로 전환해 근거를 살핀 뒤 모의 승인 또는 반려를 기록합니다.
5. 지급 담당자는 승인된 명세의 금액·재원·지급 방식을 대조하고 고유 요청번호의 **모의 지급 요청·결과 수신**을 확인합니다. 실제 학교 시스템 요청이나 송금은 실행하지 않습니다.
6. 장학 담당자의 **문서 관리**는 Windows형 폴더 트리와 파일 목록입니다. 새 폴더·이름 변경·이동·휴지통·복원·검색을 지원하며 더블클릭으로 원문과 검토 화면을 엽니다. **처리 이력** 아래 보라색 구분선 다음의 **BUDDY AI**를 누르면 전용 채팅 탭이 열립니다. 업무 AI는 선택한 건의 확인 항목과 다음 인계를 로컬 규칙으로 안내합니다.
7. **프로필 → 도움말 → 운영 정보 보기**에서 미확정인 서류·승인·지급·연계·AI 운영 조건을 봅니다.

원본 파일·문서 메타데이터·업무 상태·처리 사유·모의 이력은 IndexedDB 버전 3에 보관합니다. 이전 localStorage 업무는 최초 실행 시 이전하고 원본 키를 백업으로 남깁니다. 같은 브라우저·origin에서 새로고침 후 다시 읽으며 서버에 공유하지 않습니다. 사이트 데이터를 삭제하면 보관 내용이 소실될 수 있습니다. 업무 역할·필터·열린 화면·대화는 저장하지 않습니다.

AI 모델·OCR·학교 API·서버 DB·로그인·서버 인가·실제 결재·지급·외부 알림은 미구현입니다. 모의 실패·보류 결과를 성공으로 자동 변경하거나 새 지급을 요청하지 않으며 실제 재대조·정정 연계는 후속 구현입니다. 로컬 역할 필터와 중복 모의 요청 방지는 운영 보안이나 회계시스템의 중복 집행 방지를 보장하지 않습니다.

## 현재 화면 코드

- `src/components/scholarship/workflow-workspace.tsx`: 기본 진입점, 역할별 업무함·목록·지급 연계·이력·운영 가정.
- `src/components/scholarship/workflow-case-detail.tsx`: 건별 근거·증빙·모의 처리와 사유.
- `src/components/scholarship/workflow-assistant.tsx`: 역할별 로컬 업무 안내.
- `src/components/scholarship/workflow-board.tsx`: 진행 전·진행 중·완료 장학금 카드와 각 열의 독립 스크롤.
- `src/components/scholarship/student-list.tsx`, `src/lib/scholarship-groups.ts`: 학생 검색·필터·정렬·25/50/100명 페이지와 장학금 집계.
- `src/components/scholarship/account-menu.tsx`, `ai-workspace.tsx`: 로컬 프로필·설정과 전용 AI 채팅 탭.
- `src/components/scholarship/document-explorer.tsx`, `src/lib/document-folders.ts`: 문서 탐색기와 폴더 이동·휴지통·복원.
- `src/lib/scholarship-workflow.ts`: 합성 5건, 상태 전이, 역할별 처리 범위와 예시 규칙.
- `src/lib/workflow-local.ts`: IndexedDB 업무 저장·기존 localStorage 이전·문서 연결.
- `src/components/scholarship/workspace.tsx`, `src/lib/scholarship-documents.ts`: 문서 관리·분류·로컬 보관.
- 각 `workflow-*.module.css`와 `workspace.module.css`: 흰 배경·보라색 주요 동작 중심의 반응형 화면.

검증 명령과 저장 한계는 [현재 워크스페이스 안내](../../docs/scholarship-workspace.md)를 따릅니다. 아래는 이전 범용 화면의 보존 기록이며, 현재 구현 여부를 판단하는 자료로 사용하지 않습니다.

## 이전 범용 화면 — 보존 기록

문서를 중심에 두고 오른쪽 AI 패널에서 업무 요청을 이어가는 Next.js App Router 화면입니다. 장학금은 회의·행사·문서 작성 등 여러 업무 중 하나의 합성 예시입니다. 전체 환경은 [루트 README](../../README.md), 후속 서비스 구현은 [서비스 개발 설명서](../../docs/guides/service-development.md)를 참고합니다.

## 실행

저장소 루트의 서로 다른 PowerShell 터미널에서 실행합니다.

```powershell
pnpm.cmd dev:web
pnpm.cmd dev:api
```

웹: http://localhost:3000. 화면 내 템플릿에는 API·DB가 필요하지 않습니다. 업무 설정 메뉴의 기존 연결 검사에는 API가 필요합니다.

## 화면 구성

- 왼쪽: 업무 메뉴와 내 문서함 탐색.
- 중앙: 문서 검색, 폴더, 목록·카드, 원문 보기 또는 선택한 업무 화면.
- 오른쪽: BUDDY AI 요청, 합성 문서 첨부와 정리 제안. 새 대화·대화 기록·결과 복사·Enter 전송을 지원하며 화면을 이동해도 상태를 유지합니다.
- 1150px 이하: AI 열기 버튼으로 패널을 여닫습니다. 모바일 메뉴는 별도로 제공합니다.

| 메뉴 | 현재 동작 |
|---|---|
| 내 문서함 · 기본 화면 | 이름 검색, 폴더 이동·돌아가기, 형식·정렬, 목록/카드 전환, 문서 선택·원문 보기, AI 요청에 첨부 |
| 홈 | 최근 문서와 예시 일정 |
| 업무 모음 | 회의·행사·장학 합성 시나리오를 AI 패널에 연결 |
| 캘린더와 조율 | 2026년 월 이동·목록·날짜 선택, 원문의 일정 후보, 가상 3인의 가능 시간 비교와 회의 후보 추가 |
| 문서 작성 | 요약·안내문·보고서 템플릿, 본문 편집, 문서함에 사본 추가, UTF-8 TXT 내려받기 |
| 정리 제안 | 업무·하위 폴더 이름 편집, 문서 구조 제안, 화면 내 폴더 생성·첨부 문서 분류 |
| 장학 업무 예시 | 기존 합성 신청 6건의 검색·상태 필터·표/보드·상세·체크리스트 |
| 업무 설정 | 기존 Next 프록시 → FastAPI health·고정 장학 템플릿 미리보기 |

## 데모의 실제 처리 범위

AI 패널은 모델 호출 없이 브라우저에서 고정 템플릿을 구성합니다. 자유 입력은 요청 문구로 보존하며, 임의 자연어의 의도를 AI로 분석하지 않습니다. 합성 TXT 원문에서 확인된 목적·결정·준비 문서를 정리하고 명시된 날짜·시각만 일정 후보로 표시합니다. 추가 작성 지시는 초안에 메모로 포함합니다.

초기 문서 3건은 원문이 있는 합성 TXT입니다. 실제 기기 파일 업로드·PDF/Word/Excel 원문 파싱은 제공하지 않습니다. 형식 필터는 후속 파일 유형을 고려한 UI입니다. 기존 장학 문서 메타데이터 예시도 보존되어 있습니다.

문서·폴더·일정·대화 기록·편집 상태는 현재 페이지의 React 상태에만 보관합니다. 새로고침하면 초기화됩니다. 문서함에 추가한 사본은 영구 저장이 아니며, 내용을 유지하려면 TXT로 내려받습니다. 문서 편집을 유지한 채 메뉴를 이동할 수 있고, 새 템플릿으로 바꿀 때 교체 체크를 요구합니다.

가능 시간 체크와 회의 후보는 합성 시뮬레이션입니다. 실제 참석 확정·초대·외부 캘린더 연결은 없습니다. 폴더 제안은 화면 내 분류만 바꾸며 사용자 기기의 파일을 변경하지 않습니다.

ChatGPT API와 요청별 이용 요금은 추후 연결 예정으로 표시합니다. 현재 모델 호출·결제·과금·로그인·기관별 권한·업무 DB 저장·승인 실행은 구현하지 않았습니다. 합성자료 외 문서를 취급하는 업로드·저장 기능은 인증과 저장소 권한을 갖춘 비공개 환경에서 별도로 구현해야 합니다.

## 시각 스타일

`src/app/design-tokens.css`의 공통 간격·타이포와 `src/app/globals.css`의 작업 공간 스타일을 사용합니다. 제공된 Kakao 스타일 CSS에서 밝은 바탕, 흰 카드, 노란 주요 동작, 둥근 모서리와 짧은 반응 효과를 참고했습니다. 원격 폰트 import 없이 로컬 Pretendard와 JetBrains Mono를 유지합니다. 폰트 출처·라이선스는 [폰트 README](src/app/fonts/README.md)를 확인합니다.

## 코드와 협업 영향

- `src/components/workspace.tsx`: 문서 중심 레이아웃, 지속 AI 패널, 화면 내 공유 상태.
- `src/components/assistant-panel.tsx`: 합성 첨부, 요청·정리 제안, 화면 내 대화 기록.
- `src/components/document-library.tsx`: 문서 탐색·선택·원문·내려받기.
- `src/components/workspace-tools.tsx`: 캘린더·시간 조율·작성·폴더 정리.
- `src/components/scholarship-example.tsx`: 기존 장학 신청·검토 UI 보존.
- `src/components/work-profile-preview.tsx`: 기존 API 계약의 미리보기.
- `src/lib/assistant-demo.ts`: 합성 원문, 템플릿과 일정 후보 구성.
- `src/lib/demo-workspace.ts`: 기존 합성 신청과 문서 메타데이터.
- `src/app/globals.css`: 드라이브 형태의 문서·AI 배치와 모바일 화면.
- `src/app/design-tokens.css`: 모든 시각 스타일의 공통 토큰.
- `src/app/layout.tsx`, `src/app/fonts/`: 로컬 폰트 적용과 배포 라이선스.

공유 API 계약·Python 모델·migration·lockfile·CI 설정은 변경하지 않았습니다. `scripts/test-connected.mjs`는 첫 화면 확인 문구를 내 문서함·BUDDY AI로 갱신했습니다. 웹/UX 리뷰 담당은 노예현, 연결 검사 변경 리뷰 담당은 노예현·송준혁입니다.

## 검증

```powershell
pnpm.cmd lint:web
pnpm.cmd typecheck:web
pnpm.cmd build:web
pnpm.cmd test:connected
```

연결 검사는 build 이후 테스트 전용 3107/8107 포트를 사용하며 DB를 변경하지 않습니다. Windows 제한 환경에서 uv 캐시 쓰기가 막히면 임시 캐시 경로와 기존 가상환경을 사용하고, 임시 서버 종료에 프로세스 제어 권한이 필요할 수 있습니다.

브라우저에서는 문서 선택→AI 첨부→템플릿 제안→초안 편집·화면 내 사본 추가, 폴더 이동·빈 검색·분류 적용, 캘린더 조율, 기존 장학 상세, 모바일 메뉴·AI 패널과 메뉴 이동 후 편집 유지 흐름을 확인합니다.
