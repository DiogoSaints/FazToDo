import { formatRelativeDate, formatTime, now, parseLocalDateTime, toLocalDateTime } from './dates';
import { playReminder, startAlarm } from './sound';
import { actions, getData, uiActions } from './store';
import type { Settings, Task } from './types';

const FIRED_KEY = 'planner.fired';
const CHECK_MS = 15_000;
const MISSED_WINDOW_MS = 6 * 3_600_000;

export interface ScheduledReminder {
  key: string;
  taskId: string;
  at: Date;
  urgent: boolean;
}

/** All reminder instants for a task: explicit reminders plus the automatic default one for timed tasks. */
export function scheduledReminders(task: Task, settings: Pick<Settings, 'defaultReminderMinutes'>): ScheduledReminder[] {
  if (task.completedAt) return [];
  const out: ScheduledReminder[] = [];
  const dueAt = task.due?.time ? parseLocalDateTime(`${task.due.date}T${task.due.time}`) : null;
  const seen: Record<string, true> = {};
  const push = (at: Date, urgent: boolean) => {
    const key = `${task.id}|${toLocalDateTime(at)}`;
    if (seen[key]) return;
    seen[key] = true;
    out.push({ key, taskId: task.id, at, urgent });
  };
  for (const r of task.reminders) {
    if (r.kind === 'absolute' && r.at) push(parseLocalDateTime(r.at), r.urgent);
    else if (r.kind === 'relative' && dueAt) push(new Date(dueAt.getTime() - (r.minutes ?? 0) * 60_000), r.urgent);
  }
  if (dueAt && settings.defaultReminderMinutes !== null) push(new Date(dueAt.getTime() - settings.defaultReminderMinutes * 60_000), false);
  return out;
}

function loadFired(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function saveFired(fired: Record<string, number>): void {
  const cutoff = Date.now() - 3 * 86_400_000;
  const pruned: Record<string, number> = {};
  for (const [k, v] of Object.entries(fired)) if (v > cutoff) pruned[k] = v;
  localStorage.setItem(FIRED_KEY, JSON.stringify(pruned));
}

export function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  return Notification.requestPermission();
}

function bodyFor(task: Task, settings: Settings): string {
  if (!task.due) return '';
  return task.due.time ? `${formatRelativeDate(task.due.date)} às ${formatTime(task.due.time, settings.timeFormat24h)}` : formatRelativeDate(task.due.date);
}

async function notify(r: ScheduledReminder, task: Task): Promise<void> {
  const settings = getData().settings;
  playReminder();
  if (r.urgent) {
    uiActions.pushUrgent(task.id, task.content);
    startAlarm();
  }
  const canNotify = settings.notifications && notificationsSupported() && Notification.permission === 'granted';
  if (canNotify && !document.hasFocus()) {
    const options: NotificationOptions & { actions?: Array<{ action: string; title: string }> } = {
      body: bodyFor(task, settings),
      tag: r.key,
      data: { taskId: task.id },
      requireInteraction: r.urgent,
      icon: '/icon.svg',
      actions: [{ action: 'complete', title: 'Concluir' }, { action: 'snooze', title: 'Adiar 10 min' }],
    };
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(task.content, options);
    else new Notification(task.content, options);
    return;
  }
  uiActions.toast(`🔔 ${task.content}`);
}

export function snoozeReminder(taskId: string, minutes: number): void {
  const at = toLocalDateTime(new Date(now().getTime() + minutes * 60_000));
  actions.addReminder(taskId, { kind: 'absolute', at, urgent: false });
}

function check(): void {
  const data = getData();
  const fired = loadFired();
  const nowMs = now().getTime();
  let dirty = false;
  for (const task of data.tasks) {
    for (const r of scheduledReminders(task, data.settings)) {
      const t = r.at.getTime();
      if (t > nowMs || nowMs - t > MISSED_WINDOW_MS || fired[r.key]) continue;
      fired[r.key] = nowMs;
      dirty = true;
      void notify(r, task);
    }
  }
  if (dirty) saveFired(fired);
}

/** Starts the polling loop and service-worker action bridge. Returns a stop function. */
export function startReminderEngine(): () => void {
  check();
  const timer = setInterval(check, CHECK_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisible);

  const onMessage = (e: MessageEvent) => {
    const msg = e.data as { type?: string; action?: string; taskId?: string } | undefined;
    if (msg?.type !== 'reminder-action' || !msg.taskId) return;
    if (msg.action === 'complete') actions.completeTask(msg.taskId);
    else if (msg.action === 'snooze') snoozeReminder(msg.taskId, 10);
    else uiActions.openTask(msg.taskId);
  };
  navigator.serviceWorker?.addEventListener('message', onMessage);

  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.removeEventListener('message', onMessage);
  };
}

/** Human labels for the reminder picker. */
export function relativeReminderLabel(minutes: number): string {
  if (minutes === 0) return 'Na hora da tarefa';
  if (minutes % 10080 === 0) return `${minutes / 10080} sem. antes`;
  if (minutes % 1440 === 0) return `${minutes / 1440} dia(s) antes`;
  if (minutes % 60 === 0) return `${minutes / 60} h antes`;
  return `${minutes} min antes`;
}
