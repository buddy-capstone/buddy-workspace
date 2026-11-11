# 개발 화면 공유와 Preview 준비안

현재 로컬 화면은 문서함·오른쪽 AI 패널의 범용 합성 워크스페이스입니다. [화면 구현·검증](web-workspace-validation.md)을 확인합니다. Git push만으로 아래 공유 Codespace의 코드나 실행 화면이 갱신되지는 않습니다.

> 자세한 무료 운영·재시작·Vercel 조건부 연결·검증·롤백 절차는 [상세 Preview 설명서](guides/preview-and-vercel.md)를 따릅니다.

기준일: 2026-10-06. Codespaces 합성 데모는 검증됐고 Vercel 유료 연결은 보류했습니다.
합성자료만 사용하고 개인 기기나 프로젝트를 공개로 전환해 제약을 우회하지 않습니다.
사용자 비용 방침: 가능한 무료로 운영하며 유료가 필요하면 비용과 이유를 먼저 고지합니다.
유료 플랜·호스팅은 추가하지 않았습니다. 본인 개인 사용량의 2코어 Codespace를 생성했고
사용자가 화면·API 정상 응답을 확인했습니다. 합성 웹 데모의 3000만 공개를 승인했고
로그인 없는 HTTPS 요청도 검증했습니다. 상세 증거와 URL은 [연결 기록](connected-development.md)에 있습니다.

## 비용을 추가하지 않는 기본 경로

개발은 각자의 로컬 Dev Container + 독립 Supabase를 기본으로 합니다.
GitHub PR과 CI로 변경을 공유하고 UI는 스크린샷·영상·화면 공유로 검토합니다.
실시간 URL과 상시 Preview는 필요할 때 계정·비용·공개 범위를 합의한 뒤 추가합니다.

GitHub Free 조직의 private repo Codespaces는 접근권한 있는 사용자가 개인 비용으로 생성할 수 있습니다.
개인 계정의 포함 사용량·예산을 먼저 확인하고 실제 생성은 본인 로그인 상태에서 합니다.
GitHub 개인 Free의 포함량은 월 120 core-hours와 15 GB-month입니다.
2-core 기준 실행 시간은 60시간에 해당하지만, 실제 남은 양은 본인 계정의 사용량을 확인해야 합니다.
DB/Docker 이미지도 저장량을 사용하므로 UI 공유가 목적이면 DB 검증은 로컬에 유지합니다.
실제 Codespaces 웹·API 실행은 검증됐습니다. 개인 무료 잔여량은 본인 Billing에서 확인합니다.
결제수단이 없다는 사용자 확인을 받고 생성했으며, 결제수단·추가 과금은 활성화하지 않았습니다.
[공식 포함 사용량과 과금 설명](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).
Codespace는 사용 후 중지하고, 더 이상 필요 없는 인스턴스는 저장하지 않은 변경을 push한 후 삭제합니다.
포트는 private로 유지합니다. 조직 내부 공유 포트는 Team/Enterprise 조건입니다.
무료 조직에서 공개 공유가 필요하면 별도 승인 후 합성 웹 데모의 3000만 Public으로 전환합니다.
인증·포트 공개 범위를 완화하는 대신 화면 공유를 사용할 수 있습니다.
[공식 Codespaces 접근·비용 설명](https://docs.github.com/en/codespaces/managing-codespaces-for-your-organization/enabling-or-disabling-github-codespaces-for-your-organization).

## Vercel 선택 전에 확인할 점

Vercel Hobby는 비공개 GitHub 조직 저장소를 가져올 수 없습니다. 사용자 선택에 따라 유료 연결을 보류합니다.
팀의 3인 PR 자동 Preview 목표를 무료 Hobby만으로 달성한다고 약속하지 않습니다.
유료 팀 사용 여부/교육 지원 여부를 직접 확인하거나 로컬 리뷰 경로를 유지합니다.
저장소 공개 전환이나 다른 사람 명의의 commit으로 제한을 우회하지 않습니다.
[공식 private 저장소 협업 조건](https://vercel.com/docs/deployments/troubleshoot-project-collaboration).

사용자가 계정·플랜을 선택하고 GitHub App/OAuth를 승인한 뒤 다음 값으로 프로젝트를 준비합니다.

| 설정 | 값 / 확인 조건 |
|---|---|
| 저장소 | buddy-capstone/buddy-workspace |
| Framework | Next.js |
| Root Directory | apps/web |
| Production branch | main |
| Package manager | 루트 packageManager와 lockfile의 pnpm 12.9.1 |
| Build | Next.js build; 루트 workspace 의존성 접근과 frozen 설치 로그 확인 |
| Preview 환경변수 | 서버 전용 API_INTERNAL_BASE_URL에 배포된 합성 개발 API의 HTTPS URL |
| 서버 키 | 브라우저 NEXT_PUBLIC_*에 넣지 않음 |
| 접근 통제 | 해당 플랜의 Deployment Protection/팀 접근 설정 확인 |

현재 웹은 Next.js 프록시를 통해 FastAPI 업무 설정 미리보기를 요청하고 응답을 표시합니다.
합성 템플릿 응답만 구현했으며 AI 실행·로그인·DB 저장은 후속 범위입니다.
[연결 실행·검증 및 Codespaces 절차](connected-development.md)를 따릅니다.
호스팅 전용 설정이나 실제 secret를 저장소에 추가할 필요는 없습니다.
[Vercel monorepo 설정](https://vercel.com/docs/monorepos),
[Git 기반 배포](https://vercel.com/docs/git).

## API/DB 연결과 CORS

외부 Preview 브라우저에서 `localhost:8000`은 사용자의 기기를 가리킵니다.
공유 API를 운영한다면 독립된 합성 전용 API와 DB, 접근통제, 사용량 제한이 먼저 필요합니다.
API의 `API_CORS_ORIGINS`는 실제 허용할 웹 origin을 JSON 배열로 명시합니다.
credential 허용 상태에서 광범위한 wildcard로 모든 origin을 열지 않습니다.

단계는 UI 합성 mock Preview → 인증·정책이 있는 공유 합성 API → 필요한 경우 별도 staging DB입니다.
현재 API의 합성 업무 설정 미리보기와 접근을 막은 demo 테이블을 전체 서비스 완료로 표시하지 않습니다.
PR별 DB Branching은 비용·도입 필요를 확인한 뒤의 선택 기능입니다.

## 실제 클라우드 검증의 완료 조건

1. 사용자가 선택한 계정과 비용/공개 범위 확인
2. 로그인과 GitHub 저장소 접근 허용
3. 현재 main 또는 작업 브랜치에서 설치·build 로그 성공
4. URL과 접근권한 확인, 미로그인·비팀원 접근 정책 점검
5. API를 연결한 경우 CORS와 인증·허용/차단 요청 확인
6. 합성 DB 격리, 서버 secret 비노출, 중지·삭제/롤백 방법 확인

로그인·결제·OAuth·URL은 사용자 입력이 필요합니다. 토큰/비밀번호 대신 완료 사실과 프로젝트 URL만 전달합니다.
