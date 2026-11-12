/** Date helpers. All dates are calendar days in Asia/Seoul, written as YYYY-MM-DD. */

const seoul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function todayISO(now: Date = new Date()): string {
  return seoul.format(now);
}

function toUTC(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isValidISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return fromUTC(toUTC(iso)) === iso;
}

export function addDays(iso: string, days: number): string {
  const date = toUTC(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUTC(date);
}

export function diffDays(from: string, to: string): number {
  return Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / 86_400_000);
}

export function weekdayOf(iso: string): number {
  return toUTC(iso).getUTCDay();
}

/** "11월 28일 (금)" */
export function formatDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일 (${WEEKDAYS[weekdayOf(iso)]})`;
}

/** "D-3", "오늘", "3일 지남" */
export function dueLabel(iso: string, today: string): string {
  const diff = diffDays(today, iso);
  if (diff === 0) return '오늘';
  return diff > 0 ? `D-${diff}` : `${-diff}일 지남`;
}

export function formatDateTime(at: string): string {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return '';
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(time);
}

export type ParsedDate = { date: string | null; time: string | null; matched: string[]; warnings: string[] };

/**
 * Finds one date (and optional time) in a Korean sentence.
 * Relative words are resolved against `today`; anything unclear is reported
 * as a warning instead of being guessed.
 */
export function parseKoreanDate(text: string, today: string): ParsedDate {
  const matched: string[] = [];
  const warnings: string[] = [];
  const found: { date: string | null } = { date: null };
  const take = (source: string, value: string) => { if (!found.date) { found.date = value; matched.push(source); } };

  const full = text.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/);
  if (full) {
    const iso = `${full[1]}-${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`;
    if (isValidISO(iso)) take(full[0], iso); else warnings.push(`'${full[0].trim()}'은(는) 없는 날짜예요.`);
  }
  const monthDay = !found.date && text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (monthDay) {
    const iso = `${today.slice(0, 4)}-${monthDay[1].padStart(2, '0')}-${monthDay[2].padStart(2, '0')}`;
    if (!isValidISO(iso)) warnings.push(`'${monthDay[0]}'은(는) 없는 날짜예요.`);
    else {
      take(monthDay[0], iso);
      if (diffDays(today, iso) < 0) warnings.push(`${formatDay(iso)}은 이미 지난 날짜예요. 연도를 확인해 주세요.`);
    }
  }
  const slash = !found.date && text.match(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/);
  if (slash) {
    const iso = `${today.slice(0, 4)}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}`;
    if (isValidISO(iso)) take(slash[0], iso);
  }
  if (!found.date) {
    const relative: [RegExp, number][] = [[/오늘/, 0], [/내일/, 1], [/모레/, 2]];
    for (const [pattern, offset] of relative) {
      const hit = text.match(pattern);
      if (hit) { take(hit[0], addDays(today, offset)); break; }
    }
  }
  const after = !found.date && text.match(/(\d{1,3})\s*(일|주)\s*(뒤|후)/);
  if (after) take(after[0], addDays(today, Number(after[1]) * (after[2] === '주' ? 7 : 1)));
  const weekday = !found.date && text.match(/(이번\s*주|다음\s*주|차주)?\s*([일월화수목금토])요일/);
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[2]);
    const mondayOffset = (weekdayOf(today) + 6) % 7;
    const thisMonday = addDays(today, -mondayOffset);
    const targetOffset = (target + 6) % 7;
    let iso: string;
    if (weekday[1] && /다음|차주/.test(weekday[1])) iso = addDays(thisMonday, 7 + targetOffset);
    else {
      iso = addDays(thisMonday, targetOffset);
      if (!weekday[1] && diffDays(today, iso) < 0) iso = addDays(iso, 7);
      if (weekday[1] && diffDays(today, iso) < 0) warnings.push(`이번 주 ${weekday[2]}요일은 이미 지났어요.`);
    }
    take(weekday[0].trim(), iso);
  }

  let time: string | null = null;
  const clock = text.match(/(\d{1,2}):(\d{2})/);
  const spoken = text.match(/(오전|오후)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?/);
  if (clock && Number(clock[1]) < 24 && Number(clock[2]) < 60) {
    time = `${clock[1].padStart(2, '0')}:${clock[2]}`;
    matched.push(clock[0]);
  } else if (spoken && Number(spoken[2]) <= 24) {
    let hour = Number(spoken[2]);
    if (spoken[1] === '오후' && hour < 12) hour += 12;
    if (spoken[1] === '오전' && hour === 12) hour = 0;
    const minute = spoken[4] ? 30 : Number(spoken[3] ?? 0);
    if (hour < 24 && minute < 60) {
      time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      matched.push(spoken[0].trim());
      if (!spoken[1] && hour >= 1 && hour <= 7) warnings.push(`${hour}시가 오전인지 오후인지 확인해 주세요.`);
    }
  }
  return { date: found.date, time, matched, warnings };
}
