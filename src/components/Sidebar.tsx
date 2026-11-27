import { useMemo, useState, type DragEvent } from 'react';
import { today as todayFn } from '../lib/dates';
import { isTaskDrag, readDraggedTaskId } from '../lib/dnd';
import { navigate, useRoute, type Route } from '../lib/router';
import { projectTree, sidebarCounts } from '../lib/selectors';
import { actions, inboxProject, uiActions, useData } from '../lib/store';
import { filterMenuItems, labelMenuItems, projectMenuItems } from './entityMenus';
import { openProjectDialog } from './dialogs';
import { colorHex } from '../lib/themes';
import { Icon, Menu, useAnchor, type IconName, type MenuItem } from './ui';

const COLLAPSED_KEY = 'planner.nav.collapsed';

function loadCollapsed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

function sameRoute(a: Route, b: Route): boolean {
  if (a.name !== b.name) return false;
  return !('id' in a) || !('id' in b) || a.id === b.id;
}

interface NavProps {
  route: Route;
  to: Route;
  icon?: IconName;
  iconClass?: string;
  dot?: string;
  label: string;
  count?: number;
  indent?: number;
  twisty?: { open: boolean; toggle: () => void };
  menu?: MenuItem[];
  onDropTask?: (taskId: string) => void;
}

function NavItem({ route, to, icon, iconClass, dot, label, count, indent = 0, twisty, menu, onDropTask }: NavProps) {
  const [anchor, setAnchor] = useAnchor();
  const [menuOpen, setMenuOpen] = useState(false);
  const [over, setOver] = useState(false);
  const active = sameRoute(route, to);
  const go = () => {
    navigate(to);
    uiActions.setSidebar(false);
  };
  const drop = onDropTask
    ? {
        onDragOver: (e: DragEvent) => {
          if (!isTaskDrag(e)) return;
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: DragEvent) => {
          setOver(false);
          const id = readDraggedTaskId(e);
          if (id) {
            e.preventDefault();
            onDropTask(id);
          }
        },
      }
    : {};
  return (
    <div className={`nav-item${active ? ' active' : ''}${over ? ' drop-target' : ''}`} style={{ paddingLeft: 8 + indent * 16 }} {...drop}>
      {twisty ? (
        <button type="button" className={`nav-twisty${twisty.open ? ' open' : ''}`} aria-label={twisty.open ? 'Recolher' : 'Expandir'} onClick={twisty.toggle}>
          <Icon name="chevron-right" size={14} />
        </button>
      ) : indent > 0 ? (
        <span className="nav-twisty" />
      ) : null}
      <button type="button" className="row" style={{ flex: 1, minWidth: 0, textAlign: 'left' }} onClick={go} aria-current={active ? 'page' : undefined}>
        {dot ? <span className="nav-hash" style={{ color: colorHex(dot) }}>#</span> : icon ? <Icon name={icon} size={22} className={iconClass} /> : null}
        <span className="nav-label">{label}</span>
        {count ? <span className="nav-count">{count}</span> : null}
      </button>
      {menu && (
        <>
          <button ref={setAnchor} type="button" className="icon-btn nav-actions" aria-label={`Opções de ${label}`} onClick={() => setMenuOpen(true)}>
            <Icon name="more" size={16} />
          </button>
          {menuOpen && <Menu anchor={anchor} onClose={() => setMenuOpen(false)} items={menu} />}
        </>
      )}
    </div>
  );
}

function SectionHead({ title, open, toggle, onAdd, addLabel }: { title: string; open: boolean; toggle: () => void; onAdd?: () => void; addLabel?: string }) {
  return (
    <div className="nav-section-head">
      <button type="button" className="title" onClick={toggle} aria-expanded={open}>
        <span className={`nav-twisty${open ? ' open' : ''}`}><Icon name="chevron-right" size={14} /></span>
        {title}
      </button>
      {onAdd && (
        <button type="button" className="icon-btn" aria-label={addLabel} onClick={onAdd}>
          <Icon name="plus" size={16} />
        </button>
      )}
    </div>
  );
}

export function Sidebar() {
  const route = useRoute();
  const data = useData();
  const counts = useMemo(() => sidebarCounts(data), [data]);
  const tree = useMemo(() => projectTree(data.projects), [data.projects]);
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const inbox = inboxProject(data);

  const toggle = (key: string) => {
    const next = { ...collapsed, [key]: !collapsed[key] };
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
  };

  const favProjects = tree.filter((n) => n.project.favorite);
  const favLabels = data.labels.filter((l) => l.favorite).sort((a, b) => a.order - b.order);
  const favFilters = data.filters.filter((f) => f.favorite).sort((a, b) => a.order - b.order);
  const hasFavs = favProjects.length + favLabels.length + favFilters.length > 0;

  // Hide children of collapsed projects.
  const hidden = new Set<string>();
  const visibleTree = tree.filter((n) => {
    if (n.project.parentId && (hidden.has(n.project.parentId) || collapsed[n.project.parentId])) {
      hidden.add(n.project.id);
      return false;
    }
    return true;
  });
  const hasChildren = (id: string) => tree.some((n) => n.project.parentId === id);

  const dropToProject = (projectId: string) => (taskId: string) => actions.moveTask(taskId, { projectId, sectionId: null });
  const dropToday = (taskId: string) => {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;
    actions.updateTask(taskId, { due: { time: null, recurrence: null, text: 'hoje', ...task.due, date: todayFn() } });
  };

  return (
    <aside className="sidebar" aria-label="Navegação">
      <div className="sidebar-head">
        <div className="brand">
          <span className="avatar" aria-hidden="true">P</span>
          <span>Planner</span>
        </div>
        <button type="button" className="icon-btn" aria-label="Configurações" onClick={() => { navigate({ name: 'settings' }); uiActions.setSidebar(false); }}>
          <Icon name="settings" size={20} />
        </button>
      </div>
      <div className="sidebar-scroll">
        <NavItem route={route} to={{ name: 'inbox' }} icon="inbox" iconClass="nav-icon-inbox" label="Entrada" count={counts.inbox} onDropTask={dropToProject(inbox.id)} />
        <NavItem route={route} to={{ name: 'today' }} icon="today" iconClass="nav-icon-today" label="Hoje" count={counts.today} onDropTask={dropToday} />
        <NavItem route={route} to={{ name: 'upcoming' }} icon="upcoming" iconClass="nav-icon-upcoming" label="Em breve" />
        <NavItem route={route} to={{ name: 'filters-labels' }} icon="filters" iconClass="nav-icon-filters" label="Filtros e etiquetas" />

        {hasFavs && (
          <div className="nav-section">
            <SectionHead title="Favoritos" open={!collapsed.favorites} toggle={() => toggle('favorites')} />
            {!collapsed.favorites && (
              <>
                {favProjects.map(({ project }) => (
                  <NavItem key={project.id} route={route} to={{ name: 'project', id: project.id }} dot={project.color} label={project.name} count={counts.byProject.get(project.id)} menu={projectMenuItems(project)} onDropTask={dropToProject(project.id)} />
                ))}
                {favLabels.map((l) => (
                  <NavItem key={l.id} route={route} to={{ name: 'label', id: l.id }} icon="tag" label={l.name} menu={labelMenuItems(l)} />
                ))}
                {favFilters.map((f) => (
                  <NavItem key={f.id} route={route} to={{ name: 'filter', id: f.id }} icon="filters" label={f.name} menu={filterMenuItems(f)} />
                ))}
              </>
            )}
          </div>
        )}

        <div className="nav-section">
          <SectionHead title="Projetos" open={!collapsed.projects} toggle={() => toggle('projects')} onAdd={() => openProjectDialog()} addLabel="Adicionar projeto" />
          {!collapsed.projects &&
            visibleTree.map(({ project, depth }) => (
              <NavItem
                key={project.id}
                route={route}
                to={{ name: 'project', id: project.id }}
                dot={project.color}
                label={project.name}
                count={counts.byProject.get(project.id)}
                indent={depth}
                twisty={hasChildren(project.id) ? { open: !collapsed[project.id], toggle: () => toggle(project.id) } : undefined}
                menu={projectMenuItems(project)}
                onDropTask={dropToProject(project.id)}
              />
            ))}
          {!collapsed.projects && visibleTree.length === 0 && <p className="muted" style={{ padding: '4px 10px', fontSize: 13 }}>Nenhum projeto ainda.</p>}
        </div>

        <div className="nav-section">
          <NavItem route={route} to={{ name: 'productivity' }} icon="chart" label="Produtividade" />
          <NavItem route={route} to={{ name: 'completed' }} icon="check" label="Concluídas" />
          <NavItem route={route} to={{ name: 'activity' }} icon="activity" label="Atividade" />
        </div>
      </div>
    </aside>
  );
}
