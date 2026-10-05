# 합성자료 개발 원칙

개발·테스트·Preview에는 생성한 가상자료만 사용합니다. 실제 학생자료,
학번, 연락처, 계좌, 성적표, 학교 내부 문서와 secret를 저장하지 않습니다.

API는 DATA_MODE=synthetic만 허용합니다. 이 제한은 업로드 내용 검사나
완성된 개인정보 보호 기능을 의미하지 않습니다. 업로드 기능은 아직 없습니다.

서버 키는 apps/api/.env 또는 호스팅 secret 저장소에만 넣습니다.
NEXT_PUBLIC_*에는 서버 키를 넣지 않습니다. CI는 사용자 secret가 필요 없습니다.

합성 fixture는 tests/fixtures/synthetic에, DB 구조는 supabase/migrations에
기록합니다. 로컬 seed는 명시적으로 합성자료임을 표시합니다.
