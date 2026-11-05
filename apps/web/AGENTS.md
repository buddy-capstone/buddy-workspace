<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## BUDDY 웹 현재 상태

기본 진입점은 `components/scholarship/workflow-workspace.tsx`다. 인터뷰 전 예상 구조로 학과추천 장학금 1종·합성 5건을 추천·보완·검토·모의 승인·지급 결과까지 연결하고, 6개 역할의 화면을 시연한다. 업무 상태·사유·이력은 localStorage, 기존 `components/scholarship/workspace.tsx` 문서 관리의 원본·메타데이터는 IndexedDB에 저장한다. 분류·채팅은 로컬 규칙 기반이며 실제 AI·학교 API·서버 인증/인가·서버 DB·실제 승인과 지급은 미구현이다. 역할별 화면 제한을 실제 보안으로 설명하지 않는다. 새 스타일은 `workflow-*.module.css`와 `workspace.module.css`에 격리한다. 최신 동작·한계는 `../../docs/scholarship-workspace.md`, 미확정 사항은 `../../docs/interview-workflow-hypotheses.md`, 보류 기능은 `../../docs/deferred-features.md`를 참고한다.

아래는 보존된 이전 범용 화면의 기록이다.

문서함과 오른쪽 AI 패널을 중심으로 회의·행사·장학 예시를 제공한다. 합성 첨부·템플릿·사본·일정은 화면 내 상태이며 실제 AI 호출·업로드·영구 저장이 아니다.
현재 화면과 검증은 `../../docs/web-workspace-validation.md`, 조작은 `README.md`에 기록한다. 시각 토큰은 `src/app/design-tokens.css`, 폰트와 라이선스는 `src/app/fonts/`에 있다.
