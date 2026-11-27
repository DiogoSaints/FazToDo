import { useSyncExternalStore } from 'react';
import { addDays, now, startOfWeek, today as todayFn, formatRelativeDate, toDateStr, diffDays } from './dates';
import { completeKarma, completionsByDay, KARMA_RULES, weekTotal } from './karma';
import { nextDue } from './recurrence';
import { parseQuickAdd, fold } from './quickadd';
import {
  DEFAULT_VIEW_OPTIONS,
  type ActivityEvent, type AppData, type Comment, type Due, type Filter, type KarmaEvent, type KarmaReason, type Label,
  type Priority, type Project, type Reminder, type Section, type Settings, type Task, type ViewOptions,
} from './types';

const STORAGE_KEY = 'planner.v1';
const ACTIVITY_CAP = 3000;

export const uid = (): string => crypto.randomUUID();

export const DEFAULT_SETTINGS: Settings = {
  theme: 'todoist',
  dailyGoal: 5,
  weeklyGoal: 30,
  daysOff: [],
  vacationMode: false,
  weekStartsOn: 1,
  timeFormat24h: true,
  defaultReminderMinutes: 0,
  notifications: false,
  completionSound: true,
  newTaskPlacement: 'end',
  viewOptions: {},
  seenGoalCelebration: '',
  lastOverdueKarmaDate: '',
};

function seed(): AppData {
  const t = todayFn();
  const iso = now().toISOString();
  const inbox: Project = { id: uid(), name: 'Entrada', color: 'charcoal', parentId: null, favorite: false, layout: 'list', inbox: true, archived: false, order: 0, description: '' };
  const guide: Project = { id: uid(), name: 'Primeiros passos', color: 'berry_red', parentId: null, favorite: true, layout: 'list', inbox: false, archived: false, order: 1, description: '' };
  const mk = (order: number, content: string, extra: Partial<Task> = {}): Task => ({
    id: uid(), content, description: '', projectId: guide.id, sectionId: null, parentId: null, priority: 4, labels: [], due: null, deadline: null,
    duration: null, reminders: [], order, completedAt: null, createdAt: iso, collapsed: false, ...extra,
  });
  const tasks = [
    mk(1, 'Toque no círculo para concluir uma tarefa', { due: { date: t, time: null, recurrence: null, text: 'hoje' }, priority: 2 }),
    mk(2, 'Use o Adicionar rápido (tecla Q) e escreva "amanhã 9h #Primeiros passos p1"', { due: { date: addDays(t, 1), time: '09:00', recurrence: null, text: 'amanhã 9h' }, priority: 1 }),
    mk(3, 'Tarefas recorrentes: "toda segunda" reagenda sozinha ao concluir', { due: { date: t, time: null, recurrence: { unit: 'week', interval: 1, weekdays: [1], fromCompletion: false }, text: 'toda segunda' } }),
    mk(4, 'Explore Filtros, Produtividade e os temas em Configurações'),
  ];
  return {
    version: 1, projects: [inbox, guide], sections: [], tasks, labels: [], filters: [
      { id: uid(), name: 'Prioridade alta', query: 'p1 | p2', color: 'red', favorite: false, order: 0 },
    ], comments: [], activity: [], karma: [], settings: { ...DEFAULT_SETTINGS },
  };
}

function migrate(raw: unknown): AppData | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<AppData>;
  if (d.version !== 1 || !Array.isArray(d.tasks) || !Array.isArray(d.projects)) return null;
  const base = seed();
  const data: AppData = {
    version: 1,
    projects: d.projects,
    sections: d.sections ?? [],
    tasks: d.tasks,
    labels: d.labels ?? [],
    filters: d.filters ?? [],
    comments: d.comments ?? [],
    activity: d.activity ?? [],
    karma: d.karma ?? [],
    settings: { ...base.settings, ...(d.settings ?? {}) },
  };
  if (!data.projects.some((p) => p.inbox)) data.projects = [{ ...base.projects[0] }, ...data.projects];
  return data;
}

function load(): AppData {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) {
      const parsed = migrate(JSON.parse(text));
      if (parsed) return parsed;
      localStorage.setItem(`${STORAGE_KEY}.corrupt.${Date.now()}`, text);
    }
  } catch {
    /* fall through to a fresh seed */
  }
  return seed();
}

let state: AppData = load();
const listeners = new Set<() => void>();
let persistTimer: ReturnType<typeof setTimeout> | undefined;

function persistNow(): void {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota exceeded: keep working in memory */
  }
}

function commit(next: AppData): void {
  state = next;
  if (!persistTimer) persistTimer = setTimeout(persistNow, 250);
  for (const l of listeners) l();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', persistNow);
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const incoming = migrate(JSON.parse(e.newValue));
      if (incoming) {
        state = incoming;
        for (const l of listeners) l();
      }
    } catch {
      /* ignore malformed cross-tab write */
    }
  });
}

export const getData = (): AppData => state;
export const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Subscribe to the whole data set. Components derive what they need with useMemo. */
export function useData(): AppData {
  return useSyncExternalStore(subscribe, getData, getData);
}

// ---------------------------------------------------------------- helpers

export const inboxProject = (d: AppData = state): Project => d.projects.find((p) => p.inbox)!;

function siblings(d: AppData, t: Pick<Task, 'projectId' | 'sectionId' | 'parentId'>, excludeId?: string): Task[] {
  return d.tasks
    .filter((x) => x.projectId === t.projectId && x.sectionId === t.sectionId && x.parentId === t.parentId && !x.completedAt && x.id !== excludeId)
    .sort((a, b) => a.order - b.order);
}

function nextOrder(d: AppData, where: Pick<Task, 'projectId' | 'sectionId' | 'parentId'>): number {
  const sibs = siblings(d, where);
  if (d.settings.newTaskPlacement === 'start') return (sibs[0]?.order ?? 1) - 1;
  return (sibs[sibs.length - 1]?.order ?? 0) + 1;
}

export function descendantIds(tasks: Task[], rootId: string): string[] {
  const out: string[] = [];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const t of tasks) {
      if (t.parentId === cur) {
        out.push(t.id);
        stack.push(t.id);
      }
    }
  }
  return out;
}

export function projectDescendantIds(projects: Project[], rootId: string): string[] {
  const out: string[] = [];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const p of projects) {
      if (p.parentId === cur) {
        out.push(p.id);
        stack.push(p.id);
      }
    }
  }
  return out;
}

function activityEvent(type: ActivityEvent['type'], t: Pick<Task, 'id' | 'content' | 'projectId' | 'priority'>): ActivityEvent {
  return { id: uid(), at: now().toISOString(), type, taskId: t.id, content: t.content, projectId: t.projectId, priority: t.priority };
}

function karmaEvent(delta: number, reason: KarmaReason): KarmaEvent {
  return { id: uid(), at: now().toISOString(), delta, reason };
}

function capActivity(list: ActivityEvent[]): ActivityEvent[] {
  return list.length > ACTIVITY_CAP ? list.slice(list.length - ACTIVITY_CAP) : list;
}

export interface Undoable {
  message: string;
  undo: () => void;
}

export type Celebration = 'daily' | 'weekly';

// ---------------------------------------------------------------- UI store (not persisted)

export interface Toast {
  id: string;
  message: string;
  undo?: () => void;
}

export interface UIState {
  toasts: Toast[];
  quickAdd: { open: boolean; projectId?: string; dueDate?: string };
  taskDetailId: string | null;
  celebration: Celebration | null;
  /** Reminders currently shown as a blocking urgent alert. */
  urgent: Array<{ taskId: string; content: string }>;
  sidebarOpen: boolean;
}

let ui: UIState = { toasts: [], quickAdd: { open: false }, taskDetailId: null, celebration: null, urgent: [], sidebarOpen: false };
const uiListeners = new Set<() => void>();

function setUI(patch: Partial<UIState>): void {
  ui = { ...ui, ...patch };
  for (const l of uiListeners) l();
}

export const getUI = (): UIState => ui;
export function useUI(): UIState {
  return useSyncExternalStore((fn) => { uiListeners.add(fn); return () => uiListeners.delete(fn); }, getUI, getUI);
}

export const uiActions = {
  toast(message: string, undo?: () => void): void {
    const id = uid();
    setUI({ toasts: [...ui.toasts, { id, message, undo }] });
    setTimeout(() => uiActions.dismissToast(id), undo ? 6000 : 3500);
  },
  dismissToast(id: string): void {
    setUI({ toasts: ui.toasts.filter((t) => t.id !== id) });
  },
  openQuickAdd(opts: { projectId?: string; dueDate?: string } = {}): void {
    setUI({ quickAdd: { open: true, ...opts } });
  },
  closeQuickAdd(): void {
    setUI({ quickAdd: { open: false } });
  },
  openTask(id: string | null): void {
    setUI({ taskDetailId: id });
  },
  celebrate(kind: Celebration | null): void {
    setUI({ celebration: kind });
  },
  pushUrgent(taskId: string, content: string): void {
    if (ui.urgent.some((u) => u.taskId === taskId)) return;
    setUI({ urgent: [...ui.urgent, { taskId, content }] });
  },
  dismissUrgent(taskId: string): void {
    setUI({ urgent: ui.urgent.filter((u) => u.taskId !== taskId) });
  },
  setSidebar(open: boolean): void {
    setUI({ sidebarOpen: open });
  },
};

// ---------------------------------------------------------------- actions

export interface NewTask {
  content: string;
  description?: string;
  projectId?: string;
  sectionId?: string | null;
  parentId?: string | null;
  priority?: Priority;
  labels?: string[];
  due?: Due | null;
  deadline?: string | null;
  duration?: number | null;
  reminders?: Array<Omit<Reminder, 'id'>>;
}

export interface TextDefaults {
  projectId?: string;
  sectionId?: string | null;
  parentId?: string | null;
  due?: Due | null;
  labels?: string[];
  priority?: Priority;
}

/** Applies goal rewards after a completion; returns added events and which celebration (if any) to show. */
function goalRewards(d: AppData): { events: KarmaEvent[]; celebration: Celebration | null } {
  const events: KarmaEvent[] = [];
  let celebration: Celebration | null = null;
  const t = todayFn();
  const byDay = completionsByDay(d.activity);
  const sameDay = (iso: string) => toDateStr(new Date(iso)) === t;
  if ((byDay.get(t) ?? 0) >= d.settings.dailyGoal && !d.karma.some((k) => k.reason === 'daily_goal' && sameDay(k.at))) {
    events.push(karmaEvent(KARMA_RULES.dailyGoal, 'daily_goal'));
    celebration = 'daily';
  }
  const wk = startOfWeek(t, d.settings.weekStartsOn);
  const inWeek = (iso: string) => startOfWeek(toDateStr(new Date(iso)), d.settings.weekStartsOn) === wk;
  if (weekTotal(byDay, t, d.settings.weekStartsOn) >= d.settings.weeklyGoal && !d.karma.some((k) => k.reason === 'weekly_goal' && inWeek(k.at))) {
    events.push(karmaEvent(KARMA_RULES.weeklyGoal, 'weekly_goal'));
    celebration = 'weekly';
  }
  return { events, celebration };
}

function replaceTask(d: AppData, id: string, patch: Partial<Task>): AppData {
  return { ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export const actions = {
  // ---------- tasks
  addTask(input: NewTask): Task | null {
    const content = input.content.trim();
    if (!content) return null;
    const d = state;
    const parent = input.parentId ? d.tasks.find((t) => t.id === input.parentId) : undefined;
    const projectId = parent?.projectId ?? input.projectId ?? inboxProject(d).id;
    const sectionId = parent ? parent.sectionId : input.sectionId ?? null;
    const where = { projectId, sectionId, parentId: parent?.id ?? null };
    const task: Task = {
      id: uid(), content, description: input.description ?? '', ...where,
      priority: input.priority ?? 4, labels: input.labels ?? [], due: input.due ?? null, deadline: input.deadline ?? null,
      duration: input.due?.time ? input.duration ?? null : null,
      reminders: (input.reminders ?? []).map((r) => ({ ...r, id: uid() })),
      order: nextOrder(d, where), completedAt: null, createdAt: now().toISOString(), collapsed: false,
    };
    commit({ ...d, tasks: [...d.tasks, task], activity: capActivity([...d.activity, activityEvent('added', task)]), karma: [...d.karma, karmaEvent(KARMA_RULES.add, 'add')] });
    return task;
  },

  /** Quick Add entry point: natural language → task. Unknown `#project`/`/section` fall back to defaults; unknown `@labels` are created. */
  addTaskFromText(text: string, defaults: TextDefaults = {}): Task | null {
    const d = state;
    const parsed = parseQuickAdd(text, {
      projectNames: d.projects.filter((p) => !p.archived).map((p) => p.name),
      sectionNames: d.sections.map((s) => s.name),
    });
    if (!parsed.content) return null;
    const findProject = parsed.projectName ? d.projects.find((p) => !p.archived && fold(p.name) === fold(parsed.projectName!)) : undefined;
    const projectId = findProject?.id ?? defaults.projectId ?? inboxProject(d).id;
    const section = parsed.sectionName ? d.sections.find((s) => s.projectId === projectId && fold(s.name) === fold(parsed.sectionName!)) : undefined;
    const sectionId = section?.id ?? (findProject ? null : defaults.sectionId ?? null);

    const labelIds = [...(defaults.labels ?? [])];
    for (const name of parsed.labelNames) {
      const label = actions.ensureLabel(name);
      if (!labelIds.includes(label.id)) labelIds.push(label.id);
    }
    return actions.addTask({
      content: parsed.content,
      projectId, sectionId, parentId: defaults.parentId ?? null,
      priority: parsed.priority ?? defaults.priority ?? 4,
      labels: labelIds,
      due: parsed.due ?? defaults.due ?? null,
      deadline: parsed.deadline,
      duration: parsed.duration,
      reminders: parsed.reminders.map((r) => ({ kind: 'relative' as const, minutes: r.minutes, urgent: false })),
    });
  },

  updateTask(id: string, patch: Partial<Omit<Task, 'id' | 'createdAt'>>): void {
    commit(replaceTask(state, id, patch));
  },

  /** Changing the project/section/parent re-homes the task and its subtasks and appends it to the new list. */
  moveTask(id: string, target: { projectId: string; sectionId: string | null; parentId?: string | null }, beforeId?: string | null): void {
    const d = state;
    const task = d.tasks.find((t) => t.id === id);
    if (!task) return;
    const parentId = target.parentId === undefined ? null : target.parentId;
    if (parentId === id || (parentId && descendantIds(d.tasks, id).includes(parentId))) return;
    const where = { projectId: target.projectId, sectionId: target.sectionId, parentId };
    const family = new Set([id, ...descendantIds(d.tasks, id)]);
    const sibs = siblings(d, where, id);
    const index = beforeId ? Math.max(0, sibs.findIndex((s) => s.id === beforeId)) : sibs.length;
    const order = new Map<string, number>();
    const merged = [...sibs.slice(0, index), task, ...sibs.slice(index)];
    merged.forEach((t, i) => order.set(t.id, i + 1));
    commit({
      ...d,
      tasks: d.tasks.map((t) => {
        if (t.id === id) return { ...t, ...where, order: order.get(id)! };
        if (family.has(t.id)) return { ...t, projectId: where.projectId, sectionId: where.sectionId };
        const o = order.get(t.id);
        return o === undefined ? t : { ...t, order: o };
      }),
    });
  },

  duplicateTask(id: string): Task | null {
    const d = state;
    const src = d.tasks.find((t) => t.id === id);
    if (!src) return null;
    const copyTree = (srcId: string, parentId: string | null, acc: Task[]): Task => {
      const s = d.tasks.find((t) => t.id === srcId)!;
      const copy: Task = { ...s, id: uid(), parentId, completedAt: null, createdAt: now().toISOString(), reminders: s.reminders.map((r) => ({ ...r, id: uid() })), order: parentId === null ? s.order + 0.5 : s.order };
      acc.push(copy);
      for (const child of d.tasks.filter((t) => t.parentId === srcId && !t.completedAt)) copyTree(child.id, copy.id, acc);
      return copy;
    };
    const created: Task[] = [];
    const root = copyTree(id, src.parentId, created);
    const merged = [...d.tasks, ...created];
    const sibs = siblings({ ...d, tasks: merged }, root);
    const renumber = new Map(sibs.map((t, i) => [t.id, i + 1]));
    commit({
      ...d,
      tasks: merged.map((t) => (renumber.has(t.id) ? { ...t, order: renumber.get(t.id)! } : t)),
      activity: capActivity([...d.activity, activityEvent('added', root)]),
    });
    return root;
  },

  completeTask(id: string): Undoable | null {
    const d = state;
    const task = d.tasks.find((t) => t.id === id);
    if (!task || task.completedAt) return null;
    const addedActivity: ActivityEvent[] = [];
    const addedKarma: KarmaEvent[] = [];
    let message: string;
    let undoPatch: (s: AppData) => AppData;

    const next = task.due?.recurrence ? nextDue(task.due, todayFn(), d.settings.weekStartsOn) : null;
    const prevDue = task.due;
    let tasks = d.tasks;
    if (next) {
      tasks = tasks.map((t) => (t.id === id ? { ...t, due: next } : t));
      addedActivity.push(activityEvent('completed', task));
      addedKarma.push(karmaEvent(completeKarma(task.priority), 'complete'));
      message = `Tarefa reagendada para ${formatRelativeDate(next.date)}`;
      undoPatch = (s) => replaceTask(s, id, { due: prevDue });
    } else {
      const family = [task, ...descendantIds(d.tasks, id).map((i) => d.tasks.find((t) => t.id === i)!).filter((t) => !t.completedAt)];
      const stamp = now().toISOString();
      const ids = new Set(family.map((t) => t.id));
      tasks = tasks.map((t) => (ids.has(t.id) ? { ...t, completedAt: stamp } : t));
      for (const t of family) {
        addedActivity.push(activityEvent('completed', t));
        addedKarma.push(karmaEvent(completeKarma(t.priority), 'complete'));
      }
      message = family.length > 1 ? `${family.length} tarefas concluídas` : 'Tarefa concluída';
      undoPatch = (s) => ({ ...s, tasks: s.tasks.map((t) => (ids.has(t.id) ? { ...t, completedAt: null } : t)) });
    }

    const afterActivity = capActivity([...d.activity, ...addedActivity]);
    const rewards = goalRewards({ ...d, activity: afterActivity });
    addedKarma.push(...rewards.events);
    commit({ ...d, tasks, activity: afterActivity, karma: [...d.karma, ...addedKarma] });
    if (rewards.celebration && d.settings.seenGoalCelebration !== `${todayFn()}:${rewards.celebration}`) {
      commit({ ...state, settings: { ...state.settings, seenGoalCelebration: `${todayFn()}:${rewards.celebration}` } });
      uiActions.celebrate(rewards.celebration);
    }

    const activityIds = new Set(addedActivity.map((a) => a.id));
    const karmaIds = new Set(addedKarma.map((k) => k.id));
    return {
      message,
      undo: () => {
        const s = undoPatch(state);
        commit({ ...s, activity: s.activity.filter((a) => !activityIds.has(a.id)), karma: s.karma.filter((k) => !karmaIds.has(k.id)) });
      },
    };
  },

  uncompleteTask(id: string): void {
    const d = state;
    const task = d.tasks.find((t) => t.id === id);
    if (!task || !task.completedAt) return;
    commit({
      ...replaceTask(d, id, { completedAt: null }),
      activity: capActivity([...d.activity, activityEvent('uncompleted', task)]),
      karma: [...d.karma, karmaEvent(-completeKarma(task.priority), 'undo')],
    });
  },

  deleteTask(id: string): Undoable | null {
    const d = state;
    const task = d.tasks.find((t) => t.id === id);
    if (!task) return null;
    const gone = new Set([id, ...descendantIds(d.tasks, id)]);
    const removedTasks = d.tasks.filter((t) => gone.has(t.id));
    const removedComments = d.comments.filter((c) => c.taskId && gone.has(c.taskId));
    commit({
      ...d,
      tasks: d.tasks.filter((t) => !gone.has(t.id)),
      comments: d.comments.filter((c) => !(c.taskId && gone.has(c.taskId))),
      activity: capActivity([...d.activity, activityEvent('deleted', task)]),
    });
    if (ui.taskDetailId && gone.has(ui.taskDetailId)) uiActions.openTask(null);
    return {
      message: 'Tarefa excluída',
      undo: () => commit({ ...state, tasks: [...state.tasks, ...removedTasks], comments: [...state.comments, ...removedComments] }),
    };
  },

  /** Moves every overdue task to `date` (keeps times and recurrence rules). */
  rescheduleOverdue(date: string = todayFn()): number {
    const d = state;
    const today = todayFn();
    let n = 0;
    const tasks = d.tasks.map((t) => {
      if (t.completedAt || !t.due || diffDays(t.due.date, today) >= 0) return t;
      n++;
      return { ...t, due: { ...t.due, date } };
    });
    if (n) commit({ ...d, tasks });
    return n;
  },

  addReminder(taskId: string, r: Omit<Reminder, 'id'>): void {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const dup = task.reminders.some((x) => x.kind === r.kind && x.minutes === r.minutes && x.at === r.at);
    if (dup) return;
    commit(replaceTask(state, taskId, { reminders: [...task.reminders, { ...r, id: uid() }] }));
  },

  removeReminder(taskId: string, reminderId: string): void {
    const task = state.tasks.find((t) => t.id === taskId);
    if (task) commit(replaceTask(state, taskId, { reminders: task.reminders.filter((r) => r.id !== reminderId) }));
  },

  // ---------- projects
  addProject(input: Partial<Omit<Project, 'id' | 'inbox' | 'order'>> & { name: string }): Project {
    const d = state;
    const project: Project = {
      id: uid(), color: 'charcoal', parentId: null, favorite: false, layout: 'list', archived: false, description: '',
      ...input, inbox: false, order: Math.max(0, ...d.projects.map((p) => p.order)) + 1,
    };
    commit({ ...d, projects: [...d.projects, project] });
    return project;
  },

  updateProject(id: string, patch: Partial<Omit<Project, 'id' | 'inbox'>>): void {
    const d = state;
    if (patch.parentId && (patch.parentId === id || projectDescendantIds(d.projects, id).includes(patch.parentId))) return;
    commit({ ...d, projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  },

  deleteProject(id: string): void {
    const d = state;
    const target = d.projects.find((p) => p.id === id);
    if (!target || target.inbox) return;
    const gone = new Set([id, ...projectDescendantIds(d.projects, id)]);
    const goneTasks = new Set(d.tasks.filter((t) => gone.has(t.projectId)).map((t) => t.id));
    commit({
      ...d,
      projects: d.projects.filter((p) => !gone.has(p.id)),
      sections: d.sections.filter((s) => !gone.has(s.projectId)),
      tasks: d.tasks.filter((t) => !goneTasks.has(t.id)),
      comments: d.comments.filter((c) => !(c.projectId && gone.has(c.projectId)) && !(c.taskId && goneTasks.has(c.taskId))),
    });
  },

  // ---------- sections
  addSection(projectId: string, name: string): Section | null {
    const n = name.trim();
    if (!n) return null;
    const d = state;
    const section: Section = { id: uid(), projectId, name: n, collapsed: false, order: Math.max(0, ...d.sections.filter((s) => s.projectId === projectId).map((s) => s.order)) + 1 };
    commit({ ...d, sections: [...d.sections, section] });
    return section;
  },

  updateSection(id: string, patch: Partial<Omit<Section, 'id' | 'projectId'>>): void {
    commit({ ...state, sections: state.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  },

  deleteSection(id: string): void {
    const d = state;
    const goneTasks = new Set(d.tasks.filter((t) => t.sectionId === id).map((t) => t.id));
    commit({
      ...d,
      sections: d.sections.filter((s) => s.id !== id),
      tasks: d.tasks.filter((t) => !goneTasks.has(t.id)),
      comments: d.comments.filter((c) => !(c.taskId && goneTasks.has(c.taskId))),
    });
  },

  // ---------- labels
  addLabel(name: string, color = 'charcoal'): Label | null {
    const n = name.trim().replace(/^@/, '');
    if (!n || /\s/.test(n)) return null;
    const d = state;
    if (d.labels.some((l) => fold(l.name) === fold(n))) return null;
    const label: Label = { id: uid(), name: n, color, favorite: false, order: Math.max(0, ...d.labels.map((l) => l.order)) + 1 };
    commit({ ...d, labels: [...d.labels, label] });
    return label;
  },

  ensureLabel(name: string): Label {
    const existing = state.labels.find((l) => fold(l.name) === fold(name));
    return existing ?? actions.addLabel(name)!;
  },

  updateLabel(id: string, patch: Partial<Omit<Label, 'id'>>): void {
    commit({ ...state, labels: state.labels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  },

  deleteLabel(id: string): void {
    commit({ ...state, labels: state.labels.filter((l) => l.id !== id), tasks: state.tasks.map((t) => (t.labels.includes(id) ? { ...t, labels: t.labels.filter((x) => x !== id) } : t)) });
  },

  // ---------- filters
  addFilter(input: Pick<Filter, 'name' | 'query'> & Partial<Pick<Filter, 'color' | 'favorite'>>): Filter {
    const d = state;
    const filter: Filter = { id: uid(), color: 'charcoal', favorite: false, ...input, order: Math.max(0, ...d.filters.map((f) => f.order)) + 1 };
    commit({ ...d, filters: [...d.filters, filter] });
    return filter;
  },

  updateFilter(id: string, patch: Partial<Omit<Filter, 'id'>>): void {
    commit({ ...state, filters: state.filters.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  },

  deleteFilter(id: string): void {
    commit({ ...state, filters: state.filters.filter((f) => f.id !== id) });
  },

  // ---------- comments
  addComment(target: { taskId: string } | { projectId: string }, content: string): Comment | null {
    const text = content.trim();
    if (!text) return null;
    const comment: Comment = { id: uid(), taskId: 'taskId' in target ? target.taskId : null, projectId: 'projectId' in target ? target.projectId : null, content: text, createdAt: now().toISOString() };
    const d = state;
    const task = 'taskId' in target ? d.tasks.find((t) => t.id === target.taskId) : undefined;
    commit({ ...d, comments: [...d.comments, comment], activity: task ? capActivity([...d.activity, activityEvent('commented', task)]) : d.activity });
    return comment;
  },

  deleteComment(id: string): void {
    commit({ ...state, comments: state.comments.filter((c) => c.id !== id) });
  },

  // ---------- ordering of sidebar lists
  reorder(kind: 'projects' | 'labels' | 'filters', orderedIds: string[]): void {
    const idx = new Map(orderedIds.map((id, i) => [id, i + 1]));
    const apply = <T extends { id: string; order: number }>(list: T[]): T[] => list.map((x) => (idx.has(x.id) ? { ...x, order: idx.get(x.id)! } : x));
    commit({ ...state, [kind]: apply(state[kind] as Array<{ id: string; order: number }>) } as AppData);
  },

  // ---------- settings
  updateSettings(patch: Partial<Settings>): void {
    commit({ ...state, settings: { ...state.settings, ...patch } });
  },

  setViewOptions(key: string, patch: Partial<ViewOptions>): void {
    const current = state.settings.viewOptions[key] ?? DEFAULT_VIEW_OPTIONS;
    commit({ ...state, settings: { ...state.settings, viewOptions: { ...state.settings.viewOptions, [key]: { ...current, ...patch } } } });
  },

  /** Once per day: -1 karma per task overdue by more than 4 days (capped). Safe to call repeatedly. */
  dailyMaintenance(): void {
    const d = state;
    const t = todayFn();
    if (d.settings.lastOverdueKarmaDate === t) return;
    const stale = d.tasks.filter((x) => !x.completedAt && x.due && diffDays(t, x.due.date) > 4).length;
    const delta = Math.max(KARMA_RULES.overdueDailyCap, stale * KARMA_RULES.overduePerTask);
    commit({
      ...d,
      karma: delta < 0 && !d.settings.vacationMode ? [...d.karma, karmaEvent(delta, 'overdue')] : d.karma,
      settings: { ...d.settings, lastOverdueKarmaDate: t },
    });
  },

  // ---------- data
  exportJSON(): string {
    return JSON.stringify(state, null, 2);
  },

  importJSON(text: string): boolean {
    try {
      const parsed = migrate(JSON.parse(text));
      if (!parsed) return false;
      commit(parsed);
      persistNow();
      return true;
    } catch {
      return false;
    }
  },

  resetAll(): void {
    commit(seed());
    persistNow();
  },
};

/** Test seam: replaces the in-memory state without touching storage. */
export function __setStateForTests(next: AppData): void {
  state = next;
  for (const l of listeners) l();
}

export { seed as createSeedData };
