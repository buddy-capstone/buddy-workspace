<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## BUDDY 웹 현재 상태

기본 진입점은 `components/workspace.tsx`다. 문서·업무 워크스페이스(업무 등록 → 계획 → 승인 → 폴더·카드·일정)가 바탕이고 장학 모듈(`lib/scholarship/`, `components/scholarship-view.tsx`, `case-workbench.tsx`)이 그 위에 있다. 상태와 저장은 `components/workspace-context.tsx`와 `lib/store.ts`(IndexedDB)에 모여 있다.

- 기획 기준은 `docs/planning/10`(학생지원팀용 축소 명세)이다. 역할은 장학 담당자·학생지원팀장·시스템 관리자·AI 서비스 4종이고, 결재선·승인·반려·지급·환수 기능은 만들지 않는다. 줄이기 전 내용은 `docs/planning/11`에 있다.
- 로그인·서버 인가·서버 DB는 없다. 결재와 지급은 프로그램 밖이다. 역할별 화면 제한을 보안으로 설명하지 않는다.
- 실제 모델은 AI 채팅의 Ollama 방식(`components/ollama-chat.tsx` → `app/api/backend/agent`)뿐이다. 기본 꺼짐이고 API 고정 합성 5건만 본다. 그 외 AI 기능은 로컬 규칙이다.
- 계획 만들기(`lib/core/planner.ts`)와 문서 분류·추출(`lib/scholarship/extract.ts`)은 로컬 규칙이다. 추출 결과의 `decision`은 항상 `null`이다.
- 상태 전이·권한·금액 판단은 `lib/scholarship/model.ts`와 `rules.ts`에만 둔다. 컴포넌트에서 직접 상태를 바꾸지 않는다.
- UI는 HeroUI 3 컴포넌트와 Tailwind 유틸리티를 쓴다. 색은 흰색·회색에 BUDDY 보라(`--accent`)만 쓰고, 화면에는 핵심만 넣는다.
- `lib/` 파일끼리는 `.ts` 확장자를 붙여 import한다(`scripts/test-*.mjs`가 Node로 직접 실행).
- 로직을 바꾸면 `pnpm test:web`을 함께 고친다. 최신 동작과 한계는 `../../docs/workspace.md`에 적는다.
