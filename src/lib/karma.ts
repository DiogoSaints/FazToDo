import { addDays, diffDays, startOfWeek, toDateStr, weekday } from './dates';
import type { ActivityEvent, KarmaEvent, Priority, Settings } from './types';

/**
 * Karma levels, taken from the thresholds the original app documents in its strings
 * (Novice at 500, Master at 10 000, Grand Master at 20 000, Enlightened past 50 000).
 */
export interface KarmaLevel {
  index: number;
  name: string;
  min: number;
}

export const KARMA_LEVELS: KarmaLevel[] = [
  { index: 0, name: 'Iniciante', min: 0 },
  { index: 1, name: 'Novato', min: 500 },
  { index: 2, name: 'Intermediário', min: 2500 },
  { index: 3, name: 'Profissional', min: 5000 },
  { index: 4, name: 'Expert', min: 7500 },
  { index: 5, name: 'Mestre', min: 10000 },
  { index: 6, name: 'Grão-Mestre', min: 20000 },
  { index: 7, name: 'Iluminado', min: 50000 },
];

export function karmaLevel(points: number): { level: KarmaLevel; next: KarmaLevel | null; progress: number } {
  let level = KARMA_LEVELS[0];
  for (const l of KARMA_LEVELS) if (points >= l.min) level = l;
  const next = KARMA_LEVELS[level.index + 1] ?? null;
  const progress = next ? (points - level.min) / (next.min - level.min) : 1;
  return { level, next, progress };
}

export const KARMA_RULES = {
  add: 1,
  completeBase: 5,
  /** Extra points per priority step above p4 (p1 = +3). */
  priorityBonus: 1,
  dailyGoal: 10,
  weeklyGoal: 30,
  overduePerTask: -1,
  overdueDailyCap: -10,
} as const;

export function completeKarma(priority: Priority): number {
  return KARMA_RULES.completeBase + (4 - priority) * KARMA_RULES.priorityBonus;
}

export const karmaTotal = (events: KarmaEvent[]): number => events.reduce((sum, e) => sum + e.delta, 0);

/** Completions per local day, from the activity log. */
export function completionsByDay(activity: ActivityEvent[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const a of activity) {
    if (a.type === 'completed') {
      const day = toDateStr(new Date(a.at));
      map.set(day, (map.get(day) ?? 0) + 1);
    } else if (a.type === 'uncompleted') {
      const day = toDateStr(new Date(a.at));
      map.set(day, Math.max(0, (map.get(day) ?? 0) - 1));
    }
  }
  return map;
}

export function weekTotal(byDay: Map<string, number>, anyDayInWeek: string, weekStartsOn: 0 | 1): number {
  const start = startOfWeek(anyDayInWeek, weekStartsOn);
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += byDay.get(addDays(start, i)) ?? 0;
  return sum;
}

export interface Streak {
  current: number;
  longest: number;
  longestStart: string | null;
  longestEnd: string | null;
}

/**
 * Daily streak: consecutive days with completions >= goal. Days off (and everything while on vacation)
 * never break a streak, and never extend it. Today does not break a streak until it ends.
 */
export function dailyStreak(byDay: Map<string, number>, settings: Pick<Settings, 'dailyGoal' | 'daysOff'>, today: string): Streak {
  const days = [...byDay.keys()].sort();
  if (days.length === 0) return { current: 0, longest: 0, longestStart: null, longestEnd: null };
  const first = days[0];
  const hit = (d: string) => (byDay.get(d) ?? 0) >= settings.dailyGoal;
  const off = (d: string) => settings.daysOff.includes(weekday(d));

  let run = 0;
  let runStart: string | null = null;
  let best: Streak = { current: 0, longest: 0, longestStart: null, longestEnd: null };
  for (let d = first; diffDays(d, today) <= 0; d = addDays(d, 1)) {
    if (hit(d)) {
      if (run === 0) runStart = d;
      run++;
      if (run > best.longest) best = { ...best, longest: run, longestStart: runStart, longestEnd: d };
    } else if (off(d)) {
      continue;
    } else if (d === today) {
      // today still has time to hit the goal
      continue;
    } else {
      run = 0;
      runStart = null;
    }
  }
  const current = run;
  return { ...best, current };
}

export function weeklyStreak(byDay: Map<string, number>, settings: Pick<Settings, 'weeklyGoal' | 'weekStartsOn'>, today: string): Streak {
  const days = [...byDay.keys()].sort();
  if (days.length === 0) return { current: 0, longest: 0, longestStart: null, longestEnd: null };
  const thisWeek = startOfWeek(today, settings.weekStartsOn);
  let run = 0;
  let runStart: string | null = null;
  let best: Streak = { current: 0, longest: 0, longestStart: null, longestEnd: null };
  for (let w = startOfWeek(days[0], settings.weekStartsOn); diffDays(w, thisWeek) <= 0; w = addDays(w, 7)) {
    if (weekTotal(byDay, w, settings.weekStartsOn) >= settings.weeklyGoal) {
      if (run === 0) runStart = w;
      run++;
      if (run > best.longest) best = { ...best, longest: run, longestStart: runStart, longestEnd: addDays(w, 6) };
    } else if (w !== thisWeek) {
      run = 0;
      runStart = null;
    }
  }
  return { ...best, current: run };
}

/** Cumulative karma at the end of each of the last `days` days. */
export function karmaTrend(events: KarmaEvent[], today: string, days: number): Array<{ date: string; points: number }> {
  const start = addDays(today, -(days - 1));
  let base = 0;
  const perDay = new Map<string, number>();
  for (const e of events) {
    const d = toDateStr(new Date(e.at));
    if (diffDays(d, start) < 0) base += e.delta;
    else perDay.set(d, (perDay.get(d) ?? 0) + e.delta);
  }
  const out: Array<{ date: string; points: number }> = [];
  let acc = base;
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    acc += perDay.get(d) ?? 0;
    out.push({ date: d, points: acc });
  }
  return out;
}
