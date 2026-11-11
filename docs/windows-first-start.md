# 두 팀원의 Windows 최초 설치·참여 절차

> 2026-10-06 확장판: 처음 참여한 팀원은 [상세 설치·Codex·검증 설명서](guides/team-pc-setup.md)를 우선 사용합니다.
> 아래는 초기 간단 가이드입니다. 초기 PR #2는 이미 main에 병합됐으며 전체 최신 운영은 [설명서 목차](guides/README.md)를 따릅니다.
> 현재 화면은 문서함과 오른쪽 AI 패널이며 API 검사는 업무 설정 메뉴에서 실행합니다. [화면 구현·검증](web-workspace-validation.md)을 확인합니다.

2026-10-05. 노예현과 송준혁 모두 Windows이며 도구가 미설치라는 사용자 가정을 기준으로 작성했습니다.
실제 두 기기를 검사한 결과는 아닙니다. 본인 PC는 이미 준비됐으므로 이 설치를 반복하지 않습니다.

## 1. Windows 도구 준비

각자 설치할 도구는 Git, VS Code, Docker Desktop과 Dev Containers 확장입니다.
Node/Python/pnpm/uv는 저장소의 Dev Container가 설치하므로 Windows에 별도 설치할 필요가 없습니다.

Windows 터미널/PowerShell에서 먼저 다음을 확인합니다.

```powershell
winget --version
```

winget이 있으면 다음 설치를 차례로 실행합니다. 설치 프로그램의 동의와 UAC는 각자가 확인합니다.

```powershell
winget install --id Git.Git --exact --source winget
winget install --id Microsoft.VisualStudioCode --exact --source winget
winget install --id Docker.DockerDesktop --exact --source winget
```

winget이 없거나 설치가 실패하면 공식 설치 프로그램을 사용합니다.
[Git for Windows](https://git-scm.com/downloads/win),
[VS Code](https://code.visualstudio.com/download),
[Docker Windows 설치·요구사항](https://docs.docker.com/desktop/setup/install/windows-install/).
기존 버전을 이유 없이 지우거나 새로 설치하지 않습니다. 기업·학교가 관리하는 PC이면 설치 권한부터 확인합니다.

## 2. WSL과 Docker 엔진

Docker 요구사항을 확인하고 WSL2 backend를 사용합니다.
WSL이 없다면 **관리자 PowerShell**에서 다음을 실행합니다.

```powershell
wsl --install --no-distribution
```

Windows가 재부팅을 요청하면 저장 후 본인이 재부팅합니다. 다시 Docker Desktop을 실행합니다.
WSL이 오래됐다는 안내가 나오면 관리자 PowerShell에서 다음을 실행하고 안내에 따릅니다.

```powershell
wsl --update
```

이 경로에서는 개발용 Ubuntu 배포판을 따로 만들어야 하는 것은 아닙니다.
가상화/Windows 기능/손상 오류는 메시지에 따라 별도로 해결합니다. Linux 배포판이나 프로젝트를 지워서 해결하지 않습니다.
[Microsoft WSL 명령](https://learn.microsoft.com/en-us/windows/wsl/basic-commands),
[Docker WSL2 backend](https://docs.docker.com/desktop/features/wsl/).

Docker Desktop의 Engine running을 확인하고 **새 일반 PowerShell**에서 확인합니다.

```powershell
git --version
code --version
docker version
```

Docker Client만 나오고 Server가 실패하면 다음 단계로 넘어가지 않습니다.
첫 오류 한 건만 전달합니다. 로그인은 각자의 계정으로 하고 공용 비밀번호를 만들지 않습니다.

## 3. 각자의 계정으로 clone

저장소 초대는 두 팀원 모두 수락 및 Write 권한 확인 완료입니다.
본인 GitHub 계정으로 인증합니다. VS Code의 GitHub 로그인이나 Git Credential Manager의 브라우저 인증을 사용합니다.

```powershell
New-Item -ItemType Directory -Path "$env:USERPROFILE\source" -Force
Set-Location "$env:USERPROFILE\source"
git clone https://github.com/buddy-capstone/buddy-workspace.git
Set-Location buddy-workspace
code --install-extension ms-vscode-remote.remote-containers
code .
```

폴더가 이미 있으면 clone을 반복하지 않고 해당 폴더를 엽니다. 관리자 터미널로 일상 개발을 계속하지 않습니다.
clone은 현재 main에 merge된 파일과 온보딩 명령을 받습니다.

## 4. Dev Container로 열기

VS Code에서 Ctrl+Shift+P → **Dev Containers: Reopen in Container**를 선택합니다.
저장소 작성자와 코드를 확인한 뒤 Workspace Trust/컨테이너 구성 실행을 허용합니다.
첫 생성에서 이미지 다운로드와 Python 빌드가 오래 걸릴 수 있으므로 완료 로그를 기다립니다.

자동 처리: 고정 Node/Python/pnpm/uv, frozen/locked 의존성 설치, 없는 env 파일 생성,
VS Code 검사 확장, 현재 컨테이너 workspace의 Git 소유권 예외, 개인 의존성 볼륨.
실제 key는 자동 입력하지 않습니다. DB 시작과 reset도 설치 과정에서 자동 수행하지 않습니다.
[공식 Dev Container 절차](https://code.visualstudio.com/docs/devcontainers/containers).

이후 명령은 **컨테이너 안의 터미널**에서 실행합니다. Linux 셸에서는 pnpm.cmd 대신 pnpm입니다.

노예현:

```bash
git config --local user.name slavehyeon
git config --local user.email 161840237+slavehyeon@users.noreply.github.com
git switch -c chore/slavehyeon-onboarding
pnpm env:doctor
```

송준혁:

```bash
git config --local user.name b0h3m3
git config --local user.email 132686025+b0h3m3@users.noreply.github.com
git switch -c chore/b0h3m3-onboarding
pnpm env:doctor
```

각자 자신의 블록만 실행합니다. 이름/email은 공개 GitHub ID로 조회한 비공개 커밋 주소이며 실제 로그인과 별도입니다.
해당 브랜치가 이미 있으면 `git switch <본인-브랜치>`를 사용합니다.
GitHub CLI를 쓰려면 컨테이너에서 `gh auth login`으로 본인 인증이 필요할 수 있습니다.

## 5. 웹·API·본인 DB 실행

컨테이너 안에서 별도 터미널 두 개를 엽니다.

```bash
# 터미널 1
pnpm dev:web
```

```bash
# 터미널 2
pnpm dev:api
```

세 번째 터미널:

```bash
pnpm db:start
pnpm db:test
pnpm env:doctor --live
```

VS Code Ports 또는 localhost의 3000 웹, 8000/docs API 문서, 54323 Studio를 확인합니다.
HTTP 응답뿐 아니라 브라우저에서 세 화면이 열리는지도 확인합니다. 다른 사람이 가진 Wi-Fi로 localhost를 공유하지 않습니다.
컨테이너 DB는 본인 전용이며 다른 팀원의 DB에 연결하지 않습니다.
db:reset은 초기 온보딩에서 무조건 실행하지 않습니다. migration 변경 재현 시 본인 합성 DB만 대상으로 실행합니다.

완료 증거는 `env:doctor --live` 성공과 `db:test` 성공입니다.
오류가 있으면 가장 먼저 실패한 명령/메시지 한 건을 전달합니다. status 명령의 키 출력이나 env 본문을 공유하지 않습니다.

## 6. 연습 PR과 종료

개발 작업 Issue에 작은 목표를 적고 본인 브랜치에서 한 가지 변경만 합니다.
설치 성공을 증명하는 짧은 기록 파일 등으로 시작할 수 있습니다. env/로그/실제자료는 추가하지 않습니다.
commit/push → main 대상 PR → 다른 영역 담당자 리뷰 → 현재 CI 성공 → merge 순서로 진행합니다.

실행한 서버는 Ctrl+C로 종료하고 로컬 DB가 필요 없으면 `pnpm db:stop`을 실행합니다.
GitHub 보드에서 자신의 기기 준비 카드를 완료할 때 설치·HTTP·DB 검증과 PR URL을 남깁니다.
저장소 참여만으로 이 카드를 Done으로 표시하지 않습니다.

## 각자가 반드시 해야 하는 부분

설치/UAC 동의, 필요한 재부팅, 각자 GitHub 로그인, Docker Desktop 실행,
컨테이너 신뢰 확인, 본인 화면 및 최초 오류 확인입니다.
그 뒤 저장소가 자동으로 처리하는 부분은 설치·환경파일·검사 확장·진단 명령입니다.
기기 검증 결과를 전달받으면 Codex가 오류 분석·수정과 PR 검증을 계속 진행할 수 있습니다.
