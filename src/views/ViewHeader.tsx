import { useState, type DragEvent, type ReactNode } from 'react';
import { AppBar, Icon, Menu, Popover, useAnchor, type MenuItem } from '../components/ui';
import { AddTaskButton, InlineTaskEditor } from '../components/TaskEditor';
import { actions, uiActions, useData, type TextDefaults } from '../lib/store';
import { isTaskDrag, readDraggedTaskId } from '../lib/dnd';
import { playComplete } from '../lib/sound';
import { DEFAULT_VIEW_OPTIONS, type GroupBy, type SortBy } from '../lib/types';
import '../styles/views.css';

const SORT_OPTIONS: Array<[SortBy, string]> = [
  ['manual', 'Manual'],
  ['date', 'Data'],
  ['priority', 'Prioridade'],
  ['name', 'Nome'],
  ['created', 'Data de criação'],
];

const GROUP_OPTIONS: Array<[GroupBy, string]> = [
  ['none', 'Nenhum'],
  ['date', 'Data'],
  ['priority', 'Prioridade'],
  ['project', 'Projeto'],
  ['label', 'Etiqueta'],
];

export interface ViewHeaderProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  /** Key in settings.viewOptions; when set, the "Exibição" button is shown. */
  optionsKey?: string;
  /** Project layout switch (Lista/Painel). */
  layout?: { value: 'list' | 'board'; onChange: (v: 'list' | 'board') => void };
  /** Overflow (⋯) menu items. */
  menuItems?: MenuItem[];
}

function DisplayPopover({ anchor, optionsKey, layout, onClose }: { anchor: HTMLElement | null; optionsKey: string; layout: ViewHeaderProps['layout']; onClose: () => void }) {
  const data = useData();
  const opts = data.settings.viewOptions[optionsKey] ?? DEFAULT_VIEW_OPTIONS;
  return (
    <Popover anchor={anchor} onClose={onClose} className="view-options" label="Exibição">
      <div className="vo-body">
        {layout && (
          <div className="vo-block">
            <div className="vo-title">Layout</div>
            <div className="vo-seg" role="radiogroup" aria-label="Layout">
              {([['list', 'Lista', 'list'], ['board', 'Painel', 'board']] as const).map(([v, label, icon]) => (
                <button key={v} type="button" role="radio" aria-checked={layout.value === v} className={`vo-seg-btn${layout.value === v ? ' on' : ''}`} onClick={() => layout.onChange(v)}>
                  <Icon name={icon} size={16} /> {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="vo-block">
          <div className="vo-title">Ordenar por</div>
          <div role="radiogroup" aria-label="Ordenar por">
            {SORT_OPTIONS.map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={opts.sortBy === v} className="vo-opt" onClick={() => actions.setViewOptions(optionsKey, { sortBy: v })}>
                <span>{label}</span>
                {opts.sortBy === v && <Icon name="check" size={15} />}
              </button>
            ))}
          </div>
        </div>
        <div className="vo-block">
          <div className="vo-title">Agrupar por</div>
          <div role="radiogroup" aria-label="Agrupar por">
            {GROUP_OPTIONS.map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={opts.groupBy === v} className="vo-opt" onClick={() => actions.setViewOptions(optionsKey, { groupBy: v })}>
                <span>{label}</span>
                {opts.groupBy === v && <Icon name="check" size={15} />}
              </button>
            ))}
          </div>
        </div>
        <label className="vo-toggle">
          <span>Mostrar concluídas</span>
          <input type="checkbox" checked={opts.showCompleted} onChange={(e) => actions.setViewOptions(optionsKey, { showCompleted: e.target.checked })} />
        </label>
      </div>
    </Popover>
  );
}

export function ViewHeader({ title, subtitle, icon, optionsKey, layout, menuItems }: ViewHeaderProps) {
  const [displayEl, setDisplayEl] = useAnchor();
  const [menuEl, setMenuEl] = useAnchor();
  const [displayOpen, setDisplayOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const actionNodes = (
    <>
      {optionsKey && (
        <>
          <button ref={setDisplayEl} type="button" className="icon-btn" aria-label="Exibição" aria-haspopup="dialog" aria-expanded={displayOpen} onClick={() => setDisplayOpen((o) => !o)}>
            <Icon name="sort" size={22} />
          </button>
          {displayOpen && <DisplayPopover anchor={displayEl} optionsKey={optionsKey} layout={layout} onClose={() => setDisplayOpen(false)} />}
        </>
      )}
      {menuItems && menuItems.length > 0 && (
        <>
          <button ref={setMenuEl} type="button" className="icon-btn" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Icon name="more" size={22} />
          </button>
          {menuOpen && <Menu anchor={menuEl} onClose={() => setMenuOpen(false)} items={menuItems} label="Mais ações" />}
        </>
      )}
    </>
  );
  return <AppBar title={title} subtitle={subtitle} icon={icon} actions={optionsKey || (menuItems && menuItems.length > 0) ? actionNodes : undefined} />;
}

/** "(count) tarefas" subtitle with optional completed-today note. */
export function countSubtitle(open: number, doneToday: number): string {
  const parts = [`${open} ${open === 1 ? 'tarefa' : 'tarefas'}`];
  if (doneToday > 0) parts.push(`${doneToday} ${doneToday === 1 ? 'concluída' : 'concluídas'} hoje`);
  return parts.join(' · ');
}

export function EmptyState({ emoji, title, text, children }: { emoji: string; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="view-empty">
      <div className="view-empty-emoji" aria-hidden="true">{emoji}</div>
      <h2 className="view-empty-title">{title}</h2>
      {text && <p className="muted">{text}</p>}
      {children}
    </div>
  );
}

/** Drop-target wrapper: accepts task drags and reports the dragged id. */
export function useTaskDrop(onDrop: (taskId: string) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!isTaskDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        setOver(false);
        const id = readDraggedTaskId(e);
        if (!id) return;
        e.preventDefault();
        onDrop(id);
      },
    },
  };
}

export function SectionHeader({ title, count, collapsed, onToggle, actions: extra, onDropTask, id, tone }: {
  title: ReactNode;
  count?: number;
  collapsed?: boolean;
  onToggle?: () => void;
  actions?: ReactNode;
  onDropTask?: (taskId: string) => void;
  id?: string;
  tone?: 'overdue';
}) {
  const drop = useTaskDrop((t) => onDropTask?.(t));
  return (
    <div id={id} className={`view-section-head${tone ? ` ${tone}` : ''}${drop.over ? ' drop-over' : ''}`} {...(onDropTask ? drop.props : {})}>
      {onToggle ? (
        <button type="button" className="view-section-toggle" aria-expanded={!collapsed} onClick={onToggle}>
          <span className="view-section-title">{title}</span>
          {count !== undefined && <span className="view-section-count">{count}</span>}
          <span className={`view-section-chev${collapsed ? ' collapsed' : ''}`}><Icon name="chevron-down" size={16} /></span>
        </button>
      ) : (
        <div className="view-section-toggle static">
          <span className="view-section-title">{title}</span>
          {count !== undefined && <span className="view-section-count">{count}</span>}
        </div>
      )}
      {extra && <div className="view-section-actions">{extra}</div>}
    </div>
  );
}

/** "+ Adicionar tarefa" row that swaps to the inline editor. */
export function TaskAdder({ defaults, label }: { defaults?: TextDefaults; label?: string }) {
  const [open, setOpen] = useState(false);
  return open ? <InlineTaskEditor defaults={defaults} onClose={() => setOpen(false)} /> : <AddTaskButton onClick={() => setOpen(true)} label={label} />;
}

/** Completes (or reopens) a task with toast + sound feedback. */
export function toggleTaskDone(id: string, completed: boolean, sound: boolean): void {
  if (completed) {
    actions.uncompleteTask(id);
    return;
  }
  const r = actions.completeTask(id);
  if (!r) return;
  uiActions.toast(r.message, r.undo);
  if (sound) playComplete();
}
