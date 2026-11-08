"use client";

import dynamic from 'next/dynamic';
import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import styles from './workflow-effects.module.css';

const Scene = dynamic(() => import('./workflow-orb'), { ssr: false, loading: () => null });

function subscribeMotion(notify: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', notify);
  document.addEventListener('visibilitychange', notify);
  return () => {
    media.removeEventListener('change', notify);
    document.removeEventListener('visibilitychange', notify);
  };
}

export function useWorkflowMotion() {
  return useSyncExternalStore(subscribeMotion,
    () => !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false);
}

class EffectBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Decorative only: the CSS orb stays visible while WebGL loads or is unavailable. */
export function WorkflowAccent({ active }: { active: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [eligible, setEligible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const desktop = window.matchMedia('(min-width: 761px)');
    let visible = false;
    const update = () => setEligible(visible && desktop.matches);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }, { threshold: 0.1 });
    observer.observe(element);
    desktop.addEventListener('change', update);
    return () => { observer.disconnect(); desktop.removeEventListener('change', update); };
  }, []);

  return <div ref={host} className={styles.accent} aria-hidden="true" data-active={active && eligible && !failed}>
    <div className={styles.halo} />
    <div className={styles.orb} />
    {active && eligible && !failed && <EffectBoundary><Scene onFailure={() => setFailed(true)} /></EffectBoundary>}
    <span className={styles.spark}>✦</span>
  </div>;
}
