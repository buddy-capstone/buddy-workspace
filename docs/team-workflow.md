# BUDDY 개인 환경과 3인 협업 운영

> 팀원 모두 VS Code Codex를 사용합니다. [상세 개발/Codex 설명서](guides/development-and-codex.md)와 루트 [AGENTS.md](../AGENTS.md)가 공통 작업 기준입니다.
> 최초 PC 준비는 [상세 설치 설명서](guides/team-pc-setup.md), 실제 기능 설계는 [단계별 서비스 설명서](guides/service-development.md)를 확인합니다.

기준일: 2026-10-06. 사용자 확인을 받은 역할·계정만 기록합니다.
현재 웹은 문서함·오른쪽 AI 패널을 중심으로 회의·행사·장학 합성 예시를 제공한다. [워크스페이스 구현·검증](web-workspace-validation.md)을 참고하며, 화면 내 상태를 실제 AI 실행·영구 저장으로 설명하지 않는다. Git push와 공유 Codespace 화면 반영은 별개다.
원본 기준서와 3인 구축 가이드는 요구사항 참고자료이며, 구현·배포 완료의 증거가 아닙니다.

## 담당과 파일 경계

| 담당 | GitHub | 주 담당 | 공동 검토가 필요한 범위 |
|---|---|---|---|
| 송준혁 | b0h3m3 | apps/api, 인증/인가, 승인·실행, Supabase 통합, CI/CD, 회귀 QA | DB migration, API 계약, 권한, 외부 전송 |
| 노예현 | slavehyeon | apps/web, 온보딩·권한·대시보드·승인함 UI, UX, 화면 QA | API 계약, 정책의 화면 표현, Preview |
| 전지민 | aksen1351 | AI 입출력 스키마, WorkProfile 구조화, 문서 분류/추출, 규칙·평가셋 | AI 계약, 규칙 활성화, 문서 처리 연결 |

AI 구현 코드는 향후 API의 별도 서비스/라우터 파일에 추가합니다. 같은 API 영역이라도
송준혁의 인증·정책 파일과 전지민의 AI·평가 파일을 분리하고, 구체적인 경로는 첫 기능 Issue에서 정합니다.
`packages/contracts`, `supabase/migrations`, 루트 lockfile, CI, Dev Container는 공유 파일입니다.
수정 전에 Issue에 영향을 적고 다른 영역 담당자 한 명과 합의합니다.

DB migration/인증·인가 구현은 송준혁이 조정하되 전지민과 규칙 데이터 계약을 검토합니다.
모든 보안 PR은 작성자 이외의 다른 영역 담당자 한 명이 허용·차단 사례를 리뷰합니다.
CODEOWNERS는 경로 리뷰 제안이며 보호 규칙이나 파일 수정 권한을 대신하지 않습니다.

## 팀원이 처음 참여할 때

두 팀원 모두 Windows·미설치 상태를 가정한 [최초 설치 절차](windows-first-start.md)를 준비했습니다.
현재 실제 팀원 기기 실행은 미검증입니다.
각자 본인 GitHub 계정으로 초대를 수락합니다. 계정/비밀번호나 환경파일을 공유하지 않습니다.
Write는 본인 브랜치 push에 충분하지만 main push/merge 권한도 포함할 수 있습니다.
현재 무료 비공개 저장소에서 보호 규칙이 적용되지 않으므로 직접 main push 금지는 팀 운영 규칙입니다.
조직 Member가 되는 것과 특정 저장소의 Write 권한을 얻는 것은 별도입니다.

권장 경로는 로컬 Dev Container입니다. Git, VS Code, Docker Desktop/호환 런타임만 준비하고
저장소를 clone한 뒤 Dev Containers: Reopen in Container를 선택합니다.
첫 생성은 도구/의존성 설치로 시간이 걸립니다. Docker/WSL 설치와 초대 수락은 각 팀원의 기기에서 해야 합니다.

네이티브 Windows를 사용할 경우 README의 고정 버전 Node/pnpm/uv를 준비하고 다음을 실행합니다.

```powershell
git clone https://github.com/buddy-capstone/buddy-workspace.git
cd buddy-workspace
git switch -c feat/your-github-id-your-task
pnpm.cmd env:setup
pnpm.cmd env:doctor
```

Linux/Dev Container에서는 `pnpm.cmd` 대신 `pnpm`을 사용합니다.
`env:setup`은 frozen/locked 설치와 환경파일 생성만 합니다. 기존 환경파일을 덮어쓰거나 DB를 reset하지 않습니다.
`env:doctor`는 진단만 합니다. 키·환경파일 값·Docker 인증정보를 출력하지 않습니다.

웹/API/DB를 각각 켠 뒤 `pnpm.cmd env:doctor --live`로 실제 HTTP 응답을 확인합니다.
VS Code의 Terminal → Run Task에서 `BUDDY: setup`, `doctor`, `local apps`, `database start`를 실행할 수도 있습니다.
이미 실행 중이면 같은 서버를 다시 시작하지 않습니다. 작업 종료는 해당 터미널에서 Ctrl+C로 합니다.

## 매 작업의 흐름

1. 개발 작업 Issue에 목표, 완료 조건, 경로, API/DB 의존성, 담당자와 리뷰어를 적습니다.
2. 변경 없는 작업 폴더에서 `git fetch origin` 후 최신 main 기준의 짧은 브랜치를 만듭니다.
3. 자신의 파일을 수정하고 관련 검증을 실행합니다. 공유 계약 변경을 먼저 합의합니다.
4. commit/push 후 main 대상 PR을 엽니다. Issue를 연결하고 검증·화면 확인 정보를 남깁니다.
5. 다른 영역 담당자 한 명이 리뷰하고 현재 PR 커밋의 web/api/database CI를 확인합니다.
6. 미해결 질문을 처리한 뒤 합의된 통합 담당자가 merge합니다. 단독 개발 기간에는 자기 승인 리뷰를 요구하지 않습니다.

```powershell
git fetch origin
git switch -c feat/your-github-id-topic origin/main
# 변경과 검증 후
git add <reviewed-paths>
git commit -m "feat: describe the change"
git push -u origin HEAD
```

CI 실패를 이유 없이 건너뛰거나 main에 force push하지 않습니다.
동일 파일 충돌은 먼저 담당자와 의미를 맞춘 뒤 해결합니다. 다른 팀원의 작업을 임의로 삭제하지 않습니다.
개인 기능 브랜치 rebase 후 원격 갱신이 필요하면 합의 후 `--force-with-lease`를 사용합니다.

DB는 각자 로컬 합성 DB를 사용합니다. DB 변경은 timestamp migration으로 공유하며
초기 schema 재현 검증은 본인 DB에서만 reset합니다. reset은 데이터 삭제 동작이며 자동 진단/설치에 포함하지 않습니다.

## 보드와 첫 작업 묶음

Project 보드 상태는 Backlog → Ready → In Progress → Review → Done입니다.
[실제 비공개 보드](https://github.com/orgs/buddy-capstone/projects/1)의 `개발 보드` 뷰를 사용합니다.
저장소 Write와 Project의 편집 권한은 별도이므로 팀원 접근·편집 여부도 참여 때 확인합니다.
Issue 없는 임의 대형 작업과 근거 없는 완료율을 피합니다. 아래는 기능 구현을 시작할 때의 제안이며 이번 환경 준비에서 구현하지 않습니다.

| 순서 | 작은 작업 | 주 담당 | 시작 조건 / 완료 조건 |
|---|---|---|---|
| 1 | WorkProfile·권한·오류 응답 계약 초안 | 전지민 + 송준혁 | 합성 입력 예시와 JSON 구조, 스키마 검증 예시 합의 |
| 2 | UI에서 사용할 계약 기반 합성 mock | 노예현 + 전지민 | 성공·확인 필요·정책 거부·처리 실패 상태 구분 |
| 3 | 기관/사용자/업무 범위 인증·인가 경계 | 송준혁 + 전지민 | 허용/타 기관 거부/위임 범위 거부 테스트 |
| 4 | 온보딩 미리보기 → 사용자 확인 화면 | 노예현 + 전지민 | 초안을 활성화와 구분; 실패 시 담당자 확인 |
| 5 | 합성 신청 1건의 서류 누락 확인 | 세 명 통합 | 증거 위치·규칙 버전·검토 상태 연결 |

최종 지급, 실제 송금, 실자료 반출, 운영 도입은 환경 구축 범위 밖입니다.
규칙·필수서류·마감일의 공식 기준은 교수/업무 담당자 확인 후 확정합니다.

## 팀 준비 완료 판정

세 명 각각 아래 증거가 있어야 팀 전체가 준비됐다고 표시합니다.

- 저장소 초대 수락 및 본인 계정으로 clone/push 가능
- 본인 기기에서 `env:doctor` 및 실제 웹/API/로컬 DB 확인
- 작은 연습 PR 작성, 다른 팀원 리뷰, CI 통과
- 공유 계약 수정과 migration 충돌 처리 원칙 이해
- 화면 공유 또는 Preview의 접근 범위·비용 합의

현재 다른 팀원의 설치·로그인·테스트는 이 PC에서 완료할 수 없습니다.
각 팀원은 키나 실제자료 없이 성공/실패 결과만 전달합니다.
