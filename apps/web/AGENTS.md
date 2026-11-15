<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## BUDDY 웹 현재 상태

기본 진입점은 `components/workspace.tsx`다. 어느 부서나 쓰는 공통 업무 공간(문서 드라이브 · 업무 카드 · 캘린더 · AI 채팅)이 바탕이고, 부서 전용 기능(학생지원팀의 장학 `lib/scholarship/`, `components/scholarship-view.tsx`, `approvals-view.tsx`, `case-workbench.tsx`)이 그 위에 붙는다. 상태와 저장은 `components/workspace-context.tsx`와 `lib/store.ts`(IndexedDB)에 모여 있다.

- 업무 카드는 `lib/core/planner.ts`가 만든다: `draftPlan`(문장 → 초안), `revisePlan`(채팅 문장 → 수정), `blankPlan`·`suggestStructure`(직접 작성), `applyPlan`(확인 후 업무·폴더·할 일·일정 생성). 화면은 `components/work-card.tsx` 하나를 초안과 업무 페이지가 같이 쓴다.
- 문서 폴더 고르기는 `lib/core/filing.ts`, 폴더 내려받기는 `lib/zip.ts`다. 새 의존성을 넣지 않고 만들었다.
- 역할·부서·합성 계정은 `lib/core/roles.ts`에 있다. 부서 전용 화면은 `DEPARTMENTS`의 `modules`에 넣어야 메뉴에 나온다.
- 장학 기획 기준은 `docs/planning/10`(학생지원팀용 축소 명세)이다. 결재선·승인·반려·지급·환수 기능은 만들지 않는다. 줄이기 전 내용은 `docs/planning/11`에 있다.
- 로그인·서버 인가·서버 DB는 없다. 역할별 화면 제한을 보안으로 설명하지 않는다. 초대 링크는 같은 브라우저 안에서만 열리므로 실제 공유로 설명하지 않는다.
- 실제 모델은 AI 채팅의 Ollama 방식(`components/ollama-chat.tsx` → `app/api/backend/agent`)뿐이다. 기본 꺼짐이고 API 고정 합성 5건만 본다. 그 외 AI 기능은 로컬 규칙이다.
- 추출 결과의 `decision`은 항상 `null`이다. 상태 전이·권한·금액 판단은 `lib/scholarship/model.ts`와 `rules.ts`에만 둔다. 컴포넌트에서 직접 상태를 바꾸지 않는다.
- UI는 HeroUI 3 컴포넌트와 Tailwind 유틸리티를 쓴다. 색과 부품 모양은 Apple iOS and iPadOS 26 키트(Figma 파일 `yXO3G7WordsZZ6TnoJgB7i`에 연결된 라이브러리)를 따르고 값은 `app/globals.css`에 있다(파랑 `#0088FF`, 회색 바탕 위 흰 26px 카드, iOS 토글·세그먼트). 화면마다 그 기능에 맞는 구조를 쓴다(`../../docs/workspace.md`의 "화면별 모양").
- `lib/` 파일끼리는 `.ts` 확장자를 붙여 import한다(`scripts/test-*.mjs`가 Node로 직접 실행).
- 로직을 바꾸면 `pnpm test:web`을 함께 고친다. 최신 동작과 한계는 `../../docs/workspace.md`에 적는다.
