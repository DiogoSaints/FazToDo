import { useMemo, useState, type DragEvent } from 'react';
import { DueChip } from '../components/TaskItem';
import { AddTaskButton, InlineTaskEditor } from '../components/TaskEditor';
import { Icon, TaskCheck, confirmDialog } from '../components/ui';
import { openSectionDialog } from '../components/dialogs';
import { isTaskDrag, readDraggedTaskId, startTaskDrag } from '../lib/dnd';
import { sortTasks, subtaskCount, visibleProjects } from '../lib/selectors';
import { actions, uiActions, useData } from '../lib/store';
import { DEFAULT_VIEW_OPTIONS, type Task } from '../lib/types';
import { EmptyState, toggleTaskDone } from './ViewHeader';
import '../styles/views.css';

function Card({ task, subtasks, sound }: { task: Task; subtasks: { done: number; total: number }; sound: boolean }) {
  const done = !!task.completedAt;
  return (
    <div
      className={`board-card${done ? ' done' : ''}`}
      data-card-id={task.id}
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => startTaskDrag(e, task.id)}
      onClick={() => uiActions.openTask(task.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          uiActions.openTask(task.id);
        }
      }}
    >
      <div className="board-card-top">
        <TaskCheck priority={task.priority} checked={done} onChange={() => toggleTaskDone(task.id, done, sound)} label={done ? 'Reabrir tarefa' : 'Concluir tarefa'} />
        <span className="board-card-title">{task.content}</span>
      </div>
      {(task.due || subtasks.total > 0) && (
        <div className="board-card-meta">
          <DueChip task={task} />
          {subtasks.total > 0 && (
            <span className="board-card-sub" title="Subtarefas concluídas">
              <Icon name="subtask" size={13} /> {subtasks.done}/{subtasks.total}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Column({ projectId, sectionId, name, tasks, all, sound }: { projectId: string; sectionId: string | null; name: string; tasks: Task[]; all: Task[]; sound: boolean }) {
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);
  const openCount = tasks.filter((t) => !t.completedAt).length;

  const onDrop = (e: DragEvent) => {
    setOver(false);
    const id = readDraggedTaskId(e);
    if (!id) return;
    e.preventDefault();
    const before = (e.target as HTMLElement).closest<HTMLElement>('[data-card-id]')?.dataset.cardId ?? null;
    actions.moveTask(id, { projectId, sectionId, parentId: null }, before === id ? null : before);
  };

  return (
    <section
      className={`board-col${over ? ' drop-over' : ''}`}
      aria-label={name}
      onDragOver={(e) => {
        if (!isTaskDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={onDrop}
    >
      <header className="board-col-head">
        <h2 className="board-col-title">{name}</h2>
        <span className="view-section-count">{openCount}</span>
        {sectionId && (
          <span className="board-col-actions">
            <button type="button" className="icon-btn" aria-label={`Renomear seção ${name}`} onClick={() => openSectionDialog({ projectId, sectionId })}>
              <Icon name="edit" size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Excluir seção ${name}`}
              onClick={async () => {
                const ok = await confirmDialog({ title: `Excluir a seção “${name}”?`, message: 'As tarefas da seção também serão excluídas.', confirmLabel: 'Excluir', danger: true });
                if (ok) actions.deleteSection(sectionId);
              }}
            >
              <Icon name="trash" size={15} />
            </button>
          </span>
        )}
      </header>
      <div className="board-col-body">
        {tasks.map((t) => (
          <Card key={t.id} task={t} subtasks={subtaskCount(all, t.id)} sound={sound} />
        ))}
        {adding ? (
          <InlineTaskEditor defaults={{ projectId, sectionId }} onClose={() => setAdding(false)} />
        ) : (
          <AddTaskButton onClick={() => setAdding(true)} />
        )}
      </div>
    </section>
  );
}

export function BoardView({ projectId }: { projectId: string }) {
  const data = useData();
  const opts = data.settings.viewOptions[`project:${projectId}`] ?? DEFAULT_VIEW_OPTIONS;
  const project = visibleProjects(data.projects).find((p) => p.id === projectId);
  const sections = useMemo(() => data.sections.filter((s) => s.projectId === projectId).sort((a, b) => a.order - b.order), [data.sections, projectId]);
  const projectTasks = useMemo(() => data.tasks.filter((t) => t.projectId === projectId), [data.tasks, projectId]);
  const columns = useMemo(() => {
    const roots = projectTasks.filter((t) => !t.parentId && (opts.showCompleted || !t.completedAt));
    const ids = new Set(sections.map((s) => s.id));
    const pick = (f: (t: Task) => boolean) => sortTasks(roots.filter(f), opts.sortBy);
    return [
      { id: null as string | null, name: 'Sem seção', tasks: pick((t) => !t.sectionId || !ids.has(t.sectionId)) },
      ...sections.map((s) => ({ id: s.id as string | null, name: s.name, tasks: pick((t) => t.sectionId === s.id) })),
    ];
  }, [projectTasks, sections, opts.showCompleted, opts.sortBy]);

  if (!project) return <EmptyState emoji="🔍" title="Projeto não encontrado" />;
  return (
    <div className="board">
      {columns.map((c) => (
        <Column key={c.id ?? 'none'} projectId={projectId} sectionId={c.id} name={c.name} tasks={c.tasks} all={projectTasks} sound={data.settings.completionSound} />
      ))}
      <button type="button" className="board-add-col" onClick={() => openSectionDialog({ projectId })}>
        <Icon name="plus" size={16} /> Adicionar seção
      </button>
    </div>
  );
}
