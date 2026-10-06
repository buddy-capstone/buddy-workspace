"use client";
import { useRef, useState } from "react";
import { applications, documentLabels, statuses, type ApplicationStatus, type DemoApplication } from "@/lib/demo-workspace";
import { Icon } from "./workspace-icon";
export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return <span className={`badge ${status === "보완 필요" ? "amber" : status === "검토 대기" ? "blue" : "neutral"}`}><span className="status-dot" />{status}</span>;
}

export function ScholarshipExample() {
  const [filter, setFilter] = useState<ApplicationStatus | "전체">("전체");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "board">("list");
  const [detail, setDetail] = useState<DemoApplication | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const visible = applications.filter(item => (filter === "전체" || item.status === filter) && `${item.title} ${item.id}`.toLowerCase().includes(query.toLowerCase()));

  function openApplication(item: DemoApplication) { setDetail(item); setChecked([]); dialog.current?.showModal(); }

  const applicationList = <section className="application-section" aria-label="합성 신청 목록">
      <div className="section-heading"><h2><Icon name="list" />신청 현황 <span className="count">{applications.length}</span></h2><span className="muted">합성 예시 · 2026년 2학기</span></div>
      <div className="table-toolbar">
        <div className="filter-tabs" aria-label="신청 상태 필터">{(["전체", ...statuses] as const).map(status => <button key={status} className={filter === status ? "selected" : ""} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status}<span>{status === "전체" ? applications.length : applications.filter(item => item.status === status).length}</span></button>)}</div>
        <div className="table-tools"><label className="search-field"><Icon name="search" size={16} /><input ref={search} aria-label="신청 검색" placeholder="신청 검색…" value={query} onChange={event => setQuery(event.target.value)} /></label><div className="view-switch" aria-label="신청 보기 방식"><button aria-label="표 보기" aria-pressed={view === "list"} onClick={() => setView("list")}><Icon name="list" size={17} /></button><button aria-label="보드 보기" aria-pressed={view === "board"} onClick={() => setView("board")}><Icon name="grid" size={17} /></button></div></div>
      </div>
      {visible.length === 0 ? <div className="empty-state"><Icon name="search" size={28} /><h3>조건에 맞는 신청이 없어요</h3><p>검색어나 상태 필터를 바꿔보세요.</p><button className="button" onClick={() => { setQuery(""); setFilter("전체"); }}>필터 초기화</button></div> : view === "list" ? <div className="table-scroll"><table className="data-table"><thead><tr><th scope="col">신청 이름</th><th scope="col">상태</th><th scope="col">제출 서류</th><th scope="col">예시 기한</th><th scope="col">담당</th></tr></thead><tbody>{visible.map(item => <tr key={item.id}><td><button className="row-link" onClick={() => openApplication(item)}><Icon name="file" /><span>{item.title}<small>{item.id}</small></span></button></td><td><StatusBadge status={item.status} /></td><td><span className={item.documents.length < 3 ? "document-count incomplete" : "document-count"}>{item.documents.length}<span> / 3종</span></span></td><td><span className="date-cell"><Icon name="calendar" size={14} />{item.due}</span></td><td><span className="avatar tiny">D</span><span className="assignee">데모 담당자</span></td></tr>)}</tbody></table></div> : <div className="kanban">{statuses.filter(status => filter === "전체" || filter === status).map(status => <section key={status} className="kanban-column"><div className="column-heading"><StatusBadge status={status} /><span>{visible.filter(item => item.status === status).length}</span></div>{visible.filter(item => item.status === status).map(item => <button key={item.id} className="kanban-card" onClick={() => openApplication(item)}><Icon name="file" /><strong>{item.title}</strong><small>{item.id}</small><div><span>서류 {item.documents.length}/3</span><span>{item.due}</span></div></button>)}</section>)}</div>}
      <div className="table-footer">{visible.length}개 신청 표시<span>신청을 열어 상세 내용을 확인하세요</span></div>
    </section>;


  return <>{applicationList}
    <dialog ref={dialog} className="detail-dialog" aria-labelledby="application-title"><div className="dialog-top"><span className="badge neutral">합성 신청 · 상세 예시</span><form method="dialog"><button className="icon-button" aria-label="상세 닫기"><Icon name="close" /></button></form></div>{detail && <><span className="detail-icon"><Icon name="file" size={36} /></span><h2 id="application-title">{detail.title}</h2><p className="muted">{detail.id} · 가상 장학금 · 예시 기한 2026.{detail.due}</p><StatusBadge status={detail.status} /><div className="detail-block"><h3>제출 서류</h3>{Object.entries(documentLabels).map(([key, label]) => <div key={key} className="document-check"><Icon name={detail.documents.includes(key as keyof typeof documentLabels) ? "check" : "file"} /><span>{label}</span><span className={`badge ${detail.documents.includes(key as keyof typeof documentLabels) ? "neutral" : "amber"}`}>{detail.documents.includes(key as keyof typeof documentLabels) ? "예시 있음" : "누락"}</span></div>)}</div><div className="detail-block"><h3>검토 메모</h3><p>{detail.note}</p></div><div className="detail-block"><h3>담당자 확인 항목</h3>{["필수 서류 목록을 확인했어요", "가상 규칙과 검토 범위를 확인했어요"].map(label => <label className="checklist-item" key={label}><input type="checkbox" checked={checked.includes(label)} onChange={event => setChecked(event.target.checked ? [...checked, label] : checked.filter(item => item !== label))} />{label}</label>)}</div><p className="notice">체크는 이 화면에서만 적용됩니다. 승인·DB 저장·외부 발송은 실행되지 않습니다.</p><button className="button primary" onClick={() => dialog.current?.close()}>확인하고 닫기<Icon name="check" size={16} /></button></>}</dialog>
  </>;
}
