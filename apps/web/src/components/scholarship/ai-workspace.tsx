"use client";
import type { Role, WorkflowCase } from '@/lib/scholarship-workflow';
import type { DocumentRecord } from '@/lib/scholarship-documents';
import { OllamaAgent } from './ollama-agent';
export type AiContext = { kind: 'case' | 'document'; id: string } | null;
export function AiWorkspace({ context }: { records: WorkflowCase[]; documents: DocumentRecord[]; role: Role; context: AiContext; onContext: (value: AiContext) => void; onOpenCase: (id: string) => void; onOpenDocument: (id: string) => void; onOpenAssumptions: () => void }) {
  return <OllamaAgent key={context?.id ?? 'all'} initialCase={context?.kind === 'case' ? context.id : undefined} />;
}
