# BUDDY 웹

공통 업무 공간(문서 드라이브 · 업무 카드 · 캘린더 · AI 채팅)과 학생지원팀 장학 기능의 합성자료 데모입니다. 사용법과 구현 범위는 [docs/workspace.md](../../docs/workspace.md)에 있습니다.

## 실행 (저장소 루트에서)

```powershell
pnpm.cmd dev:web        # http://localhost:3000
pnpm.cmd test:web
pnpm.cmd typecheck:web
pnpm.cmd lint:web
pnpm.cmd build:web
```

API와 DB 없이 동작합니다. `/api/backend/*` 프록시 경로만 FastAPI를 호출하며 `pnpm.cmd test:connected`로 확인합니다.

## 구성

- Next.js 16 · React 19 · Tailwind 4 · HeroUI 3.2.7
- `src/components/workspace.tsx`: 진입점과 앱 틀
- `src/components/workspace-context.tsx`: 상태, 저장, 모든 동작
- `src/components/*-view.tsx`, `case-workbench.tsx`: 화면 · `work-card.tsx`: 업무 카드(초안과 업무 페이지가 함께 씀)
- `src/lib/core/`: 업무 카드 초안·수정·생성(`planner.ts`), 폴더 고르기(`filing.ts`), AI 채팅 응답(`assistant.ts`), 역할·부서·합성 계정(`roles.ts`), 날짜, 타입
- `src/lib/scholarship/`: 상태 전이, 규칙 판정, 추출, 명단 반입, 시드 · `src/lib/documents.ts`, `zip.ts`: 문서 기록·미리보기 종류, 폴더 zip
- `src/lib/store.ts`: IndexedDB (`buddy-workspace-v4`)
- `src/app/globals.css`: HeroUI 테마. Apple iOS and iPadOS 26 키트(Figma 파일 `yXO3G7WordsZZ6TnoJgB7i`에 연결된 라이브러리)의 Light 색 값
- 글꼴: 시스템 글꼴 (Segoe UI·맑은 고딕 / SF·Apple SD Gothic Neo). 따로 내려받지 않음

## 한계

로그인, 서버 인가, 서버 DB, OCR, 한글·Office 미리보기, 실제 결재·지급은 없습니다. 역할·부서 전환은 화면 미리보기이고 데이터는 이 브라우저에만 저장됩니다. 초대 링크도 같은 브라우저 안에서만 열립니다. 합성자료만 사용합니다.
