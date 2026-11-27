import { useEffect, useRef, useState } from 'react';
import { Celebration, Toasts, UrgentOverlay } from './components/Overlays';
import { DialogsHost } from './components/dialogs';
import { QuickAddDialog } from './components/QuickAddDialog';
import { Sidebar } from './components/Sidebar';
import { TaskDetail } from './components/TaskDetail';
import { AppBar, ConfirmHost, Icon, type IconName } from './components/ui';
import { today } from './lib/dates';
import { startReminderEngine } from './lib/reminders';
import { navigate, useRoute, type Route } from './lib/router';
import { actions, inboxProject, uiActions, useData, useUI } from './lib/store';
import { applyTheme, resolveTheme } from './lib/themes';
import { Activity } from './pages/Activity';
import { FiltersLabels } from './pages/FiltersLabels';
import { Productivity } from './pages/Productivity';
import { Settings } from './pages/Settings';
import { ListView } from './views/ListView';
import { UpcomingView } from './views/UpcomingView';
import './styles/base.css';

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

interface NavTab {
  name: string;
  label: string;
  icon: IconName;
  activeIcon: IconName;
  to?: Route;
  active: (r: Route) => boolean;
}

const NAV: NavTab[] = [
  { name: 'today', label: 'Hoje', icon: 'today', activeIcon: 'today-fill', to: { name: 'today' }, active: (r) => r.name === 'today' },
  { name: 'upcoming', label: 'Em breve', icon: 'upcoming', activeIcon: 'upcoming-fill', to: { name: 'upcoming' }, active: (r) => r.name === 'upcoming' },
  { name: 'search', label: 'Buscar', icon: 'search', activeIcon: 'search', to: { name: 'search', q: '' }, active: (r) => r.name === 'search' },
  { name: 'browse', label: 'Navegar', icon: 'browse', activeIcon: 'browse', active: () => false },
];

function RoutedView({ route }: { route: Route }) {
  switch (route.name) {
    case 'upcoming': return <UpcomingView />;
    case 'filters-labels': return <FiltersLabels />;
    case 'productivity': return <Productivity />;
    case 'activity': return <Activity />;
    case 'settings': return <Settings />;
    default: return <ListView />;
  }
}

export function App() {
  const route = useRoute();
  const data = useData();
  const ui = useUI();
  const searchRef = useRef<HTMLInputElement>(null);
  const [day, setDay] = useState(today());
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);

  // Theme (follows the OS when set to "auto").
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => applyTheme(resolveTheme(data.settings.theme, prefersDark)), [data.settings.theme, prefersDark]);

  // Reminders + once-a-day housekeeping; re-render at midnight so "Hoje" rolls over.
  useEffect(() => startReminderEngine(), []);
  useEffect(() => {
    actions.dailyMaintenance();
    const timer = setInterval(() => {
      const t = today();
      setDay((prev) => (prev === t ? prev : t));
    }, 30_000);
    return () => clearInterval(timer);
  }, [day]);

  // PWA shortcut: /#/inbox?add=1
  useEffect(() => {
    if (location.hash.includes('add=1')) {
      history.replaceState(null, '', location.hash.replace(/\?add=1/, ''));
      uiActions.openQuickAdd();
    }
  }, []);

  // Close the mobile drawer on navigation.
  useEffect(() => uiActions.setSidebar(false), [route]);

  const quickAddContext = () => {
    if (route.name === 'project') return { projectId: route.id };
    if (route.name === 'today') return { dueDate: today() };
    if (route.name === 'inbox') return { projectId: inboxProject(data).id };
    return {};
  };

  // Keyboard shortcuts (q/a add, / search, m menu, g+i/t/u/p/s go-to).
  const gPending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('.modal-backdrop, .popover')) return;
      if (gPending.current !== undefined) {
        clearTimeout(gPending.current);
        gPending.current = undefined;
        const map: Record<string, Route> = {
          i: { name: 'inbox' }, t: { name: 'today' }, u: { name: 'upcoming' }, p: { name: 'productivity' }, s: { name: 'settings' }, f: { name: 'filters-labels' },
        };
        const target = map[e.key.toLowerCase()];
        if (target) {
          e.preventDefault();
          navigate(target);
        }
        return;
      }
      switch (e.key) {
        case 'q':
        case 'a':
          e.preventDefault();
          uiActions.openQuickAdd(quickAddContext());
          break;
        case '/':
          e.preventDefault();
          searchRef.current?.focus();
          break;
        case 'm':
          e.preventDefault();
          uiActions.setSidebar(!ui.sidebarOpen);
          break;
        case 'g':
          gPending.current = setTimeout(() => (gPending.current = undefined), 1200);
          break;
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const showFab = ['inbox', 'today', 'upcoming', 'project', 'label', 'filter'].includes(route.name);
  const todayCount = data.tasks.filter((t) => !t.completedAt && t.due && t.due.date <= day).length;

  return (
    <div className={`app${ui.sidebarOpen ? ' sidebar-open' : ''}`}>
      <Sidebar />
      {ui.sidebarOpen && <div className="scrim" onClick={() => uiActions.setSidebar(false)} />}
      <main className="main">
        {route.name === 'search' && (
          <AppBar
            back={() => navigate({ name: 'today' })}
            title={
              <span className="search-field">
                <input
                  ref={searchRef}
                  autoFocus
                  type="search"
                  placeholder="Pesquisar tarefas, projetos…"
                  aria-label="Pesquisar"
                  value={route.q}
                  onChange={(e) => navigate({ name: 'search', q: e.target.value })}
                />
              </span>
            }
          />
        )}
        <div className="page">
          <div className="page-inner">
            <RoutedView route={route} />
          </div>
        </div>
        <nav className="bottom-nav" aria-label="Principal">
          {NAV.map((n) => (
            <button key={n.label} type="button" className={n.active(route) ? 'active' : ''} onClick={() => (n.to ? navigate(n.to) : uiActions.setSidebar(true))}>
              <span className="bn-icon">
                <Icon name={n.active(route) ? n.activeIcon : n.icon} size={24} />
                {n.name === 'today' && todayCount > 0 && <span className="bn-count">{todayCount}</span>}
              </span>
              {n.label}
            </button>
          ))}
        </nav>
      </main>
      {showFab && (
        <button type="button" className="fab" aria-label="Adicionar tarefa" onClick={() => uiActions.openQuickAdd(quickAddContext())}>
          <Icon name="plus" size={28} />
        </button>
      )}
      <QuickAddDialog />
      <TaskDetail />
      <DialogsHost />
      <ConfirmHost />
      <Celebration />
      <UrgentOverlay />
      <Toasts />
    </div>
  );
}
