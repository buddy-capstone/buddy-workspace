# Google Cloud Shell 임시 실행

## 2026-11-12 실행 확인

- 웹: https://3000-cs-1041993341565-default.cs-asia-east1-duck.cloudshell.dev/
- BUDDY AI를 열면 자동으로 연결되며 별도 연결 버튼 없이 사용한다.
- 모델: Cloud Shell 내부의 `qwen3:1.7b` (클라우드 AI API 호출 없음).
- 실제 브라우저에서 SCH-001 누락 검토 → 수상 증빙 누락 응답 확인.
- 모델이 보완 업무 초안을 생성하고 화면에서 확인 후 저장 완료.
- API 재시작 후 SQLite에 저장한 업무가 유지되는지 확인.
- API lint, 테스트 34개, API wheel/sdist 빌드 통과.
- 웹 lint, Next 전체 typecheck, 프로덕션 build 통과.
- 웹 → Next 프록시 → FastAPI 연결 검사 통과.
- 에이전트 프록시/보안 시나리오 17개 및 TS/TSX 구문 검사 통과.
- 테스트 의존성의 httpx 관련 deprecation warning 1건은 남아 있으며 고정 버전을 변경하지 않았다.

실행 검증은 Cloud Shell에서 수행했다. 로컬 Windows 사본의 의존성과 글꼴이
모두 설치됐다는 뜻은 아니다. 생성한 보완 업무는 합성 시연 기록이며,
실제 학생·장학 결재·학교 지급 시스템과 연결되지 않는다.

이 구성은 Google 계정 전용 Cloud Shell 웹 미리보기다. Cloud Run·Compute VM·GPU,
공개 방화벽·외부 AI API·유료 리소스를 생성하지 않는다. 상시 배포가 아니며
Cloud Shell 세션 종료 시 프로세스와 `/tmp` 작업 파일이 사라질 수 있다.

## 업로드와 실행

원본·변경 소스를 포함하고 `.git`, `.env`, 사용자 데이터, `.agent-data`, 의존성 폴더를
제외한 ZIP을 Cloud Shell에 업로드한다. 별도 `/tmp` 디렉터리에 압축을 풀고 실행한다.

```bash
bash scripts/cloud-shell-start.sh
```

- 웹·API는 기존 lockfile로 설치한다.
- Ollama는 공식 Linux 배포판을 `/tmp/buddy-runtime`에 설치한다.
- 누락된 Pretendard는 배포된 1.3.9 패키지에서 복원한다.
- 초기 모델은 `qwen3:1.7b`다. `BUDDY_DEMO_MODEL`로 로컬 모델을 바꿀 수 있다.
- 클라우드 AI 기능을 비활성화하고 웹과 API 사이 무작위 토큰을 생성한다.
- API·Ollama는 loopback에서만 listen한다.
- 웹 포트 3000은 Cloud Shell HTTPS 프록시로 미리 본다.
- `BUDDY_CLOUD_SHELL_ORIGIN`에 이번 세션의 정확한 미리보기 origin을 고정한다.
- POST origin 검사와 API 토큰 검사는 유지한다. 일반 공개 도메인은 허용하지 않는다.

URL은 스크립트 마지막에 출력한다. 같은 Google 계정으로 로그인해야 접근할 수 있다.
공유 가능한 공개 서비스나 실제 학생자료 처리 환경으로 사용하지 않는다.

## 확인

`/agent`를 열고 자동 준비 후 SCH-001의 누락 서류를 요청한다.
도구 실행 결과에 `수상 증빙`이 나타나는지 확인한다.
보완 초안 작성을 허용하고 초안을 요청한 뒤, 내용을 확인하고 저장한다.
SCH-005에서는 합성 승인액·지급액 불일치를 확인한다.

설치 로그와 실행 로그에 토큰·환경 파일 본문을 출력하지 않는다.
`/tmp/buddy-runtime/logs`에는 웹·API·Ollama 진단 로그가 있다.

공식 문서:
- https://cloud.google.com/shell/pricing
- https://docs.cloud.google.com/shell/docs/using-web-preview
- https://docs.cloud.google.com/shell/docs/how-cloud-shell-works
