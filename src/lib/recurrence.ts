import { addDays, addMonths, addYears, diffDays, onOrAfterWeekday, parseDate, startOfWeek, today as todayStr, weekday, weekdayLong, monthShort } from './dates';
import type { Due, Recurrence } from './types';

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function sameSet(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/**
 * Next occurrence strictly after `base`.
 * `weekStartsOn` matters only for week intervals > 1 with explicit weekdays.
 */
function step(rec: Recurrence, base: string, anchorDay: number, weekStartsOn: 0 | 1): string {
  switch (rec.unit) {
    case 'day':
      return addDays(base, rec.interval);
    case 'month':
      return addMonths(base, rec.interval, rec.monthDay ?? anchorDay);
    case 'year':
      return addYears(base, rec.interval);
    case 'week': {
      const wds = rec.weekdays?.length ? rec.weekdays : [weekday(base)];
      if (rec.interval === 1) {
        for (let i = 1; i <= 7; i++) {
          const d = addDays(base, i);
          if (wds.includes(weekday(d))) return d;
        }
      }
      // interval > 1: stay inside the current week block if a later listed weekday exists,
      // otherwise jump `interval` weeks and take the first listed weekday.
      const weekStart = startOfWeek(base, weekStartsOn);
      const ordered = [...wds].sort((a, b) => ((a - weekStartsOn + 7) % 7) - ((b - weekStartsOn + 7) % 7));
      for (const wd of ordered) {
        const d = addDays(weekStart, (wd - weekStartsOn + 7) % 7);
        if (diffDays(d, base) > 0) return d;
      }
      const next = addDays(weekStart, 7 * rec.interval);
      return addDays(next, (ordered[0] - weekStartsOn + 7) % 7);
    }
  }
}

/**
 * Due after completing a recurring task. Returns null when the series ends.
 * Past occurrences are skipped so a late completion never lands before today.
 */
export function nextDue(due: Due, completedOn: string = todayStr(), weekStartsOn: 0 | 1 = 1): Due | null {
  const rec = due.recurrence;
  if (!rec) return null;
  const anchorDay = parseDate(due.date).getDate();
  let base = rec.fromCompletion ? completedOn : due.date;
  let next = step(rec, base, anchorDay, weekStartsOn);
  // Guard: bounded loop; a pathological interval cannot spin.
  for (let i = 0; i < 1000 && diffDays(next, completedOn) < 0; i++) {
    base = next;
    next = step(rec, base, anchorDay, weekStartsOn);
  }
  if (rec.endDate && diffDays(next, rec.endDate) > 0) return null;
  return { ...due, date: next };
}

/** First valid start date for a freshly parsed recurrence with no explicit date. */
export function firstOccurrence(rec: Recurrence, from: string = todayStr()): string {
  if (rec.unit === 'week' && rec.weekdays?.length) return onOrAfterWeekday(from, rec.weekdays);
  if (rec.unit === 'month' && rec.monthDay) {
    const thisMonth = addMonths(from, 0, rec.monthDay);
    return diffDays(thisMonth, from) >= 0 ? thisMonth : addMonths(from, 1, rec.monthDay);
  }
  return from;
}

function listWeekdays(wds: number[]): string {
  const names = WEEKDAY_ORDER.filter((w) => wds.includes(w)).map((w) => weekdayLong(w).replace('-feira', ''));
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Portuguese description: "Todo dia", "Toda semana: segunda e quarta", "A cada 2 meses". */
export function describeRecurrence(rec: Recurrence, anchor: string): string {
  const bang = rec.fromCompletion ? ' (após concluir)' : '';
  const d = parseDate(anchor);
  let text: string;
  switch (rec.unit) {
    case 'day':
      text = rec.interval === 1 ? 'Todo dia' : `A cada ${rec.interval} dias`;
      break;
    case 'week': {
      const wds = rec.weekdays?.length ? rec.weekdays : [weekday(anchor)];
      if (rec.interval === 1 && sameSet(wds, [1, 2, 3, 4, 5])) {
        text = 'Todo dia útil';
      } else {
        const prefix = rec.interval === 1 ? 'Toda semana' : `A cada ${rec.interval} semanas`;
        text = `${prefix}: ${listWeekdays(wds)}`;
      }
      break;
    }
    case 'month': {
      const day = rec.monthDay ?? d.getDate();
      text = rec.interval === 1 ? `Todo mês no dia ${day}` : `A cada ${rec.interval} meses no dia ${day}`;
      break;
    }
    case 'year':
      text = rec.interval === 1 ? `Todo ano em ${d.getDate()} de ${monthShort(d.getMonth())}` : `A cada ${rec.interval} anos`;
      break;
  }
  return text + bang;
}

export const WEEKDAYS_ONLY = [1, 2, 3, 4, 5];
