import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'inbox' }
  | { name: 'today' }
  | { name: 'upcoming' }
  | { name: 'project'; id: string }
  | { name: 'label'; id: string }
  | { name: 'filter'; id: string }
  | { name: 'search'; q: string }
  | { name: 'filters-labels' }
  | { name: 'completed' }
  | { name: 'productivity' }
  | { name: 'activity' }
  | { name: 'settings' };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const [head, ...rest] = path.split('/');
  const arg = decodeURIComponent(rest.join('/'));
  switch (head) {
    case 'today': return { name: 'today' };
    case 'upcoming': return { name: 'upcoming' };
    case 'project': return arg ? { name: 'project', id: arg } : { name: 'inbox' };
    case 'label': return arg ? { name: 'label', id: arg } : { name: 'filters-labels' };
    case 'filter': return arg ? { name: 'filter', id: arg } : { name: 'filters-labels' };
    case 'search': return { name: 'search', q: arg };
    case 'filters-labels': return { name: 'filters-labels' };
    case 'completed': return { name: 'completed' };
    case 'productivity': return { name: 'productivity' };
    case 'activity': return { name: 'activity' };
    case 'settings': return { name: 'settings' };
    default: return { name: 'inbox' };
  }
}

export function routePath(r: Route): string {
  switch (r.name) {
    case 'project':
    case 'label':
    case 'filter':
      return `#/${r.name}/${encodeURIComponent(r.id)}`;
    case 'search':
      return `#/search/${encodeURIComponent(r.q)}`;
    default:
      return `#/${r.name}`;
  }
}

export function navigate(r: Route): void {
  const target = routePath(r);
  if (location.hash !== target) location.hash = target;
}

let cachedHash = '';
let cachedRoute: Route = parseRoute('');

function snapshot(): Route {
  if (location.hash !== cachedHash) {
    cachedHash = location.hash;
    cachedRoute = parseRoute(cachedHash);
  }
  return cachedRoute;
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (fn) => {
      window.addEventListener('hashchange', fn);
      return () => window.removeEventListener('hashchange', fn);
    },
    snapshot,
    () => cachedRoute,
  );
}

/** Key used for per-view display options (sort/group/show completed). */
export function viewKey(r: Route): string {
  switch (r.name) {
    case 'project':
    case 'label':
    case 'filter':
      return `${r.name}:${r.id}`;
    default:
      return r.name;
  }
}
