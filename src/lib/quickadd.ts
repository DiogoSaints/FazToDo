import { addDays, addMonths, diffDays, daysInMonth, now as nowFn, nextWeekday, pad2, parseDate, toDateStr, today as todayFn, weekday } from './dates';
import { firstOccurrence } from './recurrence';
import type { Due, Priority, Recurrence } from './types';

/**
 * Natural-language task parser (pt-BR and English).
 *
 * Understands: dates ("amanhã", "sexta", "15/03", "15 de março", "em 3 dias"), times ("9h", "14:30", "5pm"),
 * recurrence ("toda segunda", "every 2 weeks", "todo dia 15", "every! month"), `#projeto`, `/seção`,
 * `@etiqueta`, `p1`–`p4`, duration ("por 30 min"), deadline ("{15/03}") and reminders ("!30mb").
 */

export type HighlightKind = 'date' | 'time' | 'recurrence' | 'priority' | 'project' | 'section' | 'label' | 'duration' | 'deadline' | 'reminder';

export interface Highlight {
  start: number;
  end: number;
  kind: HighlightKind;
}

export interface ParsedReminder {
  minutes: number;
}

export interface ParsedTask {
  content: string;
  due: Due | null;
  deadline: string | null;
  duration: number | null;
  priority: Priority | null;
  projectName: string | null;
  sectionName: string | null;
  labelNames: string[];
  reminders: ParsedReminder[];
  highlights: Highlight[];
}

export interface ParseContext {
  projectNames?: string[];
  sectionNames?: string[];
  today?: string;
  now?: Date;
}

const B0 = '(?<![\\p{L}\\p{N}_])';
const B1 = '(?![\\p{L}\\p{N}_])';

export function fold(s: string): string {
  let out = '';
  for (const ch of s) {
    const f = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    out += f.length === ch.length ? f : ch;
  }
  return out;
}

const WD = 'domingo|segunda(?:-feira)?|seg|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sex|sabado|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const WD_RE = new RegExp(`(${WD})s?`, 'gu');
const WD_INDEX: Array<[RegExp, number]> = [
  [/^(domingo|sun)/, 0],
  [/^(segunda|seg|mon)/, 1],
  [/^(terca|tue)/, 2],
  [/^(quarta|wed)/, 3],
  [/^(quinta|thu)/, 4],
  [/^(sexta|sex|fri)/, 5],
  [/^(sabado|sat)/, 6],
];

const MONTHS: Array<[string, number]> = [
  ['janeiro|jan|january', 0],
  ['fevereiro|fev|feb|february', 1],
  ['marco|mar|march', 2],
  ['abril|abr|apr|april', 3],
  ['maio|mai|may', 4],
  ['junho|jun|june', 5],
  ['julho|jul|july', 6],
  ['agosto|ago|aug|august', 7],
  ['setembro|set|sep|sept|september', 8],
  ['outubro|out|oct|october', 9],
  ['novembro|nov|november', 10],
  ['dezembro|dez|dec|december', 11],
];
const MONTH_ALT = MONTHS.map(([n]) => n).join('|');

function weekdayIndex(word: string): number {
  for (const [re, i] of WD_INDEX) if (re.test(word)) return i;
  return -1;
}

function monthIndex(word: string): number {
  for (const [alts, i] of MONTHS) if (new RegExp(`^(${alts})$`).test(word)) return i;
  return -1;
}

function parseWeekdayList(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(WD_RE)) {
    const i = weekdayIndex(m[1]);
    if (i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}

const UNIT_MAP: Record<string, Recurrence['unit']> = {
  day: 'day', days: 'day', dia: 'day', dias: 'day',
  week: 'week', weeks: 'week', semana: 'week', semanas: 'week',
  month: 'month', months: 'month', mes: 'month', meses: 'month',
  year: 'year', years: 'year', ano: 'year', anos: 'year',
};

interface Span {
  start: number;
  end: number;
  kind: HighlightKind;
}

class Scan {
  readonly orig: string;
  private masked: string;
  readonly spans: Span[] = [];

  constructor(orig: string) {
    this.orig = orig;
    this.masked = fold(orig);
  }

  /** First match of `re` in the still-unconsumed text; masks and records it. */
  take(re: RegExp, kind: HighlightKind): RegExpExecArray | null {
    const m = re.exec(this.masked);
    if (!m) return null;
    this.spans.push({ start: m.index, end: m.index + m[0].length, kind });
    this.masked = this.masked.slice(0, m.index) + '\u0001'.repeat(m[0].length) + this.masked.slice(m.index + m[0].length);
    return m;
  }

  /** Match without consuming; used to peek a date inside `{…}`. */
  peek(re: RegExp): RegExpExecArray | null {
    return re.exec(this.masked);
  }

  text(span: Span): string {
    return this.orig.slice(span.start, span.end);
  }
}

// ---- date parsing on folded text ----

export interface DateHit {
  date: string;
  /** Set when the phrase also fixes a time ("em 2 horas"). */
  time?: string;
}

type DateRule = { re: RegExp; fn: (m: RegExpExecArray, t: string, n: Date) => DateHit | null };

function nextMonthDay(day: number, month0: number | null, t: string): string | null {
  const ref = parseDate(t);
  if (month0 === null) {
    for (let i = 0; i < 13; i++) {
      const cand = addMonths(toDateStr(new Date(ref.getFullYear(), ref.getMonth(), 1)), i);
      const c = parseDate(cand);
      if (day <= daysInMonth(c.getFullYear(), c.getMonth())) {
        const s = toDateStr(new Date(c.getFullYear(), c.getMonth(), day));
        if (diffDays(s, t) >= 0) return s;
      }
    }
    return null;
  }
  if (day > daysInMonth(ref.getFullYear(), month0)) return null;
  let s = toDateStr(new Date(ref.getFullYear(), month0, day));
  if (diffDays(s, t) < 0) s = toDateStr(new Date(ref.getFullYear() + 1, month0, day));
  return s;
}

function validYMD(y: number, m1: number, d: number): string | null {
  if (m1 < 1 || m1 > 12 || d < 1 || d > daysInMonth(y, m1 - 1)) return null;
  return toDateStr(new Date(y, m1 - 1, d));
}

function fullYear(y: number): number {
  return y < 100 ? 2000 + y : y;
}

const AFTER_NUM = '(?![\\d:/hH])';
const START = '(?:(?:starting|starts?|a partir de|from|desde)\\s+)?';

const DATE_RULES: DateRule[] = [
  { re: new RegExp(`${B0}${START}(?:depois de amanha|day after tomorrow)${B1}`, 'u'), fn: (_m, t) => ({ date: addDays(t, 2) }) },
  { re: new RegExp(`${B0}${START}(?:amanha|tomorrow|tmr)${B1}`, 'u'), fn: (_m, t) => ({ date: addDays(t, 1) }) },
  { re: new RegExp(`${B0}${START}(?:hoje|today|tonight|esta noite)${B1}`, 'u'), fn: (_m, t) => ({ date: t }) },
  { re: new RegExp(`${B0}(?:em|in|daqui a)\\s+(\\d+)\\s*(horas?|hours?|hrs?|h|minutos?|minutes?|mins?|min)${B1}`, 'u'), fn: (m, _t, n) => {
      const amount = Number(m[1]);
      const hours = /^h/.test(m[2]);
      const d = new Date(n.getTime() + amount * (hours ? 3_600_000 : 60_000));
      return { date: toDateStr(d), time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
    } },
  { re: new RegExp(`${B0}(?:em|in|daqui a)\\s+(\\d+)\\s*(dias?|days?|semanas?|weeks?|meses|mes|months?)${B1}`, 'u'), fn: (m, t) => {
      const amount = Number(m[1]);
      const unit = UNIT_MAP[m[2]];
      if (unit === 'day') return { date: addDays(t, amount) };
      if (unit === 'week') return { date: addDays(t, amount * 7) };
      return { date: addMonths(t, amount) };
    } },
  { re: new RegExp(`${B0}${START}(\\d{4})-(\\d{2})-(\\d{2})${B1}`, 'u'), fn: (m) => {
      const date = validYMD(Number(m[1]), Number(m[2]), Number(m[3]));
      return date ? { date } : null;
    } },
  { re: new RegExp(`${B0}${START}(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?${AFTER_NUM}`, 'u'), fn: (m, t) => {
      const day = Number(m[1]);
      const month = Number(m[2]);
      if (m[3]) {
        const date = validYMD(fullYear(Number(m[3])), month, day);
        return date ? { date } : null;
      }
      const s = nextMonthDay(day, month - 1, t);
      return s ? { date: s } : null;
    } },
  { re: new RegExp(`${B0}${START}(\\d{1,2})(?:o|st|nd|rd|th)?\\s*(?:de\\s+)?(${MONTH_ALT})\\.?(?:\\s*(?:de\\s+)?(\\d{4}))?${B1}`, 'u'), fn: (m, t) => {
      const month = monthIndex(m[2]);
      const day = Number(m[1]);
      if (m[3]) {
        const date = validYMD(Number(m[3]), month + 1, day);
        return date ? { date } : null;
      }
      const s = nextMonthDay(day, month, t);
      return s ? { date: s } : null;
    } },
  { re: new RegExp(`${B0}${START}(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${AFTER_NUM}`, 'u'), fn: (m, t) => {
      const s = nextMonthDay(Number(m[2]), monthIndex(m[1]), t);
      return s ? { date: s } : null;
    } },
  { re: new RegExp(`${B0}dia\\s+(\\d{1,2})${AFTER_NUM}${B1}`, 'u'), fn: (m, t) => {
      const s = nextMonthDay(Number(m[1]), null, t);
      return s ? { date: s } : null;
    } },
  { re: new RegExp(`${B0}(?:proxim[ao]|next)\\s+(${WD})${B1}`, 'u'), fn: (m, t) => ({
      // "next friday": that weekday in the week after the coming Monday boundary.
      date: addDays(nextWeekday(t, 1), (weekdayIndex(m[1]) + 6) % 7),
    }) },
  { re: new RegExp(`${B0}(${WD})\\s+que vem${B1}`, 'u'), fn: (m, t) => ({ date: nextWeekday(t, weekdayIndex(m[1])) }) },
  { re: new RegExp(`${B0}(?:proxima semana|next week)${B1}`, 'u'), fn: (_m, t) => ({ date: nextWeekday(t, 1) }) },
  { re: new RegExp(`${B0}(?:proximo mes|next month)${B1}`, 'u'), fn: (_m, t) => {
      const d = parseDate(t);
      return { date: toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 1)) };
    } },
  { re: new RegExp(`${B0}(?:este fim de semana|esse fim de semana|fim de semana|fds|this weekend|weekend)${B1}`, 'u'), fn: (_m, t) => ({ date: weekday(t) === 6 ? t : nextWeekday(t, 6) }) },
  { re: new RegExp(`${B0}${START}(${WD})${B1}`, 'u'), fn: (m, t) => ({ date: nextWeekday(t, weekdayIndex(m[1])) }) },
];

/** Parses a date phrase on its own (used for the scheduler text box and `{deadline}`). */
export function parseDatePhrase(text: string, todayStr: string = todayFn(), nowD: Date = nowFn()): DateHit | null {
  const folded = fold(text.trim());
  for (const rule of DATE_RULES) {
    const m = rule.re.exec(folded);
    if (m) {
      const hit = rule.fn(m, todayStr, nowD);
      if (hit) return hit;
    }
  }
  return null;
}

// ---- time parsing on folded text ----

function to24(h: number, ap: string | undefined): number | null {
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'am') return h === 12 ? 0 : h;
    return h === 12 ? 12 : h + 12;
  }
  return h >= 0 && h <= 23 ? h : null;
}

const TIME_RULES: Array<{ re: RegExp; fn: (m: RegExpExecArray) => string | null }> = [
  { re: new RegExp(`${B0}(?:meio[- ]dia|noon)${B1}`, 'u'), fn: () => '12:00' },
  { re: new RegExp(`${B0}(?:meia[- ]noite|midnight)${B1}`, 'u'), fn: () => '00:00' },
  { re: new RegExp(`${B0}(?:(?:as|at|@)\\s*)?(\\d{1,2})[:h](\\d{2})\\s*(am|pm)?${B1}`, 'u'), fn: (m) => {
      const h = to24(Number(m[1]), m[3]);
      const min = Number(m[2]);
      return h === null || min > 59 ? null : `${pad2(h)}:${pad2(min)}`;
    } },
  { re: new RegExp(`${B0}(?:(?:as|at|@)\\s*)?(\\d{1,2})\\s*(am|pm)${B1}`, 'u'), fn: (m) => {
      const h = to24(Number(m[1]), m[2]);
      return h === null ? null : `${pad2(h)}:00`;
    } },
  { re: new RegExp(`${B0}(?:as|at)\\s+(\\d{1,2})(?:\\s*h(?:oras?)?)?${B1}(?![:/])`, 'u'), fn: (m) => {
      const h = to24(Number(m[1]), undefined);
      return h === null ? null : `${pad2(h)}:00`;
    } },
  { re: new RegExp(`${B0}(\\d{1,2})\\s*h${B1}`, 'u'), fn: (m) => {
      const h = to24(Number(m[1]), undefined);
      return h === null ? null : `${pad2(h)}:00`;
    } },
];

// ---- recurrence ----

const EVERY = '(?:every|todo|toda|todos os|todas as|a cada|cada)';

function recurrenceFromText(scan: Scan): Recurrence | null {
  let m: RegExpExecArray | null;

  m = scan.take(new RegExp(`${B0}every other\\s+(day|week|month|year)(!)?${B1}`, 'u'), 'recurrence');
  if (m) return { unit: UNIT_MAP[m[1]], interval: 2, fromCompletion: !!m[2] };

  m = scan.take(new RegExp(`${B0}${EVERY}(!)?\\s+(\\d+)\\s*(days?|dias?|weeks?|semanas?|months?|meses|mes|years?|anos?)${B1}`, 'u'), 'recurrence');
  if (m) return { unit: UNIT_MAP[m[3]], interval: Math.max(1, Number(m[2])), fromCompletion: !!m[1] };

  m = scan.take(new RegExp(`${B0}(?:every weekdays?|weekdays|todo dia util|todos os dias uteis|dias uteis|toda semana util)(!)?${B1}`, 'u'), 'recurrence');
  if (m) return { unit: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5], fromCompletion: !!m[1] };

  m = scan.take(new RegExp(`${B0}${EVERY}(!)?\\s+((?:${WD})s?(?:\\s*(?:,|e|and|&|ou)\\s*(?:${WD})s?)*)${B1}`, 'u'), 'recurrence');
  if (m) {
    const wds = parseWeekdayList(m[2]);
    if (wds.length) return { unit: 'week', interval: 1, weekdays: wds, fromCompletion: !!m[1] };
  }

  m = scan.take(new RegExp(`${B0}(?:every|todo|todos os)(!)?\\s+(?:dia\\s+)?(\\d{1,2})(?:st|nd|rd|th|o)?${AFTER_NUM}${B1}`, 'u'), 'recurrence');
  if (m) {
    const day = Number(m[2]);
    if (day >= 1 && day <= 31) return { unit: 'month', interval: 1, monthDay: day, fromCompletion: !!m[1] };
  }

  m = scan.take(new RegExp(`${B0}${EVERY}(!)?\\s+(day|dia|week|semana|month|mes|year|ano)${B1}`, 'u'), 'recurrence');
  if (m) return { unit: UNIT_MAP[m[2]], interval: 1, fromCompletion: !!m[1] };

  m = scan.take(new RegExp(`${B0}(daily|diariamente|weekly|semanalmente|monthly|mensalmente|yearly|annually|anualmente)${B1}`, 'u'), 'recurrence');
  if (m) {
    const w = m[1];
    const unit: Recurrence['unit'] = /^(daily|diaria)/.test(w) ? 'day' : /^(weekly|semanal)/.test(w) ? 'week' : /^(monthly|mensal)/.test(w) ? 'month' : 'year';
    return { unit, interval: 1, fromCompletion: false };
  }
  return null;
}

// ---- main entry ----

function matchKnown(scan: Scan, prefix: string, names: string[] | undefined, kind: HighlightKind, fallback: RegExp): string | null {
  const orig = scan.orig;
  if (names?.length) {
    const sorted = [...names].sort((a, b) => b.length - a.length);
    for (const name of sorted) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}_])${prefix}${escapeRe(fold(name))}${B1}`, 'u');
      const m = scan.take(re, kind);
      if (m) return orig.slice(m.index + prefix.length, m.index + m[0].length);
    }
  }
  const quoted = scan.take(new RegExp(`(?<![\\p{L}\\p{N}_])${prefix}"([^"]+)"`, 'u'), kind);
  if (quoted) return orig.slice(quoted.index + prefix.length + 1, quoted.index + quoted[0].length - 1);
  const m = scan.take(fallback, kind);
  if (m) return orig.slice(m.index + prefix.length, m.index + m[0].length);
  return null;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const TOKEN = '[\\p{L}\\p{N}_\\-]+';

export function parseQuickAdd(input: string, ctx: ParseContext = {}): ParsedTask {
  const t = ctx.today ?? todayFn();
  const n = ctx.now ?? nowFn();
  const scan = new Scan(input);
  const out: ParsedTask = {
    content: '', due: null, deadline: null, duration: null, priority: null,
    projectName: null, sectionName: null, labelNames: [], reminders: [], highlights: [],
  };

  // deadline: {date}
  const brace = scan.peek(/\{([^}]+)\}/u);
  if (brace) {
    const hit = parseDatePhrase(brace[1], t, n);
    if (hit) {
      scan.take(/\{([^}]+)\}/u, 'deadline');
      out.deadline = hit.date;
    }
  }

  // entities
  const project = matchKnown(scan, '#', ctx.projectNames, 'project', new RegExp(`(?<![\\p{L}\\p{N}_])#${TOKEN}`, 'u'));
  if (project) out.projectName = project;
  const section = matchKnown(scan, '/', ctx.sectionNames, 'section', new RegExp(`(?<=^|\\s)/${TOKEN}`, 'u'));
  if (section) out.sectionName = section;
  for (;;) {
    const m = scan.take(new RegExp(`(?<![\\p{L}\\p{N}_])@${TOKEN}`, 'u'), 'label');
    if (!m) break;
    const name = input.slice(m.index + 1, m.index + m[0].length);
    if (!out.labelNames.includes(name)) out.labelNames.push(name);
  }

  // priority
  const prio = scan.take(new RegExp(`${B0}p([1-4])${B1}`, 'u'), 'priority');
  if (prio) out.priority = Number(prio[1]) as Priority;

  // reminders: !30mb !2hb !1db !1wb
  for (;;) {
    const m = scan.take(/(?<![\p{L}\p{N}_])!(\d+)(mb|hb|db|wb)(?![\p{L}\p{N}_])/u, 'reminder');
    if (!m) break;
    const mult = { mb: 1, hb: 60, db: 1440, wb: 10080 }[m[2] as 'mb' | 'hb' | 'db' | 'wb'];
    out.reminders.push({ minutes: Number(m[1]) * mult });
  }

  // duration
  const dur = scan.take(new RegExp(`${B0}(?:for|por)\\s+(\\d+(?:[.,]\\d+)?)\\s*(horas?|hours?|hrs?|h|minutos?|minutes?|mins?|min)${B1}`, 'u'), 'duration');
  if (dur) {
    const amount = Number(dur[1].replace(',', '.'));
    out.duration = Math.max(1, Math.round(/^h/.test(dur[2]) ? amount * 60 : amount));
  }

  // recurrence, date, time
  const rec = recurrenceFromText(scan);
  let date: DateHit | null = null;
  for (const rule of DATE_RULES) {
    const m = scan.take(rule.re, 'date');
    if (!m) continue;
    date = rule.fn(m, t, n);
    // Matched text that is not a real date (e.g. 31/02) stays in the content.
    if (!date) scan.spans.pop();
    break;
  }
  return finishWith(out, scan, rec, date, t);
}

function finishWith(out: ParsedTask, scan: Scan, rec: Recurrence | null, date: DateHit | null, t: string): ParsedTask {
  let time: string | null = date?.time ?? null;
  if (!time) {
    for (const rule of TIME_RULES) {
      const m = scan.take(rule.re, 'time');
      if (!m) continue;
      const parsed = rule.fn(m);
      if (parsed) {
        time = parsed;
        break;
      }
      scan.spans.pop();
    }
  }

  if (rec || date || time) {
    const recurrence = rec;
    const dateStr = date?.date ?? (recurrence ? firstOccurrence(recurrence, t) : t);
    const dueSpans = scan.spans.filter((s) => s.kind === 'date' || s.kind === 'time' || s.kind === 'recurrence').sort((a, b) => a.start - b.start);
    out.due = {
      date: dateStr,
      time,
      recurrence: recurrence ? withMonthDay(recurrence, dateStr) : null,
      text: dueSpans.map((s) => scan.text(s)).join(' '),
    };
  }

  const spans = [...scan.spans].sort((a, b) => a.start - b.start);
  out.highlights = spans.map((s) => ({ start: s.start, end: s.end, kind: s.kind }));
  let content = '';
  let cursor = 0;
  for (const s of spans) {
    content += scan.orig.slice(cursor, s.start) + ' ';
    cursor = s.end;
  }
  content += scan.orig.slice(cursor);
  out.content = content.replace(/\s+/g, ' ').trim();
  return out;
}

function withMonthDay(rec: Recurrence, date: string): Recurrence {
  return rec.unit === 'month' && rec.monthDay === undefined ? { ...rec, monthDay: parseDate(date).getDate() } : rec;
}
