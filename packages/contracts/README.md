# Shared contracts

웹(TypeScript)과 API(Python)가 함께 쓰는 입출력 타입을 두는 곳입니다. 지금은 비어 있습니다.

포털 연계 인터페이스(읽기 R1~R7, 업로드 초안 W1~W2, 변동 알림 E1~E4)를 구현할 때 그 타입을 여기에 둡니다. 목록은 [docs/planning/21](../../docs/planning/21_포털연동_데모세계_설계안_2026-12-01.md)의 §7에 있습니다.

계약을 바꿀 때는 TypeScript 타입, API의 Pydantic 모델, 연결 검사(`scripts/test-connected.mjs`)를 함께 맞추고 서버·AI 담당이 같이 검토합니다.
