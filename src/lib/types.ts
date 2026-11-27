/** Data model. Dates are local calendar dates `YYYY-MM-DD`; times are local `HH:mm`. */

export type Priority = 1 | 2 | 3 | 4; // 1 = most urgent (p1), 4 = none

export interface Recurrence {
  unit: 'day' | 'week' | 'month' | 'year';
  interval: number;
  /** For unit "week": 0=Sunday … 6=Saturday. Empty/undefined = same weekday as the anchor date. */
  weekdays?: number[];
  /** For unit "month": day of month to keep (clamped to month length). */
  monthDay?: number;
  /** "every!" — next date is counted from the completion date, not from the due date. */
  fromCompletion: boolean;
  /** Inclusive last date a new occurrence may land on. */
  endDate?: string;
}

export interface Due {
  date: string;
  time: string | null;
  recurrence: Recurrence | null;
  /** Human text the user typed, e.g. "toda segunda 9h". */
  text: string;
}

export interface Reminder {
  id: string;
  kind: 'relative' | 'absolute';
  /** relative: minutes before the due date-time (0 = at the time of the task). */
  minutes?: number;
  /** absolute: local `YYYY-MM-DDTHH:mm`. */
  at?: string;
  urgent: boolean;
}

export interface Task {
  id: string;
  content: string;
  description: string;
  projectId: string;
  sectionId: string | null;
  parentId: string | null;
  priority: Priority;
  labels: string[]; // label ids
  due: Due | null;
  deadline: string | null;
  /** Minutes. Only meaningful with a due time. */
  duration: number | null;
  reminders: Reminder[];
  order: number;
  completedAt: string | null; // ISO
  createdAt: string; // ISO
  collapsed: boolean;
}

export interface Project {
  id: string;
  name: string;
  color: string; // key in PROJECT_COLORS
  parentId: string | null;
  favorite: boolean;
  layout: 'list' | 'board';
  inbox: boolean;
  archived: boolean;
  order: number;
  description: string;
}

export interface Section {
  id: string;
  projectId: string;
  name: string;
  order: number;
  collapsed: boolean;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  favorite: boolean;
  order: number;
}

export interface Filter {
  id: string;
  name: string;
  query: string;
  color: string;
  favorite: boolean;
  order: number;
}

export interface Comment {
  id: string;
  /** Exactly one of taskId / projectId is set. */
  taskId: string | null;
  projectId: string | null;
  content: string;
  createdAt: string;
}

export type ActivityType = 'added' | 'completed' | 'uncompleted' | 'deleted' | 'commented';

export interface ActivityEvent {
  id: string;
  at: string; // ISO
  type: ActivityType;
  taskId: string | null;
  content: string;
  projectId: string | null;
  priority: Priority;
}

export interface KarmaEvent {
  id: string;
  at: string; // ISO
  delta: number;
  reason: KarmaReason;
}

export type KarmaReason = 'add' | 'complete' | 'daily_goal' | 'weekly_goal' | 'overdue' | 'undo';

export type SortBy = 'manual' | 'date' | 'priority' | 'name' | 'created';
export type GroupBy = 'none' | 'date' | 'priority' | 'project' | 'label';

export interface ViewOptions {
  sortBy: SortBy;
  groupBy: GroupBy;
  showCompleted: boolean;
}

export interface Settings {
  theme: string; // key in THEMES, or "auto"
  dailyGoal: number;
  weeklyGoal: number;
  /** 0=Sunday … 6=Saturday: days that never break a streak. */
  daysOff: number[];
  vacationMode: boolean;
  weekStartsOn: 0 | 1;
  timeFormat24h: boolean;
  /** Minutes before the due time for the automatic reminder; null disables it. */
  defaultReminderMinutes: number | null;
  notifications: boolean;
  completionSound: boolean;
  newTaskPlacement: 'start' | 'end';
  viewOptions: Record<string, ViewOptions>;
  seenGoalCelebration: string; // last date a celebration was shown
  lastOverdueKarmaDate: string;
}

export interface AppData {
  version: 1;
  projects: Project[];
  sections: Section[];
  tasks: Task[];
  labels: Label[];
  filters: Filter[];
  comments: Comment[];
  activity: ActivityEvent[];
  karma: KarmaEvent[];
  settings: Settings;
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = { sortBy: 'manual', groupBy: 'none', showCompleted: false };
