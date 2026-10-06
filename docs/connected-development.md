# 웹·API 연결 및 Codespaces 공유

## 연결된 기능

웹 첫 화면은 내 문서함·오른쪽 AI 패널이다. 화면 내 정리·작성·폴더·일정은 합성 템플릿이며 새로고침하면 초기화된다. [현재 화면·검증](web-workspace-validation.md)을 참고한다.
왼쪽 업무 설정 메뉴에서 합성 업무 설정을 제출하면 Next.js의 고정 프록시 경로가 FastAPI의
`POST /work-profiles/preview`를 호출합니다. API가 검증한 업무·서류 종류에 따라
누락 서류, 다음 단계, 허용·금지 작업을 반환하고 웹이 표시합니다.
실제 AI 호출, 로그인, 기관 규정 판정, Supabase 저장·승인은 아직 구현하지 않았습니다.

브라우저 → `/api/backend/work-profile-preview` → FastAPI `/work-profiles/preview`

`packages/contracts/work-profile.ts`는 화면의 타입 계약이고 FastAPI Pydantic 모델은
서버의 입력·응답 검증 계약입니다. 변경 시 두 계약과 통합 테스트를 함께 수정합니다.
프록시는 임의 경로나 클라이언트가 보낸 API 주소를 허용하지 않습니다.
`NEXT_PUBLIC_API_BASE_URL`은 사용하지 않습니다. 기존 로컬 환경파일을 덮어쓰지 않습니다.

## 로컬과 Dev Container 실행

저장소 루트에서 터미널 두 개로 실행합니다.

```sh
pnpm dev:api
```

```sh
pnpm dev:web
```

웹 http://localhost:3000 에서 왼쪽 `업무 설정` 메뉴 → `API 연결 확인` → `업무 설정 초안 만들기`를 누릅니다.
신청서만 선택하면 재학·성적 증명서가 누락으로 표시되어야 합니다.
API 직접 명세는 http://localhost:8000/docs 에서 확인합니다.

개발 중에는 서버가 같은 컨테이너에 있으므로 API 주소가 기본으로 적용됩니다.
명시하려면 `apps/web/.env.local`에 다음 줄을 추가하고 웹 서버를 재시작합니다.
기존 파일이나 다른 환경변수를 덮어쓰지 마세요.

```dotenv
API_INTERNAL_BASE_URL=http://127.0.0.1:8000
```

API 주소는 서버 전용입니다. Codespaces 브라우저에서 `localhost:8000`에 접근하지 않고
웹과 같은 주소의 프록시를 사용하므로 API 공개 포트를 열 필요가 없습니다.

```sh
pnpm lint:web
pnpm typecheck:web
pnpm lint:api
pnpm test:api
pnpm build:web
pnpm test:connected
```

통합 검사는 빌드된 웹과 테스트 API를 3107·8107 포트에서 실행하고 종료합니다.
기존 3000·8000 개발 서버나 DB를 종료·초기화하지 않습니다.
CI에서도 실제 웹 → 프록시 → API 요청과 잘못된 입력, API 중단 시 오류를 검사합니다.

## Codespaces: 생성과 공유는 별도 단계

Dev Container에는 GitHub CLI 원격 검증에 필요한 SSH 서버 feature도 포함합니다.
이 feature 추가 전에 생성한 Codespace에서 `gh codespace ssh`가 SSH 서버 미설치 오류를
반환하면, 해당 Codespace 터미널에서 다음을 한 번 실행합니다. 새로 생성하거나
컨테이너를 rebuild한 환경은 별도 수동 설치가 필요하지 않습니다.

```sh
sudo apt-get update && sudo apt-get install -y openssh-server
```

SSH 접근을 위해 웹·API·DB 포트를 Public으로 변경할 필요는 없습니다.

2026-10-06 검증: 조직의 Codespaces access에 본인 `aksen1351`을 추가한 뒤
개인 과금 주체의 2코어 `buddy-synthetic-demo-q7676rvjqv9gf9rrg`를 생성했습니다.
사용자가 개인 결제수단 미등록을 확인했고 유료 플랜·결제수단은 추가하지 않았습니다.
10분 유휴 자동 중지와 중지 후 24시간 보존을 설정했습니다.
실제 Codespace 내부 웹 프록시의 health와 업무 설정 미리보기는 모두 HTTP 200이며
합성자료 표시·누락 서류 응답을 검증했습니다. 초기 자동 시작 후 웹이 실행되지 않아
시작 스크립트를 재실행했습니다. 시작 전 연결 검사에는 대기 시간 제한을 추가했습니다.
최초에는 3000·8000·54321·54323을 모두 private으로 유지했고 사용자가 브라우저 화면과
API 응답이 정상이라고 확인했습니다. 이후 사용자가 합성 웹 데모 공개를 명시적으로
승인해 3000만 public으로 변경했습니다. 8000·54321·54323은 private입니다.
인증 없는 HTTPS 요청으로 웹·health·업무 설정 응답 200을 검증했고,
API 포트 직접 접근은 GitHub 로그인으로 redirect되어 비공개임을 확인했습니다.

공개 합성 데모: https://buddy-synthetic-demo-q7676rvjqv9gf9rrg-3000.app.github.dev
편집기: https://buddy-synthetic-demo-q7676rvjqv9gf9rrg.github.dev
웹 링크는 로그인 없이 누구나 열 수 있습니다. 편집기와 저장소 접근은 별도 권한이 필요합니다.
재시작하면 GitHub가 공개 포트를 private으로 되돌리므로 Ports 탭의 3000을
우클릭 → Port Visibility → Public으로 다시 선택합니다. API·DB 포트는 공개하지 않습니다.
시작 스크립트는 서버를 독립 세션으로 실행하고 웹 프록시와 API health를 확인한 뒤
준비 완료를 보고합니다. 제한 시간 안에 실행되지 않으면 로그 경로와 실패 상태를 표시합니다.
사용 후 Stop하고 변경사항은 먼저 push합니다. 현재 중지 후 24시간 보존 설정이므로
미전송 변경을 남겨두면 자동 삭제 시 잃을 수 있습니다.

1. 본인 GitHub Billing에서 무료 Codespaces 잔여량과 추가 과금 제한을 확인합니다.
2. 저장소 Code → Codespaces에서 검증된 브랜치를 선택하고 2코어 환경을 만듭니다.
   최초 Dev Container 설치 완료까지 기다립니다. 이 단계는 사용량을 소비합니다.
3. Codespaces에서는 postStartCommand가 웹·API를 자동으로 실행합니다.
   실행이 실패하면 `/tmp/buddy-development/web.log`, `api.log`를 확인합니다.
   필요하면 위의 `pnpm dev:api`, `pnpm dev:web`를 각각 터미널에서 실행합니다.
   로컬 Dev Container에서는 기존의 수동 실행을 유지합니다.
4. Ports 탭의 3000 `Open in Browser`로 본인 비공개 URL을 엽니다.
   연결 확인과 업무 설정 초안 응답을 검증한 뒤 URL을 공유합니다.
5. 무료 조직의 비공개 포트는 팀원에게 링크를 보내는 것만으로 접근을 허용하지 않습니다.
   조직 내부 공유 포트는 Team/Enterprise 조건입니다. 공개 데모는 별도 승인 후
   **3000만 Public**으로 전환합니다. URL을 아는 누구나 볼 수 있으므로 합성 데모만 사용합니다.
   8000·54321·54323과 DB 포트는 비공개로 유지합니다.
6. 사용 후 Codespace를 Stop 합니다. 저장공간도 사용량에 포함되므로 불필요한 환경은
   변경사항을 push한 뒤 삭제합니다. 이 웹 데모에 Supabase 시작은 필요하지 않습니다.

공유 URL에서 현재 실행 중인 브랜치의 화면 변경을 볼 수 있습니다. 팀원의 다른 PC 파일과
Git 브랜치가 자동 동기화되는 것은 아닙니다. PR merge 후 공유 Codespace에서 pull해야 반영됩니다.
공동 코드 편집이 필요하면 별도의 협업 도구를 선택합니다.

[Codespaces 무료 포함량·과금](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces),
[포트 공유 범위](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace).

## Vercel

사용자의 무료 우선 선택에 따라 유료 연결은 보류했습니다.
현재 비공개 GitHub 조직 저장소는 Hobby에서 직접 가져올 수 없습니다.
계정·요금제를 별도 승인하기 전 결제하거나 저장소를 공개로 바꾸지 않습니다.
추후 배포할 때는 서버 환경변수 `API_INTERNAL_BASE_URL`에 배포된 FastAPI HTTPS 주소를
설정하고 API 인증·접근통제도 준비해야 합니다. Codespaces의 비공개 API URL은
Vercel에서 인증 없이 접근할 수 있는 배포 API로 취급하지 않습니다.

[Vercel Git 연결 조건](https://vercel.com/docs/git).
