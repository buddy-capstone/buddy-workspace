# 업무 관리 서비스의 보드·카드·상세 UI: BUDDY 가독성 개선 근거

조사 기준일: 2026-11-08. 범위: Linear, Jira/Atlassian, Asana, Trello, monday.com, GitHub Projects의 공식 제품 문서·공식 디자인 시스템. 사용자 테스트 결과나 효과 수치를 확보한 조사가 아니라 실제 제품의 정보 구조와 표시 규칙을 비교한 조사다. 아래 Cited Findings는 문서 확인 사실, Inferences는 BUDDY에 적용하기 위한 설계 판단이다.

## 1. 보드와 카드의 정보 계층은 어떻게 설계하는가?

### Takeaway

가장 직접적인 공통점은 전체 목록을 상태/범주로 나누고, 카드에는 선택한 소수 속성을 배치하며, 전체 내용은 상세에서 읽게 하는 구조다. Jira가 명시한 제목 → 추가 필드 → 담당자 등 메타데이터의 3단 구조는 BUDDY 카드 개편에 특히 구체적인 출발점이다. [Jira 카드 구성](https://support.atlassian.com/jira-software-cloud/docs/customize-cards/) [Linear 표시 옵션](https://linear.app/docs/display-options/)

### Cited Findings

| 서비스 | 공식 문서에서 확인한 구조 | 참고할 핵심 |
|---|---|---|
| Linear | 보드는 그룹과 하위 그룹으로 구성할 수 있고 swimlane을 접을 수 있다. 카드에서는 설명을 표시하지 않으며, 속성이 많으면 전부 들어가지 않는다. Space 미리보기 또는 이슈 열기로 상세를 확인한다. | 목록 수준의 요약과 상세 내용을 명확히 분리한다. [Board layout](https://linear.app/docs/board-layout) |
| Jira | 기본 카드는 상단 요약, 중간 추가 필드, 하단 업무 유형·우선순위·담당자·추정치의 세 층이다. 추가 필드는 최대 3개이며 나머지는 카드를 열어 본다. | 제목 우선 + 짧은 메타데이터를 일관된 위치에 둔다. [Customize cards](https://support.atlassian.com/jira-software-cloud/docs/customize-cards/) |
| Asana | 보드는 작업을 section 사이에서 이동하는 방식이며, section·담당자·사용자 지정 필드로 그룹과 하위 그룹을 구성한다. 빈 그룹을 숨길 수 있다. | 업무 단계가 먼저, 부가 분류는 선택적으로 표시한다. [Board view](https://help.asana.com/s/article/board-view?language=en_US) |
| Trello | 보드 안에 여러 list, 각 list 안에 card가 있는 단순한 계층이다. list 간 카드 이동과 list 순서 변경을 지원한다. | 화면의 상하위 개념을 짧은 명사로 유지한다. [Create a board](https://support.atlassian.com/trello/docs/creating-a-new-board/) |
| monday.com | Kanban Column에서 상태 열을 선택하고, Card Columns에서 카드에 보일 속성을 선택한다. Divide by로 보조 그룹을 만들며 빈 그룹을 숨길 수 있다. | 상태 열·카드 필드·보조 분류를 서로 독립적인 설정으로 취급한다. [The Kanban View](https://support.monday.com/hc/en-us/articles/360000661379-The-Kanban-View) |
| GitHub Projects | Status, single-select, iteration 필드를 보드 열로 사용한다. 열 사이 카드 이동은 해당 필드 값을 바꾼다. 카드 필드와 열의 표시/숨김, 정렬, 가로 그룹화를 지원한다. | 위치가 의미를 가진다. 같은 기준을 열·필터·상태 변경에 일관되게 쓴다. [Customizing the board layout](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout) |

- Linear는 필터와 표시 옵션을 구분한다. 필터는 대상 이슈를 줄이고, 표시 옵션은 이슈를 유지한 채 카드/행의 속성을 보이거나 숨긴다. [Display options](https://linear.app/docs/display-options)
- GitHub의 열별 카드 수 제한은 초과 추가를 막는 강제 제한이 아니다. 따라서 그 패턴을 가져올 때 숫자를 승인 조건이나 업무 규칙처럼 해석해서는 안 된다. [Customizing the board layout](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout)

### Inferences

- **BUDDY 우선 적용:** 보드 상단에는 화면 제목, 현재 학기/업무 범위, 전체/진행 중 건수와 검색·필터를 배치한다. 그 아래 상태 열, 그 안에 카드가 놓이게 해 정보의 레벨을 시각적으로 고정한다.
- **카드 정보 순서 제안:** 업무 제목 → 장학 구분/대상 등 짧은 설명 한 줄 → 마감일·담당자. 신청 상세, 긴 안내문, 변경 이력, 문서 목록은 카드에서 분리한다.
- 동일한 정보의 위치와 폰트 수준을 카드마다 고정한다. 서로 다른 필드를 하나의 줄에 무작위 chip으로 쌓거나, 모든 텍스트를 작은 회색 보조문자로 만들지 않는다.
- 상태가 열 제목에 이미 나타난다면 카드에 같은 상태를 반복하는 효용을 검토한다. 예외·보완 필요·기한 초과처럼 열만으로 알 수 없는 정보에 카드의 강조 영역을 쓴다.
- 페이지 상단에 장식용 요약 카드·슬로건·일러스트가 많은 경우 업무 목록이 시작되는 위치를 아래로 밀 수 있다. BUDDY는 실제 업무를 읽고 선택하는 면적을 우선한다. 이는 제품 문서가 규정한 원칙이 아니라 이번 과업 목적에 대한 판단이다.
- 선택 가능한 설정이 많다는 사실을 기본 UI에 설정을 많이 노출해야 한다는 근거로 사용하지 않는다. 초기값을 잘 정하고 표시 조정은 하나의 메뉴로 모으는 편이 적절하다.

### Gaps

- 여섯 제품을 같은 데이터·화면 너비에서 조작한 비교 테스트는 수행하지 않았다. 특정 카드 너비, 기본 글자 크기, 그림자·모서리 수치가 공통 표준이라는 근거는 확보하지 않았다.
- BUDDY의 실제 상태 사전·권한·단계별 필수 문서는 이 조사 범위 밖이다. 상태 이름을 새로 발명하기보다 현재 도메인 모델과 사용자가 쓰는 한국어 명칭에 맞춰야 한다.

## 2. 상태 색과 라벨은 어떤 역할을 맡는가?

### Takeaway

색은 의미 있는 상태·행동에 연결하고 텍스트와 함께 읽히게 해야 한다. 서비스들의 지원 색 수나 꾸미기 기능을 그대로 복제하는 것보다, 업무 상태·주의·완료의 의미를 한 번 정해 반복하는 편이 BUDDY의 목표에 맞는다. 이는 아래 공식 기능·가이드에서 도출한 적용 판단이다.

### Cited Findings

- Atlassian의 색 가이드는 대부분의 배경·문자·도형에 중립색을 사용하고, 채도가 있는 색은 의미 전달·강조·연관에 사용한다고 설명한다. 브랜드 색은 주요 행동 또는 브랜드를 나타내는 요소에 쓰도록 구분한다. [Atlassian Color](https://atlassian.design/foundations/color)
- Atlassian의 lozenge는 대상을 이해·우선순위화·행동하는 방식에 영향을 주는 속성을 전달하는 작고 눈에 띄는 라벨이다. 문자는 이상적으로 한두 단어를 권장한다. [Lozenge](https://atlassian.design/components/lozenge/code)
- Trello 라벨은 색과 이름을 가질 수 있다. 보드에서 기본적으로 색만 보이는 설정을 클릭이나 단축키로 이름 표시 상태로 전환한다. 색각 보조 모드는 색 없이도 구분하도록 라벨에 기호를 추가한다. [Add a label to a card](https://support.atlassian.com/trello/docs/adding-labels-to-cards/)
- monday.com 상태 열은 상태를 나타내는 라벨·색·인덱스를 함께 관리한다. 라벨과 색을 보드마다 변경할 수 있으므로 같은 인덱스가 모든 보드에서 같은 의미라고 가정하면 안 된다고 공식 API 문서가 경고한다. [Status](https://developer.monday.com/api-reference/reference/status)
- Jira는 카드 색을 업무 유형·우선순위·담당자·쿼리 조건에 맞출 수 있다. 따라서 모든 제품의 카드 색을 반드시 상태만 나타내는 보편 규칙으로 해석할 수 없다. [Customize cards](https://support.atlassian.com/jira-software-cloud/docs/customize-cards/)

### Inferences

- **BUDDY 권장 매핑:** 기본/대기에는 중립색, 진행에는 브랜드와 조화되는 한 색, 완료에는 녹색, 보완 필요/주의에는 amber, 기한 초과/오류에는 red를 사용하되 실제 상태 데이터에 맞춰 확정한다. 이 팔레트 자체는 조사된 서비스의 공통 규격이 아니라 제안이다.
- 작은 점 하나에 상태 의미를 전부 맡기지 말고 “검토 중”, “보완 필요”, “처리 완료”, “기한 초과” 같은 짧은 한국어를 같이 노출한다. 색만 제거해도 업무 상태를 알 수 있어야 한다.
- 상태 강조는 badge/아이콘/짧은 문구처럼 한정된 면적으로 시작하고 카드 본문은 중립색으로 유지한다. 모든 카드·열·요약 패널을 서로 다른 pastel 배경으로 채우는 것은 피한다.
- 색을 상태와 장학 종류 양쪽에 무제한 중복 할당하면 읽는 사람이 두 의미 체계를 동시에 배워야 한다. 장학 종류는 중립 라벨, 상태·예외는 의미 색으로 분리하는 것이 적절하다.
- 위험·기한 초과가 없는 정상 업무에서는 강한 red가 보이지 않도록 한다. “긴급”은 꾸밈이 아니라 실제 분류 또는 날짜 계산에서 파생되어야 한다.
- 주요 작업 버튼 한 곳, 현재 선택한 내비게이션/탭, 선택된 카드 등에 브랜드 색을 일관되게 쓰면 “어디를 누를지”와 “어디에 있는지”가 분명해진다.

### Gaps

- 색상을 추가하면 처리 시간이 몇 % 줄어든다는 실증 근거는 찾지 않았다. 제품 기능 설명은 사용성 효과의 인과 증명이 아니다.
- 실제 BUDDY 색 대비는 구현된 색 쌍으로 검증해야 한다. 공식 문서에 색 체계가 존재한다고 해서 복제한 색 조합이 자동으로 접근성을 충족하는 것은 아니다.

## 3. 상세 정보와 조작은 어떻게 단계적으로 노출하는가?

### Takeaway

카드에서 대상을 찾고 상세에서 이해·처리하는 두 단계가 여러 제품에 반복된다. 상세 내부에서도 핵심 업무 내용과 보조 정보를 나누는 Jira의 구조가 한국어 장학 업무에 유용한 참고다. [Jira 상세 구성](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout) [Asana task fields](https://help.asana.com/s/article/task-fields?language=en_US)

### Cited Findings

- Jira 상세 레이아웃은 description fields, context fields, hide when empty, hidden fields로 구분한다. 가장 먼저 보는 description 영역에 중요한 필드를 두며, 보조 필드는 Details로 묶는다. 값이 없는 조건부 필드는 More fields 아래에 숨기고 값이 생기면 Details로 옮긴다. 사용자는 중요 context 필드를 고정할 수 있다. [Configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout)
- Asana에서는 작업을 클릭해 상세 pane을 열고 모든 필드를 찾아 수정할 수 있다. 제목, 담당자, 마감일, 프로젝트, 설명, 댓글 등을 다루며, 전체 화면으로 확장하는 동작도 지원한다. [Task fields](https://help.asana.com/s/article/task-fields?language=en_US)
- monday.com은 카드에 표시된 속성을 전체 팝업을 열지 않고 편집할 수 있고, 카드를 클릭하면 전체 상세 팝업을 연다. 추가 작업은 카드의 더보기 메뉴에 모은다. [The Kanban View](https://support.monday.com/hc/en-us/articles/360000661379-The-Kanban-View)
- Linear는 카드의 설명을 숨기고 미리보기 또는 전체 이슈로 더 많은 정보를 제공한다. [Board layout](https://linear.app/docs/board-layout)
- Trello의 Table view는 카드 이름으로 카드를 열고, 마감일·리스트·담당자·라벨은 표에서 직접 변경한다. 즉, 전체 맥락을 보는 동작과 작은 속성을 고치는 동작을 구분한다. [Table view](https://support.atlassian.com/trello/docs/single-board-table-view/)

### Inferences

- **상세 패널 첫 화면 제안:** 제목과 현재 상태 → 처리에 필요한 핵심 정보 → 다음 행동. 보조 정보/변경 이력은 뒤로 내려 배치한다. “무엇을 처리해야 하는지”를 읽기 전에 많은 설정·식별자·기술 정보를 만나지 않게 한다.
- “상세 보기”와 상태 변경 버튼은 다른 동작임을 시각적으로 분명히 한다. 전체 카드 클릭은 상세 열기에, 명시된 버튼/메뉴는 상태 수정에 연결해 오작동 가능성을 줄인다.
- 장학 업무에서는 금액·학기·선발 구분·마감·필수 문서처럼 판단에 필요한 필드를 고정된 label/value 구조로 제시한다. 긴 값은 줄바꿈하고, 표시할 값이 없는 부가 필드를 빈 박스처럼 늘어놓지 않는다.
- 예외 상태는 상세 상단에서 “보완 필요 — 재학증명서가 누락되었습니다”처럼 상태와 이유를 인접하게 둔다. 행동은 “서류 확인”, “보완 요청 내용 보기”, “처리 완료”처럼 대상·결과가 드러나는 동사로 쓴다. 실제 제품의 허용 행동에 맞춰 문구를 조정해야 한다.
- 접기/펼치기는 비핵심 내용에만 쓴다. 필수 조건이나 오류를 기본적으로 접어서 숨기지 않는다. 초기 표시를 간결하게 만드는 것과 의사결정 정보를 감추는 것은 다르다.
- 목록으로 돌아가면 기존 검색·필터·스크롤 맥락을 유지하는 것이 바람직하다. 이것은 이번 조사 문서가 명시한 모든 서비스의 동작이 아니라 BUDDY에 권장하는 상호작용이다.
- **구현 확인 항목:** 같은 업무 카드에서 제목·마감·담당자를 한눈에 찾을 수 있는지, 색을 제외해도 상태를 구분하는지, 상세 첫 화면에서 다음 행동을 찾는지, 작은 화면에서 상세·필터·버튼이 겹치지 않는지, 키보드로 카드/상세/닫기 동작을 수행하는지 확인한다. 이 항목들은 적용 후 평가 기준이다.

### Gaps

- 실제 BUDDY 사용자 관찰이나 장학 담당자 인터뷰는 수행하지 않았다. 필드 우선순위와 행동 문구는 현재 코드·데이터 구조 및 사용자의 업무 맥락을 확인해 확정해야 한다.
- 별도의 디자인 이미지 캡처·픽셀 측정은 수행하지 않았다. 이번 근거는 현재 공식 문서의 제품 구조·행동·규칙이며, 특정 서비스의 화면 전체를 모방하는 작업이 아니다.
