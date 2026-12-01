# BUDDY 웹

BUDDY 화면(공통 업무 공간과 부서 전용 기능)이 있는 Next.js 앱입니다. 모의 포털도 이 앱 안에 들어갈 예정입니다. 사용법과 구현 범위는 [docs/workspace.md](../../docs/workspace.md), 설계는 [docs/planning/21](../../docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md)을 봅니다.

## 실행 (저장소 맨 위에서)

```powershell
pnpm.cmd dev:web        # http://localhost:3000
pnpm.cmd test:web
pnpm.cmd typecheck:web
pnpm.cmd lint:web
pnpm.cmd build:web
```

## 코드 위치

```
src/
├─ app/            layout, page, globals.css, api/backend(웹 서버 → API 전달)
├─ components/     workspace(앱 틀), workspace-context(상태·동작), 화면별 *-view, work-card, ui
└─ lib/
   ├─ core/        types, roles, planner(업무 카드), filing, assistant(채팅 답), dates
   ├─ scholarship/ 이전 장학 로직(교체 예정)
   ├─ documents.ts, zip.ts, store.ts(IndexedDB), backend.ts(API 전달)
public/            파일 아이콘, 부품 이미지
```

작업 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.
