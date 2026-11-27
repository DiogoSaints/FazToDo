import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../styles/task.css';
import { diffDays, formatDuration, formatRelativeDate, formatTime, pad2, toDateStr, today } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { actions, descendantIds, uiActions, useData, useUI } from '../lib/store';
import { PRIORITY_COLORS, colorHex } from '../lib/themes';
import type { Task } from '../lib/types';
import { DatePopover } from './pickers/DatePopover';
import { DeadlinePopover } from './pickers/DeadlinePopover';
import { LabelsPopover } from './pickers/LabelsPopover';
import { PriorityPopover } from './pickers/PriorityPopover';
import { ProjectPopover } from './pickers/ProjectPopover';
import { RemindersPopover } from './pickers/RemindersPopover';
import { AddTaskButton, InlineTaskEditor } from './TaskEditor';
import { TaskList } from './TaskList';
import { completeTaskWithFeedback, deleteTaskWithConfirm } from './TaskItem';
import { Icon, Menu, Modal, TaskCheck, confirmDialog } from './ui';

const closeDetail = () => uiActions.openTask(null);

type PopKind = 'project' | 'date' | 'priority' | 'labels' | 'reminders' | 'deadline' | 'menu';

/** Uncontrolled auto-growing textarea that saves on blur; Escape reverts pending edits. */
function AutoTextarea({ value, onCommit, className, placeholder, label, singleLine, required }: {
  value: string;
  onCommit: (v: string) => void;
  className: string;
  placeholder?: string;
  label: string;
  singleLine?: boolean;
  required?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      defaultValue={value}
      placeholder={placeholder}
      aria-label={label}
      onInput={fit}
      onBlur={(e) => {
        const v = e.currentTarget.value.trim();
        if (required && !v) {
          e.currentTarget.value = value;
          fit();
        } else if (v !== value.trim()) onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && singleLine) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape' && e.currentTarget.value !== value) {
          e.preventDefault();
          e.currentTarget.value = value;
          fit();
        }
      }}
    />
  );
}

function dueTone(date: string): string {
  const d = diffDays(date, today());
  return d < 0 ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 7 ? 'week' : 'later';
}

function DetailBody({ task }: { task: Task }) {
  const data = useData();
  const h24 = data.settings.timeFormat24h;
  const [pop, setPop] = useState<{ kind: PopKind; el: HTMLElement } | null>(null);
  const [addingSub, setAddingSub] = useState(false);
  const [comment, setComment] = useState('');
  const [subsOpen, setSubsOpen] = useState(true);

  const project = data.projects.find((p) => p.id === task.projectId);
  const section = task.sectionId ? data.sections.find((s) => s.id === task.sectionId) : undefined;
  const parent = task.parentId ? data.tasks.find((t) => t.id === task.parentId) : undefined;
  const done = !!task.completedAt;
  const subtasks = useMemo(() => {
    const ids = new Set(descendantIds(data.tasks, task.id));
    return data.tasks.filter((t) => ids.has(t.id));
  }, [data.tasks, task.id]);
  const directSubs = subtasks.filter((t) => t.parentId === task.id);
  const comments = useMemo(
    () => data.comments.filter((c) => c.taskId === task.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [data.comments, task.id],
  );
  const labels = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter((l) => !!l);

  const open = (kind: PopKind) => (e: React.MouseEvent<HTMLElement>) => setPop({ kind, el: e.currentTarget });
  const closePop = () => setPop(null);

  const sendComment = () => {
    if (actions.addComment({ taskId: task.id }, comment)) setComment('');
  };

  const stamp = (iso: string) => {
    const d = new Date(iso);
    return `${formatRelativeDate(toDateStr(d))} ${formatTime(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`, h24)}`;
  };

  const removeComment = async (id: string) => {
    const ok = await confirmDialog({ title: 'Excluir comentário?', confirmLabel: 'Excluir', danger: true });
    if (ok) actions.deleteComment(id);
  };

  const due = task.due;
  const doneSubs = subtasks.filter((t) => t.completedAt).length;
  const dateCls = due ? (done ? 'later' : dueTone(due.date)) : 'none';
  return (
    <>
      <div className="sheet-grip" aria-hidden="true" />
      <header className="td-head">
        <div className="td-crumbs">
          {parent && (
            <button type="button" className="td-crumb" onClick={() => uiActions.openTask(parent.id)} title="Abrir tarefa principal">
              <Icon name="chevron-left" size={14} />
              <span className="td-crumb-text">{parent.content}</span>
            </button>
          )}
          <button type="button" className="td-crumb" onClick={open('project')} aria-label="Mover para outro projeto">
            {project?.inbox ? <Icon name="inbox" size={14} style={{ color: '#d1453b' }} /> : <Icon name="hash" size={14} style={{ color: colorHex(project?.color ?? 'charcoal') }} />}
            <span className="td-crumb-text">
              {project?.name ?? 'Projeto'}
              {section && ` / ${section.name}`}
            </span>
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
        <button type="button" className="icon-btn td-more" aria-label="Mais ações" aria-haspopup="menu" onClick={open('menu')}>
          <Icon name="more" size={20} />
        </button>
      </header>

      <div className="td-main">
        <div className={`td-title-row${done ? ' done' : ''}`}>
          <TaskCheck
            priority={task.priority}
            checked={done}
            label={done ? 'Reabrir tarefa' : 'Concluir tarefa'}
            onChange={() => (done ? actions.uncompleteTask(task.id) : completeTaskWithFeedback(task.id))}
          />
          <AutoTextarea
            key={`t:${task.id}:${task.content}`}
            className="td-title"
            value={task.content}
            label="Nome da tarefa"
            singleLine
            required
            onCommit={(v) => actions.updateTask(task.id, { content: v })}
          />
        </div>

        <div className="td-row">
          <Icon name="text" size={22} className="td-row-icon" />
          <AutoTextarea
            key={`d:${task.id}:${task.description}`}
            className="td-desc"
            value={task.description}
            label="Descrição"
            placeholder="Descrição"
            onCommit={(v) => actions.updateTask(task.id, { description: v })}
          />
        </div>

        <button type="button" className={`td-row td-row-btn due-${dateCls}`} onClick={open('date')}>
          <Icon name={due?.recurrence ? 'repeat' : 'calendar'} size={22} className="td-row-icon" />
          {due ? (
            <span className="td-row-text">
              {formatRelativeDate(due.date)}
              {due.time && ` ${formatTime(due.time, h24)}`}
              {due.time && task.duration ? ` (${formatDuration(task.duration)})` : ''}
              {due.recurrence && <span className="td-prop-sub">{describeRecurrence(due.recurrence, due.date)}</span>}
            </span>
          ) : (
            <span className="td-row-text td-placeholder">Data</span>
          )}
          {task.reminders.length > 0 && <Icon name="bell" size={16} className="td-row-end" />}
        </button>

        <button type="button" className="td-row td-row-btn" onClick={open('priority')}>
          <Icon name="flag" size={22} className="td-row-icon" style={{ color: task.priority < 4 ? PRIORITY_COLORS[task.priority].main : undefined }} />
          <span className="td-row-text">Prioridade {task.priority}</span>
        </button>

        <div className="td-chips">
          <button type="button" className="te-chip" onClick={open('labels')}>
            <Icon name="tag" size={14} />
            {labels.length ? labels.map((l) => l.name).join(', ') : 'Etiquetas'}
          </button>
          <button type="button" className="te-chip" onClick={open('reminders')}>
            <Icon name="bell" size={14} />
            {task.reminders.length ? `Lembretes (${task.reminders.length})` : 'Lembretes'}
          </button>
          <button type="button" className={`te-chip${task.deadline ? ' due-overdue' : ''}`} onClick={open('deadline')}>
            <Icon name="alert" size={14} />
            {task.deadline ? `Prazo: ${formatRelativeDate(task.deadline)}` : 'Prazo'}
          </button>
          <button type="button" className="te-chip" onClick={open('project')}>
            <Icon name="move" size={14} />
            Mover para...
          </button>
        </div>
      </div>

      <div className="td-band" />

      <section className="td-section" aria-label="Subtarefas">
        <div className="td-heading">
          <button type="button" className="td-heading-btn" aria-expanded={subsOpen} onClick={() => setSubsOpen(!subsOpen)}>
            <Icon name={subsOpen ? 'chevron-down' : 'chevron-right'} size={16} />
            Subtarefas
            {subtasks.length > 0 && (
              <span className="muted td-progress">
                <Icon name="subtask" size={13} /> {doneSubs}/{subtasks.length}
              </span>
            )}
          </button>
        </div>
        {subsOpen && directSubs.length > 0 && <TaskList tasks={subtasks} sortable />}
        {subsOpen &&
          (addingSub ? (
            <InlineTaskEditor
              defaults={{ parentId: task.id, projectId: task.projectId, sectionId: task.sectionId }}
              placeholder="Nome da subtarefa"
              onClose={() => setAddingSub(false)}
            />
          ) : (
            <AddTaskButton label="Adicionar subtarefa" onClick={() => setAddingSub(true)} />
          ))}
      </section>

      <div className="td-band" />

      <section className="td-section td-comments-section" aria-label="Comentários">
        <div className="td-heading">
          <span className="td-heading-btn">
            Comentários
            {comments.length > 0 && <span className="muted"> {comments.length}</span>}
          </span>
        </div>
        <ul className="td-comments">
          {comments.map((c) => (
            <li key={c.id} className="td-comment">
              <div className="td-comment-head">
                <span className="muted">{stamp(c.createdAt)}</span>
                <button type="button" className="icon-btn" aria-label="Excluir comentário" onClick={() => void removeComment(c.id)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
              <p className="td-comment-text">{c.content}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="td-composer">
        <input
          className="td-composer-input"
          value={comment}
          placeholder="Comentário"
          aria-label="Novo comentário"
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              sendComment();
            }
          }}
        />
        <button type="button" className="icon-btn td-composer-send" disabled={!comment.trim()} aria-label="Enviar comentário" onClick={sendComment}>
          <Icon name="arrow-up" size={20} />
        </button>
      </div>

      {pop?.kind === 'menu' && (
        <Menu
          anchor={pop.el}
          onClose={closePop}
          label="Ações da tarefa"
          items={[
            {
              label: 'Duplicar',
              icon: 'copy',
              onClick: () => {
                if (actions.duplicateTask(task.id)) uiActions.toast('Tarefa duplicada');
              },
            },
            { divider: true, label: '' },
            { label: 'Excluir', icon: 'trash', danger: true, onClick: () => void deleteTaskWithConfirm(task) },
          ]}
        />
      )}
      {pop?.kind === 'project' && (
        <ProjectPopover
          anchor={pop.el}
          projectId={task.projectId}
          sectionId={task.sectionId}
          onSelect={(projectId, sectionId) => {
            closePop();
            if (projectId !== task.projectId || sectionId !== task.sectionId) actions.moveTask(task.id, { projectId, sectionId, parentId: null });
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'date' && (
        <DatePopover
          anchor={pop.el}
          due={task.due}
          duration={task.duration}
          onSelect={(d, duration) => {
            actions.updateTask(task.id, { due: d, duration: d?.time ? duration : null });
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'priority' && (
        <PriorityPopover
          anchor={pop.el}
          value={task.priority}
          onSelect={(priority) => {
            actions.updateTask(task.id, { priority });
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'labels' && <LabelsPopover anchor={pop.el} selected={task.labels} onChange={(ids) => actions.updateTask(task.id, { labels: ids })} onClose={closePop} />}
      {pop?.kind === 'reminders' && <RemindersPopover anchor={pop.el} taskId={task.id} onClose={closePop} />}
      {pop?.kind === 'deadline' && (
        <DeadlinePopover
          anchor={pop.el}
          value={task.deadline}
          onSelect={(deadline) => {
            actions.updateTask(task.id, { deadline });
            closePop();
          }}
          onClose={closePop}
        />
      )}
    </>
  );
}

export function TaskDetail() {
  const { taskDetailId } = useUI();
  const data = useData();
  const task = taskDetailId ? data.tasks.find((t) => t.id === taskDetailId) : undefined;
  useEffect(() => {
    if (taskDetailId && !task) closeDetail();
  }, [taskDetailId, task]);
  if (!task) return null;
  return (
    <Modal onClose={closeDetail} label="Detalhes da tarefa" className="task-detail">
      <DetailBody task={task} />
    </Modal>
  );
}
