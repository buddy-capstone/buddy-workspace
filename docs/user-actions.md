# 사용자와 Codex의 단계별 진행표

기준일: 2026-10-05. 현재 범위는 개인 환경 + 3인 협업 준비입니다.
기능 개발과 실운영 도입은 별도입니다. 전체 서비스가 완성됐다는 백분율을 사용하지 않습니다.

## 현재 증거와 남은 의존성

| 항목 | 상태 | 남은 담당 |
|---|---|---|
| 기존 앱·pnpm·uv·Supabase·Dev Container | 로컬 Windows/Linux 검증 완료 | 추가 설치 없음 |
| 기존 CI web/api/database | bootstrap PR에서 성공, PR #1 main merge 완료 | 새 변경도 CI 재확인 |
| 본인 VS Code·환경파일·실제 HTTP | 설정 완료, 세 서비스 200 확인 | 재부팅 후 서비스 시작 |
| 팀 역할과 GitHub 아이디 | 사용자 확인 완료 | 역할 변경 시 공유 |
| 노예현 저장소 접근 | 사용자 초대 완료; Write 권한 및 수락 확인 | 본인 기기 실행 확인 |
| 송준혁 저장소 접근 | 사용자 참여 완료 안내 후 Write 및 조직 참여 확인 | 본인 기기 실행 확인 |
| 팀원 두 기기의 실행 | 미검증 | 각자 설치/진단/연습 PR |
| main 보호 규칙 | GitHub private 요금제 제한 403 | 유료 선택 시 재설정; 현재 수동 PR/CI 규칙 |
| 실제 Codespaces 실행 | 미검증 | 필요 시 개인 사용량/비용 확인과 로그인 |
| Vercel 및 외부 API·DB Preview | 미설정 | 계정·플랜·호스팅 범위 선택 및 OAuth |

## 1단계: 팀 정보를 확정

완료: 송준혁 b0h3m3 / 서버·통합·QA, 노예현 slavehyeon / 웹·UX,
전지민 aksen1351 / AI·규칙·평가. 사용자 확인을 받은 값입니다.
Codex가 역할표, 공유 파일 경계, Issue 틀, README와 검증 명령을 준비합니다.

## 2단계: 저장소 초대

사용자가 직접 초대한 slavehyeon의 Write 권한과 수락을 확인했습니다.
프런트 경로 CODEOWNERS를 활성화했습니다. 이후 사용자가 송준혁도 참여 완료했다고 안내했고,
b0h3m3의 Write 및 조직 참여를 확인해 서버/공유 경로 CODEOWNERS도 활성화했습니다.
Codex는 추가 초대를 보내지 않았습니다. 세 명의 저장소 접근은 준비됐으며 각 기기 실행은 별도입니다.
상대방 본인의 로그인과 초대 수락은 상대방이 해야 합니다.
GitHub 조직 멤버 가입 여부는 필요 시 별도로 확인합니다. 공유 비밀번호나 전원 Admin은 필요하지 않습니다.

## 3단계: 팀원 각자의 기기에서 재현

Codex가 준비한 [팀 온보딩](team-workflow.md)을 전달합니다.
두 팀원 모두 Windows·도구 미설치라는 사용자 가정을 기준으로 [Windows 최초 설치 절차](windows-first-start.md)를 작성했습니다.
팀원은 Git/VS Code/Docker 준비와 본인 로그인을 하고, 로컬 Dev Container를 엽니다.
각자 doctor 결과 및 작은 PR URL을 전달하면 Codex가 실패 원인과 재현 결과를 검토합니다.
설치 성공, 웹/API 응답, 로컬 DB 검증, branch push, 리뷰까지 있어야 3인 준비 완료입니다.

사용자가 전달할 정보는 두 팀원의 `env:doctor` 결과 또는 최초 실패 한 건입니다.
키·환경파일 내용·실제 학생자료를 보내지 않습니다.

## 4단계: 화면 공유 방식과 비용 선택

사용자 선택 완료: 가능한 무료로 운영하고, 유료가 필요하면 먼저 비용과 이유를 고지합니다.
기본은 로컬 개발 + PR/스크린샷 리뷰입니다. [Preview 준비안](preview-plan.md)을 먼저 읽습니다.
상시 URL이 필요하면 Codex가 구체적인 설정값을 준비한 뒤 Codespaces 또는 Vercel 로그인 단계만 요청합니다.
유료 구매, 조직 플랜 변경, 저장소 공개, 공개 포트 전환은 사용자 선택 없이는 수행하지 않습니다.
private 3인 협업에 Vercel Hobby가 맞지 않으므로 무료 자동 Preview 완료를 약속하지 않습니다.

현재 Git 인증은 Projects 권한이 없어 API가 INSUFFICIENT_SCOPES를 반환했지만,
사용자가 GitHub CLI의 Projects 추가 인증을 완료했습니다. aksen1351 계정과 조직 관리자 권한을 확인했고,
비공개 [BUDDY 개발 보드](https://github.com/orgs/buddy-capstone/projects/1)를 생성했습니다.
상태 5개와 `개발 보드` Board 뷰, 준비 작업 draft 카드 6개를 설정했습니다.
개인 기기 완료와 다른 팀원 기기 미검증을 분리합니다. 두 팀원의 초대 수락은 확인됐습니다.
카드에는 secret이 없습니다.
[Projects API의 인증 요구](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects).

## 5단계: 작은 연습 PR로 협업 검증

각 팀원은 파일 경계를 지키는 작은 문서 수정 등을 Issue → branch → PR로 제출합니다.
다른 영역 담당자 한 명이 확인하고 현재 commit의 CI 성공 후 merge합니다.
Codex가 CI와 충돌, migration 검증을 도울 수 있습니다. 직접 수락/리뷰 여부는 임의로 대신 표시하지 않습니다.

## 이후 기능 개발 전에 사용자가 확정할 내용

- 교수/팀이 승인한 MVP의 범위와 실제 제출·데모 날짜
- 가상의 장학금 문서 목록·규칙·신청 상태와 검토 완료 기준
- 공식 기준 확보 전에는 가상 규칙을 데모용이라고 명시
- 외부 AI 처리 방식과 예산은 실제 연동 전에 별도 결정

이 단계에서는 실자료, 실제 학교 계정 연결, 최종 선발 자동화, 실제 송금을 요구하지 않습니다.
Codex가 준비한 계약·권한·화면·평가 작업 순서는 team-workflow.md의 첫 작업 묶음을 따릅니다.

## 사용자가 지금 해야 하는 한 가지

비용 선택과 Projects 인증은 완료됐습니다. 보드의 `개발 보드` 뷰를 열어 표시를 확인합니다.
사용자가 보드와 카드 표시를 확인했습니다.
팀원의 기기 결과와 연습 PR은 준비되는 대로 전달합니다. 실시간 URL이 필요할 때만
본인 Codespaces 무료 잔여량과 예산 확인을 다음 로그인 단계로 요청합니다.
팀원 개인 기기 검증은 병렬로 진행하며, 초대 수락을 기기 실행 완료로 표시하지 않습니다.
