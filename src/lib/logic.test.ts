import { beforeEach, describe, expect, it } from 'vitest';
import { setNow } from './dates';
import { compileFilter, validateFilter } from './filters';
import { completeKarma, dailyStreak, karmaLevel, weeklyStreak } from './karma';
import { describeRecurrence, nextDue } from './recurrence';
import { __setStateForTests, actions, createSeedData, getData, inboxProject } from './store';
import type { Due, Task } from './types';

// Wednesday 2026-11-25
beforeEach(() => {
  setNow(() => new Date(2026, 10, 25, 10, 0, 0));
  __setStateForTests(createSeedData());
});

const due = (date: string, rec: Due['recurrence']): Due => ({ date, time: null, recurrence: rec, text: '' });

describe('nextDue', () => {
  it('daily from the due date skips past occurrences up to today', () => {
    const r = nextDue(due('2026-11-20', { unit: 'day', interval: 1, fromCompletion: false }), '2026-11-25');
    expect(r?.date).toBe('2026-11-25');
  });

  it('every! counts from the completion date', () => {
    const r = nextDue(due('2026-11-01', { unit: 'week', interval: 2, fromCompletion: true }), '2026-11-25');
    expect(r?.date).toBe('2026-12-09');
  });

  it('weekly on listed weekdays picks the next listed day', () => {
    const rec = { unit: 'week' as const, interval: 1, weekdays: [1, 3, 5], fromCompletion: false };
    expect(nextDue(due('2026-11-25', rec), '2026-11-25')?.date).toBe('2026-11-27');
    expect(nextDue(due('2026-11-27', rec), '2026-11-27')?.date).toBe('2026-11-30');
  });

  it('every 2 weeks with weekdays jumps whole week blocks', () => {
    const rec = { unit: 'week' as const, interval: 2, weekdays: [1, 3], fromCompletion: false };
    expect(nextDue(due('2026-11-23', rec), '2026-11-23', 1)?.date).toBe('2026-11-25'); // Mon -> Wed same week
    expect(nextDue(due('2026-11-25', rec), '2026-11-25', 1)?.date).toBe('2026-12-07'); // Wed -> Mon two weeks later
  });

  it('monthly keeps the original day across short months', () => {
    const rec = { unit: 'month' as const, interval: 1, monthDay: 31, fromCompletion: false };
    expect(nextDue(due('2026-01-31', rec), '2026-01-31')?.date).toBe('2026-02-28');
    expect(nextDue(due('2026-02-28', rec), '2026-02-28')?.date).toBe('2026-03-31');
  });

  it('stops after the end date', () => {
    const rec = { unit: 'day' as const, interval: 1, fromCompletion: false, endDate: '2026-11-25' };
    expect(nextDue(due('2026-11-25', rec), '2026-11-25')).toBeNull();
  });

  it('describes recurrences in Portuguese', () => {
    expect(describeRecurrence({ unit: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5], fromCompletion: false }, '2026-11-25')).toBe('Todo dia útil');
    expect(describeRecurrence({ unit: 'week', interval: 1, weekdays: [1, 3], fromCompletion: false }, '2026-11-25')).toBe('Toda semana: segunda e quarta');
  });
});

const task = (over: Partial<Task>): Task => ({
  id: 'x', content: 'x', description: '', projectId: 'p', sectionId: null, parentId: null, priority: 4, labels: [], due: null,
  deadline: null, duration: null, reminders: [], order: 1, completedAt: null, createdAt: '', collapsed: false, ...over,
});

describe('filters', () => {
  const ctx = {
    tasks: [],
    projects: [
      { id: 'p', name: 'Trabalho', color: 'red', parentId: null, favorite: false, layout: 'list' as const, inbox: false, archived: false, order: 1, description: '' },
      { id: 'q', name: 'Reuniões', color: 'red', parentId: 'p', favorite: false, layout: 'list' as const, inbox: false, archived: false, order: 2, description: '' },
    ],
    labels: [{ id: 'l1', name: 'foco', color: 'red', favorite: false, order: 1 }],
    today: '2026-11-25',
  };
  const run = (q: string, t: Task) => compileFilter(q, ctx)(t);
  const d = (date: string): Due => ({ date, time: null, recurrence: null, text: '' });

  it('combines operators with precedence: & binds tighter than |', () => {
    expect(run('p1 | hoje & p2', task({ priority: 1 }))).toBe(true);
    expect(run('p1 | hoje & p2', task({ priority: 3, due: d('2026-11-25') }))).toBe(false);
    expect(run('(p1 | hoje) & p2', task({ priority: 2, due: d('2026-11-25') }))).toBe(true);
  });

  it('handles overdue, next N days and negation', () => {
    expect(run('atrasadas', task({ due: d('2026-11-24') }))).toBe(true);
    expect(run('overdue', task({ due: d('2026-11-25') }))).toBe(false);
    expect(run('7 dias', task({ due: d('2026-11-30') }))).toBe(true);
    expect(run('próximos 3 dias', task({ due: d('2026-11-28') }))).toBe(false);
    expect(run('!sem data', task({ due: null }))).toBe(false);
  });

  it('resolves projects (with ## sub-projects) and labels', () => {
    expect(run('#Trabalho', task({ projectId: 'q' }))).toBe(false);
    expect(run('##Trabalho', task({ projectId: 'q' }))).toBe(true);
    expect(run('@foco', task({ labels: ['l1'] }))).toBe(true);
  });

  it('reports syntax errors', () => {
    expect(validateFilter('p1 &', ctx)).not.toBeNull();
    expect(validateFilter('(p1', ctx)).not.toBeNull();
    expect(validateFilter('banana', ctx)).not.toBeNull();
    expect(validateFilter('p1 & @foco', ctx)).toBeNull();
  });
});

describe('karma', () => {
  it('maps points to levels using the documented thresholds', () => {
    expect(karmaLevel(0).level.name).toBe('Iniciante');
    expect(karmaLevel(500).level.name).toBe('Novato');
    expect(karmaLevel(20000).level.name).toBe('Grão-Mestre');
    expect(karmaLevel(60000).next).toBeNull();
  });

  it('p1 completions are worth more than p4', () => {
    expect(completeKarma(1)).toBeGreaterThan(completeKarma(4));
  });

  it('daily streak: days off do not break it, a missed day does', () => {
    const by = new Map([['2026-11-20', 5], ['2026-11-21', 6], ['2026-11-23', 5], ['2026-11-24', 5]]);
    // 22nd is a Sunday (day off).
    expect(dailyStreak(by, { dailyGoal: 5, daysOff: [0] }, '2026-11-24').current).toBe(4);
    expect(dailyStreak(by, { dailyGoal: 5, daysOff: [] }, '2026-11-24').current).toBe(2);
    // today (25th) without completions yet keeps the streak alive
    expect(dailyStreak(by, { dailyGoal: 5, daysOff: [0] }, '2026-11-25').current).toBe(4);
  });

  it('weekly streak counts consecutive weeks reaching the goal', () => {
    const by = new Map([['2026-11-10', 30], ['2026-11-17', 31]]);
    expect(weeklyStreak(by, { weeklyGoal: 30, weekStartsOn: 1 }, '2026-11-25').current).toBe(2);
  });
});

describe('store', () => {
  it('completing a recurring task reschedules it, logs one completion and can be undone', () => {
    const t = actions.addTaskFromText('regar plantas todo dia')!;
    expect(t.due?.recurrence?.unit).toBe('day');
    const before = getData().karma.length;
    const res = actions.completeTask(t.id)!;
    const after = getData().tasks.find((x) => x.id === t.id)!;
    expect(after.completedAt).toBeNull();
    expect(after.due?.date).toBe('2026-11-26');
    expect(getData().activity.filter((a) => a.type === 'completed')).toHaveLength(1);
    res.undo();
    expect(getData().tasks.find((x) => x.id === t.id)!.due?.date).toBe('2026-11-25');
    expect(getData().activity.filter((a) => a.type === 'completed')).toHaveLength(0);
    expect(getData().karma.length).toBe(before);
  });

  it('completing a parent completes open subtasks; undo restores all', () => {
    const parent = actions.addTask({ content: 'pai' })!;
    const child = actions.addTask({ content: 'filho', parentId: parent.id })!;
    const res = actions.completeTask(parent.id)!;
    expect(getData().tasks.find((x) => x.id === child.id)!.completedAt).not.toBeNull();
    res.undo();
    expect(getData().tasks.find((x) => x.id === child.id)!.completedAt).toBeNull();
  });

  it('daily goal grants karma once and is revoked by undo', () => {
    __setStateForTests({ ...getData(), settings: { ...getData().settings, dailyGoal: 2 } });
    const ids = [1, 2].map((i) => actions.addTask({ content: `t${i}` })!.id);
    actions.completeTask(ids[0]);
    const res = actions.completeTask(ids[1])!;
    expect(getData().karma.filter((k) => k.reason === 'daily_goal')).toHaveLength(1);
    res.undo();
    expect(getData().karma.filter((k) => k.reason === 'daily_goal')).toHaveLength(0);
  });

  it('subtasks inherit the parent project and section', () => {
    const proj = actions.addProject({ name: 'X' });
    const sec = actions.addSection(proj.id, 'S')!;
    const parent = actions.addTask({ content: 'a', projectId: proj.id, sectionId: sec.id })!;
    const sub = actions.addTask({ content: 'b', parentId: parent.id })!;
    expect(sub).toMatchObject({ projectId: proj.id, sectionId: sec.id });
  });

  it('moveTask reorders siblings and refuses to nest a task under its own descendant', () => {
    const a = actions.addTask({ content: 'a' })!;
    const b = actions.addTask({ content: 'b' })!;
    const c = actions.addTask({ content: 'c' })!;
    const inbox = inboxProject().id;
    actions.moveTask(c.id, { projectId: inbox, sectionId: null }, a.id);
    const order = getData().tasks.filter((t) => t.projectId === inbox).sort((x, y) => x.order - y.order).map((t) => t.content);
    expect(order).toEqual(['c', 'a', 'b']);
    const child = actions.addTask({ content: 'child', parentId: a.id })!;
    actions.moveTask(a.id, { projectId: inbox, sectionId: null, parentId: child.id });
    expect(getData().tasks.find((t) => t.id === a.id)!.parentId).toBeNull();
    expect(b.id).toBeTruthy();
  });

  it('deleting a project removes its tasks, sections and sub-projects; undo of task delete restores subtree', () => {
    const p = actions.addProject({ name: 'P' });
    const sub = actions.addProject({ name: 'Sub', parentId: p.id });
    actions.addTask({ content: 'x', projectId: sub.id });
    actions.deleteProject(p.id);
    expect(getData().projects.find((x) => x.id === sub.id)).toBeUndefined();
    expect(getData().tasks.find((t) => t.content === 'x')).toBeUndefined();

    const parent = actions.addTask({ content: 'pai2' })!;
    actions.addTask({ content: 'filho2', parentId: parent.id });
    const res = actions.deleteTask(parent.id)!;
    expect(getData().tasks.some((t) => t.content === 'filho2')).toBe(false);
    res.undo();
    expect(getData().tasks.some((t) => t.content === 'filho2')).toBe(true);
  });

  it('quick add creates unknown labels once and resolves known projects', () => {
    const proj = actions.addProject({ name: 'Casa nova' });
    const t = actions.addTaskFromText('pintar parede #Casa nova @obra p2')!;
    expect(t.projectId).toBe(proj.id);
    expect(t.priority).toBe(2);
    actions.addTaskFromText('comprar tinta @obra');
    expect(getData().labels.filter((l) => l.name === 'obra')).toHaveLength(1);
  });
});
