# 05. BUDDY 기술 아키텍처 · 데이터 모델 · API 계약 · 비기능 요구사항

> **통합본 v1.1 · 2026-11-11 정리** — 원본: 「최종개발기준서 v1.0」(2026.09.30) §15~17 + 「장학업무 상세기능명세서 v1.0」(2026-11-09) §4 데이터 모델·§5 API 계약·§9 비기능 요구사항.
> 여기 있는 API·테이블은 모두 **설계 제안**이다. 구현된 코드나 실제 학교 API가 아니다.
> 본문 [C]·[P]·[S] 표기는 `09_BUDDY_사업성_발표_원자료_출처.md` §30의 출처 목록을 가리킨다. `§NN`은 원래 기준서의 장 번호다.
> 실제 저장소 구조·런타임 버전·CI는 `08_BUDDY_개발환경_협업_가이드.md`에 있다.

---

## §15. 전체 기술 아키텍처와 배포 경계

### 15.1 구조 설계안

```text
[학생 / 담당자 / 승인자]
           │ 인증된 요청
           ▼
[웹 UI: Next.js · React · Tailwind]
           │
           ▼
[업무 API: FastAPI]
  ├─ 기관 정책 검사 · 사용자 권한 · AI 위임 검사
  ├─ 작업 계획 · 승인 · 실행 이력
  ├─ 문서/일정/업무/장학금 공통 서비스
  └─ 허용된 도구 실행 게이트웨이
           │
           ├── [PostgreSQL: 업무·규칙·권한·RLS]
           ├── [식별정보 저장소: 별도 접근 통제]
           ├── [암호화 문서 저장소]
           ├── [키 관리: KMS / 운영 고도화 시 HSM]
           ├── [작업 큐 → 격리된 파일 검사·추출·내부 AI]
           ├── [권한을 반영한 검색·파생 데이터 저장소]
           └── [별도 감사로그·보존·백업 경로]

[선택적 외부 서비스]
  공개 안내·허가된 비개인 업무만 통과하는 별도 연결 경로
  학생 원문·개인별 검토 자료는 기본 전송 금지
```

이 구성도는 논리적 분리를 뜻한다. MVP에서 모든 구성요소를 별도 물리 서버로 구매해야 한다는 뜻은 아니다. 다만 같은 서버의 컨테이너로 나눴다면 그 사실과 남는 관리자 접근 위험을 명시한다.

### 15.2 최초 스택을 어떻게 이어받는가

| 항목 | 최초 기획 | 현재 개발안 |
|---|---|---|
| 프런트엔드 | Next.js 14 App Router·React | 구조 유지. 운영 버전·보안 패치는 개발 착수 시 확정 |
| 디자인 | Tailwind·Lucide/FontAwesome | 기존 UX 자산 재사용, 불필요한 외부 스크립트 제한 |
| 백엔드 | 목표에 FastAPI 포함 | 정책·승인·문서 처리의 중앙 API로 구체화 |
| DB | PostgreSQL·Supabase | 유지 가능. 일반 요청과 관리자 작업 권한 분리 |
| AI | GPT-4o-mini | 최초 후보로 보존. 내부 모델·외부 모델을 교체 가능한 인터페이스로 분리 |
| 저장소 | Cloudflare R2 | 합성자료 데모 후보. 실자료 저장은 기관 승인 조건으로 재선정 |
| 배포 | Vercel·GitHub CI/CD | 합성자료 개발과 실자료 운영 경로 분리 |
| 파일 접근 | 5분 Presigned URL | 민감 원문은 세션·권한 확인 게이트웨이 우선 |

특정 버전이나 제품을 이 문서에서 ‘현재 최고’로 확정하지 않는다. 기존 초안의 기술을 기록하면서, 보안과 실제 운영 제약에 따라 선택할 수 있도록 한다. [C1][C5]

### 15.3 개발·데모·실운영을 분리한다

**개발·평가 환경:** 합성 학생자료, 가상 규정, 모의 학교 계정·API, 실제 송금 없음.

**제한적 실증 환경:** 학교 승인 이후에만 승인된 항목·사용자·기간으로 운영한다. 허용된 저장 위치·처리 환경·계약을 충족해야 한다.

**실운영 환경:** 전산·개인정보·장학금 담당부서가 역할·보존·사고 대응·연계 범위를 확정하고 검증한 뒤 도입한다. 내부망이라는 이유만으로 인증·권한 검사를 생략하지 않는다. [S01]

### 15.4 스택 최신화 메모 (2026-11-11 정리 시 추가)

15.2 표의 ‘현재 개발안’ 이후, 개발환경 가이드(10-05)에서 다음이 구체화됐다.

| 항목 | 기준서 15.2 (09-30) | 개발환경 가이드 (10-05, 최신) |
|---|---|---|
| 프런트엔드 버전 | Next.js 14 구조 유지, 버전은 착수 시 확정 | `pnpm create next-app@latest` (TS·Tailwind·ESLint·App Router·src-dir), 설치 시점 버전을 `pnpm-lock.yaml`로 고정 |
| 런타임 | 미지정 | Dev Container에서 Node 24 · Python 3.13 고정, 패키지 관리는 pnpm(워크스페이스) · uv |
| 백엔드 골격 | FastAPI 중앙 API | `apps/api/app/{core,routers,services,models}` — `core/policy.py`, `services/permissions.py`에서 정책·권한을 서버 측 강제 |
| DB | PostgreSQL·Supabase | 각자 Local Supabase(Supabase CLI) → migration 파일 → Preview/Staging. 필요 시 Supabase Branching |
| 저장소·배포 | Vercel·GitHub CI/CD | Private 모노레포 `buddy-workspace`, GitHub Actions(web·api job), Vercel Preview(Root `apps/web`) |
| API 배포 | 미지정 | Vercel Python Runtime 가능. 긴 문서 처리·격리 스캔·worker queue는 별도 worker/컨테이너로 분리 |

## §16. 데이터 모델 설계안 — 공통 플랫폼(Core)

다음은 실제 ERD와 마이그레이션을 만들기 위한 **초기 논리 모델**이다. 구현된 테이블 목록이 아니다.

| 객체 | 핵심 속성·관계 | 보안 요구 |
|---|---|---|
| organizations | 기관 ID·정책 버전 | 기관 간 경계 |
| users / memberships | 사용자·기관·역할·상태 | 검증된 소속, 회수 이력 |
| workspaces / assignments | 업무 공간·담당자·범위 | 담당 신청 건까지 제한 |
| work_profiles | 업무 유형·설정 JSON·버전 | 자연어 초안과 활성 설정 분리 |
| policy_sets | 기관 정책·승인자·버전 | 일반 사용자·AI 수정 금지 |
| ai_delegations | 주체·행위·범위·모드·만료 | 명시적 위임·기본 차단 |
| workflow_templates | 단계·상태 전이·역할 | 승인된 전이만 허용 |
| scholarship_cycles | 유형·모집 회차·기간·규칙 참조 | 실제 규정 출처 |
| applications | 신청 건 ID·회차·상태 | 기관·담당 관계 연결 |
| identity_records | 이름·학번·연락·필요 지급 정보 | 분리 저장·필드 접근 통제 |
| documents / versions | 문서 ID·신청 건·유형·버전·저장 키 | 원문 암호화·버전 보존 |
| document_fields | 추출 값·원문 위치·확인 상태 | 필요한 필드만·추출 이력 |
| rule_sets / rules | 조건·출처·적용 기간·버전 | 활성화 승인 |
| review_results | 값·규칙·문서 버전·결과·의견 | 최종 결정과 구분 |
| tasks / events | 담당자·기한·관련 신청 건 | 제목·설명에도 개인정보 정책 |
| action_plans / approvals | 계획·대상·변경 내용·승인·만료 | 변경 시 승인 무효화 |
| execution_jobs | 단계·중복 방지키·실행 결과 | 실행 시 권한 재검사 |
| derived_artifacts | 요약·인덱스·보고서·출처 | 원본 접근권한 추적 |
| audit_events | 주체·대상·행위·결과·시각 | 원문 제외·변조 탐지 |
| retention_records | 보존 근거·기간·파기 상태 | 원본과 파생 자료 연결 |

공유되는 업무 데이터에는 기관 식별자와 소속 관계를 명확히 둔다. 기관이 다른 문서·신청 건·규칙을 잘못 연결할 수 없도록 참조 관계도 검사한다. 단순히 URL의 `tenant_id`나 클라이언트가 보낸 `user_id`를 믿지 않는다.

암호화된 필드를 인덱싱·검색하는 과정에서 평문 사본이 생기지 않는지 별도로 점검한다. 모든 데이터가 항상 같은 방식으로 암호화된다고 가정하지 말고, 원문·필드·검색·캐시·로그별 보호 방식을 표로 관리한다.

## 16-B. 데이터 모델 — 장학 모듈 (권장 PostgreSQL / 예시 스키마) 〔명세서 §4, 2026-11-09〕

| 테이블 | 필수 주요 컬럼 | 주요 제약 |
|---|---|---|
| `users` / `user_scopes` | user_id, role, dept_id, program_id, valid_from/to | 소속·역할·사업 범위 분리 |
| `scholarship_programs` | program_id, name, origin, payout_nature, selection_owner, owner_dept | 지급 성격 미정은 승인 불가 |
| `program_rounds` | round_id, program_id, school_year, term, dates, state | 유효 회차와 상태 |
| `rule_versions` | rule_version_id, round_id, source_url, effective_from/to, approved_by, status, rule_json | 승인 전 평가 사용 금지 |
| `document_requirements` | requirement_id, round_id, doc_type, required, valid_from/to | 회차별 요구서류 관리 |
| `applications` | application_id, round_id, student_id, method, state, created_by, row_version | 고유키 round+student+신청차수(정책별) |
| `nominations` | nomination_id, application_id, dept_id, nominator_id, reason, status | 학과 범위와 추천/최종 선정 분리 |
| `student_snapshots` | snapshot_id, student_id, school_year, term, affiliation, enrollment, gpa, credits, source_id, captured_at | 출처·시점 불변 |
| `tuition_snapshots` | tuition_snapshot_id, student_id, year, term, tuition_required, discount, payment_state, source_id | 학생·학기와 금액 일관성 |
| `scholarship_receipts` | receipt_id, student_id, year, term, program_id, nature, amount, origin_state, source_id | 동일 원본 ID 중복 계산 금지 |
| `loan_snapshots` | loan_snapshot_id, student_id, year, term, loan_amount, repaid_amount, verification_state | 미확인 상태 별도 |
| `documents` | document_id, application_id, type, storage_key, sha256, classification, version, uploaded_by | 원본 보존/인증 다운로드 |
| `ai_runs` / `extracted_fields` | run_id, model_version, schema_version, document_id, field_key, value, confidence, evidence_ref | 원문 근거/모델 버전 필수 |
| `review_issues` / `evaluations` | issue_id, application_id, rule_version_id, outcome, reason_code, evidence, resolved_by | 판정+이슈 분리 |
| `committee_cases` / `approvals` | case_id, application_id, step, actor_id, decision, snapshot_hash, decided_at | 승인권·단계·불변 스냅샷 |
| `awards` | award_id, application_id, decided_amount, nature, approval_id, state | 확정액 변경은 정정 이벤트 |
| `payment_batches` / `payment_items` | batch_id, award_id, channel, planned_amount, verification_state, result_state, idempotency_key | 지급 중복·금액 제약 |
| `reconciliations` / `recoveries` | payment_item_id, expected_amount, observed_amount, delta, recovery_state | 원지급 불변·사후 추적 |
| `tasks` / `notifications` | task_id, assignee_id, due_at, trigger_event, approval_state | 자동 알림만, 임의 확정 금지 |
| `integration_imports` | import_id, source_kind, source_hash, schema_version, row_count, imported_by, status | 이력·재반입 멱등 |
| `audit_events` | event_id, actor_id, action, target_type/id, before_hash, after_hash, timestamp, reason | append-only 및 민감정보 마스킹 |

**숫자 자료:** 금액은 원화 정수(`BIGINT`, 음수 불가), 학점·평점은 정밀 숫자(`NUMERIC`), 시간은 시간대 포함 시각(`TIMESTAMPTZ`) 사용. 학생은 이름으로 JOIN하지 않고 내부 `student_id`를 사용. 반입 원천의 학번은 권한에 맞게 암호화·마스킹한다.

**최소 인덱스·제약:** `(round_id, student_id, attempt_no)` 유니크, `(student_id, school_year, term)` 학사/등록금 인덱스, `(source_kind, external_id)` 원천 ID 유니크, `amount >= 0`, `state` enum, optimistic `row_version`, `payment_batch + award + installment` 고유. 모든 테이블은 FK·삭제 정책과 기관별 보존기간을 갖는다.

## 16-C. 두 데이터 모델의 대응 (정리 시 추가)

§16은 플랫폼 전체의 논리 객체, 16-B는 장학 모듈의 테이블 수준 설계다. 같은 개념을 다른 이름으로 부르는 곳이 있으므로 마이그레이션을 만들기 전에 이름을 하나로 정해야 한다. 아래는 겹치는 부분의 대응이며, **구체 컬럼이 있는 16-B(최신)를 우선**하되 §16에만 있는 Core 객체는 그대로 추가한다.

| §16 Core 객체 (09-30) | 16-B 장학 테이블 (11-09) | 정리 |
|---|---|---|
| organizations | (없음) | Core 유지 — 16-B는 단일 기관 가정. 기관 경계가 필요하면 `organization_id`를 장학 테이블에도 둔다 |
| users / memberships | users / user_scopes | 같은 개념. 소속·역할·사업 범위·유효기간 |
| workspaces / assignments | user_scopes(program_id) | 담당 범위 표현이 겹침 |
| work_profiles · policy_sets · ai_delegations · workflow_templates | (없음) | Core 전용 — 온보딩·AI 위임 |
| scholarship_cycles | scholarship_programs + program_rounds | 16-B가 사업 마스터와 회차로 분리 |
| applications | applications + nominations | 16-B가 추천 건을 분리 |
| identity_records | (없음 — `student_id` 내부키, 학번 암호화·마스킹만 언급) | Core 유지 — 식별정보 분리 저장(06 문서 SEC-06) |
| documents / versions | documents(version, sha256) + document_requirements | 같은 개념 |
| document_fields | ai_runs / extracted_fields | 16-B가 모델·스키마 버전까지 기록 |
| rule_sets / rules | rule_versions(rule_json) | 같은 개념 |
| review_results | evaluations / review_issues | 16-B가 판정과 이슈를 분리 |
| tasks / events | tasks / notifications | 내부 일정(events)은 Core, 알림은 16-B |
| action_plans / approvals | committee_cases / approvals | AI 작업 계획 승인(Core)과 결재 승인(장학)은 다른 것이므로 테이블을 구분할지 결정 필요 |
| execution_jobs | payment_batches(idempotency_key), integration_imports | 중복 방지키 개념이 겹침 |
| derived_artifacts · retention_records | (없음) | Core 유지 — 파생 결과 추적·보존/파기 |
| audit_events | audit_events | 동일 |
| (없음) | student_snapshots · tuition_snapshots · scholarship_receipts · loan_snapshots · awards · reconciliations / recoveries | 장학 전용 |

## §17. API·작업 계약 설계안 — 공통 플랫폼(Core) 후보

### 17.1 주요 API 후보

| API 후보 | 용도 | 실행 조건 |
|---|---|---|
| POST /onboarding/drafts | 자연어 업무 설정 초안 생성 | 인증, 기관 범위 |
| POST /work-profiles/{id}/activate | 확인된 프로필 활성화 | 사용자 확인, 기관 정책 검사 |
| GET /ai-permissions/effective | 실제 적용되는 AI 권한 조회 | 현재 사용자·업무 범위 |
| POST /ai-delegations/preview | 위임 변경 영향 확인 | 사용자의 위임 가능 범위 |
| POST /ai-delegations | 확인한 권한 설정 저장 | 상위 금지 우회 불가 |
| POST /commands/plan | 자연어 작업 계획 초안 | 허용 도구와 최소 문맥 |
| POST /plans/{id}/approve | 구체적 계획 승인 | 승인자 역할·버전·유효기간 |
| POST /plans/{id}/execute | 승인·권한에 맞는 실행 | 실행 직전 재검증·중복 방지 |
| POST /applications | 신청 건 접수 | 제출 권한·회차 검증 |
| POST /applications/{id}/documents | 해당 신청 건에 파일 접수 | 소유·담당 관계·안전한 파일 경로 |
| GET /documents/{id}/view | 권한 기반 문서 열람 | 세션·문서·필드 정책 |
| POST /applications/{id}/review | 1차 검토 실행 | 승인 규칙·문서 접근 위임 |
| POST /review-results/{id}/verify | 추출·검토 결과 사람 확인 | 원문 접근·담당 권한 |
| POST /applications/{id}/decision | 최종 검토 결과 확정 | 사람의 승인 경로, AI 도구 제외 |
| POST /payment-batches/preview | 모의 지급 명세 생성 | 승인된 대상만 |
| POST /exports/preview | 내보내기 대상·항목 미리보기 | 반출 권한·기관 정책 |
| POST /ai-delegations/{id}/revoke | AI 위임 회수 | 본인 또는 관리 권한 |
| GET /audit-events | 허용된 감사 이력 조회 | 감사 역할·필요 범위 |

실제 API 이름·상태코드는 개발 시 합의한다. 모든 API는 입력 검증, 인증·인가, 오류 처리와 개인정보를 제외한 감사 기록을 공통 적용한다. 예측하기 어려운 ID만으로 접근을 보호하지 않는다.

### 17.2 AI 작업 계획의 예시

```json
{
  "plan_type": "scholarship_document_review",
  "scope_ref": "assigned-demo-cycle",
  "actions": [
    {"tool": "read_approved_fields", "target_ref": "application-demo-0042"},
    {"tool": "check_required_documents", "rules_ref": "approved-demo-v1"},
    {"tool": "create_internal_task_draft", "target_ref": "application-demo-0042"}
  ],
  "unresolved_items": [],
  "requires_external_transfer": false
}
```

이 JSON은 **설계 예시**다. AI가 반환한 `requires_external_transfer: false`를 보안 사실로 신뢰하지 않는다. 서버가 실제 도구·입력·목적지를 기준으로 외부 전송 여부를 계산한다. 대상 참조도 다시 인가하며, 사용자·기관·자격증명은 검증된 서버 문맥에서 부여한다.

## 17-B. API 계약 — 장학 모듈 (설계 제안: 실제 학교 API가 아님) 〔명세서 §5, 2026-11-09〕

| 메서드·경로 | 기능 | 권한/특이사항 |
|---|---|---|
| `POST /api/v1/programs` | 사업 생성 | 사업 관리자, PRG-01 |
| `POST /api/v1/programs/{id}/rounds` | 학기 회차 생성 | PRG-02 |
| `POST /api/v1/rounds/{id}/rules/draft` | 규칙 초안 등록 | PRG-05/06, 승인 전 비활성 |
| `POST /api/v1/rounds/{id}/rules/{version}/approve` | 규칙 승인 | 규정 승인자, 자기 승인 정책 검토 |
| `POST /api/v1/applications` | 직접 신청·추천 건 생성 | APP-01/02, 현재 회차·권한 확인 |
| `POST /api/v1/imports/preview` | 명단 반입 미리보기 | APP-03, 파일 저장/미리보기 분리 |
| `POST /api/v1/imports/{id}/commit` | 검증된 명단 반입 | 관리자, 멱등키 필수 |
| `POST /api/v1/applications/{id}/documents` | 파일 등록 | APP-05, 안전 검사·정책 적용 |
| `POST /api/v1/documents/{id}/analyze` | 비동기 AI 분석 작업 | DOC-01~05, 외부전송 게이트 |
| `GET /api/v1/applications/{id}/evidence` | 원문·추출 근거 열람 | SEC-02/03, 필드별 인가 |
| `POST /api/v1/applications/{id}/evaluate` | 승인 규칙 평가 | REV-01, 입력·버전 스냅샷 |
| `POST /api/v1/applications/{id}/issues/{issue}/resolve` | 담당자 이슈 해결 | 사유·권한 필수 |
| `POST /api/v1/applications/{id}/nominate` | 추천/교체 | APR-02, 학과 범위 |
| `POST /api/v1/approval-cases/{id}/decisions` | 승인/반려 | APR-05, 권한·상태·분리원칙 |
| `POST /api/v1/payments/batches` | 지급안 생성 | PAY-01, 최종 승인 완료 필요 |
| `POST /api/v1/payments/batches/{id}/validate` | 지급 직전 검증 | PAY-02, 보류 상태 분기 |
| `POST /api/v1/payments/batches/{id}/simulate` | 합성 지급결과 생성 | PAY-06, 실제 송금 아님 |
| `POST /api/v1/payments/reconciliations/import` | 지급결과 반입·대사 | PAY-07, 정합성·멱등 검사 |
| `GET /api/v1/audits` | 감사 조회 | 감사 전용 권한·범위 제한 |

### 공통 API 오류 규격

```json
{
  "error": {
    "code": "PAYMENT_BLOCKED_BY_UNRESOLVED_ISSUES",
    "message": "확인되지 않은 자격/중복지원 이슈가 있어 지급안을 확정할 수 없습니다.",
    "details": {"application_id": "app_demo_42", "issue_ids": ["issue_demo_7"]},
    "request_id": "req_demo_001"
  }
}
```

- `400` 형식 오류, `401` 미인증, `403` 권한 없음, `404` 접근 불가 대상(정보노출 위험에 따라 404 선택 가능), `409` 상태 충돌/중복 제출, `422` 의미상 검증 실패, `503` 연계·AI 의존 시스템 장애.
- 변경성 API는 역할·대상·현재 상태를 서버에서 매번 검증. 멱등키를 받고 DB 트랜잭션과 감사 이벤트를 함께 기록.
- **내부 이벤트:** `application.submitted`, `document.uploaded`, `ai.analysis.completed`, `evaluation.completed`, `approval.decided`, `payment.on_hold`, `payment.reconciled`, `recovery.opened`.

## 17-C. 두 API 목록의 대응 (정리 시 추가)

§17.1은 이름·상태코드를 “개발 시 합의”로 남긴 후보이고, 17-B는 `/api/v1` 접두와 오류 규격까지 정한 최신안이다. 겹치는 경로는 **17-B를 따르고**, §17.1에만 있는 Core 경로는 같은 접두·오류 규격으로 맞춘다.

| §17.1 Core 후보 (09-30) | 17-B 장학 모듈 (11-09) | 정리 |
|---|---|---|
| POST /onboarding/drafts, /work-profiles/{id}/activate | (없음) | Core 유지 → `/api/v1/…`로 맞춤 |
| GET /ai-permissions/effective, POST /ai-delegations(/preview), /ai-delegations/{id}/revoke | (없음) | Core 유지 |
| POST /commands/plan, /plans/{id}/approve, /plans/{id}/execute | (없음) | Core 유지 — AI 작업 계획 승인. 결재 승인(approval-cases)과 다름 |
| POST /applications | POST /api/v1/applications | 17-B 사용 |
| POST /applications/{id}/documents | POST /api/v1/applications/{id}/documents | 17-B 사용 |
| GET /documents/{id}/view | GET /api/v1/applications/{id}/evidence | 원문 열람(Core)과 근거 열람(장학)이 겹침 — 둘 다 필요하면 필드별 인가를 동일하게 |
| POST /applications/{id}/review | POST /api/v1/documents/{id}/analyze + /applications/{id}/evaluate | 17-B가 AI 분석과 규칙 평가를 분리 |
| POST /review-results/{id}/verify | POST /api/v1/applications/{id}/issues/{issue}/resolve | 사람 확인 경로 |
| POST /applications/{id}/decision | POST /api/v1/approval-cases/{id}/decisions | 17-B 사용 — AI 도구에서 제외하는 원칙 유지 |
| POST /payment-batches/preview | POST /api/v1/payments/batches, …/validate, …/simulate | 17-B가 생성·재검증·모의 실행으로 세분화 |
| POST /exports/preview | (없음 — PAY-06 내보내기) | Core 유지, 반출 승인(06 문서 SEC-10) |
| GET /audit-events | GET /api/v1/audits | 17-B 사용 |
| (없음) | /programs, /rounds, /rules, /imports, /nominate, /reconciliations/import | 장학 전용 |

## 비기능 요구사항 (권장 시험 기준) 〔명세서 §9, 2026-11-09〕

- **인가:** 모든 CRUD/검색/다운로드/AI 작업에 동일한 정책. 클라이언트 UI 숨김만으로 보안 성립하지 않음.
- **정확성:** 금액 계산은 AI가 아닌 결정적 코드·정수 단위. 동일 버전·입력에서 판정 결과 동일.
- **가용성:** AI 호출 실패가 기존 신청자료를 삭제·변경하지 않음. 작업 큐 재시도는 멱등 처리.
- **추적성:** 모든 판단은 `사용 데이터 출처 + 스냅샷 시각 + 규칙 버전 + 담당자 결정 + 최종 결과` 연결.
- **성능(목표 제안):** 합성 신청 100건 기준 리스트 화면 P95 2초 이내, AI 분석은 비동기 작업으로 진행률 제공. 수치는 학교 실제 규모 파악 후 조정.
- **보안:** HTTPS, 저장 암호화, 개인정보 마스킹, 다운로드 접근 로그, 최소 권한·보존 정책. 프롬프트 인젝션 차단.
- **배포/데이터:** 실제 학생자료는 개발 저장소·프롬프트·오류 로그·샘플에 포함하지 않음. 별도 승인 전 합성자료만 사용.
- **운영:** 규정 적용판·규정 소유자·내부 결재선·대외 연계 계약·학교 데이터 이용 가능 여부를 승인 문서로 관리.
