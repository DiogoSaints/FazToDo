/** Local-calendar date helpers. Dates are `YYYY-MM-DD` strings, never UTC-shifted. */

const pad = (n: number) => String(n).padStart(2, '0');

export { pad as pad2 };

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isDateStr(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(parseDate(s)) === s;
}

/** Overridable for tests. */
let nowFn: () => Date = () => new Date();
export function setNow(fn: (() => Date) | null): void {
  nowFn = fn ?? (() => new Date());
}
export const now = (): Date => nowFn();
export const today = (): string => toDateStr(now());

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

/** Adds calendar months, clamping the day to the target month's length (or using `keepDay`). */
export function addMonths(s: string, n: number, keepDay?: number): string {
  const d = parseDate(s);
  const day = keepDay ?? d.getDate();
  const total = d.getFullYear() * 12 + d.getMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  return toDateStr(new Date(y, m, Math.min(day, daysInMonth(y, m))));
}

export function addYears(s: string, n: number): string {
  const d = parseDate(s);
  const y = d.getFullYear() + n;
  return toDateStr(new Date(y, d.getMonth(), Math.min(d.getDate(), daysInMonth(y, d.getMonth()))));
}

export const weekday = (s: string): number => parseDate(s).getDay();

export function diffDays(a: string, b: string): number {
  const ms = parseDate(a).getTime() - parseDate(b).getTime();
  return Math.round(ms / 86_400_000);
}

/** First date strictly after `from` with the given weekday (0=Sunday). */
export function nextWeekday(from: string, wd: number): string {
  const delta = ((wd - weekday(from) + 6) % 7) + 1;
  return addDays(from, delta);
}

/** First date on or after `from` with a weekday in `wds`. */
export function onOrAfterWeekday(from: string, wds: number[]): string {
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    if (wds.includes(weekday(d))) return d;
  }
  return from;
}

export function startOfWeek(s: string, weekStartsOn: 0 | 1): string {
  const delta = (weekday(s) - weekStartsOn + 7) % 7;
  return addDays(s, -delta);
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Local `YYYY-MM-DDTHH:mm` for a Date. */
export function toLocalDateTime(d: Date): string {
  return `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseLocalDateTime(s: string): Date {
  const [date, time = '00:00'] = s.split('T');
  const d = parseDate(date);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

// ---------- formatting (pt-BR) ----------

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_SHORT = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];

export const weekdayLong = (wd: number): string => WEEKDAYS_LONG[wd];
export const weekdayShort = (wd: number): string => WEEKDAYS_SHORT[wd];
export const monthLong = (m0: number): string => MONTHS_LONG[m0];
export const monthShort = (m0: number): string => MONTHS_SHORT[m0];

export function formatTime(t: string, h24: boolean): string {
  const [h, m] = t.split(':').map(Number);
  if (h24) return `${pad(h)}:${pad(m)}`;
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${suffix}`;
}

/** "Hoje", "Amanhã", "Ontem", weekday within the next 6 days, else "12 de mar." (+ year when different). */
export function formatRelativeDate(s: string, ref: string = today()): string {
  const diff = diffDays(s, ref);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  const d = parseDate(s);
  if (diff > 1 && diff < 7) return weekdayLong(d.getDay()).replace('-feira', '');
  const base = `${d.getDate()} de ${monthShort(d.getMonth())}`;
  return d.getFullYear() === parseDate(ref).getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** Day header used in Upcoming and grouped lists: "12 de mar. · Hoje · Quinta-feira". */
export function formatDayHeader(s: string, ref: string = today()): string {
  const d = parseDate(s);
  const diff = diffDays(s, ref);
  const date = `${d.getDate()} de ${monthShort(d.getMonth())}`;
  const rel = diff === 0 ? 'Hoje' : diff === 1 ? 'Amanhã' : diff === -1 ? 'Ontem' : null;
  const wd = capitalize(weekdayLong(d.getDay()));
  return rel ? `${date} • ${rel} • ${wd}` : `${date} • ${wd}`;
}

export function formatLongDate(s: string): string {
  const d = parseDate(s);
  return `${d.getDate()} de ${monthLong(d.getMonth())} de ${d.getFullYear()}`;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h}h ${m}min`;
  if (h) return `${h}h`;
  return `${m}min`;
}
