import { useMemo, type ReactNode } from 'react';
import { TaskList } from '../components/TaskList';
import { ColorDot, Icon, confirmDialog, type MenuItem } from '../components/ui';
import { openFilterDialog, openSectionDialog } from '../components/dialogs';
import { filterMenuItems, labelMenuItems, projectMenuItems } from '../components/entityMenus';
import { formatDayHeader, today as todayStr, toDateStr } from '../lib/dates';
import { navigate, useRoute, viewKey, type Route } from '../lib/router';
import { groupTasks, searchAll, sortTasks, tasksForRoute, todayBuckets } from '../lib/selectors';
import { actions, inboxProject, uiActions, useData } from '../lib/store';
import { colorHex } from '../lib/themes';
import { DEFAULT_VIEW_OPTIONS, type AppData, type Project, type SortBy, type Task, type ViewOptions } from '../lib/types';
import { BoardView } from './BoardView';
import { EmptyState, SectionHeader, TaskAdder, ViewHeader, countSubtitle } from './ViewHeader';
import '../styles/views.css';

const OPTION_ROUTES = new Set(['inbox', 'project', 'label', 'filter', 'search']);

/** Re-numbers `order` by array position so TaskList (which nests by `order`) honours the given sorting. */
function withOrder(tasks: Task[]): Task[] {
  return tasks.map((t, i) => ({ ...t, order: i }));
}

function ranked(tasks: Task[], by: SortBy): Task[] {
  return by === 'manual' ? tasks : withOrder(sortTasks(tasks, by));
}

function doneTodayCount(data: AppData): number {
  const t = todayStr();
  return data.tasks.filter((x) => x.completedAt && toDateStr(new Date(x.completedAt)) === t).length;
}

function GroupedList({ tasks, opts, data }: { tasks: Task[]; opts: ViewOptions; data: AppData }) {
  const groups = useMemo(() => groupTasks(sortTasks(tasks, opts.sortBy), opts.groupBy, data), [tasks, opts.sortBy, opts.groupBy, data]);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="view-section">
          <SectionHeader
            title={
              <>
                {g.color && opts.groupBy !== 'label' && <ColorDot color={g.color} />}
                {opts.groupBy === 'date' ? (g.key === 'none' ? 'Sem data' : formatDayHeader(g.key)) : g.title}
              </>
            }
            count={g.tasks.length}
          />
          <TaskList tasks={withOrder(g.tasks)} showProject={opts.groupBy !== 'project'} />
        </section>
      ))}
    </>
  );
}

function SectionMenuButtons({ projectId, sectionId, name }: { projectId: string; sectionId: string; name: string }) {
  return (
    <>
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
    </>
  );
}

function ProjectBody({ project, tasks, opts, data }: { project: Project; tasks: Task[]; opts: ViewOptions; data: AppData }) {
  const sections = useMemo(() => data.sections.filter((s) => s.projectId === project.id).sort((a, b) => a.order - b.order), [data.sections, project.id]);
  if (opts.groupBy !== 'none') return <GroupedList tasks={tasks} opts={opts} data={data} />;
  const ids = new Set(sections.map((s) => s.id));
  const sortable = opts.sortBy === 'manual';
  const loose = tasks.filter((t) => !t.sectionId || !ids.has(t.sectionId));
  const openCount = tasks.filter((t) => !t.completedAt).length;
  return (
    <>
      {loose.length === 0 && sections.length === 0 && openCount === 0 && (
        <EmptyState emoji="🗂️" title="Comece pequeno (ou sonhe grande)..." text="Projetos unem tarefas com um propósito em comum – de investimentos em negócios a tarefas de casa." />
      )}
      <section className="view-section">
        {loose.length > 0 && <TaskList tasks={ranked(loose, opts.sortBy)} sortable={sortable} />}
        <TaskAdder defaults={{ projectId: project.id, sectionId: null }} />
      </section>
      {sections.map((s) => {
        const list = tasks.filter((t) => t.sectionId === s.id);
        return (
          <section key={s.id} className="view-section">
            <SectionHeader
              title={s.name}
              count={list.filter((t) => !t.completedAt).length}
              collapsed={s.collapsed}
              onToggle={() => actions.updateSection(s.id, { collapsed: !s.collapsed })}
              actions={<SectionMenuButtons projectId={project.id} sectionId={s.id} name={s.name} />}
              onDropTask={(id) => actions.moveTask(id, { projectId: project.id, sectionId: s.id, parentId: null })}
            />
            {!s.collapsed && (
              <>
                {list.length > 0 && <TaskList tasks={ranked(list, opts.sortBy)} sortable={sortable} />}
                <TaskAdder defaults={{ projectId: project.id, sectionId: s.id }} />
              </>
            )}
          </section>
        );
      })}
      <button type="button" className="view-add-section" onClick={() => openSectionDialog({ projectId: project.id })}>
        <span className="view-add-section-line" />
        <span className="view-add-section-label">Adicionar seção</span>
        <span className="view-add-section-line" />
      </button>
    </>
  );
}

function TodayBody({ tasks, data }: { tasks: Task[]; data: AppData }) {
  const today = todayStr();
  const { overdue, today: todays } = useMemo(() => todayBuckets(tasks, today), [tasks, today]);
  const doneToday = doneTodayCount(data);
  const defaults = { due: { date: today, time: null, recurrence: null, text: 'hoje' } };
  return (
    <>
      {overdue.length > 0 && (
        <section className="view-section">
          <SectionHeader
            title="Atrasadas"
            tone="overdue"
            count={overdue.length}
            actions={
              <button
                type="button"
                className="btn btn-quiet view-reschedule"
                onClick={() => {
                  const n = actions.rescheduleOverdue();
                  uiActions.toast(n === 1 ? '1 tarefa reagendada para hoje' : `${n} tarefas reagendadas para hoje`);
                }}
              >
                Reagendar
              </button>
            }
          />
          <TaskList tasks={withOrder(overdue)} showProject />
        </section>
      )}
      <section className="view-section">
        {overdue.length > 0 && <SectionHeader title={formatDayHeader(today)} count={todays.length} />}
        {todays.length > 0 && <TaskList tasks={withOrder(todays)} showProject />}
        <TaskAdder defaults={defaults} />
      </section>
      {overdue.length === 0 && todays.length === 0 &&
        (doneToday > 0 ? (
          <EmptyState emoji="🎉" title="Curta o seu dia" text="Aproveite o resto do dia e não se esqueça de compartilhar sua conquista do #HojeZero ↓" />
        ) : (
          <EmptyState emoji="☀️" title="O que você precisa fazer hoje?" text="Por padrão, as tarefas adicionadas aqui serão agendadas para hoje." />
        ))}
    </>
  );
}

function CompletedBody({ tasks }: { tasks: Task[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const day = toDateStr(new Date(t.completedAt!));
      map.set(day, [...(map.get(day) ?? []), t]);
    }
    return [...map.entries()];
  }, [tasks]);
  if (groups.length === 0) return <EmptyState emoji="✅" title="Nada concluído ainda" text="As tarefas que você concluir aparecerão aqui." />;
  return (
    <>
      {groups.map(([day, list]) => (
        <section key={day} className="view-section">
          <SectionHeader title={formatDayHeader(day)} count={list.length} />
          <TaskList tasks={withOrder(list)} showProject hideSubtasks />
        </section>
      ))}
    </>
  );
}

function SearchChips({ data, q }: { data: AppData; q: string }) {
  const res = useMemo(() => searchAll(data, q), [data, q]);
  const chips: ReactNode[] = [
    ...res.projects.map((p) => (
      <button key={`p${p.id}`} type="button" className="view-chip" onClick={() => navigate(p.inbox ? { name: 'inbox' } : { name: 'project', id: p.id })}>
        <ColorDot color={p.color} /> {p.name}
      </button>
    )),
    ...res.labels.map((l) => (
      <button key={`l${l.id}`} type="button" className="view-chip" onClick={() => navigate({ name: 'label', id: l.id })}>
        <Icon name="tag" size={14} style={{ color: colorHex(l.color) }} /> {l.name}
      </button>
    )),
    ...res.filters.map((f) => (
      <button key={`f${f.id}`} type="button" className="view-chip" onClick={() => navigate({ name: 'filter', id: f.id })}>
        <Icon name="filters" size={14} style={{ color: colorHex(f.color) }} /> {f.name}
      </button>
    )),
  ];
  if (chips.length === 0) return null;
  return <div className="view-chips" aria-label="Projetos, etiquetas e filtros encontrados">{chips}</div>;
}

function headerIcon(route: Route, data: AppData): ReactNode {
  if (route.name === 'project') {
    const p = data.projects.find((x) => x.id === route.id);
    return p ? <Icon name="hash" size={20} style={{ color: colorHex(p.color) }} /> : null;
  }
  if (route.name === 'label') {
    const l = data.labels.find((x) => x.id === route.id);
    return l ? <Icon name="tag" size={20} style={{ color: colorHex(l.color) }} /> : null;
  }
  return null;
}

export function ListView() {
  const route = useRoute();
  const data = useData();
  const key = viewKey(route);
  const hasOptions = OPTION_ROUTES.has(route.name);
  const opts = (hasOptions && data.settings.viewOptions[key]) || DEFAULT_VIEW_OPTIONS;
  const result = useMemo(() => tasksForRoute(data, route, opts.showCompleted), [data, route, opts.showCompleted]);
  const project = route.name === 'project' ? data.projects.find((p) => p.id === route.id) : undefined;
  const label = route.name === 'label' ? data.labels.find((l) => l.id === route.id) : undefined;
  const filter = route.name === 'filter' ? data.filters.find((f) => f.id === route.id) : undefined;

  const open = result.tasks.filter((t) => !t.completedAt).length;
  const subtitle = route.name === 'completed' ? `${result.tasks.length} ${result.tasks.length === 1 ? 'tarefa' : 'tarefas'}` : route.name === 'search' ? undefined : countSubtitle(open, doneTodayCount(data));

  let menuItems: MenuItem[] | undefined;
  if (project && !project.inbox) {
    menuItems = [{ label: 'Adicionar seção', icon: 'plus', onClick: () => openSectionDialog({ projectId: project.id }) }, { divider: true, label: '' }, ...projectMenuItems(project)];
  } else if (label) menuItems = labelMenuItems(label);
  else if (filter) menuItems = filterMenuItems(filter);

  const missing = (route.name === 'project' && !project) || (route.name === 'label' && !label) || (route.name === 'filter' && !filter);
  if (missing) {
    return (
      <>
        <ViewHeader title={result.title} />
        <EmptyState emoji="🔍" title="Não encontrado" text="Este item não existe mais ou foi excluído.">
          <button type="button" className="btn btn-ghost" onClick={() => navigate({ name: 'inbox' })}>Ir para a Entrada</button>
        </EmptyState>
      </>
    );
  }

  const board = project?.layout === 'board' && !project.inbox;
  const layout = project && !project.inbox ? { value: project.layout, onChange: (v: 'list' | 'board') => actions.updateProject(project.id, { layout: v }) } : undefined;

  let body: ReactNode;
  const flat = opts.groupBy !== 'none';
  switch (route.name) {
    case 'today':
      body = <TodayBody tasks={result.tasks} data={data} />;
      break;
    case 'completed':
      body = <CompletedBody tasks={result.tasks} />;
      break;
    case 'project':
      body = board ? <BoardView projectId={project!.id} /> : <ProjectBody project={project!} tasks={result.tasks} opts={opts} data={data} />;
      break;
    case 'search':
      body = (
        <>
          <SearchChips data={data} q={route.q} />
          {flat ? <GroupedList tasks={result.tasks} opts={opts} data={data} /> : <TaskList tasks={ranked(result.tasks, opts.sortBy)} showProject />}
          {result.tasks.length === 0 &&
            (route.q.trim() ? (
              <EmptyState emoji="🔎" title="Nenhum resultado" text="Tente outras palavras ou verifique a ortografia." />
            ) : (
              <EmptyState emoji="🔎" title="Pesquisar" text="Digite para encontrar tarefas, projetos, etiquetas e filtros." />
            ))}
        </>
      );
      break;
    default: {
      const defaults = route.name === 'inbox' ? { projectId: inboxProject(data).id } : route.name === 'label' ? { labels: [route.id] } : undefined;
      const canAdd = route.name === 'inbox' || route.name === 'label';
      body = (
        <>
          {route.name === 'filter' && result.error && (
            <div className="view-error" role="alert">
              <Icon name="alert" size={18} />
              <span className="view-error-text">Consulta inválida: {result.error}</span>
              <button type="button" className="btn btn-ghost" onClick={() => openFilterDialog({ filterId: filter!.id })}>Editar filtro</button>
            </div>
          )}
          {flat ? (
            <GroupedList tasks={result.tasks} opts={opts} data={data} />
          ) : (
            result.tasks.length > 0 && <TaskList tasks={ranked(result.tasks, opts.sortBy)} showProject={route.name !== 'inbox'} sortable={opts.sortBy === 'manual' && route.name === 'inbox'} />
          )}
          {canAdd && <TaskAdder defaults={defaults} />}
          {result.tasks.length === 0 && !result.error && (
            <EmptyState
              emoji={route.name === 'inbox' ? '📥' : route.name === 'label' ? '🏷️' : '🧭'}
              title={route.name === 'inbox' ? 'Anote agora, planeje depois' : route.name === 'label' ? 'Adicione esta etiqueta a algumas tarefas...' : 'Nenhuma tarefa nesse filtro no momento...'}
              text={route.name === 'inbox' ? 'A Entrada é o seu lugar para adicionar tarefas. Esvazie sua mente agora, organize tudo quando estiver pronto(a) para isso.' : route.name === 'label' ? 'Toque em + para adicionar uma tarefa e ela automaticamente receberá a etiqueta.' : 'Toque no ícone dos três pontinhos para ajustar seu filtro ou edite algumas tarefas para que elas sejam filtradas corretamente.'}
            />
          )}
        </>
      );
    }
  }

  return (
    <>
      <ViewHeader
        title={result.title}
        subtitle={subtitle}
        icon={headerIcon(route, data)}
        optionsKey={hasOptions ? key : undefined}
        layout={layout}
        menuItems={menuItems}
      />
      {body}
    </>
  );
}

