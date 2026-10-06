# 1. 팀원 두 명의 Windows PC 설치·실행 검증

기준일: 2026-10-06. 대상은 노예현 `slavehyeon`과 송준혁 `b0h3m3`이다.
각자 Windows에 개발 도구가 없는 상태를 기준으로 시작한다. 두 계정의 저장소 참여는 확인됐지만 실제 PC 실행은 아직 확인되지 않았다.
개인의 실제 PC, 계정 로그인, UAC, 재부팅은 그 PC의 사용자가 진행한다. Codex는 이후 진단·코드 수정·검증을 돕는다.

## 1.1 완료 목표와 소요 과정

완료란 설치 버튼을 누른 상태가 아니라 다음 모두를 확인한 상태다.

1. 본인 계정으로 private 저장소를 clone하고 작업 브랜치를 push할 수 있다.
2. Docker Server가 실행되고 VS Code가 BUDDY Dev Container로 열린다.
3. 컨테이너의 고정 도구·의존성·환경파일이 진단을 통과한다.
4. 웹/API/본인 합성 DB를 실행하고 브라우저와 명령으로 확인한다.
5. 본인 Codex가 올바른 저장소와 브랜치에서 파일·터미널을 확인할 수 있다.
6. 작은 연습 PR에 다른 팀원 리뷰와 CI 성공을 받는다.

다운로드, Windows 업데이트, 첫 컨테이너 빌드와 Docker 이미지 내려받기에 따라 시간이 달라진다.
실패한 단계가 있으면 다음 단계의 성공으로 덮지 말고 첫 실패부터 해결한다.

## 1.2 설치 전에 확인

- 인터넷과 관리자 설치 승인이 가능한 Windows PC를 사용한다.
- Docker 공식 Windows 요구사항에 해당하는 OS/WSL/가상화 상태인지 확인한다.
- 다운로드 및 Docker 이미지용 여유 디스크 공간을 확보한다. 임의로 Docker 볼륨을 지우지 않는다.
- 학교·기업 관리 PC의 설치 제한은 관리자에게 확인한다.
- 본인 GitHub 계정으로 저장소 페이지를 열 수 있는지 확인한다. 404면 로그인 계정과 초대 수락을 확인한다.
- 저장소는 개인 작업 폴더에 둔다. OneDrive 동기화 폴더보다 `C:\Users\본인\source` 같은 일반 로컬 폴더를 권장한다.
- 유료 설치 옵션, 플랜 업그레이드, 카드 등록은 이 가이드에 필요하지 않다. Docker 사용 자격은 공식 라이선스 조건을 확인한다.

공식 요구사항: [Docker Windows 설치](https://docs.docker.com/desktop/setup/install/windows-install/).

## 1.3 Git / VS Code / Docker Desktop 설치

Windows 시작 메뉴에서 PowerShell을 연다. 이 절의 명령은 Windows용이다.

```powershell
winget --version
```

버전이 나오면 다음을 각각 실행한다. 설치 중 UAC/약관 창은 본인이 확인한다.

```powershell
winget install --id Git.Git --exact --source winget
winget install --id Microsoft.VisualStudioCode --exact --source winget
winget install --id Docker.DockerDesktop --exact --source winget
```

이미 설치됐다면 중복 설치 대신 버전을 확인한다. winget이 없거나 실패하면 아래 공식 설치 프로그램을 사용한다.

- [Git for Windows](https://git-scm.com/downloads/win)
- [VS Code](https://code.visualstudio.com/download)
- [Docker Desktop Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

이 가이드의 기본 경로는 **Dev Container**다. Node/Python/pnpm/uv를 Windows에 따로 설치할 필요가 없다.
네이티브 Windows 개발은 [개발 환경 문서](development-and-codex.md)의 별도 경로를 따른다. 두 경로의 실행 명령을 섞지 않는다.

## 1.4 WSL2와 Docker 엔진 준비

Docker Desktop을 실행한다. WSL 설치/업데이트가 필요하다는 안내가 나오면 관리자 PowerShell에서 진행한다.

```powershell
wsl --status
wsl --version
```

WSL 자체가 없다면:

```powershell
wsl --install --no-distribution
```

설치가 재부팅을 요청하면 열린 파일을 저장한 뒤 재부팅한다. WSL이 오래됐다고 나오면:

```powershell
wsl --update
```

업데이트 다운로드 문제가 있을 때 공식 지원 대체 경로:

```powershell
wsl --update --web-download
```

`REGDB_E_CLASSNOTREG`처럼 손상/클래스 등록 오류가 반복되면 같은 명령을 계속 반복하지 않는다.
오류 문구와 Windows/WSL 버전을 전달하고 공식 WSL 설치·복구 경로를 검토한다.
이 가이드에서는 `wsl --unregister`, Docker factory reset, 볼륨 전체 삭제로 복구하지 않는다.
가상화 비활성화 오류는 작업 관리자 → 성능 → CPU의 가상화 상태 및 BIOS/UEFI 설정을 확인해야 한다.
BIOS 변경은 기기별 절차가 다르므로 제조사 안내를 확인한다.

Docker Desktop Settings에서 WSL2 기반 Linux 컨테이너를 사용한다. `Engine running`이 보일 때까지 기다린다.
**새 일반 PowerShell**을 열어 다음을 실행한다.

```powershell
git --version
code --version
docker version
```

정상 기준: Git/VS Code 버전이 나오고 Docker 출력에 **Client와 Server 모두** 있다.
Client만 있고 Server 연결이 실패하면 Docker가 준비되지 않은 것이다. 프로젝트 설치로 넘어가지 않는다.
Docker 로그인은 계정이 필요한 작업에서 각자 진행한다. 팀 공용 비밀번호를 만들지 않는다.

참고: [WSL 명령](https://learn.microsoft.com/en-us/windows/wsl/basic-commands), [Docker WSL2](https://docs.docker.com/desktop/features/wsl/).

## 1.5 저장소 clone과 VS Code 열기

일반 Windows PowerShell에서:

```powershell
New-Item -ItemType Directory -Path "$env:USERPROFILE\source" -Force
Set-Location "$env:USERPROFILE\source"
git clone https://github.com/buddy-capstone/buddy-workspace.git
Set-Location buddy-workspace
git status --short --branch
code --install-extension ms-vscode-remote.remote-containers
code --install-extension openai.chatgpt
code .
```

브라우저 인증이 나오면 자기 GitHub 계정으로 로그인한다. token/비밀번호를 채팅에 붙이지 않는다.
같은 폴더가 이미 있으면 clone을 반복하지 않는다. 먼저 그 폴더에서 `git remote -v`, `git status`를 확인한다.
기존 수정이 있는 폴더를 삭제하거나 `reset --hard`하지 않는다.
`git status`에 `main...origin/main`과 파일 변경 없는 상태가 나오면 첫 clone이 정상이다.

## 1.6 컨테이너로 열기

1. VS Code에서 프로젝트 폴더 전체를 연다. `main.py` 파일만 단독으로 열지 않는다.
2. Ctrl+Shift+P → `Dev Containers: Reopen in Container`를 실행한다.
3. 저장소와 `.devcontainer` 내용을 신뢰할 수 있는지 확인하고 실행한다.
4. 오른쪽 아래 알림/Output의 Dev Containers 로그에서 설치 완료를 기다린다.
5. 왼쪽 아래에 Dev Container 연결 표시가 생긴 뒤 Terminal → New Terminal을 연다.

자동 설치는 `.devcontainer/setup.sh`가 처리한다: Node 24.21.0, Python 3.14, pnpm 12.9.1, uv 0.12.17,
고정 lockfile 설치, 없는 env 파일 생성과 개발 확장 설정이다. DB 시작/reset은 자동 설치에 포함하지 않는다.
컨테이너 의존성 볼륨은 Windows 의존성과 분리된다. 소스는 Windows clone과 같은 파일을 사용한다.
첫 빌드가 오래 걸리면 로그가 진행 중인지 확인한다. 도중 재부팅/컨테이너 삭제를 반복하지 않는다.

컨테이너 터미널에서 확인:

```bash
pwd
git status --short --branch
node --version
pnpm --version
uv --version
python --version
pnpm env:doctor
```

경로는 보통 `/workspaces/buddy-workspace`다. 실제 출력으로 확인한다.
진단은 10개 기본 항목을 검사한다. env 존재·Git 제외 여부도 확인하며 내용은 출력하지 않는다.
의존성 설치만 실패했을 때는 첫 오류를 해결한 뒤 `pnpm env:setup`을 재실행할 수 있다. 기존 env는 덮어쓰지 않는다.
컨테이너 셸에는 `pnpm.cmd`가 없으므로 `pnpm`을 쓴다.

공식 절차: [VS Code Dev Containers](https://code.visualstudio.com/docs/devcontainers/containers).

## 1.7 본인 Git 작성자와 작업 브랜치

노예현만 실행:

```bash
git config --local user.name slavehyeon
git config --local user.email 161840237+slavehyeon@users.noreply.github.com
git switch -c chore/slavehyeon-onboarding
```

송준혁만 실행:

```bash
git config --local user.name b0h3m3
git config --local user.email 132686025+b0h3m3@users.noreply.github.com
git switch -c chore/b0h3m3-onboarding
```

두 블록을 모두 실행하지 않는다. 이미 브랜치가 있다면 `git switch 기존이름`으로 이동한다.
커밋 작성자 설정은 로그인 권한과 별도다. 남의 이름으로 설정해 권한 제약을 우회하지 않는다.
현재 private Free 저장소에서는 main 직접 push 차단을 강제하지 못하므로 팀이 PR 규칙을 직접 지킨다.

## 1.8 팀원 본인의 Codex 연결

1. VS Code Extensions에서 OpenAI의 공식 **Codex** 확장을 찾는다. 공식 문서의 설치 링크로 게시자를 확인한다.
   공식 확장 ID는 `openai.chatgpt`이며 앞 절의 명령으로 Windows VS Code에 설치할 수 있다.
2. 현재 Dev Container 창에서 확장을 활성화한다. VS Code가 `Install in Dev Container`를 제공하면 그 위치에 설치한다.
3. Codex 패널을 열고 각자 본인 ChatGPT 계정으로 로그인한다.
4. 계정에 표시되는 이용 가능 여부·한도·요금 조건을 확인한다. 이 저장소 준비는 Codex 무제한 무료 이용을 보장하지 않는다.
5. 무료/기존 포함량 내 사용을 기본으로 한다. API key 방식으로 전환하거나 추가 구매하지 않는다.
6. 로그인·사용이 불가능하면 도구를 결제하지 말고 해당 문구만 전달한다. 팀원끼리 계정을 공유하지 않는다.

공식 설치·로그인 안내: [Codex IDE](https://developers.openai.com/codex/ide/).
이 PC의 확장 동작은 처음 아래 요청으로 확인한다. 원격 확장 지원/UI는 버전에 따라 다를 수 있으므로
실제로 파일/명령을 읽는지 확인한 결과로 판정한다.

```text
이 저장소는 BUDDY이다. 나는 [내 이름 / GitHub ID]이며 [담당 역할]이다.
루트 AGENTS.md와 docs/guides/development-and-codex.md를 읽어라.
현재 경로, 운영체제/셸, Git 브랜치, 기존 변경, 도구 버전을 읽기 전용으로 확인해라.
현재 Dev Container 내부에서 실행하는지 확인하고 pnpm env:doctor를 실행해라.
키와 env 값을 출력하지 말고, 아직 파일 수정/commit/push/DB reset은 하지 마라.
실패한 항목과 내가 직접 해야 하는 로그인·설치 단계만 알려줘.
```

기대 결과는 본인 프로젝트·브랜치·Linux 컨테이너와 실제 진단 결과다.
다른 경로/Windows 셸을 보고하면 실행 위치부터 정리한다. 자동으로 옆에 있는 모든 PC에 접근하는 기능은 아니다.
확장이 컨테이너에서 동작하지 않으면 같은 Windows clone에서 Codex를 열고,
명령은 컨테이너에서 실행해야 한다고 명시한 뒤 읽기 전용 진단부터 한다. 자세한 대체 절차는 개발/Codex 문서에 있다.

## 1.9 웹·API 실행

컨테이너 터미널 1:

```bash
pnpm dev:web
```

터미널 2:

```bash
pnpm dev:api
```

두 터미널은 서버를 실행하는 동안 열어둔다. VS Code Terminal → Run Task → `BUDDY: local apps`로 시작해도 된다.
이미 서버를 실행했다면 Task와 명령을 중복 실행하지 않는다.
Ports 탭에서 3000/8000이 보이는지 확인하고 3000의 Open in Browser를 누른다.
브라우저 주소는 보통 `http://localhost:3000`이며 API 문서는 `http://localhost:8000/docs`다.
충돌로 다른 로컬 전달 포트가 배정되면 Ports 탭에 표시된 실제 주소를 사용한다.

터미널 3:

```bash
curl --fail --silent http://127.0.0.1:8000/health
curl --fail --silent http://127.0.0.1:3000/api/backend/health
```

둘 다 JSON `status: ok`여야 한다. 웹 첫 화면은 문서함과 AI 패널이다. 왼쪽 `업무 설정` 메뉴에서 `API 연결 확인`과 `업무 설정 초안 만들기`를 누른다.
신청서만 선택하면 재학/성적 증명서 누락이 표시된다. 모두 선택하면 필수 가상 서류가 선택됐다고 표시된다.
이는 합성 고정 응답이다. 실제 문서 업로드나 AI 호출을 했다는 의미는 아니다.
문서함·작성·폴더·캘린더의 화면 내 상태는 새로고침하면 초기화된다. [현재 화면과 검증 범위](../web-workspace-validation.md)를 함께 확인한다. Pretendard·JetBrains Mono는 저장소에 포함되며 웹 build에 폰트 CDN 접근은 필요하지 않다.

## 1.10 본인 합성 DB 실행

터미널 3에서:

```bash
pnpm db:start
pnpm db:test
pnpm env:doctor --live
```

첫 시작은 여러 Docker 이미지를 받는다. DB 실행 중인 터미널을 계속 붙잡는 명령은 아니므로 완료 후 다음 명령을 쓴다.
Studio 포트 54323을 브라우저로 연다. `demo_organizations`에 `BUDDY 가상 대학 장학금 데모` 합성 행이 있는지 확인한다.
현재 사용자 DB 접근은 막혀 있고 API 미리보기는 DB 없이도 동작한다.
`env:doctor --live`는 기본 진단과 웹/API/Studio HTTP를 함께 검사한다. DB를 안 켜면 Studio 검사는 실패하는 것이 정상이다.
키가 표시되는 `db:status` 출력 전체를 채팅/PR에 붙이지 않는다. 키가 필요하면 본인 로컬에서만 확인한다.

초기 실행을 위해 `db:reset`을 무조건 할 필요는 없다. migration 재현 검사에서 본인 합성 데이터 삭제를 이해한 경우에만:

```bash
# 이 컨테이너의 본인 로컬 DB 데이터를 재생성한다.
pnpm db:reset
pnpm db:test --replay-seed
```

팀원 DB/원격 DB URL로 변경한 상태에서 실행하지 않는다. 본인 Windows Supabase와 컨테이너 내부 DB는 별도 스택이다.

## 1.11 코드 검사와 연결 테스트

루트 컨테이너 터미널에서 차례로 실행한다.

```bash
pnpm lint:web
pnpm typecheck:web
pnpm build:web
pnpm lint:api
pnpm test:api
pnpm build:api
pnpm test:connected
```

연결 테스트는 build 뒤 실행한다. 테스트 웹/API가 3107/8107 포트를 잠시 사용하므로 해당 포트가 비어 있어야 한다.
개발 서버 3000/8000을 대신 종료하거나 DB를 reset하지 않는다.
실패하면 명령 이름·마지막 오류·현재 환경을 Codex에게 전달한다. 키/원문 자료/전체 환경 출력은 제외한다.
build의 외부 리소스 다운로드 오류는 네트워크 문제인지 확인한다. 정상 코드 오류와 구분한다.

## 1.12 첫 연습 PR 만들기

본인 브랜치에서 `docs/onboarding/본인ID.md` 기록을 만든다. 아래 양식은 비밀 정보 없이 작성한다.

```markdown
# 본인 ID의 PC 온보딩 검증
- 확인 날짜:
- 환경: Windows + Dev Container
- 브랜치:
- Codex 파일/터미널 읽기: 성공/실패
- env:doctor / --live:
- 웹 두 버튼과 API health:
- db:test:
- lint/typecheck/build/API tests/test:connected:
- 해결한 문제: 키 없는 오류 요약
- PR URL: 생성 후 기록
```

Codex에게 파일 작성/검토를 맡길 수 있다. 실행하지 않은 검사를 성공이라고 쓰지 않는다.
예시의 ID를 본인 것으로 바꾸고 해당 파일만 stage한다.

```bash
git diff --check
git status --short
git add docs/onboarding/본인ID.md
git diff --cached
git commit -m "docs: record my Windows onboarding validation"
git push -u origin HEAD
```

GitHub 저장소의 Compare & pull request를 눌러 base main, compare 본인 브랜치를 확인한다.
제목/검증 결과를 적고 다른 영역 담당자를 리뷰어로 요청한다. 토큰/로그 전체를 붙이지 않는다.
PR의 `web`, `api`, `database`가 모두 현재 커밋에서 성공해야 한다. 다른 사람의 확인 후 통합 담당자가 merge한다.
보드의 본인 온보딩 카드를 Review → 검증/리뷰 완료 후 Done으로 이동한다.
private 저장소/Project 접근 권한은 별도이므로 보드가 안 열리면 관리자에게 접근 확인을 요청한다.

## 1.13 종료와 다음 날

1. 작성한 변경은 검토 후 commit/push한다. 아직 commit할 수 없는 변경은 보존하고 상태를 기록한다.
2. 웹/API 실행 터미널에서 Ctrl+C한다.
3. `pnpm db:stop`으로 본인 DB를 중지한다. 중지는 reset/삭제와 다르다.
4. VS Code 컨테이너 창을 닫는다. 필요한 Docker가 없으면 Docker Desktop을 종료한다.
5. 다음 날 Docker Desktop → VS Code 프로젝트 → Reopen in Container → 브랜치 확인 → 서버 실행 순서로 시작한다.

## 1.14 자주 막히는 부분

| 증상 | 먼저 확인 | 다음 행동 |
|---|---|---|
| git/code 명령 없음 | 설치 후 새 터미널인지 | 터미널 재실행, 공식 설치 확인 |
| 저장소 404/권한 거부 | 로그인 계정·초대 수락 | 본인 계정 재인증, 관리자에게 Write 확인 |
| Docker Server 연결 실패 | Engine running / WSL2 | WSL/가상화 문제부터 해결 |
| 컨테이너 생성 실패 | Dev Containers 마지막 오류 | 실패 단계만 전달, 임의 전체 삭제 금지 |
| pnpm.cmd 명령 없음 | Linux 컨테이너인지 | pnpm으로 실행 |
| pnpm 명령 없음 | 설치 중/다른 셸인지 | 완료 로그 확인, 올바른 창에서 진단 |
| localhost 화면 없음 | 서버 실행·Ports 전달 | 해당 서버 터미널과 실제 전달 포트 확인 |
| health 502 | API 8000 실행 | 직접 API health 확인, 웹 upstream 설정 점검 |
| 503 | production에 API 주소 없음 | 개발 실행인지 확인, 서버 env 설정 |
| port in use | 같은 앱을 두 번 실행했는지 | 자신이 연 기존 서버를 확인하고 한 개만 유지 |
| Studio만 live 실패 | db:start 완료 여부 | Docker 내부 DB 시작 확인 |
| push 인증 실패 | 본인 GitHub 로그인 | GCM/VS Code 인증, 필요 시 gh auth login |
| Codex가 다른 경로에서 실행 | 열린 루트/원격 창 | 올바른 창·환경을 명시하고 읽기 전용 확인 |
| 한글이 ?로 기록됨 | 파일/전송 인코딩 | UTF-8 파일 저장, ASCII 파이프 전송 피하기 |

## 1.15 팀 준비 완료 체크리스트

- [ ] 본인 GitHub clone/push 확인
- [ ] Docker Client/Server, Dev Container 확인
- [ ] env:doctor와 live 성공
- [ ] 브라우저 웹/API/Studio 확인
- [ ] 합성 DB 검사 성공
- [ ] 코드 검사와 실제 웹/API 연결 테스트 성공
- [ ] 본인 Codex가 올바른 파일·셸을 읽음
- [ ] 온보딩 기록 PR, 다른 팀원 리뷰, CI 성공
- [ ] 종료/다음 날 시작 절차 이해

두 사람 각각 체크가 끝나야 **3인 전체 기기 준비 완료**다. 이 문서 작성 시점에는 아직 두 PC를 대신 검증한 것이 아니다.
