# 2. 무료 Preview 운영과 Vercel 자동 Preview 준비

기준일: 2026-10-06. 현재 Vercel은 연결하지 않았다. 아래의 Vercel 단계는 **조건부 준비 설명서**다.
사용자가 별도 승인하기 전 유료 플랜/카드/호스팅/저장소 공개 전환을 실행하지 않는다.
개발환경 완료와 Vercel 자동 배포 완료를 구분한다. 현재 개발은 Vercel 없이 진행할 수 있다.
현재 로컬 웹은 문서함·오른쪽 AI 패널의 합성 워크스페이스다. [화면과 검증](../web-workspace-validation.md)을 확인한다. Git push와 공유 Codespace 코드 갱신·Vercel 배포는 별개이며 API 연결 검사는 웹의 업무 설정 메뉴에 있다. 로컬 폰트를 포함해 폰트 CDN 없이 웹을 build한다.

## 2.1 원하는 결과와 현재 제약

자동 Preview는 기능 브랜치/PR 변경이 GitHub에 push되면 배포 플랫폼이 build하고 확인 URL을 만드는 방식이다.
현재 저장소는 `buddy-capstone/buddy-workspace`라는 private GitHub 조직 저장소다.
Vercel Hobby는 private 조직 저장소 직접 가져오기를 지원하지 않고, Hobby에는 commit 작성자 협업 제한도 있다.
따라서 현재 저장소를 유지하면서 3인 자동 Preview를 무료 Hobby로 연결했다고 설명할 수 없다.
유료 검토는 사용자 선택으로 보류했다.

공식 조건: [Vercel Git 배포](https://vercel.com/docs/git).
요금/교육 지원/지원 범위가 변하면 다시 확인한다. 비용 결정을 문서 작성으로 대신하지 않는다.
공개 복사본, 타인 명의 commit, 무분별한 token 저장으로 제한을 우회하지 않는다.

## 2.2 현재 무료 우선 운영 방식

| 상황 | 기본 방식 | 제한 |
|---|---|---|
| 매일 개발 | 각자 로컬 Dev Container | 각자 도구/DB 실행 |
| 코드 공유 | GitHub branch/PR/CI | push만으로 타인 PC가 바뀌지 않음 |
| 화면 리뷰 | 화면 공유/스크린샷/영상 | 실행 URL과 다름 |
| 합성 데모 URL | 현재 2코어 Codespace의 3000 | 실행 중에만 접근, 무료 포함량 내 사용 |
| PR별 상시 자동 배포 | Vercel 검토 보류 | 현재 없음 |

현재 Codespaces URL:

- 웹: https://buddy-synthetic-demo-q7676rvjqv9gf9rrg-3000.app.github.dev
- 편집기: https://buddy-synthetic-demo-q7676rvjqv9gf9rrg.github.dev

사용자가 합성 웹 3000 공개를 허용했고 로그인 없는 웹/API 프록시 응답을 확인했다.
8000·54321·54323은 private다. public 웹 프록시의 합성 endpoint는 웹 사용자에게 접근 가능하지만 직접 API/DB 포트 공개와는 다르다.
공개 웹 URL은 누구나 접근 가능하다. 현재 고정 합성 데모만 대상으로 한다.
로그인·문서 업로드·데이터 저장을 추가한 다음에도 그대로 공개 승인이 있다고 해석하지 않는다.

## 2.3 무료 사용량 관리

현재 본인은 결제수단이 등록되지 않았다고 확인했다. GitHub는 결제수단 없이 포함량 소진 시 사용을 제한한다.
포함량은 계정별이므로 각 팀원도 자기 GitHub Billing에서 확인한다. 실제 잔여량을 이 문서가 보장하지 않는다.
개인 Free에는 월 120 core-hours와 15 GB-month의 포함량이 있다. 2코어 환경은 실행 1시간에 2 core-hours를 사용한다.
실행 중지 후에도 보관 저장공간 사용량이 남는다. DB 이미지도 저장량을 사용한다.
상세 기준: [Codespaces 과금과 포함량](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

1. https://github.com/settings/billing 에서 자기 사용량과 결제수단 상태를 확인한다.
2. 무료 잔여량이 없으면 추가 생성 대신 로컬/화면 공유로 돌아간다.
3. 카드가 있는 계정이면 해당 UI의 예산·사용 중단 설정을 확인하고 과금 가능성이 있으면 실행하지 않는다.
4. 현재 데모는 2코어 한 개만 사용한다. 공유 웹에 필요 없는 DB는 클라우드에서 시작하지 않는다.
5. 사용 후 Stop, 불필요하면 push 확인 후 Delete한다.

현재 유휴 중지는 10분이고 중지 후 보존은 24시간이다. 삭제 후 미전송 파일을 복구할 수 있다고 가정하지 않는다.
상시 서비스 운영을 이 환경의 목표로 삼지 않는다.

## 2.4 공유 데모를 최신 main으로 맞추기

먼저 편집기에서 저장소 root와 현재 브랜치/미커밋 파일을 확인한다.
**깨끗한 main**이며 데모를 최신화하려는 경우에만:

```bash
git status --short --branch
git fetch origin
git switch main
git pull --ff-only origin main
pnpm env:setup
```

GitHub 인증은 해당 Codespace의 본인 로그인으로 해결한다. 다른 PC의 token을 붙여넣지 않는다.
현재 서버 reload 이후 화면을 확인하고 env/의존성 변경이 있다면 관련 서버를 재시작한다.
미커밋 변경이 있거나 기능 브랜치 작업 중이면 pull 전에 그 작업을 보존하고 분리한다.
PR merge 직후 자동으로 Codespace에 pull하는 구성은 없다.
브라우저의 API 연결 확인/초안 만들기를 확인한 뒤 공유한다.

## 2.5 중지 후 다시 공유하기

1. GitHub Codespaces 목록에서 Resume한다.
2. 자동 서버 시작과 준비 검사를 기다린다.
3. Ports 3000의 Open in Browser로 웹/API 버튼을 확인한다.
4. GitHub가 공개 포트를 private로 되돌릴 수 있으므로 3000 → Port Visibility → Public을 다시 선택한다.
5. 8000/DB/Studio는 private로 유지한다.
6. 미로그인 브라우저에서도 의도한 합성 화면만 보이는지 확인한다.

URL이 안 열리면 Codespace 중지/삭제, 서버 준비, 포트 visibility를 순서대로 확인한다.
공유 URL을 새로 만들려고 API/DB까지 공개하지 않는다.
기존 Codespace가 자동 삭제되면 새 환경의 이름/URL이 달라진다. 새 URL과 접근 범위는 확인한 뒤 안내한다.
신규 공개 환경은 현재 특정 데모의 공개 승인과 별도다.

## 2.6 향후 Vercel 연결 전에 팀이 결정할 항목

| 항목 | 확정할 내용 |
|---|---|
| 비용 | 지원 플랜, 세 사람 seat/사용량, 실제 비용과 승인자 |
| 저장소 접근 | private 조직 저장소 연결 가능 여부, 세 commit 작성자 권한 |
| API 호스팅 | FastAPI 배포 위치, HTTPS 주소, 이용 한도, 중단 동작 |
| DB/Auth | 로컬과 분리된 합성 staging, 계정/키/정책/비용 |
| Preview 접근 | 누구에게 공개할지, 인증과 Deployment Protection |
| 인증 redirect | Preview/production URL별 허용 목록과 콜백 |
| 외부 AI | 기본 비활성, 승인된 사용량/데이터 정책 |
| 롤백 | 웹 이전 배포/API 이전 버전/DB 호환성 |

이 항목이 결정되지 않으면 OAuth/배포를 먼저 하지 않는다. 유료 무료 체험도 종료 뒤 비용 조건을 확인해야 한다.
현재 API의 고정 무인증 합성 endpoint를 운영용 인증 API로 취급하지 않는다.

## 2.7 조건 충족 후 Vercel 프로젝트 연결 절차

**지금 누르라는 지시가 아니다.** 지원 플랜과 비용·공개 범위 승인을 받은 뒤 실행한다.

1. 각자 Vercel 계정을 준비하고 팀 소속/commit 작성자 연결 조건을 확인한다.
2. 통합 담당자가 New Project / Import Git Repository에서 GitHub 연결을 시작한다.
3. GitHub App 권한은 필요한 `buddy-workspace` 저장소만 선택한다. 조직 승인 요구가 나오면 관리자 확인을 받는다.
4. `buddy-capstone/buddy-workspace`를 선택한다.
5. Framework를 Next.js, Root Directory를 `apps/web`, Production Branch를 `main`으로 설정한다.
6. root 밖 공유 파일 포함 옵션이 제공되면 `packages/contracts`와 루트 workspace 접근을 허용한다.
7. 루트 `packageManager`와 `pnpm-lock.yaml`을 인식하는지 설치 로그로 확인한다.
8. Build는 앱 폴더 기준 `pnpm build`를 우선 사용한다. 잘못된 Working Directory에서 루트 스크립트를 호출하지 않는다.
9. Install 기본 감지가 올바르면 유지한다. frozen 설치가 실패할 때 lockfile을 삭제해서 해결하지 않는다.
10. 배포 플랫폼의 Node 지원 버전 중 이 프로젝트의 Node 24 요구와 호환되는 버전을 확인한다.
11. 서버 환경변수를 설정하고 배포한다. URL/로그/접근 정책을 검증한다.

배포 플랫폼의 기본값이 바뀔 수 있으므로 위 설정으로 성공했다고 가정하지 않는다.
설치 로그에서 workspace 공유 타입 파일이 build에 포함되는지 확인한다.
공식 안내: [Vercel monorepo](https://vercel.com/docs/monorepos), [Git 배포](https://vercel.com/docs/git).

## 2.8 웹과 배포 API 연결

현재 개발 연결은 같은 컨테이너의 `127.0.0.1:8000`이다. Vercel 서버의 localhost에는 개발 PC FastAPI가 없다.
배포된 FastAPI가 먼저 있어야 실제 웹/API 배포를 완료할 수 있다.

| 환경변수 | 넣는 위치 | 값/주의 |
|---|---|---|
| `API_INTERNAL_BASE_URL` | Vercel 서버 Preview/Production | 해당 환경 FastAPI의 HTTPS base URL |
| Supabase publishable/anon 값 | 후속 Auth 설계에 맞는 웹 env | public 사용 가능한 키만, RLS와 함께 |
| Supabase service role/secret | 승인된 API 서버만 | 브라우저/웹 public env 금지, 일상 사용자 요청에 남용 금지 |
| AI 공급자 key | 후속 API 서버만 | 외부 호출 승인 전 추가하지 않음 |

`API_INTERNAL_BASE_URL`은 예: `https://별도로배포한합성API호스트` 형태이며 실제 호스트를 확인 후 넣는다.
현재 Codespaces **private 8000 URL을 Vercel upstream으로 넣으면 인증 없이 접근되지 않는다.**
개발자 OAuth token을 배포 변수에 넣어 이를 우회하지 않는다. 별도 API 배포와 서비스 인증을 설계한다.
현재 프록시는 로그인 token 전달이 없으므로 인증 API를 만들 때 프록시와 API 검증을 같이 변경해야 한다.
무인증 health는 최소 상태만 반환하고, 저장/조회/AI 요청은 인증·기관·정책 검사를 적용한다.

Preview API와 production API/DB는 분리한다. Preview에서 운영 DB를 쓰지 않는다.
웹→Next 프록시는 same-origin이므로 보통 직접 API CORS를 넓힐 이유가 없다.
브라우저가 API를 직접 호출하도록 바꾸는 경우에만 실제 허용 origin을 명시하고 인증/CSRF 정책도 함께 검토한다.

## 2.9 자동 Preview 검증 시나리오

1. 작은 기능 브랜치에서 문구 등 무해한 변경을 commit/push하고 PR을 연다.
2. GitHub CI와 별도로 Vercel deployment가 시작되는지 확인한다.
3. PR의 Preview URL이 해당 commit을 반영하는지 확인한다.
4. 웹 root, API health, 업무 미리보기의 성공과 오류를 확인한다.
5. 미로그인/비팀원 접근이 선택한 공개 정책대로 동작하는지 확인한다.
6. 인증 구현 후 로그인/로그아웃/만료/타기관 차단을 확인한다.
7. API 중단 시 웹이 오류를 안전하게 표시하고 서버 주소/secret를 출력하지 않는지 확인한다.
8. Preview 환경의 합성 저장만 발생하고 운영 데이터에 영향이 없는지 확인한다.
9. 서로 다른 팀원의 commit에서도 배포 권한이 맞는지 확인한다.
10. main merge 후 production 배포 정책과 URL을 따로 확인한다.

이 항목을 실제 통과한 뒤에만 Vercel 자동 Preview 완료로 표시한다.
GitHub CI 성공과 배포 성공은 서로 다른 검사다. 한쪽 성공이 다른 쪽 성공을 증명하지 않는다.

## 2.10 문제 해결과 롤백

| 오류 | 원인 후보 | 해결 |
|---|---|---|
| private 조직 저장소 가져오기 거부 | Hobby 제약/접근 권한 | 플랜 조건 확인, 승인 없으면 보류 유지 |
| 특정 작성자 배포 거부 | 팀/작성자 연결 조건 | 실제 본인 계정 팀 참여 확인 |
| build에서 공유 타입 없음 | monorepo root 밖 파일 미포함 | root/공유 파일 포함/설치 로그 확인 |
| frozen lock 오류 | lockfile·설치 버전 불일치 | 고정 버전으로 원인 수정, lockfile 삭제 금지 |
| production API 503 | upstream env 없음 | Preview/Production 변수 각각 확인·재배포 |
| API 502 | 주소/timeout/인증/실행 문제 | 배포 API 자체 health와 네트워크 확인 |
| 로그인 후 돌아오지 못함 | Site URL/redirect 불일치 | 정확한 허용 URL·callback 검증 |
| 로그인 응답 캐시 공유 | 사용자별 응답 캐시 설계 오류 | 인증 응답 no-store와 세션 처리 점검 |

롤백 순서: 배포를 중지/이전 정상 웹 버전 선택 → API 호환 버전 확인 → DB migration 호환성 확인 → 재검증.
DB rollback을 `db:reset`으로 처리하지 않는다. 배포 DB는 별도 백업/복구 계획이 필요하다.
Preview가 필요 없어지면 integration/환경변수/사용량을 확인하고 승인된 범위에서 정리한다.

## 2.11 Codex에게 맡길 범위

```text
현재 무료 우선이고 Vercel 유료 연결은 보류 상태다.
docs/guides/preview-and-vercel.md와 현재 프록시를 읽고,
실제 배포 전 점검표/설정안/검증 명령을 준비해라.
결제·플랜 변경·repo 공개·새 공개 포트·외부 AI 호출은 실행하지 마라.
조건을 충족하지 못한 항목과 본인 인증/승인이 필요한 마지막 단계만 알려줘.
```

Codex는 build/계약/환경 예제/검증을 준비할 수 있다. 플랫폼 로그인, 조직 App 승인, 비용 선택은 사용자가 한다.
현재 허용된 Codespace 합성 웹 운영은 기존 범위에서 이어가되, 기능/데이터 공개 범위가 변하면 먼저 검토한다.
