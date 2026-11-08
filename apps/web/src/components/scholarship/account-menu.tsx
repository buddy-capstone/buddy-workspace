"use client";

import { useEffect, useRef, useState } from 'react';
import { ROLES, type Role } from '@/lib/scholarship-workflow';
import { Glyph, Modal } from './ui';
import base from './workspace.module.css';
import styles from './workspace-controls.module.css';

export type Profile = { name: string; email: string; effects: boolean; compact: boolean };
export const defaultProfile: Profile = { name: 'BUDDY 사용자', email: '', effects: true, compact: false };
export const PROFILE_KEY = 'buddy.profile.v1';
export type AccountPanel = 'profile' | 'account' | 'settings' | 'help';

export function AccountMenu({ profile, role, onPanel }: { profile: Profile; role: Role; onPanel: (panel: AccountPanel) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div className={styles.account} ref={ref}>
    {open && <div className={styles.accountMenu} role="menu" aria-label="프로필 메뉴" onKeyDown={event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }}>
      {([['profile', '프로필', 'user'], ['account', '계정', 'shield'], ['settings', '설정', 'settings'], ['help', '도움말', 'message']] as const).map(([id, label, icon]) => <button role="menuitem" key={id} onClick={() => { setOpen(false); onPanel(id); }}><Glyph name={icon} size={18} />{label}<Glyph name="chevron" size={13} /></button>)}
    </div>}
    <button ref={button} className={styles.profileButton} aria-label="프로필 메뉴 열기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}><span className={styles.avatar}>{profile.name.slice(0, 1)}</span><span><strong>{profile.name}</strong><small>{ROLES.find(item => item.id === role)?.label}</small></span><Glyph name="dots" size={18} /></button>
  </div>;
}

export function AccountDialog({ panel, profile, role, onRole, onSave, onClose, onHelp }: { panel: AccountPanel; profile: Profile; role: Role; onRole: (role: Role) => void; onSave: (profile: Profile) => boolean; onClose: () => void; onHelp: () => void }) {
  const [draft, setDraft] = useState(profile);
  const [error, setError] = useState('');
  const labels = { profile: '프로필', account: '계정', settings: '설정', help: '도움말' };
  return <Modal title={labels[panel]} onClose={onClose}><div className={styles.settingsBody}>
    {panel === 'profile' && <form onSubmit={event => { event.preventDefault(); if (onSave({ ...draft, name: draft.name.trim() })) onClose(); else setError('저장하지 못했어요. 다시 시도해 주세요.'); }}><div className={styles.profilePreview}><span className={styles.avatar}>{draft.name.slice(0, 1) || 'B'}</span><strong>{draft.name || '프로필'}</strong></div><label>표시 이름<input required maxLength={32} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label><label>이메일 <small>선택 · 프로필 표시용</small><input type="email" maxLength={120} value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} /></label>{error && <p role="alert">{error}</p>}<button className={base.primary} type="submit">저장</button></form>}
    {panel === 'account' && <><div className={styles.accountInfo}><strong>{profile.name}</strong><span>{profile.email || '이메일 미등록'}</span><small>로컬 계정 · 로그인 미연결</small></div><label>업무 역할<select aria-label="업무 역할" value={role} onChange={event => onRole(event.target.value as Role)}>{ROLES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><p className={styles.helpText}>역할 변경은 화면 미리보기에만 적용돼요.</p></>}
    {panel === 'settings' && <><label className={styles.settingToggle}><span><strong>화면 효과</strong><small>버튼과 메뉴 전환 효과</small></span><input type="checkbox" checked={profile.effects} onChange={event => { if (!onSave({ ...profile, effects: event.target.checked })) setError('설정을 저장하지 못했어요.'); }} /></label><label className={styles.settingToggle}><span><strong>간결한 파일 목록</strong><small>문서 목록의 행 간격 줄이기</small></span><input type="checkbox" checked={profile.compact} onChange={event => { if (!onSave({ ...profile, compact: event.target.checked })) setError('설정을 저장하지 못했어요.'); }} /></label><div className={styles.accountInfo}><strong>데이터 보관</strong><span>파일과 설정은 이 브라우저에 저장됩니다.</span><small>사이트 데이터를 삭제하면 함께 삭제됩니다.</small></div>{error && <p role="alert">{error}</p>}</>}
    {panel === 'help' && <><div className={styles.helpItem}><strong>업무</strong><p>카드를 눌러 상세 내용을 확인하고 처리하세요.</p></div><div className={styles.helpItem}><strong>문서</strong><p>더블클릭 또는 Enter로 열기 · F2 이름 변경 · Delete 휴지통 · Ctrl+A 전체 선택</p></div><div className={styles.helpItem}><strong>AI</strong><p>왼쪽 BUDDY AI 메뉴 · Enter 전송 · Shift+Enter 줄바꿈</p></div><p className={styles.helpText}>합성자료를 사용하는 로컬 데모이며 실제 승인·지급이나 외부 AI 연결은 없습니다.</p><button className={base.secondary} onClick={onHelp}>운영 정보 보기<Glyph name="arrow" size={16} /></button></>}
  </div></Modal>;
}
