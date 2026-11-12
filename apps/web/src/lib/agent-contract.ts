/** Local synthetic agent v1. Python contract: app/routers/agent.py. */
export type AgentCaseId = 'SCH-001' | 'SCH-002' | 'SCH-003' | 'SCH-004' | 'SCH-005';
export type AgentTask = {
  id: string; application_id: AgentCaseId; title: string; description: string;
  dataset_version: string; missing_documents: string[]; status: 'pending' | 'saved';
  created_at: number; approved_at: number | null;
};
export type AgentStep = {
  tool: string; arguments: Record<string, unknown>; status: 'succeeded' | 'denied';
  result: unknown;
};
export type AgentResult = {
  status: 'succeeded' | 'partial'; answer: string;
  steps: AgentStep[]; dataset_version: string;
};
export type AgentHistory = { role: 'user' | 'assistant'; content: string };
