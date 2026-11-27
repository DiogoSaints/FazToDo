import { addDays, diffDays, today as todayFn } from './dates';
import { compileFilter, FilterSyntaxError } from './filters';
import { fold } from './quickadd';
import type { Route } from './router';
import type { AppData, GroupBy, Label, Project, SortBy, Task } from './types';

export type DueStatus = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export function dueStatus(t: Task, today: string = todayFn()): DueStatus {
  if (!t.due) return 'none';
  const diff = diffDays(t.due.date, today);
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return diff < 7 ? 'week' : 'later';
}

export interface TaskNode {
  task: Task;
  children: TaskNode[];
}

/** Builds a forest from `tasks`. A task whose parent is not in `tasks` becomes a root (e.g. filtered views). */
export function buildTree(tasks: Task[]): TaskNode[] {
  const nodes = new Map<string, TaskNode>(tasks.map((t) => [t.id, { task: t, children: [] }]));
  const roots: TaskNode[] = [];
  for (const t of [...tasks].sort((a, b) => a.order - b.order)) {
    const node = nodes.get(t.id)!;
    const parent = t.parentId ? nodes.get(t.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

/** Number of (completed, total) direct subtasks, counting completed ones. */
export function subtaskCount(all: Task[], id: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const t of all) {
    if (t.parentId === id) {
      total++;
      if (t.completedAt) done++;
    }
  }
  return { done, total };
}

export function dueSortKey(t: Task): string {
  return t.due ? `${t.due.date}T${t.due.time ?? '99:99'}` : '9999-99-99T99:99';
}

export function sortTasks(tasks: Task[], by: SortBy): Task[] {
  const list = [...tasks];
  switch (by) {
    case 'manual': return list.sort((a, b) => a.order - b.order);
    case 'date': return list.sort((a, b) => dueSortKey(a).localeCompare(dueSortKey(b)) || a.priority - b.priority || a.order - b.order);
    case 'priority': return list.sort((a, b) => a.priority - b.priority || dueSortKey(a).localeCompare(dueSortKey(b)) || a.order - b.order);
    case 'name': return list.sort((a, b) => a.content.localeCompare(b.content, 'pt-BR', { sensitivity: 'base' }));
    case 'created': return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

export interface TaskGroup {
  key: string;
  title: string;
  /** Sidebar-style color key for project/label groups, when applicable. */
  color?: string;
  tasks: Task[];
}

const PRIORITY_TITLES: Record<number, string> = { 1: 'Prioridade 1', 2: 'Prioridade 2', 3: 'Prioridade 3', 4: 'Prioridade 4' };

export function groupTasks(tasks: Task[], by: GroupBy, data: Pick<AppData, 'projects' | 'labels'>): TaskGroup[] {
  if (by === 'none') return [{ key: 'all', title: '', tasks }];
  const groups = new Map<string, TaskGroup>();
  const add = (key: string, title: string, task: Task, color?: string) => {
    const g = groups.get(key) ?? { key, title, color, tasks: [] };
    g.tasks.push(task);
    groups.set(key, g);
  };
  for (const t of tasks) {
    if (by === 'priority') add(String(t.priority), PRIORITY_TITLES[t.priority], t);
    else if (by === 'date') add(t.due?.date ?? 'none', t.due?.date ?? 'Sem data', t);
    else if (by === 'project') {
      const p = data.projects.find((x) => x.id === t.projectId);
      add(t.projectId, p?.name ?? 'Projeto', t, p?.color);
    } else if (t.labels.length === 0) add('none', 'Sem etiqueta', t);
    else for (const id of t.labels) {
      const l = data.labels.find((x) => x.id === id);
      if (l) add(id, `@${l.name}`, t, l.color);
    }
  }
  const out = [...groups.values()];
  if (by === 'priority') out.sort((a, b) => Number(a.key) - Number(b.key));
  if (by === 'date') out.sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.key.localeCompare(b.key)));
  return out;
}

export interface ViewResult {
  title: string;
  /** Active tasks (and completed ones when `showCompleted`). Subtasks are included; use buildTree to nest. */
  tasks: Task[];
  /** Set when the view is a saved filter whose query is invalid. */
  error: string | null;
}

export function visibleProjects(projects: Project[]): Project[] {
  return projects.filter((p) => !p.archived);
}

/** Tasks that belong in `route`. Completed tasks are only returned when `showCompleted` is set. */
export function tasksForRoute(data: AppData, route: Route, showCompleted: boolean): ViewResult {
  const today = todayFn();
  const keep = (t: Task) => showCompleted || !t.completedAt;
  const activeProjectIds = new Set(visibleProjects(data.projects).map((p) => p.id));
  const live = data.tasks.filter((t) => keep(t) && activeProjectIds.has(t.projectId));
  switch (route.name) {
    case 'inbox': {
      const inbox = data.projects.find((p) => p.inbox)!;
      return { title: 'Entrada', tasks: live.filter((t) => t.projectId === inbox.id), error: null };
    }
    case 'today':
      return { title: 'Hoje', tasks: live.filter((t) => t.due && diffDays(t.due.date, today) <= 0), error: null };
    case 'upcoming':
      return { title: 'Em breve', tasks: live.filter((t) => t.due && diffDays(t.due.date, today) >= 0), error: null };
    case 'project': {
      const p = data.projects.find((x) => x.id === route.id);
      return { title: p?.name ?? 'Projeto não encontrado', tasks: live.filter((t) => t.projectId === route.id), error: null };
    }
    case 'label': {
      const l = data.labels.find((x) => x.id === route.id);
      return { title: l ? `@${l.name}` : 'Etiqueta não encontrada', tasks: live.filter((t) => t.labels.includes(route.id)), error: null };
    }
    case 'filter': {
      const f = data.filters.find((x) => x.id === route.id);
      if (!f) return { title: 'Filtro não encontrado', tasks: [], error: null };
      try {
        const pred = compileFilter(f.query, { tasks: data.tasks, projects: data.projects, labels: data.labels, today });
        return { title: f.name, tasks: live.filter(pred), error: null };
      } catch (e) {
        if (e instanceof FilterSyntaxError) return { title: f.name, tasks: [], error: e.message };
        throw e;
      }
    }
    case 'search':
      return { title: route.q ? `Resultados para “${route.q}”` : 'Pesquisar', tasks: searchTasks(data, route.q, showCompleted), error: null };
    case 'completed':
      return { title: 'Concluídas', tasks: data.tasks.filter((t) => t.completedAt).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')), error: null };
    default:
      return { title: '', tasks: [], error: null };
  }
}

export function searchTasks(data: AppData, query: string, includeCompleted = true): Task[] {
  const q = fold(query.trim());
  if (!q) return [];
  return data.tasks.filter((t) => (includeCompleted || !t.completedAt) && (fold(t.content).includes(q) || fold(t.description).includes(q)));
}

export interface SearchResults {
  tasks: Task[];
  projects: Project[];
  labels: Label[];
  filters: AppData['filters'];
}

export function searchAll(data: AppData, query: string): SearchResults {
  const q = fold(query.trim());
  if (!q) return { tasks: [], projects: [], labels: [], filters: [] };
  const has = (s: string) => fold(s).includes(q);
  return {
    tasks: searchTasks(data, query, false).slice(0, 50),
    projects: visibleProjects(data.projects).filter((p) => has(p.name)),
    labels: data.labels.filter((l) => has(l.name)),
    filters: data.filters.filter((f) => has(f.name)),
  };
}

/** Today view: overdue (oldest first) and today's tasks. */
export function todayBuckets(tasks: Task[], today: string = todayFn()): { overdue: Task[]; today: Task[] } {
  const overdue = tasks.filter((t) => t.due && diffDays(t.due.date, today) < 0);
  const rest = tasks.filter((t) => !(t.due && diffDays(t.due.date, today) < 0));
  return {
    overdue: overdue.sort((a, b) => dueSortKey(a).localeCompare(dueSortKey(b)) || a.priority - b.priority),
    today: rest.sort((a, b) => dueSortKey(a).localeCompare(dueSortKey(b)) || a.priority - b.priority || a.order - b.order),
  };
}

/** Upcoming view: tasks bucketed per day for `count` days from today; overdue returned separately. */
export function upcomingDays(tasks: Task[], count: number, from: string = todayFn()): { overdue: Task[]; days: Array<{ date: string; tasks: Task[] }> } {
  const days = Array.from({ length: count }, (_, i) => ({ date: addDays(from, i), tasks: [] as Task[] }));
  const overdue: Task[] = [];
  for (const t of tasks) {
    if (!t.due) continue;
    const diff = diffDays(t.due.date, from);
    if (diff < 0) overdue.push(t);
    else if (diff < count) days[diff].tasks.push(t);
  }
  for (const d of days) d.tasks = sortTasks(d.tasks, 'date');
  return { overdue: sortTasks(overdue, 'date'), days };
}

export function projectTree(projects: Project[]): Array<{ project: Project; depth: number }> {
  const live = visibleProjects(projects).filter((p) => !p.inbox);
  const out: Array<{ project: Project; depth: number }> = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const p of live.filter((x) => x.parentId === parentId).sort((a, b) => a.order - b.order)) {
      out.push({ project: p, depth });
      walk(p.id, depth + 1);
    }
  };
  // Orphans (parent archived/deleted) surface at the top level.
  const ids = new Set(live.map((p) => p.id));
  walk(null, 0);
  for (const p of live.filter((x) => x.parentId && !ids.has(x.parentId))) {
    out.push({ project: p, depth: 0 });
    walk(p.id, 1);
  }
  return out;
}

/** Open task counts shown next to sidebar entries. */
export function sidebarCounts(data: AppData): { inbox: number; today: number; byProject: Map<string, number> } {
  const today = todayFn();
  const inbox = data.projects.find((p) => p.inbox)!;
  const byProject = new Map<string, number>();
  let inboxCount = 0;
  let todayCount = 0;
  for (const t of data.tasks) {
    if (t.completedAt) continue;
    byProject.set(t.projectId, (byProject.get(t.projectId) ?? 0) + 1);
    if (t.projectId === inbox.id) inboxCount++;
    if (t.due && diffDays(t.due.date, today) <= 0) todayCount++;
  }
  return { inbox: inboxCount, today: todayCount, byProject };
}
