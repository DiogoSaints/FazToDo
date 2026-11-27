import { useRef, useState, type DragEvent } from 'react';
import '../styles/task.css';
import { diffDays, formatDuration, formatRelativeDate, formatTime, today } from '../lib/dates';
import { isTaskDrag, readDraggedTaskId, startTaskDrag } from '../lib/dnd';
import { navigate } from '../lib/router';
import { subtaskCount, type TaskNode } from '../lib/selectors';
import { playComplete } from '../lib/sound';
import { actions, getData, uiActions, useData } from '../lib/store';
import { colorHex } from '../lib/themes';
import type { Task } from '../lib/types';
import { DatePopover } from './pickers/DatePopover';
import { ProjectPopover } from './pickers/ProjectPopover';
import { InlineTaskEditor } from './TaskEditor';
import { Icon, Menu, TaskCheck, confirmDialog, type MenuItem } from './ui';

/** Completes a task, plays the sound and shows the undo toast. Shared by rows, the detail dialog and boards. */
export function completeTaskWithFeedback(id: string): void {
  const r = actions.completeTask(id);
  if (!r) return;
  uiActions.toast(r.message, r.undo);
  if (getData().settings.completionSound) playComplete();
}

export async function deleteTaskWithConfirm(task: Task): Promise<void> {
  const ok = await confirmDialog({
    title: 'Excluir tarefa?',
    message: `“${task.content}” e suas subtarefas serão excluídas.`,
    confirmLabel: 'Excluir',
    danger: true,
  });
  if (!ok) return;
  const r = actions.deleteTask(task.id);
  if (r) uiActions.toast(r.message, r.undo);
}

function tone(date: string): string {
  const d = diffDays(date, today());
  return d < 0 ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 7 ? 'week' : 'later';
}

export function DueChip({ task }: { task: Task }) {
  const { settings } = useData();
  const due = task.due;
  if (!due) return null;
  const cls = task.completedAt ? 'later' : tone(due.date);
  return (
    <span className={`due-chip due-${cls}`}>
      <Icon name="calendar-14" size={14} />
      {formatRelativeDate(due.date)}
      {due.time && ` ${formatTime(due.time, settings.timeFormat24h)}`}
      {due.time && task.duration ? ` (${formatDuration(task.duration)})` : ''}
      {due.recurrence && <Icon name="recurring-14" size={14} />}
    </span>
  );
}

export function TaskMeta({ task, showProject, interactive = true }: { task: Task; showProject?: boolean; interactive?: boolean }) {
  const data = useData();
  const sub = subtaskCount(data.tasks, task.id);
  const comments = data.comments.reduce((n, c) => n + (c.taskId === task.id ? 1 : 0), 0);
  const labels = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter((l) => !!l);
  const project = showProject ? data.projects.find((p) => p.id === task.projectId) : undefined;
  const section = project && task.sectionId ? data.sections.find((s) => s.id === task.sectionId) : undefined;
  const desc = task.description.split('\n').find((l) => l.trim());
  const deadlineLate = task.deadline ? diffDays(task.deadline, today()) < 0 : false;

  return (
    <div className="task-meta">
      {desc && <p className="task-desc">{desc}</p>}
      <div className="task-chips">
        <DueChip task={task} />
        {task.deadline && (
          <span className={`chip${deadlineLate && !task.completedAt ? ' chip-late' : ''}`} title="Prazo">
            <Icon name="deadline" size={14} />
            {formatRelativeDate(task.deadline)}
          </span>
        )}
        {sub.total > 0 &&
          (interactive ? (
            <button
              type="button"
              className="chip chip-btn"
              aria-expanded={!task.collapsed}
              aria-label={task.collapsed ? 'Expandir subtarefas' : 'Recolher subtarefas'}
              onClick={(e) => {
                e.stopPropagation();
                actions.updateTask(task.id, { collapsed: !task.collapsed });
              }}
            >
              <Icon name={task.collapsed ? 'chevron-right-14' : 'chevron-down-14'} size={14} />
              <Icon name="subtask-14" size={14} />
              {sub.done}/{sub.total}
            </button>
          ) : (
            <span className="chip">
              <Icon name="subtask-14" size={14} />
              {sub.done}/{sub.total}
            </span>
          ))}
        {comments > 0 && (
          <span className="chip" title="Comentários">
            <Icon name="comment-14" size={14} />
            {comments}
          </span>
        )}
        {task.reminders.length > 0 && (
          <span className="chip" title={`${task.reminders.length} lembrete(s)`}>
            <Icon name="alarm-14" size={14} />
          </span>
        )}
        {labels.map((l) => (
          <button
            key={l.id}
            type="button"
            className="chip chip-btn chip-label"
            style={{ color: colorHex(l.color) }}
            onClick={(e) => {
              e.stopPropagation();
              navigate({ name: 'label', id: l.id });
            }}
          >
            <Icon name="label-14" size={14} />
            {l.name}
          </button>
        ))}
        {project && (
          <button
            type="button"
            className="chip chip-btn chip-project"
            onClick={(e) => {
              e.stopPropagation();
              navigate(project.inbox ? { name: 'inbox' } : { name: 'project', id: project.id });
            }}
          >
            <span className="chip-ellipsis">
              {project.name}
              {section && ` › ${section.name}`}
            </span>
            {project.inbox ? <Icon name="inbox-14" size={14} /> : <Icon name="project-14" size={14} style={{ color: colorHex(project.color) }} />}
          </button>
        )}
      </div>
    </div>
  );
}

const SWIPE_COMMIT = 90;

type RowPopover = { kind: 'menu' | 'date' | 'move'; el: HTMLElement };

export function TaskItem({ node, depth = 0, showProject, sortable, hideSubtasks }: { node: TaskNode; depth?: number; showProject?: boolean; sortable?: boolean; hideSubtasks?: boolean }) {
  const { task, children } = node;
  const [editing, setEditing] = useState(false);
  const [addingSub, setAddingSub] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [dropBefore, setDropBefore] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pop, setPop] = useState<RowPopover | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const [dx, setDx] = useState(0);
  const done = !!task.completedAt;

  if (editing) {
    return (
      <div className="task-node" role="listitem">
        <InlineTaskEditor editTaskId={task.id} onClose={() => setEditing(false)} submitLabel="Salvar" />
      </div>
    );
  }

  const onCheck = () => {
    if (done) {
      actions.uncompleteTask(task.id);
      return;
    }
    if (completing) return;
    setCompleting(true);
    window.setTimeout(() => {
      completeTaskWithFeedback(task.id);
      setCompleting(false);
    }, 260);
  };

  const onDragOver = (e: DragEvent) => {
    if (!sortable || !isTaskDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropBefore(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropBefore(false);
  };
  const onDrop = (e: DragEvent) => {
    setDropBefore(false);
    if (!sortable || !isTaskDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const id = readDraggedTaskId(e);
    if (id && id !== task.id) actions.moveTask(id, { projectId: task.projectId, sectionId: task.sectionId, parentId: task.parentId }, task.id);
  };

  const menuItems: MenuItem[] = [
    { label: 'Editar', icon: 'edit', onClick: () => setEditing(true) },
    {
      label: 'Adicionar subtarefa',
      icon: 'subtask',
      onClick: () => {
        if (task.collapsed) actions.updateTask(task.id, { collapsed: false });
        setAddingSub(true);
      },
    },
    {
      label: 'Duplicar',
      icon: 'copy',
      onClick: () => {
        if (actions.duplicateTask(task.id)) uiActions.toast('Tarefa duplicada');
      },
    },
    { label: 'Agendar', icon: 'calendar', onClick: () => pop && setPop({ kind: 'date', el: pop.el }) },
    { label: 'Mover para...', icon: 'move', onClick: () => pop && setPop({ kind: 'move', el: pop.el }) },
    { divider: true, label: '' },
    { label: 'Excluir', icon: 'trash', danger: true, onClick: () => void deleteTaskWithConfirm(task) },
  ];

  // Swipe right = complete, swipe left = schedule (the app's default swipe actions).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button, input, a, .task-handle')) return;
    swipe.current = { x: e.clientX, y: e.clientY, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s0 = swipe.current;
    if (!s0) return;
    const mx = e.clientX - s0.x;
    if (!s0.active) {
      if (Math.abs(e.clientY - s0.y) > 10) swipe.current = null;
      else if (Math.abs(mx) > 12) {
        s0.active = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (s0.active) setDx(Math.max(-140, Math.min(140, mx)));
  };
  const onPointerEnd = () => {
    const s0 = swipe.current;
    swipe.current = null;
    const final = dx;
    setDx(0);
    if (!s0?.active) return;
    if (final > SWIPE_COMMIT) onCheck();
    else if (final < -SWIPE_COMMIT && rowRef.current) setPop({ kind: 'date', el: rowRef.current });
  };

  const openPop = (kind: RowPopover['kind']) => (e: React.MouseEvent<HTMLElement>) => setPop({ kind, el: e.currentTarget });
  const showChildren = !hideSubtasks && !task.collapsed && (children.length > 0 || addingSub);

  return (
    <div className="task-node" role="listitem">
      <div className={`task-swipe${dx > 0 ? ' right' : dx < 0 ? ' left' : ''}`}>
        <div className="task-swipe-bg" aria-hidden="true">
          <Icon name="check" size={24} />
          <Icon name="calendar" size={24} />
        </div>
      <div
        ref={rowRef}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className={`task-row${done ? ' done' : ''}${completing ? ' completing' : ''}${dragging ? ' dragging' : ''}${dropBefore ? ' drop-before' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {sortable && !done && (
          <span
            className="task-handle"
            draggable
            title="Arrastar para reordenar"
            onDragStart={(e) => {
              startTaskDrag(e, task.id);
              if (rowRef.current) e.dataTransfer.setDragImage(rowRef.current, 12, 12);
              setDragging(true);
            }}
            onDragEnd={() => setDragging(false)}
          >
            <Icon name="drag" size={16} />
          </span>
        )}
        <TaskCheck priority={task.priority} checked={done || completing} onChange={onCheck} label={done ? 'Reabrir tarefa' : 'Concluir tarefa'} />
        <div className="task-main" onClick={() => uiActions.openTask(task.id)}>
          <button type="button" className="task-title">{task.content}</button>
          <TaskMeta task={task} showProject={showProject} interactive={!hideSubtasks} />
        </div>
        <button type="button" className={`icon-btn task-more${pop ? ' open' : ''}`} aria-label="Mais ações" title="Mais ações" aria-haspopup="menu" onClick={openPop('menu')}>
          <Icon name="more" size={18} />
        </button>
      </div>
      </div>

      {showChildren && (
        <div className="task-children" role="list">
          {children.map((c) => (
            <TaskItem key={c.task.id} node={c} depth={depth + 1} showProject={false} sortable={sortable} hideSubtasks={hideSubtasks} />
          ))}
          {addingSub && (
            <InlineTaskEditor
              defaults={{ parentId: task.id, projectId: task.projectId, sectionId: task.sectionId }}
              placeholder="Nome da subtarefa"
              onClose={() => setAddingSub(false)}
            />
          )}
        </div>
      )}

      {pop?.kind === 'menu' && <Menu anchor={pop.el} items={menuItems} onClose={() => setPop(null)} label="Ações da tarefa" />}
      {pop?.kind === 'date' && (
        <DatePopover
          anchor={pop.el}
          due={task.due}
          duration={task.duration}
          onSelect={(due, duration) => {
            actions.updateTask(task.id, { due, duration: due?.time ? duration : null });
            setPop(null);
          }}
          onClose={() => setPop(null)}
        />
      )}
      {pop?.kind === 'move' && (
        <ProjectPopover
          anchor={pop.el}
          projectId={task.projectId}
          sectionId={task.sectionId}
          onSelect={(projectId, sectionId) => {
            setPop(null);
            if (projectId !== task.projectId || sectionId !== task.sectionId) actions.moveTask(task.id, { projectId, sectionId, parentId: null });
          }}
          onClose={() => setPop(null)}
        />
      )}
    </div>
  );
}
