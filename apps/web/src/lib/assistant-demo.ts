import type { DemoFile } from "./demo-workspace";

// Browser-only synthetic fixtures. No model, document parser, or persistence.
export const libraryFolders = ["회의와 협업", "행사 운영", "장학 업무", "작성한 문서"];
export const libraryFiles: DemoFile[] = [
  { id: "meeting", name: "운영회의_메모.txt", extension: "txt", folder: "회의와 협업", size: "1 KB", modified: "2026.10.06", description: "일정과 후속 업무가 담긴 합성 회의 메모입니다.", content: "[합성자료] 운영회의 메모\n목적: 가상 대학 비교과 행사 준비\n결정: 프로그램 소개자료와 참가 안내를 준비한다.\n후속 업무: 2026-10-08 14:00 운영회의에서 소개자료 검토.\n확인 필요: 행사 장소와 안내문 발송 대상은 아직 미정.\n참석 후보: 가상 담당자 A, 가상 담당자 B, 가상 담당자 C." },
  { id: "event", name: "비교과행사_기획메모.txt", extension: "txt", folder: "행사 운영", size: "1 KB", modified: "2026.10.05", description: "행사 기획과 문서 구조 제안에 사용하는 합성자료입니다.", content: "[합성자료] 비교과 행사 기획\n목적: 학생의 프로젝트 경험 공유\n2026-10-12 10:00 기획안 검토회의\n준비 문서: 행사 기획안, 참가 안내문, 운영 체크리스트\n확인 필요: 참가 인원, 행사 장소, 최종 행사일, 예산\n기획안에는 목적, 프로그램, 일정, 역할, 확인사항을 포함한다." },
  { id: "scholarship", name: "공모전장학_안내메모.txt", extension: "txt", folder: "장학 업무", size: "1 KB", modified: "2026.10.05", description: "장학금이 범용 업무 공간의 한 예시임을 보여주는 합성 메모입니다.", content: "[합성자료·실제 규정 아님] 공모전 장학 업무\n대상팀 100만 원, 최우수팀 50만 원을 지급하는 가상 사례.\n2026-10-14 15:00 결과 명단 검토회의\n준비 문서: 수상 결과표, 팀원 명단, 지급 검토표\n확인 필요: 팀원별 배분, 지급 용도, 중복 수혜 기준\n최종 선발과 지급은 담당자 확인 대상이다." },
];

export const scenarios = [
  { id: "meeting", title: "회의 메모 정리", description: "결정사항과 할 일, 다음 일정까지", icon: "calendar" as const, prompt: "회의 메모를 정리하고 후속 업무와 일정을 제안해줘.", file: "meeting" },
  { id: "event", title: "행사 준비", description: "기획안 구조와 운영 폴더 만들기", icon: "folder" as const, prompt: "행사 기획 메모로 준비할 문서와 폴더 구조, 일정을 정리해줘.", file: "event" },
  { id: "scholarship", title: "장학 업무", description: "공모전 결과와 지급 검토 준비", icon: "book" as const, prompt: "공모전 장학 업무에 필요한 문서와 확인 사항을 정리해줘.", file: "scholarship" },
];

export type DemoEvent = { id: string; title: string; date: string; time: string; source: string };
export const initialEvents: DemoEvent[] = [
  { id: "calendar-1", title: "소개자료 검토", date: "2026-10-08", time: "14:00", source: "합성 운영회의 메모" },
  { id: "calendar-2", title: "행사 기획안 검토", date: "2026-10-12", time: "10:00", source: "합성 행사 기획메모" },
];
export type DemoPlan = {
  request: string;
  sourceIds: string[];
  sourceNames: string[];
  category: string;
  summary: string;
  tasks: string[];
  outline: string[];
  folders: string[];
  questions: string[];
  events: DemoEvent[];
};

export function buildDemoPlan(request: string, attachments: DemoFile[]): DemoPlan {
  const sourceText = attachments.map(file => file.content ?? "").join("\n");
  const category = sourceText.includes("장학") ? "장학 업무" : sourceText.includes("행사 기획") ? "행사 운영" : sourceText.includes("운영회의") ? "회의와 협업" : "새 업무";
  const lines = sourceText.split("\n").filter(Boolean);
  const events = attachments.flatMap(file => (file.content ?? "").split("\n").flatMap((line, index) => {
    const match = line.match(/(2026-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+(.+)/);
    return match ? [{ id: `suggested-${file.id}-${index}`, date: match[1], time: match[2], title: match[3], source: file.name }] : [];
  }));
  return {
    request, sourceIds: attachments.map(file => file.id), sourceNames: attachments.map(file => file.name), category,
    summary: lines.filter(line => /^(목적|결정|후속 업무|준비 문서):/.test(line)).join("\n") || "업무 목적과 준비 문서가 아직 정해지지 않았습니다. 입력한 요청을 확인하고 아래 구조를 수정해 주세요.",
    tasks: ["업무 목적과 원문 확인", "담당자와 필요한 자료 정리", "문서 초안 작성", "일정과 미정 사항 검토"],
    outline: ["업무 목적", "원문에서 확인한 내용", "진행할 일과 담당", "일정", "확인 필요 사항"],
    folders: ["01_원본자료", "02_진행문서", "03_검토결과"],
    questions: [...lines.filter(line => line.startsWith("확인 필요:")).map(line => line.replace("확인 필요:", "").trim()), ...(!attachments.length ? ["참고할 합성 문서와 업무 목적을 선택해 주세요."] : []), "담당자와 최종 문서 형식을 확인해 주세요."],
    events,
  };
}

export function makeDemoDraft(kind: string, plan: DemoPlan | null, instruction: string): string {
  const context = plan ? `${plan.category}\n요청: ${plan.request}\n참고: ${plan.sourceNames.join(", ") || "첨부 없음"}` : "업무와 참고 문서를 지정해 주세요.";
  const body = plan?.summary ?? "확인된 원문 내용이 없습니다.";
  const questions = plan?.questions.join("\n- ") ?? "업무 목적, 대상, 담당자, 기한";
  const layout = kind === "요약" ? `핵심 내용\n${body}\n\n확인 필요\n- ${questions}` : kind === "안내문" ? `제목: ${plan?.category ?? "업무"} 안내\n\n안내 목적\n[담당자 작성]\n\n안내 내용\n${body}\n\n대상·기간·문의처\n[확인 후 작성]\n\n검토 사항\n- ${questions}` : `1. 업무 목적\n[담당자 작성]\n\n2. 확인한 내용\n${body}\n\n3. 후속 업무\n${plan?.tasks.map(task => `- ${task}`).join("\n") ?? "[담당자 작성]"}\n\n4. 일정\n${plan?.events.map(event => `- ${event.date} ${event.time} ${event.title}`).join("\n") || "[확인 후 작성]"}\n\n5. 확인 필요\n- ${questions}`;
  return `[합성자료 · ${kind} 템플릿 초안]\n${context}\n${instruction ? `작성 요청: ${instruction}\n` : ""}\n${layout}`;
}

export function downloadText(name: string, content: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
