<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## BUDDY 웹 현재 상태

개발 기준은 `../../docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md`다. 이 앱에는 BUDDY 화면(`/`)과 모의 포털(`/portal`, 가상 "머전대학교" 통합정보시스템)이 있다. 모의 포털은 계정 고르기, 조회 화면, 지출결의서 양식, 사람이 저장하는 화면(BUDDY 연계함, 장학생 생성, 일괄 등록, 교직원 계정 추가)이 있다. BUDDY는 포털 계정으로 들어가고(`components/portal-gate.tsx`), 포털 자료를 읽어 지역인재 선별을 하고(`components/regional-view.tsx`), 명단을 포털 연계함에 올린다. 지출결의는 `components/voucher-view.tsx`가 초안을 만들어 보내고, 포털의 지출결의서(`portal-app.tsx`의 `VoucherForm`)에서 담당자가 고치고 상신한다.

기본 진입점은 `components/workspace.tsx`다. 어느 부서나 쓰는 공통 업무 공간(문서 드라이브 · 업무 카드 · 캘린더 · AI 채팅)이 바탕이고, 부서 전용 기능이 그 위에 붙는다. 상태와 저장은 `components/workspace-context.tsx`와 `lib/store.ts`(API → 데모 DB)에 모여 있다.

- 업무 카드는 `lib/core/planner.ts`가 만든다: `draftPlan`(문장 → 초안), `revisePlan`(채팅 문장 → 수정), `blankPlan`·`suggestStructure`(직접 작성), `applyPlan`(확인 후 업무·폴더·할 일·일정 생성). 화면은 `components/work-card.tsx` 하나를 초안과 업무 페이지가 같이 쓴다.
- 문서 폴더 고르기는 `lib/core/filing.ts`, 폴더 내려받기는 `lib/zip.ts`다. 새 의존성을 넣지 않고 만들었다.
- 역할·부서·합성 계정은 `lib/core/roles.ts`에 있다. 부서 전용 화면은 `DEPARTMENTS`의 `modules`에 넣어야 메뉴에 나온다.
- 새 장학 기능은 API가 판정하고 웹은 보여 주기만 한다. `regional-view.tsx`는 `/api/backend/buddy/regional/run`을 부르고, 동률 선택, 업로드 파일 만들기, [포털로 보내기](`/api/backend/link/inbox`, 중복 방지 키)만 화면에서 한다. 다음 기능(명단 검증 등)도 같은 방식으로 만든다.
- 타 부서 명단 검증은 `components/roster-view.tsx`다(`/api/backend/buddy/rosters`).
- BUDDY 화면의 모양은 토스처럼 깔끔하게 만든다(2026-12-01 사용자 지시, 저장소 맨 위 `CLAUDE.md` §8). 화면 머리는 `components/ui.tsx`의 `Hero`(핵심 숫자 하나와 그 뜻 한 줄)를 쓰고, 색과 버튼 모양은 `app/globals.css`의 값을 쓴다.
- **한 화면에 일 하나, 버튼 하나(2026-12-02 사용자 지시, 저장소 맨 위 `CLAUDE.md` §8).** 사이드바에는 "장학금"(`scholarship-hub.tsx`) 하나만 있고 일 8개는 그 안에서 연다. 사람이 검토할 것은 파란 버튼, 추천대로 가도 되는 것은 연한 파랑, 끝난 것은 회색 글씨. 표와 상세 설정은 `ui.tsx`의 `Fold` 안에 둔다.
- 공문 → 프로젝트: AI 채팅에 공문을 주면 `workspace-context.tsx`의 `readNotice`가 `/api/backend/buddy/intake`를 불러 업무 카드 초안을 만든다. 업무(`Work`)의 `brief`·`tool`과 업무별 대화(`chats`, `thread`)가 프로젝트를 이룬다. 배분 화면은 `toolRef`가 가리키는 공문으로 돈다.
- AI의 업무 공간 변경: 서버가 `ops` 블록을 주면 `workspace-context.tsx`의 `runOps`가 `lib/core/ops.ts`의 `applyOps`로 실행·저장하고 `done` 블록(실행 결과, 되돌리기)으로 바꿔 보여 준다. 모델에는 기록 id 대신 이름표(W1·T2·E3·F4·D5)가 간다(`workspaceIndex`). 지운 기록은 `deletedAt`으로 숨기고 `alive`로 걸러 낸다. 테스트 `scripts/test-ops.mjs`.
- 학생지원팀의 일 화면은 8개다: `allocation-view`(긴급 배분: 기금 공문 → 배분안 → 포털로, `/api/backend/buddy/allocation`), `regional-view`, `roster-view`, `voucher-view`, `accounts-view`(계좌 미입력), `recheck-view`(재처리), `deadlines-view`(지급 기한), `semester-view`(학기 설정). API 읽기와 포털 변동 확인은 `components/linked.ts`의 `useLinked`를 쓴다. 새 화면은 `lib/core/roles.ts`의 `ViewId`·`ROLES`·`DEPARTMENTS`, `workspace.tsx`의 `NAV`와 본문, `workspace-context.tsx`의 `VIEW_IDS`에 함께 넣는다.
- 이전 장학 화면(`lib/scholarship/`, 화면 3개)은 8단계에서 지웠다. 되살리지 않는다.
- AI 채팅은 먼저 서버(`/api/backend/buddy/assistant`)에 묻는다. 서버는 OpenAI나 Claude 키가 있으면 모델로, 없으면 장학 질문의 키워드 규칙으로 답하고 표·버튼·보내기 카드·업무 카드 설계를 `blocks`로 돌려준다(`components/assistant-blocks.tsx`가 그린다). 서버가 받지 않은 문장은 `lib/core/assistant.ts`의 로컬 규칙과 `draftPlan`이 처리한다. 채팅 머리의 표시(모델 이름 / "AI 꺼짐")는 서버의 `/assistant/status` 그대로다. 자주 쓰는 질문 버튼은 서버의 `/assistant/status`가 자리별로 준다.
- BUDDY의 자리(이름·부서·역할)는 포털 계정에서 온다(`lib/core/roles.ts`의 `seatOf`). 계정 고르기는 시연용이며 인증이 아니다. 화면에서 메뉴를 숨기는 것을 보안으로 설명하지 않는다. 포털 자료의 읽기와 보내기 권한은 API가 검사한다. 업무·문서는 `lib/store.ts`가 API(`/api/backend/buddy/workspace`)를 거쳐 데모 DB에 부서 단위로 저장한다. 처음 여는 부서에는 `lib/core/seed.ts`의 예시가 들어간다.
- BUDDY 화면에 확정·결의·결재·지급 버튼을 만들지 않는다. 포털 원장을 바꾸는 일은 포털 화면(`portal-app.tsx`)의 버튼으로만 하고, 누르기 전에 확인 창을 띄운다. 구분은 `../../docs/planning/21_…` §3.6을 따른다. 사용자가 AI/사용자 중 고르는 일은 `lib/core/types.ts`의 `CHOICES`에 있고 `whoDoes`로 읽는다. 화면 문구는 "AI", "사용자"처럼 짧게 쓰고 부연 설명을 붙이지 않는다. 초대 링크는 같은 부서 계정에서만 열린다.
- 시연 처음으로 되돌리기: `workspace-context.tsx`의 `reset`(프로필 메뉴 · 설정)과 `portal-app.tsx`의 `resetDemo`("시연 초기화")가 `/api/backend/buddy/demo/reset`을 부른다. BUDDY 탭은 다시 볼 때마다 `/demo/state`의 시각을 확인해 바뀌었으면 대화를 비우고 새로 읽는다.
- 웹에서 API를 부를 때는 브라우저가 직접 부르지 않고 `app/api/backend/` 아래의 경로와 `lib/backend.ts`를 거친다.
- 추출 결과의 `decision`은 항상 `null`이다. 상태 전이·권한·금액 판단은 `lib/` 안의 결정적 코드에만 둔다. 컴포넌트에서 직접 상태를 바꾸지 않는다.
- BUDDY 화면은 HeroUI 3 컴포넌트와 Tailwind 유틸리티를 쓴다. 색과 부품 모양은 토스·빗썸을 참고한 값이고 `app/globals.css`에 있다(파랑 `#3182F6`, 흰 바탕, 가는 테두리의 흰 카드 8px 모서리, 표 머리는 옅은 회색 띠). 세부 규칙은 저장소 맨 위 `CLAUDE.md` §8이다. 토글·세그먼트·동그라미 체크는 `components/ui.tsx`의 부품을 쓴다. 화면마다 그 기능에 맞는 구조를 쓴다(`../../docs/workspace.md`의 "화면별 모양").
- 모의 포털은 `app/portal/page.tsx` → `components/portal/portal-app.tsx`와 `portal.module.css`다. 화면의 조건·열·행은 전부 API(`/api/v1/portal/screens/{메뉴}`)가 주고, 웹은 하나의 표 부품으로 그린다. 새 조회 화면은 API의 `app/portal/screens.py`에 더한다. 고른 계정은 `app/api/backend/portal-session`이 httpOnly 쿠키로 기억한다(인증이 아니다).
- 모의 포털 화면은 BUDDY의 색·부품 규칙을 따르지 않는다. 실제 포털의 구조(위쪽 세션 줄, 파란 서비스 띠, 왼쪽 메뉴 트리, 탭, 조회 조건과 표)를 따르고 모든 화면에 "모의 시스템 · 합성자료" 띠를 둔다.
- `lib/` 파일끼리는 `.ts` 확장자를 붙여 import한다(`scripts/test-*.mjs`가 Node로 직접 실행).
- 로직을 바꾸면 `pnpm test:web`을 함께 고친다. 최신 동작과 한계는 `../../docs/workspace.md`에 적는다.
