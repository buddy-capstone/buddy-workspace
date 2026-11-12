import Link from 'next/link';
import { OllamaAgent } from '@/components/scholarship/ollama-agent';

export default function AgentPage() {
  return <main style={{ maxWidth: 1280, margin: '0 auto', padding: '24px 16px', width: '100%' }}><nav style={{ marginBottom: 20 }}><Link href="/">BUDDY 업무함으로 돌아가기</Link></nav><OllamaAgent /></main>;
}
