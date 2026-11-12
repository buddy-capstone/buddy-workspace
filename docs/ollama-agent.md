# Ollama 합성 장학업무 에이전트

## 구현 범위

웹의 **BUDDY AI** 또는 `/agent`를 열면 자동으로 AI 연결을 확인한다.
Next.js → FastAPI → 로컬 Ollama로 요청하고 모델이 도구를 선택한다.
신청 목록 조회, 단건 조회, 규칙 검토, 보완 업무 초안을 지원한다.
초안을 확인한 사용자가 업무 저장을 누르면 API 로컬 SQLite에 보관한다.
이 저장은 장학 결재·지급·이메일 발송이 아니다.

사용 데이터는 기존 `createWorkflowCases()`의 초기 합성 사례 5건을 옮긴
`scholarship-seed-2026-11-08-v1`이다. IndexedDB 수정값, 업로드 파일,
문서 원본은 전송하지 않는다. 원문 분석·OCR·실제 학적 조회는 미구현이다.
답변과 검토 근거는 한국어 문장으로 표시한다. 모델명·연결 상태·원시 JSON·내부 식별자는 기본 화면에 표시하지 않는다. 기존 규칙 도우미 선택 메뉴는 제거했다.

## 로컬 실행

프로젝트의 기존 고정 버전 의존성을 먼저 설치한다. Python 3.14, uv 및
Node/pnpm 버전은 루트 README를 따른다. lockfile은 변경하지 않는다.

```powershell
pnpm.cmd env:setup
node scripts/setup-agent.mjs
```

스크립트는 무작위 서버 간 토큰을 두 로컬 환경 파일에 저장한다.
토큰은 브라우저에 전달하지 않으며 기존 환경 항목을 보존한다.
기존 토큰이 불일치하면 덮어쓰지 않고 종료한다.

Ollama를 설치한 PC에서 도구 호출을 지원하는 로컬 모델을 준비한다.
기본 모델은 `qwen3:8b`이며 PC 메모리·GPU에 따라 다른 로컬 모델을
`apps/api/.env`의 `OLLAMA_MODEL`로 지정할 수 있다.

```powershell
ollama pull qwen3:8b
```

Ollama 트레이 앱이 이미 실행 중이면 종료한 뒤, 별도 터미널에서 실행한다.

```powershell
$env:OLLAMA_NO_CLOUD='1'
$env:OLLAMA_HOST='127.0.0.1:11434'
ollama serve
```

다른 터미널 두 개에서 저장소 루트 기준으로 실행한다.
공유 preview 대신 로컬 접속만 사용한다.

```powershell
uv run --project apps/api uvicorn app.main:app --app-dir apps/api --host 127.0.0.1 --port 8000
pnpm.cmd --dir apps/web dev --hostname 127.0.0.1
```

브라우저에서 `http://127.0.0.1:3000/agent`를 열고 AI가 자동으로 준비되면 바로 질문한다.
API와 Ollama가 컨테이너 밖에 있다면 현재 loopback 제한으로 연결되지 않는다.
이 버전은 같은 PC·같은 네트워크 네임스페이스에서 실행한다.
공유 Codespaces/Vercel 배포의 AI 실행 경로로 사용하지 않는다.

Google Cloud Shell의 계정 전용 임시 실행은 [별도 안내](cloud-shell-preview.md)를 따른다.
정확한 Cloud Shell origin을 설정한 경우에만 해당 미리보기 경로도 허용한다.
일반 공개 웹 배포와 사용자 인증은 여전히 지원하지 않는다.

## 시연 순서

1. AI 화면을 열면 모델 설치와 도구 호출 지원 여부를 자동으로 확인한다.
2. SCH-001 선택 후 “누락 서류를 확인해줘” 요청.
3. 실행 내역에서 `review_application` 결과와 수상 증빙 누락 확인.
4. 초안 작성 허용을 선택하고 “보완 업무 초안을 만들어줘” 요청.
5. 오른쪽 목록에서 신청번호·내용을 확인하고 업무 저장.
6. 새로고침 후 저장 결과 유지 확인. 같은 요청은 중복 생성하지 않는다.
7. SCH-005의 모의 승인액·지급액 불일치 검토.

## 실행·보안 경계

- API는 기본 비활성, development/test 환경과 32자 이상 서버 토큰 필요.
- Next 경로도 별도 활성화하고 localhost/loopback 접속만 허용한다.
- POST는 동일 origin 확인. 서버 토큰은 `NEXT_PUBLIC_*`에 넣지 않는다.
- 앱 설정의 Ollama/API 주소는 loopback만 허용한다. 클라우드 자동 fallback 없음.
- 단일 로컬 운영자 데모다. 공유 서버 토큰은 사용자 인증·조직 인가가 아니다.
- 웹 역할 미리보기를 인증으로 사용하지 않는다. 실제 학생정보 입력 금지.
- 모델에 승인·송금·삭제·외부 전송 도구를 제공하지 않는다.
- 6회 모델 호출, 도구 총 12회, 요청당 100초, 프로세스당 동시 실행 1개.
- 다중 API worker는 지원하지 않는다. 모델 호출마다 30초 제한을 둔다.
- 초안은 같은 데이터·내용이면 중복 생성하지 않는다. 승인 재시도도 같은 결과 반환.
- 초안 유효기간 24시간, 데이터 버전 불일치 시 저장 차단.
- 대화·실행 기록은 화면 메모리에만 있다. 전체 AgentRun 영구 기록은 후속 범위다.
- 초안/업무는 `apps/api/.agent-data/tasks.sqlite3`에 저장하며 Git에서 제외한다.
- 응답 대기 중단은 서버 작업 취소를 보장하지 않는다. 초안 목록을 다시 확인한다.
- 모델 오류가 나더라도 생성된 초안은 남을 수 있다. 목록에서 복구한다.
- 모델 답변의 사실성 보장은 하지 않는다. 도구 결과와 예시 근거를 대조한다.

## 변경 계약과 리뷰

Python 요청 계약은 `app/routers/agent.py`, TypeScript 결과 계약은
`apps/web/src/lib/agent-contract.ts`다. 기존 WorkProfile 계약·migration·lockfile은
변경하지 않는다. API·권한·통합은 송준혁, 웹은 노예현,
모델 도구 선택·합성 검토 평가는 전지민 리뷰를 권장한다.

## 검증

```powershell
python -m unittest discover -s apps/api/tests -p test_agent_core.py -v
pnpm.cmd lint:api
pnpm.cmd test:api
pnpm.cmd build:api
pnpm.cmd lint:web
pnpm.cmd typecheck:web
pnpm.cmd build:web
pnpm.cmd test:connected
node scripts/test-agent-proxy.mjs
```

core 테스트는 외부 모델 없이 범위 통제·도구 루프·초안 저장·중복 방지·만료를 검사한다.
모델이 도구를 올바르게 선택하는지는 실제 PC에서 위 시연으로 별도 평가한다.
실제 학생 문서, 학교 API, 사용자 인증·조직 인가, 문서 원문 인용,
지급·결재, SSE, background worker는 이 버전에 포함되지 않는다.

### 로컬 환경에서 확인한 결과

- Python 핵심 테스트 16개 통과: 실제 도구 루프, 범위 차단, 위임 거부,
  초안 중복 방지, 승인 재시도, 만료, 후속 모델 오류 시 부분 결과 보존.
- 새 TS/TSX 6개 구문 검사 및 실제 Next 프록시 코드의 13개 검증 시나리오 통과.
- 캐시된 React/Node 타입을 사용한 새 화면·프록시 및 로컬 import의 strict TypeScript 검사 통과.
- 실제 React 서버 렌더로 초기 안내·대상 선택·연결 전 실행 차단·입력 레이블 확인.
- Python 소스 컴파일과 `git diff --check` 통과.
- 설정 스크립트를 두 번 실행해 환경 파일 생성 및 재실행 확인. 토큰 출력 없음.

실행 호스트에는 Python 3.10만 있고 프로젝트의 Python 3.14·pnpm·Next 의존성과
Ollama는 준비되지 않았다. DNS 오류로 의존성 설치도 실패했다.
따라서 고정 버전 전체 API 테스트/lint/build, Next 전체 typecheck/build,
`test:connected`, 브라우저 상호작용 및 실제 모델 도구 선택은 미검증이다.
현재 작업용 다운로드 사본에는 기존 `PretendardVariable.woff2`도 누락돼 있다.
정상 Git clone의 해당 원본 파일을 복원해야 전체 웹 빌드를 진행할 수 있다.
위 단위 검증을 실제 모델 시연 성공으로 해석하지 않는다.

이후 Google Cloud Shell에서 전체 의존성을 설치해 실제 모델 연결과 웹 시연,
전체 테스트·빌드·프록시 통합 검증까지 수행했다.
최신 실행 결과와 임시 접속 주소는 [Cloud Shell 실행 기록](cloud-shell-preview.md)을 따른다.
