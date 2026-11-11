"use client";

import { useState } from "react";
import { Icon, type IconName } from "./workspace-icon";
import { DocumentLibrary } from "./document-library";
import { WorkProfilePreview } from "./work-profile-preview";
import { ScholarshipExample } from "./scholarship-example";
import { AssistantPanel } from "./assistant-panel";
import { CalendarWorkspace, OrganizeWorkspace, WritingWorkspace } from "./workspace-tools";
import { initialEvents, libraryFiles, libraryFolders, scenarios, type DemoEvent, type DemoPlan } from "@/lib/assistant-demo";
import type { DemoFile } from "@/lib/demo-workspace";

const pages = {
  home: { label: "홈", icon: "home", title: "나의 업무 공간", description: "문서와 요청에서 시작해, 다음에 할 일까지 함께 정리하세요." },
  projects: { label: "업무 모음", icon: "grid", title: "업무 모음", description: "회의부터 행사, 장학까지. 업무마다 필요한 문서와 일정을 연결합니다." },
  documents: { label: "내 문서함", icon: "folder", title: "내 문서함", description: "원본과 작성한 초안을 함께 모으고, 필요한 문서를 다음 업무에 연결하세요." },
  schedule: { label: "캘린더와 조율", icon: "calendar", title: "캘린더와 일정 조율", description: "문서에서 찾은 날짜를 검토하고, 함께 가능한 시간을 비교하세요." },
  writing: { label: "문서 작성", icon: "file", title: "문서 작성", description: "요약, 안내문, 보고서. 업무에 맞는 구조에서 시작하고 직접 다듬으세요." },
  organize: { label: "정리 제안", icon: "list", title: "문서와 폴더 정리", description: "업무를 이어가기 좋은 문서 구조와 찾기 쉬운 폴더 이름을 준비합니다." },
  examples: { label: "장학 업무 예시", icon: "book", title: "장학 업무 예시", description: "장학금은 BUDDY에서 다룰 수 있는 업무의 한 예시입니다. 기존 합성 신청 검토 흐름을 살펴보세요." },
  settings: { label: "업무 설정", icon: "settings", title: "업무 설정 미리보기", description: "기존 장학 예시의 API 연결과 업무 설정 초안을 확인하는 공간입니다." },
} satisfies Record<string, { label: string; icon: IconName; title: string; description: string }>;
type Page = keyof typeof pages;

export function Workspace() {
  const [page, setPage] = useState<Page>("documents");
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<DemoFile | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [files, setFiles] = useState<DemoFile[]>(libraryFiles);
  const [folders, setFolders] = useState<string[]>(libraryFolders);
  const [events, setEvents] = useState<DemoEvent[]>(initialEvents);
  const [plan, setPlan] = useState<DemoPlan | null>(null);
  const [launch, setLaunch] = useState<{ prompt: string; file: string }>();
  const [launchVersion, setLaunchVersion] = useState(0);
  const current = pages[page];

  function navigate(next: Page) { setPage(next); setMenuOpen(false); }
  function openDocumentSearch() {
    navigate("documents");
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".library-search input")?.focus());
  }
  function openRequest(file: string, prompt: string) {
    setLaunch({ file, prompt }); setLaunchVersion(value => value + 1); setPlan(null); setAiOpen(true);
  }
  function addEvents(candidates: DemoEvent[]) {
    setEvents(current => candidates.reduce((result, candidate) => {
      if (result.some(event => event.id === candidate.id)) return result.map(event => event.id === candidate.id ? candidate : event);
      return result.some(event => event.date === candidate.date && event.time === candidate.time && event.title === candidate.title) ? result : [...result, candidate];
    }, current));
  }
  function saveDraft(name: string, content: string) {
    setFiles(current => [...current, { id: `draft-${crypto.randomUUID()}`, name, extension: "txt", folder: "작성한 문서", size: `${new Blob([content]).size} B`, modified: "2026.10.06", description: "이 화면에서 작성한 합성 초안의 사본입니다. 새로고침하면 초기화됩니다.", content }]);
  }
  function applyFolders(root: string, names: string[], sourceIds: string[]) {
    const paths = names.map(name => `${root} / ${name}`);
    setFolders(current => [...new Set([...current, ...paths])]);
    setFiles(current => current.map(file => sourceIds.includes(file.id) ? { ...file, folder: paths[0] } : file));
  }

  return <div className="workspace general-workspace drive-workspace">
    <a className="skip-link" href="#workspace-content">본문으로 이동</a>
    <aside className={`sidebar ${menuOpen ? "is-open" : ""}`} aria-label="업무 공간 메뉴">
      <div className="brand"><span className="brand-mark">b.</span><strong>BUDDY<span>문서 · 일정 · 업무</span></strong><button className="icon-button mobile-only" aria-label="메뉴 닫기" onClick={() => setMenuOpen(false)}><Icon name="close" /></button></div>
      <div className="workspace-identity"><span className="institution-icon"><Icon name="folder" size={20} /></span><div><strong>나의 워크스페이스</strong><span>합성자료 · 개인 업무 공간</span></div><span className="demo-dot" /></div>
      <button className="sidebar-search" onClick={openDocumentSearch}><Icon name="search" />문서 찾기<span>검색</span></button>
      <nav><p className="nav-label">워크스페이스</p>{(["home", "projects", "documents", "schedule", "writing", "organize"] as Page[]).map(key => <button key={key} className={`nav-item ${page === key ? "active" : ""}`} aria-current={page === key ? "page" : undefined} onClick={() => navigate(key)}><Icon name={pages[key].icon} />{pages[key].label}{key === "documents" && <span className="nav-count">{files.length}</span>}</button>)}<p className="nav-label second">예시와 설정</p>{(["examples", "settings"] as Page[]).map(key => <button key={key} className={`nav-item ${page === key ? "active" : ""}`} aria-current={page === key ? "page" : undefined} onClick={() => navigate(key)}><Icon name={pages[key].icon} />{pages[key].label}</button>)}{favorite && <><p className="nav-label second">즐겨찾기</p><button className="nav-item" onClick={() => navigate("home")}><Icon name="home" />나의 업무 공간</button></>}</nav>
      <div className="sidebar-bottom"><div className="demo-note"><div><strong>합성자료 환경</strong><p>문서 → 업무 정리 → 일정과 초안<br />새로고침하면 변경이 초기화됩니다.</p></div></div><div className="user-row"><span className="avatar">D</span><div><strong>데모 사용자</strong><span>로그인 없는 미리보기</span></div></div></div>
    </aside>
    {menuOpen && <button className="sidebar-backdrop" aria-label="메뉴 닫기" onClick={() => setMenuOpen(false)} />}
    <div className="workspace-main"><header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-only" aria-label="메뉴 열기" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button><Icon name="folder" size={15} /><span>나의 워크스페이스</span><Icon name="chevron" size={12} /><strong>{current.label}</strong></div><div className="topbar-actions"><span className="demo-label"><span />합성자료 미리보기</span><button className="button ai-mobile-toggle" aria-expanded={aiOpen} aria-controls="buddy-ai-panel" onClick={() => setAiOpen(!aiOpen)}>AI 열기</button></div></header>
      <div className="drive-body">
      <main id="workspace-content" className="page-content">
        <div className="page-heading"><div className="heading-kicker">{page === "home" ? "WORKSPACE" : "BUDDY WORKSPACE"}</div><div className="title-row"><h1>{current.title}</h1>{page === "home" && <button className={`icon-button favorite ${favorite ? "is-favorite" : ""}`} aria-label={favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"} aria-pressed={favorite} onClick={() => setFavorite(!favorite)}>☆</button>}</div><p>{current.description}</p></div>
        <div hidden={page !== "home"}>
          <div className="callout"><div><strong>문서 작업</strong><p>왼쪽에서 문서를 고르고 오른쪽 AI에 요청하세요. 문서함, 일정, 작성 공간을 이동해도 요청은 유지됩니다.</p></div></div>
          <div className="home-overview"><section><div className="section-heading"><h2><Icon name="folder" />최근 문서</h2><button className="text-button" onClick={() => navigate("documents")}>문서함 열기<Icon name="arrow" size={14} /></button></div>{files.slice(-3).reverse().map(file => <button className="recent-document" key={file.id} onClick={() => openRequest(file.id, "이 문서의 핵심 내용과 후속 업무를 정리해줘.")}><span className="quick-icon neutral"><Icon name="file" size={18} /></span><div><strong>{file.name}</strong><small>{file.folder}</small></div><Icon name="arrow" size={15} /></button>)}</section><section><div className="section-heading"><h2><Icon name="calendar" />다가오는 예시 일정</h2><button className="text-button" onClick={() => navigate("schedule")}>캘린더 열기<Icon name="arrow" size={14} /></button></div>{[...events].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(0, 3).map(event => <button className="schedule-row" key={event.id} onClick={() => navigate("schedule")}><span className="date-tile"><small>{Number(event.date.slice(5, 7))}월</small>{event.date.slice(-2)}</span><div><strong>{event.title}</strong><span>{event.time} · 화면 내 일정</span></div><Icon name="chevron" size={15} /></button>)}</section></div>
        </div>
        {page === "projects" && <><div className="project-grid">{scenarios.map(scenario => <article key={scenario.id} className="panel project-card"><span className="quick-icon blue"><Icon name={scenario.icon} size={24} /></span><span className="badge neutral">합성 업무 예시</span><h2>{scenario.title}</h2><p>{scenario.description}</p><div className="project-capabilities"><span>문서</span><span>일정</span><span>초안</span></div><button className="button" onClick={() => openRequest(scenario.file, scenario.prompt)}>업무 흐름 열기<Icon name="arrow" size={16} /></button></article>)}</div><div className="starting-note"><div><strong>새 업무 요청</strong><p>오른쪽 AI에 합성 요청을 입력하면 공통 템플릿으로 정리할 수 있습니다.</p><button className="text-button" onClick={() => { setLaunch(undefined); setLaunchVersion(version => version + 1); setPlan(null); setAiOpen(true); }}>새 요청 시작<Icon name="arrow" size={14} /></button></div></div></>}
        {page === "documents" && <DocumentLibrary library={files} folderNames={folders} onSelect={setSelectedFile} onAttach={file => openRequest(file.id, "첨부 문서를 요약하고 필요한 업무와 일정을 정리해줘.")} onWrite={() => navigate("writing")} />}
        <div hidden={page !== "schedule"}><CalendarWorkspace events={events} plan={plan} onAdd={addEvents} /></div>
        <div hidden={page !== "writing"}><WritingWorkspace plan={plan} onSave={saveDraft} /></div>
        <div hidden={page !== "organize"}><OrganizeWorkspace plan={plan} files={files} onApply={applyFolders} /></div>
        {page === "examples" && <ScholarshipExample />}
        {page === "settings" && <><div className="callout"><Icon name="settings" /><div><strong>장학 업무 예시의 기존 API 미리보기</strong><p>범용 업무 홈의 정리 제안은 화면 내 템플릿입니다. 아래 연결 검사는 기존 합성 API를 사용합니다.</p></div></div><WorkProfilePreview /></>}
        <footer className="page-footnote"><span className="footer-brand">BUDDY</span>합성자료 데모 · 문서·폴더·일정 변경은 현재 화면에서만 유지되며 새로고침하면 초기화됩니다.</footer>
      </main>
      {aiOpen && <button className="ai-backdrop" aria-label="AI 패널 닫기" onClick={() => setAiOpen(false)} />}
      <aside id="buddy-ai-panel" className={`ai-sidebar ${aiOpen ? "is-open" : ""}`} aria-label="BUDDY AI 업무 도우미">
        <header className="ai-panel-header"><span className="ai-mark"></span><div><h2>BUDDY AI</h2><span>문서 기반 업무 요청</span></div><button className="icon-button ai-mobile-toggle" aria-label="AI 패널 닫기" onClick={() => setAiOpen(false)}><Icon name="close" /></button></header>
        <div className="ai-connection-status"><span className="badge neutral">템플릿 미리보기</span><small>API 미연결 · 현재 과금 없음</small></div>
        {selectedFile && <div className="ai-selected-document"><div><Icon name="file" size={16} /><span><small>선택한 문서</small><strong>{selectedFile.name}</strong></span></div><button className="text-button" onClick={() => openRequest(selectedFile.id, "이 문서를 정리하고 다음 업무를 제안해줘.")}>요청에 첨부<Icon name="arrow" size={14} /></button></div>}
        <div className="ai-panel-content"><AssistantPanel requestVersion={launchVersion} initial={launch} files={files} plan={plan} onPlan={setPlan} onOpen={next => { navigate(next); setAiOpen(false); }} /></div>
        <footer className="ai-panel-footer">API 연결 후 요청별 이용 요금 표시 예정</footer>
      </aside>
      </div>
    </div>
  </div>;
}
