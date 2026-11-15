/**
 * Rule-based filing: picks the folder of a work that a newly received file
 * belongs in, from the file name and its text. Local code, no model call.
 * When nothing matches it says so and the file stays where it was put.
 */

/** Words in a file that point at a folder with a matching name. */
const HINTS: { folder: RegExp; file: RegExp }[] = [
  { folder: /회의록/, file: /회의록|회의\s*결과|minutes/i },
  { folder: /회의\s*자료/, file: /안건|회의\s*자료|발표|agenda/i },
  { folder: /추천\s*명단/, file: /추천|명단|nomination/i },
  { folder: /수상\s*증빙/, file: /수상|상장|증빙|입상|certificate/i },
  { folder: /지급\s*요청/, file: /지급\s*요청|요청서/ },
  { folder: /검토|명세/, file: /검토|명세|판정/ },
  { folder: /기획/, file: /기획|계획서|계획\(안\)|plan/i },
  { folder: /참가자/, file: /참가|신청자|참석|명단/ },
  { folder: /결과\s*보고/, file: /결과\s*보고|결과보고|후기|정산/ },
  { folder: /초안/, file: /초안|draft|\(안\)/i },
  { folder: /제출본/, file: /제출|최종|final/i },
  { folder: /자료/, file: /자료|참고|통계|현황|양식|서식/ },
];

const tokens = (value: string) => value.toLowerCase().split(/[\s·_\-.,()[\]]+/).filter(word => word.length >= 2);

export interface FolderSuggestion { index: number; reason: string }

/** Best folder for a file among `folders`, or null when none fits. */
export function suggestFolder(fileName: string, text: string, folders: { name: string }[]): FolderSuggestion | null {
  const name = fileName.replace(/\.[^.]+$/, '');
  // The synthetic-data mark is on every sample file and says nothing about where it belongs.
  const body = text.replace(/\[?합성자료\]?/g, ' ').slice(0, 400);
  const haystack = `${name}\n${body}`.toLowerCase();
  const compact = name.toLowerCase().replace(/\s+/g, '');
  let best: { index: number; score: number; reason: string } | null = null;
  folders.forEach((folder, index) => {
    let score = 0;
    let reason = '';
    // The folder's whole name in the file name is the strongest sign.
    if (compact.includes(folder.name.toLowerCase().replace(/\s+/g, ''))) { score += 5; reason = `파일 이름에 '${folder.name}'`; }
    for (const word of tokens(folder.name)) {
      if (name.toLowerCase().includes(word)) { score += 3; reason ||= `파일 이름에 '${word}'`; }
      else if (haystack.includes(word)) { score += 1; reason ||= `내용에 '${word}'`; }
    }
    for (const hint of HINTS) {
      if (!hint.folder.test(folder.name)) continue;
      const hit = name.match(hint.file) ?? body.match(hint.file);
      if (hit) { score += name.match(hint.file) ? 2 : 1; reason ||= `'${hit[0]}' 표현`; }
    }
    if (score > 0 && (!best || score > best.score)) best = { index, score, reason };
  });
  const found = best as { index: number; score: number; reason: string } | null;
  return found ? { index: found.index, reason: found.reason } : null;
}

/** Best folder across several works: the work title must also show up in the file. */
export function suggestAcrossWorks(fileName: string, text: string, works: { title: string; folders: { id: string; name: string; root: boolean }[] }[]): { folderId: string; reason: string } | null {
  const name = fileName.replace(/\.[^.]+$/, '').toLowerCase();
  let best: { folderId: string; score: number; reason: string } | null = null;
  for (const work of works) {
    const shared = tokens(work.title).filter(word => name.includes(word) || text.slice(0, 400).toLowerCase().includes(word));
    if (!shared.length) continue;
    const children = work.folders.filter(folder => !folder.root);
    const inner = suggestFolder(fileName, text, children);
    const target = inner ? children[inner.index] : work.folders.find(folder => folder.root);
    if (!target) continue;
    const score = shared.length * 2 + (inner ? 1 : 0);
    if (!best || score > best.score) best = { folderId: target.id, score, reason: `'${shared[0]}' 업무${inner ? ` · ${inner.reason}` : ''}` };
  }
  const found = best as { folderId: string; score: number; reason: string } | null;
  return found ? { folderId: found.folderId, reason: found.reason } : null;
}
