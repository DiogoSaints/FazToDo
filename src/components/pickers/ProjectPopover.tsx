import { useMemo, useState } from 'react';
import { Icon, Popover } from '../ui';
import { useData } from '../../lib/store';
import { fold } from '../../lib/quickadd';
import { colorHex } from '../../lib/themes';
import type { Project } from '../../lib/types';
import '../../styles/pickers.css';

interface Row {
  key: string;
  project: Project;
  sectionId: string | null;
  label: string;
  depth: number;
  checked: boolean;
}

export function ProjectPopover({ anchor, projectId, sectionId, onSelect, onClose }: {
  anchor: HTMLElement | null;
  projectId: string;
  sectionId: string | null;
  onSelect: (projectId: string, sectionId: string | null) => void;
  onClose: () => void;
}) {
  const { projects, sections } = useData();
  const [query, setQuery] = useState('');
  const q = fold(query.trim());

  const rows = useMemo(() => {
    const active = projects.filter((p) => !p.archived);
    const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
    const out: Row[] = [];
    const sectionRows = (p: Project, depth: number) =>
      sections.filter((s) => s.projectId === p.id).sort(byOrder).map((s): Row => ({
        key: `${p.id}/${s.id}`, project: p, sectionId: s.id, label: s.name, depth: depth + 1,
        checked: p.id === projectId && s.id === sectionId,
      }));
    const walk = (parentId: string | null, depth: number) => {
      const level = active.filter((p) => (p.parentId ?? null) === parentId && !(parentId === null && p.inbox)).sort(byOrder);
      for (const p of level) {
        out.push({ key: p.id, project: p, sectionId: null, label: p.name, depth, checked: p.id === projectId && sectionId === null });
        if (p.id === projectId) out.push(...sectionRows(p, depth));
        walk(p.id, depth + 1);
      }
    };
    const inbox = active.find((p) => p.inbox);
    if (inbox) {
      out.push({ key: inbox.id, project: inbox, sectionId: null, label: inbox.name, depth: 0, checked: inbox.id === projectId && sectionId === null });
      if (inbox.id === projectId) out.push(...sectionRows(inbox, 0));
    }
    walk(null, 0);
    // Projects whose parent is archived would otherwise vanish.
    const seen = new Set(out.map((r) => r.project.id));
    for (const p of active.filter((x) => !seen.has(x.id)).sort(byOrder)) {
      out.push({ key: p.id, project: p, sectionId: null, label: p.name, depth: 0, checked: p.id === projectId && sectionId === null });
    }
    if (!q) return out;
    const all = [...out.filter((r) => r.sectionId === null)];
    for (const s of sections) {
      const p = active.find((x) => x.id === s.projectId);
      if (p && !out.some((r) => r.key === `${p.id}/${s.id}`)) {
        all.push({ key: `${p.id}/${s.id}`, project: p, sectionId: s.id, label: s.name, depth: 1, checked: p.id === projectId && s.id === sectionId });
      } else if (p) all.push(out.find((r) => r.key === `${p.id}/${s.id}`)!);
    }
    return all
      .filter((r) => fold(r.sectionId ? `${r.project.name} ${r.label}` : r.label).includes(q))
      .map((r) => ({ ...r, depth: 0, label: r.sectionId ? `${r.project.name} / ${r.label}` : r.label }));
  }, [projects, sections, projectId, sectionId, q]);

  const choose = (r: Row) => {
    onSelect(r.project.id, r.sectionId);
    onClose();
  };

  return (
    <Popover anchor={anchor} onClose={onClose} className="pk" label="Projeto">
      <div className="pk-pad">
        <input
          className="input" placeholder="Buscar projeto" aria-label="Buscar projeto" value={query} autoFocus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && rows[0]) {
              e.preventDefault();
              choose(rows[0]);
            }
          }}
        />
      </div>
      <ul className="pk-list pk-scroll" role="listbox" aria-label="Projetos">
        {rows.map((r) => (
          <li key={r.key} role="none">
            <button type="button" role="option" aria-selected={r.checked} className="pk-item" style={{ paddingLeft: 10 + r.depth * 16 }} onClick={() => choose(r)}>
              {r.sectionId ? (
                <Icon name="list" size={14} className="pk-muted" />
              ) : r.project.inbox ? (
                <Icon name="inbox" size={16} className="pk-muted" />
              ) : (
                <span className="pk-hash" style={{ color: colorHex(r.project.color) }}>#</span>
              )}
              <span className="pk-grow pk-ellipsis">{r.label}</span>
              {r.checked && <Icon name="check" size={15} />}
            </button>
          </li>
        ))}
        {!rows.length && <li className="pk-empty">Nenhum projeto encontrado</li>}
      </ul>
    </Popover>
  );
}
