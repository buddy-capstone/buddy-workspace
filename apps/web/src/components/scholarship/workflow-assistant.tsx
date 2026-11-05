"use client";

import { useEffect, useRef, useState } from "react";
import {
  getExceptions,
  getMissingDocuments,
  getNextActions,
  getRoleCases,
  PAYMENT_METHOD_LABELS,
  RULE_VERSION,
  STAGE_LABELS,
  type Role,
  type WorkflowCase,
} from "@/lib/scholarship-workflow";
import { Glyph } from "./ui";
import styles from "./workflow-assistant.module.css";

export interface WorkflowAssistantProps {
  record: WorkflowCase | null;
  role: Role;
  onOpenCase: () => void;
  onOpenAssumptions: () => void;
}

interface Reply {
  text: string;
  source: "case" | "assumptions" | null;
}

interface Message extends Reply {
  id: number;
  author: "user" | "assistant";
}

const prompts = ["확인할 항목 정리", "다음 인계 준비", "이 운영 가정은?"];
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

function answerQuestion(prompt: string, record: WorkflowCase | null, role: Role): Reply {
  if (/가정|가설|운영|인터뷰|규칙|기준/.test(prompt)) {
    return {
      text: role === "student"
        ? "이 화면의 처리 단계와 제출 서류는 인터뷰 전에 만든 예시예요. 실제 장학 신청 기준이나 확정된 결과가 아니에요. 담당자 인터뷰 후 안내를 조정할 예정이에요."
        : "공모전 입상 학과추천 장학금 1종을 가정한 화면이에요. 담당 부서·필수서류·승인 경로·지급 방식은 인터뷰로 확인해야 해요. 대학 규정이나 API 연결이 확정된 상태는 아니에요.",
      source: "assumptions",
    };
  }

  if (!record) {
    return { text: "목록에서 장학 건을 선택해 주세요. 선택한 건의 확인 항목과 다음 할 일을 함께 살펴볼게요.", source: null };
  }

  const supported = /확인|항목|정리|다음|인계|보완|누락|서류|증빙|제출|검토|승인|결재|지급|금액|요청|상태|현황|단계|준비|해야|할 일/.test(prompt);
  const stage = STAGE_LABELS[record.stage];

  // Student replies use only the public stage and the student's own checklist.
  // Never pass internal flags, notes, budgets, history or exceptions to this branch.
  if (role === "student") {
    if (!supported) {
      return { text: "내 장학 건의 처리 단계와 제출할 서류를 안내할 수 있어요. ‘누락 서류 알려줘’ 또는 ‘지금 어떤 단계야?’라고 물어보세요.", source: null };
    }
    const missing = getMissingDocuments(record).filter(category => category === "수상 증빙");
    return {
      text: `내 장학 건은 ‘${stage}’ 단계예요.\n\n${missing.length
        ? `아직 연결하지 않은 예시 서류: ${missing.join(", ")}\n내 장학 상세에서 제출할 증빙과 보완 안내를 확인해 주세요.`
        : "예시 제출 목록의 서류가 모두 연결되어 있어요. 다음 안내는 내 장학 상세에서 확인할 수 있어요."}\n\n현재 화면은 합성자료 미리보기이며 실제 선발·지급 결과가 아니에요.`,
      source: "case",
    };
  }

  if (!supported) {
    return {
      text: "선택한 건의 누락 서류, 확인할 항목, 다음 인계 준비를 정리할 수 있어요. 화면에 있는 합성자료로만 답하며, 문서에 없는 내용을 추측하거나 승인·지급을 실행하지 않아요.",
      source: null,
    };
  }

  if (role === "department") {
    const missing = getMissingDocuments(record);
    const available = getNextActions(record, role).filter((action) => action.enabled && action.type !== "add_note");
    return {
      text: `추천 건은 ‘${stage}’ 단계예요.\n\n${missing.length
        ? `추가로 연결할 예시 서류: ${missing.join(", ")}`
        : "추천 건의 예시 서류가 모두 연결되어 있어요."}\n\n${available.length
        ? `추천 부서에서 할 수 있는 일: ${available.map((action) => action.label).join(", ")}`
        : "다음 담당자의 처리와 추가 보완 안내를 기다리는 단계예요."}\n추천 대상과 연결한 증빙이 맞는지 확인해 주세요.`,
      source: "case",
    };
  }

  if (role === "payment") {
    const resultLabels = { success: "성공", failed: "실패", held: "보류" };
    const amountMatches = record.approvedAmount !== null && record.approvedAmount === record.paymentAmount && !record.checks.amountMismatch;
    const actions = getNextActions(record, role).filter((action) => action.type !== "add_note");
    const enabled = actions.filter((action) => action.enabled);
    const blocking = actions.find((action) => !action.enabled && action.type === "request_payment");
    return {
      text: `지급요청번호: ${record.requestId ?? "아직 생성 전"}\n모의 승인 금액: ${record.approvedAmount === null ? "미승인" : won(record.approvedAmount)}\n지급 명세 금액: ${won(record.paymentAmount)}\n예시 지급 방식: ${PAYMENT_METHOD_LABELS[record.paymentMethod]}\n\n${amountMatches ? "승인 금액과 명세 금액이 일치해요." : "승인 금액과 명세를 먼저 대조해 주세요. 현재 지급 준비를 완료할 수 없어요."}${blocking?.disabledReason ? `\n${blocking.disabledReason}` : ""}\n\n${record.externalResult
        ? `모의 결과: ${resultLabels[record.externalResult.status]}. 같은 요청번호로 결과를 대조해 주세요.`
        : record.requestId
          ? "모의 결과가 아직 없어요. 응답 지연만으로 실패를 판단하거나 새 지급을 만들지 않아요."
          : enabled.length
            ? `다음 할 일: ${enabled.map((action) => action.label).join(", ")}`
            : "상세 화면에서 승인 상태와 지급 준비 항목을 확인해 주세요."}\n실제 송금이나 등록금 변경은 실행하지 않아요.`,
      source: "case",
    };
  }

  if (role === "auditor") {
    return {
      text: `현재 단계는 ‘${stage}’, 예시 규칙은 ${RULE_VERSION}예요.\n\n검토 근거와 모의 상태 변경이 같은 장학 건에 연결되어 있는지 확인해 주세요. 업무 상세에서 담당 역할과 처리 사유를 확인할 수 있어요.\n\n여기의 기록은 브라우저에 저장한 시연 기록이며, 실제 감사 로그나 대학 결재 기록이 아니에요.`,
      source: "case",
    };
  }

  const issues = getExceptions(record);
  const actions = getNextActions(record, role).filter((action) => action.type !== "add_note");
  const available = actions.filter((action) => action.enabled);
  const blocked = actions.find((action) => !action.enabled && ["request_approval", "approve"].includes(action.type));

  if (role === "approver") {
    return {
      text: `현재 ‘${stage}’ 단계예요.\n\n${issues.length
        ? `확인할 항목: ${issues.map((issue) => issue.label).join(", ")}\n담당자의 확인 근거와 연결된 증빙을 함께 살펴봐 주세요.`
        : "현재 예시 규칙이 표시한 검토 항목은 없어요. 원문과 담당자의 검토 근거를 확인해 주세요."}\n\n${blocked?.disabledReason ?? (record.stage === "approval_requested"
        ? "결재권자가 근거를 확인한 뒤 모의 승인 또는 반려를 기록할 수 있어요."
        : "현재 단계에서 가능한 처리는 업무 상세에 표시돼요.")}\nAI의 안내는 승인 판단을 대신하지 않아요.`,
      source: "case",
    };
  }

  return {
    text: `현재 ‘${stage}’ 단계예요.\n\n${issues.length
      ? issues.map((issue) => `• ${issue.label}: ${issue.detail}`).join("\n")
      : "예시 규칙에서 확인이 필요한 항목은 찾지 못했어요. 이 결과만으로 적격이나 지급 가능 여부를 확정할 수는 없어요."}\n\n${blocked?.disabledReason ?? (available.length
      ? `현재 가능한 작업: ${available.slice(0, 3).map((action) => action.label).join(", ")}`
      : "다음 담당자의 처리 또는 결과를 확인하는 단계예요.")}\n원문 근거와 담당자 확인을 바탕으로 다음 단계로 넘겨 주세요.`,
    source: "case",
  };
}

export function WorkflowAssistant(props: WorkflowAssistantProps) {
  const visibleRecord = props.record ? getRoleCases([props.record], props.role)[0] ?? null : null;
  return <AssistantSession key={`${props.role}:${visibleRecord?.id ?? "none"}`} {...props} record={visibleRecord} />;
}

function AssistantSession({ record, role, onOpenCase, onOpenAssumptions }: WorkflowAssistantProps) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages.length]);

  function send(value: string) {
    const prompt = value.trim();
    if (!prompt) return;
    const reply = answerQuestion(prompt, record, role);
    setMessages((current) => [...current, { id: current.length + 1, author: "user", text: prompt, source: null }, { id: current.length + 2, author: "assistant", ...reply }]);
    setDraft("");
  }

  return <section className={styles.assistant} aria-label="BUDDY AI 업무 도우미">
    <header className={styles.header}>
      <span className={styles.logo}><Glyph name="spark" size={22} /></span>
      <div><h2>BUDDY AI</h2><p>업무의 다음 단계를 함께</p></div>
      <button type="button" className={styles.clear} disabled={!messages.length} title="대화 지우기" aria-label="대화 지우기" onClick={() => { setMessages([]); setDraft(""); inputRef.current?.focus(); }}><Glyph name="restore" size={17} /></button>
    </header>

    <div className={styles.mode}><span />로컬 규칙 도우미</div>

    {record && <button type="button" className={styles.context} onClick={onOpenCase}>
      <span className={styles.contextIcon}><Glyph name="file" size={17} /></span>
      <span><strong>{record.id}</strong><small>{STAGE_LABELS[record.stage]}</small></span>
      <Glyph name="chevron" size={14} />
    </button>}

    <div ref={scrollRef} className={styles.scroll}>
      {messages.length === 0 && <div className={styles.welcome}>
        <span className={styles.welcomeIcon}><Glyph name="spark" size={29} /></span>
        <h3>{role === "student" ? <>내 장학 진행 상황,<br />함께 확인해요.</> : <>지금 확인할 일부터<br />차근차근 정리해요.</>}</h3>
        <p>{role === "student" ? "제출할 서류와 내 처리 단계를 간단히 안내해 드려요." : "선택한 장학 건의 확인 항목과 다음 담당자에게 넘길 일을 알려드려요."}</p>
        <div className={styles.suggestions}>{prompts.map((prompt) => <button type="button" key={prompt} onClick={() => send(prompt)}>{prompt}<Glyph name="arrow" size={14} /></button>)}</div>
      </div>}

      <div className={styles.messages} role="log" aria-live="polite" aria-label="업무 안내 대화" aria-relevant="additions">
        {messages.map((message) => <div key={message.id} className={message.author === "user" ? styles.userMessage : styles.reply}>
          {message.author === "assistant" && <strong className={styles.replyAuthor}><Glyph name="spark" size={13} /> BUDDY</strong>}
          <p>{message.text}</p>
          {message.source && <button type="button" className={styles.source} onClick={message.source === "case" ? onOpenCase : onOpenAssumptions}>
            <Glyph name={message.source === "case" ? "file" : "list"} size={14} /><span>{message.source === "case" ? `${record?.id} 근거 확인` : "인터뷰 전 운영 가정"}</span><Glyph name="chevron" size={12} />
          </button>}
        </div>)}
      </div>
    </div>

    <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); send(draft); }}>
      <div className={styles.composeBox}>
        <textarea ref={inputRef} aria-label="BUDDY AI에게 업무 질문" rows={2} maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={role === "student" ? "내 장학 건에 대해 물어보세요" : "확인할 업무를 물어보세요"} onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
            event.preventDefault();
            send(draft);
          }
        }} />
        <div className={styles.composeBottom}><small>Shift + Enter 줄바꿈</small><button type="submit" aria-label="질문 보내기" disabled={!draft.trim()}><Glyph name="send" size={18} /></button></div>
      </div>
      <p>AI 모델 미연결 · 합성자료</p>
      <span className={styles.ruleVersion}>{RULE_VERSION}</span>
    </form>
  </section>;
}
