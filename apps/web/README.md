# BUDDY 웹

BUDDY 화면(공통 업무 공간과 부서 전용 기능)이 있는 Next.js 앱입니다. 모의 포털(`/portal`)도 이 앱 안에 있습니다. 두 화면 모두 API(`apps/api`)가 켜져 있어야 동작합니다. 사용법과 구현 범위는 [docs/workspace.md](../../docs/workspace.md), 설계는 [docs/planning/21](../../docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md)을 봅니다.

## 실행 (저장소 맨 위에서)

Windows PowerShell은 `pnpm.cmd`, Linux·Dev Container는 `pnpm`입니다.

```powershell
pnpm.cmd demo:build     # 데모 DB가 없을 때 한 번
pnpm.cmd dev:api        # http://127.0.0.1:8000
pnpm.cmd dev:web        # http://localhost:3000 (BUDDY), /portal (모의 포털)
pnpm.cmd test:web
pnpm.cmd typecheck:web
pnpm.cmd lint:web
pnpm.cmd build:web
```

## 코드 위치

```
src/
├─ app/            layout, page, globals.css, portal(모의 포털), api/backend(웹 서버 → API 전달)
├─ components/     workspace(앱 틀), workspace-context(상태·동작), 화면별 *-view, scholarship-hub, work-card, ui, portal/(모의 포털)
└─ lib/
   ├─ core/        types, roles, planner(업무 카드), filing, assistant(채팅 답), dates, calendar, seed
   ├─ documents.ts, zip.ts, store.ts(API → 데모 DB 저장), backend.ts(API 전달)
public/            파일 아이콘, 부품 이미지
```

작업 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.
