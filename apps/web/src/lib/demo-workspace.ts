import type { DocumentType } from "@buddy/contracts";

// UI-only synthetic examples, not database records or analysis results.
export const documentLabels: Record<DocumentType, string> = { application: "장학금 신청서", enrollment: "재학 증명서", transcript: "성적 증명서" };
export const statuses = ["접수", "보완 필요", "검토 대기"] as const;
export type ApplicationStatus = (typeof statuses)[number];
export type DemoApplication = { id: string; title: string; status: ApplicationStatus; documents: DocumentType[]; due: string; note: string };
export const applications: DemoApplication[] = [
  { id: "DEMO-001", title: "가상 신청 001", status: "보완 필요", documents: ["application"], due: "10.08", note: "재학·성적 증명서가 빠진 합성 예시입니다. 보완 요청 초안을 담당자가 확인하는 흐름을 보여줍니다." },
  { id: "DEMO-002", title: "가상 신청 002", status: "검토 대기", documents: ["application", "enrollment", "transcript"], due: "10.09", note: "서류 종류 3종이 있는 합성 예시입니다. 서류가 있다는 사실만으로 자격 충족이나 선발을 확정하지 않습니다." },
  { id: "DEMO-003", title: "가상 신청 003", status: "접수", documents: ["application", "enrollment"], due: "10.09", note: "접수 후 서류 목록을 정리하는 예시입니다. 실제 분류·추출·규칙 검사는 후속 구현입니다." },
  { id: "DEMO-004", title: "가상 신청 004", status: "보완 필요", documents: ["application", "transcript"], due: "10.12", note: "재학 증명서가 빠진 합성 예시입니다. 외부 발송이나 상태 변경을 수행하지 않습니다." },
  { id: "DEMO-005", title: "가상 신청 005", status: "검토 대기", documents: ["application", "enrollment", "transcript"], due: "10.12", note: "담당자가 근거를 확인하는 화면 예시입니다. 실제 기관 규정 판정 결과는 없습니다." },
  { id: "DEMO-006", title: "가상 신청 006", status: "접수", documents: ["application"], due: "10.14", note: "새 신청을 접수한 합성 예시입니다. 개인정보나 실제 학생 문서는 포함하지 않습니다." },
];
export const folders = ["신청 서류", "가상 규칙", "업무 양식"] as const;
export type DemoFile = { id: string; name: string; extension: "pdf" | "docx" | "xlsx" | "txt"; folder: string; size: string; modified: string; applicationId?: string; description: string; content?: string };
export const files: DemoFile[] = [
  ...applications.flatMap((application, index) => application.documents.map((document, order) => ({ id: `${application.id}-${document}`, name: `${application.id}_${documentLabels[document].replaceAll(" ", "")}.pdf`, extension: "pdf" as const, folder: "신청 서류" as const, size: `${120 + index * 18 + order * 24} KB`, modified: "2026.10.06", applicationId: application.id, description: `${application.title}의 ${documentLabels[document]}를 표현한 화면용 예시입니다. 실제 파일 원문은 없습니다.` }))),
  { id: "rule-1", name: "데모_필수서류_규칙_v1.pdf", extension: "pdf", folder: "가상 규칙", size: "86 KB", modified: "2026.10.05", description: "가상 규칙: 장학금 신청서, 재학 증명서, 성적 증명서 3종을 확인합니다. 실제 대학 규정이 아닙니다." },
  { id: "template-1", name: "보완요청_초안_양식.docx", extension: "docx", folder: "업무 양식", size: "32 KB", modified: "2026.10.05", description: "담당자가 누락 서류와 제출 기한을 확인하는 보완 요청 양식의 화면 예시입니다. 문서 생성·발송은 구현하지 않았습니다." },
  { id: "template-2", name: "모의지급_준비_양식.xlsx", extension: "xlsx", folder: "업무 양식", size: "24 KB", modified: "2026.10.05", description: "모의 지급 명세를 준비할 위치를 보여주는 양식 예시입니다. 실제 명세 생성이나 송금 기능은 없습니다." },
];
