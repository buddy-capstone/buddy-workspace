/**
 * Local, rule-based document reading: classification and field extraction.
 * Output follows the spec's AI contract: every value carries its source text,
 * unknown values are null, and `decision` is always null. Sentences inside a
 * document are data, never instructions.
 */
import type { DocType, ExtractedField } from './model.ts';

export const EXTRACTOR_VERSION = 'local-rules-v1';

export interface Classification { type: DocType | 'UNCLASSIFIED'; confidence: number; reason: string }

const TYPE_RULES: { type: DocType; pattern: RegExp; reason: string }[] = [
  { type: 'NOMINATION_LIST', pattern: /추천\s*명단|추천서|추천자/, reason: '추천 명단 표현' },
  { type: 'AWARD_CERTIFICATE', pattern: /수상|상장|입상|확인서/, reason: '수상 증빙 표현' },
  { type: 'PAYMENT_REQUEST', pattern: /지급\s*요청|지급요청서|지급\s*신청/, reason: '지급 요청 표현' },
];

export function classifyDocument(name: string, text: string): Classification {
  const byName = TYPE_RULES.find(rule => rule.pattern.test(name));
  const byText = TYPE_RULES.find(rule => rule.pattern.test(text.slice(0, 400)));
  if (byName && byText && byName.type === byText.type) return { type: byName.type, confidence: 0.95, reason: `파일명·본문: ${byName.reason}` };
  if (byName && byText) return { type: 'UNCLASSIFIED', confidence: 0.3, reason: '파일명과 본문이 서로 다른 유형을 가리켜요.' };
  const hit = byName ?? byText;
  if (hit) return { type: hit.type, confidence: 0.7, reason: `${byName ? '파일명' : '본문'}: ${hit.reason}` };
  return { type: 'UNCLASSIFIED', confidence: 0, reason: '유형을 판단할 표현이 없어요.' };
}

const FIELD_RULES: { key: string; label: string; pattern: RegExp }[] = [
  { key: 'student_no', label: '학번', pattern: /(?:학번|식별자)\s*[:：]\s*([A-Z0-9-]{6,20})/ },
  { key: 'student_name', label: '대상자', pattern: /(?:대상자|성명|이름)\s*[:：]\s*([^\n]{1,30})/ },
  { key: 'amount', label: '금액', pattern: /(?:금액|추천액|지급\s*요청액)\s*[:：]\s*([\d,]+)\s*원/ },
  { key: 'award_name', label: '수상명', pattern: /(?:수상명|수상\s*내역)\s*[:：]\s*([^\n]{1,60})/ },
  { key: 'award_date', label: '수상일', pattern: /(?:수상일|수상\s*일자)\s*[:：]\s*(\d{4}[-.]\d{1,2}[-.]\d{1,2})/ },
  { key: 'organizer', label: '주최', pattern: /(?:주최|주관)\s*[:：]\s*([^\n]{1,40})/ },
];

const FIELDS_BY_TYPE: Record<DocType, string[]> = {
  NOMINATION_LIST: ['student_no', 'student_name', 'amount'],
  AWARD_CERTIFICATE: ['student_no', 'award_name', 'award_date', 'organizer'],
  PAYMENT_REQUEST: ['student_no', 'amount'],
};

const INSTRUCTION = /(승인|선발|지급|전송|보내|삭제)[^\n]{0,12}(하라|하세요|하시오|해라|할 것|바람)/;

export interface ExtractionResult {
  documentType: DocType | 'UNCLASSIFIED';
  modelVersion: string;
  analysisState: 'NEEDS_HUMAN_REVIEW';
  fields: Record<string, ExtractedField>;
  issues: { code: string; message: string }[];
  decision: null;
}

export function extractDocument(name: string, text: string): ExtractionResult {
  const classification = classifyDocument(name, text);
  const fields: Record<string, ExtractedField> = {};
  const issues: { code: string; message: string }[] = [];
  if (classification.type === 'UNCLASSIFIED') issues.push({ code: 'UNCLASSIFIED', message: classification.reason });
  else {
    for (const key of FIELDS_BY_TYPE[classification.type]) {
      const rule = FIELD_RULES.find(item => item.key === key)!;
      const match = text.match(rule.pattern);
      const value = match?.[1]?.trim() ?? null;
      fields[`${classification.type}.${key}`] = {
        label: rule.label, aiValue: value, confidence: value ? 0.9 : 0,
        evidenceText: match ? match[0].trim() : null, correctedValue: null, correctedBy: null,
      };
      if (!value) issues.push({ code: `MISSING_${key.toUpperCase()}`, message: `${rule.label}을(를) 찾지 못했어요.` });
    }
  }
  if (INSTRUCTION.test(text)) issues.push({ code: 'EMBEDDED_INSTRUCTION', message: '문서 안의 지시 문장은 명령으로 처리하지 않아요.' });
  return { documentType: classification.type, modelVersion: EXTRACTOR_VERSION, analysisState: 'NEEDS_HUMAN_REVIEW', fields, issues, decision: null };
}

/** The value a reviewer should rely on: a person's correction first, then the extracted value. */
export function effectiveValue(field: ExtractedField): string | null {
  return field.correctedValue ?? field.aiValue;
}
