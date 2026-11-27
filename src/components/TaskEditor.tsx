import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import '../styles/task.css';
import { diffDays, formatRelativeDate, formatTime, today } from '../lib/dates';
import { parseQuickAdd, fold } from '../lib/quickadd';
import { relativeReminderLabel } from '../lib/reminders';
import { actions, getData, useData, type TextDefaults } from '../lib/store';
import { PRIORITY_COLORS, colorHex } from '../lib/themes';
import type { Due, Priority, Task } from '../lib/types';
import { DatePopover } from './pickers/DatePopover';
import { LabelsPopover } from './pickers/LabelsPopover';
import { PriorityPopover } from './pickers/PriorityPopover';
import { ProjectPopover } from './pickers/ProjectPopover';
import { RemindersPopover } from './pickers/RemindersPopover';
import { ColorDot, Icon, Menu, type MenuItem } from './ui';

type PopKind = 'date' | 'priority' | 'project' | 'labels' | 'reminders';

interface Suggestion {
  id: string;
  name: string;
  color?: string;
}

const REMINDER_PRESETS = [0, 5, 10, 15, 30, 60, 1440];
const NO_DEFAULTS: TextDefaults = {};

function dueTone(date: string): string {
  const d = diffDays(date, today());
  return d < 0 ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 7 ? 'week' : 'later';
}

function useAutosize(ref: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, value]);
}

export function AddTaskButton({ onClick, label = 'Adicionar tarefa' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="add-task-btn" onClick={onClick}>
      <span className="add-task-plus">
        <Icon name="plus" size={20} />
      </span>
      {label}
    </button>
  );
}

export function InlineTaskEditor({ defaults = NO_DEFAULTS, editTaskId, onClose, placeholder, submitLabel, onAdded }: {
  defaults?: TextDefaults;
  editTaskId?: string;
  onClose: () => void;
  placeholder?: string;
  submitLabel?: string;
  /** Called after a new task is created (the editor stays open for the next one). */
  onAdded?: (task: Task) => void;
}) {
  const data = useData();
  const editing = editTaskId ? data.tasks.find((t) => t.id === editTaskId) : undefined;
  const inbox = data.projects.find((p) => p.inbox)!;
  const h24 = data.settings.timeFormat24h;

  const [text, setText] = useState(editing?.content ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  // Manual choices from the chips. `undefined` = not chosen, so parsed text / defaults apply.
  const [due, setDue] = useState<Due | null | undefined>(editing ? editing.due : undefined);
  const [duration, setDuration] = useState<number | null>(editing?.duration ?? null);
  const [priority, setPriority] = useState<Priority | undefined>(editing?.priority);
  const [labels, setLabels] = useState<string[]>(editing?.labels ?? defaults.labels ?? []);
  const [place, setPlace] = useState<{ projectId: string; sectionId: string | null } | undefined>(
    editing ? { projectId: editing.projectId, sectionId: editing.sectionId } : undefined,
  );
  const [pending, setPending] = useState<number[]>([]);
  const [pop, setPop] = useState<{ kind: PopKind | 'remind-menu'; el: HTMLElement } | null>(null);
  const [caret, setCaret] = useState(0);
  const [sugIndex, setSugIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<number | null>(null);

  useAutosize(inputRef, text);
  useAutosize(descRef, description);

  useEffect(() => {
    // Deferred so a surrounding Modal (which focuses itself on mount) does not steal the focus.
    const id = window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      setCaret(el.value.length);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useLayoutEffect(() => {
    if (caretRef.current === null) return;
    inputRef.current?.setSelectionRange(caretRef.current, caretRef.current);
    caretRef.current = null;
  }, [text]);

  const parseCtx = useMemo(
    () => ({ projectNames: data.projects.filter((p) => !p.archived).map((p) => p.name), sectionNames: data.sections.map((s) => s.name) }),
    [data.projects, data.sections],
  );
  const parsed = useMemo(() => (editing ? null : parseQuickAdd(text, parseCtx)), [text, parseCtx, editing]);

  const parsedProject = parsed?.projectName ? data.projects.find((p) => !p.archived && fold(p.name) === fold(parsed.projectName!)) : undefined;
  const effProjectId = place?.projectId ?? parsedProject?.id ?? defaults.projectId ?? inbox.id;
  const effProject = data.projects.find((p) => p.id === effProjectId) ?? inbox;
  let effSectionId = place ? place.sectionId : parsedProject ? null : defaults.sectionId ?? null;
  if (!place && parsed?.sectionName) {
    effSectionId = data.sections.find((s) => s.projectId === effProject.id && fold(s.name) === fold(parsed.sectionName!))?.id ?? effSectionId;
  }
  const effSection = effSectionId ? data.sections.find((s) => s.id === effSectionId) : undefined;
  const effDue = due !== undefined ? due : parsed?.due ?? defaults.due ?? null;
  const effDuration = due !== undefined ? duration : parsed?.duration ?? null;
  const effPriority: Priority = priority ?? parsed?.priority ?? defaults.priority ?? 4;
  const hideProject = !!(defaults.parentId || editing?.parentId);
  const canSubmit = editing ? !!text.trim() : !!parsed?.content;

  const token = useMemo(() => {
    if (editing) return null;
    const m = /(^|\s)([#@/])([^\s]*)$/u.exec(text.slice(0, caret));
    return m ? { sigil: m[2], query: m[3], start: caret - m[3].length - 1 } : null;
  }, [text, caret, editing]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!token || dismissed) return [];
    const q = fold(token.query);
    const all: Suggestion[] =
      token.sigil === '#'
        ? data.projects.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, color: p.color }))
        : token.sigil === '@'
          ? data.labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))
          : data.sections.filter((s) => s.projectId === effProjectId).map((s) => ({ id: s.id, name: s.name }));
    const list = all.filter((s) => fold(s.name).includes(q));
    if (list.length === 1 && fold(list[0].name) === q) return [];
    return list.slice(0, 6);
  }, [token, dismissed, data.projects, data.labels, data.sections, effProjectId]);
  const sugActive = Math.min(sugIndex, suggestions.length - 1);

  const overlay = useMemo(() => {
    if (!parsed) return null;
    const out: ReactNode[] = [];
    let cur = 0;
    parsed.highlights.forEach((h, i) => {
      if (h.start > cur) out.push(text.slice(cur, h.start));
      const seg = text.slice(h.start, h.end);
      out.push(<mark key={i} className="hl">{seg}</mark>);
      cur = h.end;
    });
    out.push(text.slice(cur));
    return out;
  }, [parsed, text]);

  const focusInput = () => window.setTimeout(() => inputRef.current?.focus(), 0);
  const closePop = () => {
    setPop(null);
    focusInput();
  };
  const openPop = (kind: PopKind | 'remind-menu') => (e: React.MouseEvent<HTMLElement>) => setPop({ kind, el: e.currentTarget });

  const pick = (s: Suggestion) => {
    if (!token) return;
    const insert = `${token.sigil}${s.name} `;
    caretRef.current = token.start + insert.length;
    setText(text.slice(0, token.start) + insert + text.slice(caret));
    setCaret(caretRef.current);
    setSugIndex(0);
  };

  const submit = () => {
    if (!canSubmit) return;
    if (editing) {
      actions.updateTask(editing.id, {
        content: text.trim(),
        description: description.trim(),
        due: effDue,
        duration: effDue?.time ? effDuration : null,
        priority: effPriority,
        labels,
      });
      if (place && (place.projectId !== editing.projectId || place.sectionId !== editing.sectionId)) {
        actions.moveTask(editing.id, { projectId: place.projectId, sectionId: place.sectionId, parentId: null });
      }
      onClose();
      return;
    }
    const created = actions.addTaskFromText(text, {
      projectId: place?.projectId ?? defaults.projectId,
      sectionId: place ? place.sectionId : defaults.sectionId,
      parentId: defaults.parentId,
      due: defaults.due,
      labels,
      priority: defaults.priority,
    });
    if (!created) return;
    const patch: Partial<Task> = {};
    if (description.trim()) patch.description = description.trim();
    if (due !== undefined) {
      patch.due = due;
      patch.duration = due?.time ? duration : null;
    }
    if (priority !== undefined) patch.priority = priority;
    if (Object.keys(patch).length) actions.updateTask(created.id, patch);
    if (place && !defaults.parentId && (created.projectId !== place.projectId || created.sectionId !== place.sectionId)) {
      actions.moveTask(created.id, { projectId: place.projectId, sectionId: place.sectionId, parentId: null });
    }
    for (const minutes of pending) actions.addReminder(created.id, { kind: 'relative', minutes, urgent: false });
    if (data.settings.newTaskPlacement === 'start') {
      const now = getData();
      const cur = now.tasks.find((t) => t.id === created.id);
      const first = cur && now.tasks
        .filter((t) => t.id !== cur.id && t.projectId === cur.projectId && t.sectionId === cur.sectionId && t.parentId === cur.parentId)
        .sort((a, b) => a.order - b.order)[0];
      if (cur && first) actions.moveTask(cur.id, { projectId: cur.projectId, sectionId: cur.sectionId, parentId: cur.parentId }, first.id);
    }
    setText('');
    setDescription('');
    setDue(undefined);
    setDuration(null);
    setPriority(undefined);
    setLabels(defaults.labels ?? []);
    setPending([]);
    setCaret(0);
    onAdded?.(created);
    focusInput();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const n = suggestions.length;
    if (n) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSugIndex((sugActive + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(suggestions[sugActive]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDismissed(true);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  if (editTaskId && !editing) return null;

  const dueLabel = effDue ? `${formatRelativeDate(effDue.date)}${effDue.time ? ` ${formatTime(effDue.time, h24)}` : ''}` : 'Data';
  const labelNames = labels.map((id) => data.labels.find((l) => l.id === id)?.name).filter((n): n is string => !!n);
  const reminderCount = editing ? editing.reminders.length : pending.length;
  const reminderItems: MenuItem[] = REMINDER_PRESETS.map((m) => ({
    label: relativeReminderLabel(m),
    checked: pending.includes(m),
    onClick: () => setPending((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m])),
  }));
  const priorityColor = PRIORITY_COLORS[effPriority].main;

  return (
    <div
      className="task-editor"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="te-box">
        <div className="te-field">
          {overlay && <div className="te-overlay" aria-hidden="true">{overlay}</div>}
          <textarea
            ref={inputRef}
            className={`te-input${overlay ? ' live' : ''}`}
            rows={1}
            value={text}
            spellCheck={false}
            placeholder={placeholder ?? 'Nome da tarefa'}
            aria-label="Nome da tarefa"
            onChange={(e) => {
              setText(e.target.value.replace(/\n/g, ' '));
              setCaret(e.target.selectionStart);
              setDismissed(false);
              setSugIndex(0);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={onKeyDown}
          />
          {suggestions.length > 0 && (
            <ul className="te-sug" role="listbox" aria-label="Sugestões">
              {suggestions.map((s, i) => (
                <li key={s.id} role="option" aria-selected={i === sugActive}>
                  <button
                    type="button"
                    tabIndex={-1}
                    className={`te-sug-item${i === sugActive ? ' active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(s);
                    }}
                  >
                    {s.color ? token?.sigil === '@' ? <Icon name="tag" size={14} style={{ color: colorHex(s.color) }} /> : <ColorDot color={s.color} /> : <Icon name="hash" size={14} />}
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <textarea
          ref={descRef}
          className="te-desc"
          rows={1}
          value={description}
          placeholder="Descrição"
          aria-label="Descrição"
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="te-chips">
          <button type="button" className={`te-chip${effDue ? ` due-${dueTone(effDue.date)}` : ''}`} onClick={openPop('date')}>
            <Icon name={effDue?.recurrence ? 'repeat' : 'calendar'} size={14} />
            {dueLabel}
          </button>
          <button type="button" className="te-chip" style={effPriority < 4 ? { color: priorityColor } : undefined} onClick={openPop('priority')}>
            <Icon name="flag" size={14} />
            {effPriority < 4 ? `P${effPriority}` : 'Prioridade'}
          </button>
          <button type="button" className="te-chip" onClick={openPop(editing ? 'reminders' : 'remind-menu')}>
            <Icon name="bell" size={14} />
            {reminderCount ? `Lembretes (${reminderCount})` : 'Lembretes'}
          </button>
          <button type="button" className="te-chip" onClick={openPop('labels')}>
            <Icon name="tag" size={14} />
            {labelNames.length ? (labelNames.length > 2 ? `${labelNames.slice(0, 2).join(', ')} +${labelNames.length - 2}` : labelNames.join(', ')) : 'Etiquetas'}
          </button>
        </div>
      </div>

      <div className="te-foot">
        {hideProject ? <span /> : (
          <button type="button" className="te-project" onClick={openPop('project')} aria-label="Escolher projeto">
            {effProject.inbox ? <Icon name="inbox" size={14} /> : <ColorDot color={effProject.color} />}
            <span className="te-project-name">
              {effProject.name}
              {effSection && ` / ${effSection.name}`}
            </span>
            <Icon name="chevron-down" size={14} />
          </button>
        )}
        <div className="te-actions">
          <button type="button" className="te-cancel" onClick={onClose}>Cancelar</button>
          <button type="button" className="te-send" onClick={submit} disabled={!canSubmit} aria-label={submitLabel ?? (editing ? 'Salvar' : 'Adicionar tarefa')}>
            <span className="te-send-label">{submitLabel ?? (editing ? 'Salvar' : 'Adicionar')}</span>
            <Icon name="arrow-up" size={22} className="te-send-icon" />
          </button>
        </div>
      </div>

      {pop?.kind === 'date' && (
        <DatePopover
          anchor={pop.el}
          due={effDue}
          duration={effDuration}
          onSelect={(d, dur) => {
            setDue(d);
            setDuration(dur);
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'priority' && (
        <PriorityPopover
          anchor={pop.el}
          value={effPriority}
          onSelect={(p) => {
            setPriority(p);
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'project' && (
        <ProjectPopover
          anchor={pop.el}
          projectId={effProject.id}
          sectionId={effSectionId}
          onSelect={(projectId, sectionId) => {
            setPlace({ projectId, sectionId });
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'labels' && <LabelsPopover anchor={pop.el} selected={labels} onChange={setLabels} onClose={closePop} />}
      {pop?.kind === 'reminders' && editing && <RemindersPopover anchor={pop.el} taskId={editing.id} onClose={closePop} />}
      {pop?.kind === 'remind-menu' && <Menu anchor={pop.el} items={reminderItems} onClose={closePop} label="Lembretes" />}
    </div>
  );
}
