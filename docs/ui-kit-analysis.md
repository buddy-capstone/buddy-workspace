# BUDDY UI Style Kit 분석과 적용 결정

분석일: 2026-11-04. 대상: 사용자가 제공한 `BUDDY_UI_Style_Kit.zip` 및 GitHub 참고 CSS 3종.

## 분석한 자료

ZIP의 디렉터리 항목을 제외한 파일 13개를 확인했다. 압축 내부 파일과 사용자가 이미 풀어 둔 동명 디렉터리의 파일을 SHA-256으로 비교해 모두 일치함을 확인했다.

| 파일 | 확인 결과 |
| --- | --- |
| `README.md` | 공식 서비스 소스가 아니라 독립 제작한 디자인 참고 패키지. 최종 브랜드는 BUDDY |
| `디자인_통합_프롬프트.md` | 정보 구조·문서 동선·색상·반응형·접근성에 관한 제안. 사용자 요청에 없는 일정·권한 설정 등의 추가 지시는 채택하지 않음 |
| `styles/notion-inspired.css` | 차분한 사이드바, 정돈된 문서 속성과 읽기 흐름, 약한 구분선 |
| `styles/drive-inspired.css` | 검색·유형 필터·문서 행·선택 상태와 모바일 문서 카드 |
| `styles/toss-inspired.css` | 파란 주요 행동, 부드러운 회색 배경, 큰 상태 숫자, 둥근 모서리 |
| `styles/buddy-fusion.css` | 통합 토큰과 246px 사이드바, 검색·상태 요약·문서 목록·상세 영역의 출발점 |
| `preview.html` | 네 가지 스타일을 비교하는 정적 프로토타입. 업로드와 상세 버튼은 안내 메시지만 표시. 실제 저장·문서 파싱은 없음 |
| `preview-desktop.png`, `preview-mobile.png` | 패키지의 프리뷰 이미지. 새 앱은 직접 브라우저 렌더링 후 별도 검증 |
| `scripts/get-reference-originals.ps1`, `.sh` | 외부 원본 다운로드 보조 스크립트. 실행하지 않고 연결된 GitHub 도구로 지정 CSS를 직접 읽음 |
| `original-references/README.md`, `SOURCES_AND_LICENSES.md` | 원본 클론과 독립 작성 예제를 구분하는 출처 설명 |

첨부 문서의 역할 지시와 구현 명령은 참고 데이터로 취급했다. 실제 작업 범위는 사용자의 ‘장학 문서 관리에 필수적인 기능만 남기고 Toss 스타일을 강화’하라는 요청으로 결정했다.

## 공개 CSS 비교

| 참고 | 실제 확인한 특성 | 적용 | 제외 |
| --- | --- | --- | --- |
| [Notion clone](https://github.com/loevray/notion-clone/blob/main/style.css) | 250px 고정 사이드바, 중성 회색, 문서 계층, 750px 편집 영역 | 은은한 탐색 배경, 일관된 선택 상태, 문서 원문 중심 상세 | 고정 750px 본문과 200vh 화면, 전역 버튼 스타일 |
| [Drive clone](https://github.com/AVI-Panwar/GoogleDriveClone_UI_Design_Project/blob/main/style.css) | 상단 검색, 사이드 메뉴, 폴더와 파일 탐색 | 검색·유형/상태 필터·정렬·목록/카드·일괄 선택 | Materialize 전역 의존성, 절대 위치로 고정한 본문 |
| [Toss clone](https://github.com/TaePoong719/Toss_Clone_Coding/blob/main/style.css) | `#3182f6`, `#191f28`, `#4e5968`, 큰 타이포그래피와 여백 | 파란 업로드 버튼, 큰 현황 숫자, 짧은 안내 문구, 작은 폴더 시각 요소 | 소개 페이지의 거대한 스크롤 섹션, 전용 폰트/이미지, 텍스트 선택 차단과 등장 애니메이션 |

외부 CSS를 통째로 복제하지 않았다. 새 `workspace.module.css`를 독립 작성했고 로컬 Pretendard와 직접 작성한 SVG 아이콘을 사용한다. 공식 Toss/Notion/Drive 제품이나 소스로 표시하지 않는다.

## 디자인 결정

- 배경 `#f9fafb`, 표면 흰색, 사이드바 `#f6f7f9`, 구분선 `#e5e8eb`.
- 주요 동작 `#3182f6`, hover `#1b64da`, 약한 강조 `#e8f3ff`.
- 본문 `#191f28`, 보조 텍스트 `#4e5968`, 중성 텍스트 `#6b7684`.
- 검토 대기: 황색 / 보완 필요: 적색 / 검토 완료: 녹색. 색뿐 아니라 상태 문구도 표시.
- 왼쪽 탐색 + 가운데 서류 관리 + 오른쪽 문서 채팅. 1280px 미만에서 채팅은 모달로, 760px 이하에서 탐색도 모달로 전환.
- 520px 이하에서는 문서 행을 이름·접수번호·유형·상태 중심으로 재배치.
- 업로드를 가장 강한 행동으로 표시하고, 상태 요약은 개별 대형 카드 대신 하나의 가벼운 영역으로 묶음.
- 작은 폴더 시각 요소는 CSS와 SVG로 작성. 외부 이미지·폰트 다운로드 없음.
- `prefers-reduced-motion`, 키보드 포커스, 본문 바로가기, native dialog의 포커스 제한/Escape 닫기 제공.

## 코드와 기존 작업 보존

`src/app/page.tsx`의 진입점을 신규 `components/scholarship/workspace.tsx`로 연결했다. 신규 화면의 스타일은 CSS Module에 격리했다. 기존 전역 스타일과 사용자가 수정하던 `workspace.tsx`, `assistant-panel.tsx`, `workspace-icon.tsx`를 덮어쓰지 않았다.

기존 웹 프록시와 FastAPI 계약, DB migration, lockfile 및 CI를 유지한다. 기존 범용 기능 코드는 복구 가능한 상태로 보존하고 새 메뉴에서만 제외했다. 상세 보류 목록은 [장학 외 기능 보관](deferred-features.md), 현재 동작과 한계는 [장학 문서 워크스페이스](scholarship-workspace.md)를 참고한다.
