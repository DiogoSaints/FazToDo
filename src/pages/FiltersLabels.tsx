import { useMemo, useState } from 'react';
import '../styles/pages.css';
import { AppBar, Icon, Menu, useAnchor, type MenuItem } from '../components/ui';
import { filterMenuItems, labelMenuItems } from '../components/entityMenus';
import { openFilterDialog, openLabelDialog } from '../components/dialogs';
import { useData } from '../lib/store';
import { navigate } from '../lib/router';
import { colorHex } from '../lib/themes';

function Row({ icon, color, name, count, onOpen, items, label }: {
  icon: 'filters' | 'tag'; color: string; name: string; count?: number; onOpen: () => void; items: MenuItem[]; label: string;
}) {
  const [anchor, setAnchor] = useAnchor();
  const [open, setOpen] = useState(false);
  return (
    <li className="entity-row">
      <button type="button" className="entity-main" onClick={onOpen}>
        <Icon name={icon} size={18} style={{ color: colorHex(color) }} />
        <span className="entity-name">{name}</span>
        {count !== undefined && <span className="muted small">{count}</span>}
      </button>
      <button ref={setAnchor} type="button" className="icon-btn" aria-label={`Mais ações para ${label}`} onClick={() => setOpen(true)}>
        <Icon name="more" size={16} />
      </button>
      {open && <Menu anchor={anchor} items={items} onClose={() => setOpen(false)} label={`Ações de ${label}`} />}
    </li>
  );
}

export function FiltersLabels() {
  const data = useData();
  const labelCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of data.tasks) if (!t.completedAt) for (const l of t.labels) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  }, [data.tasks]);
  const filters = useMemo(() => [...data.filters].sort((a, b) => a.order - b.order), [data.filters]);
  const labels = useMemo(() => [...data.labels].sort((a, b) => a.order - b.order), [data.labels]);

  return (
    <div className="filters-labels">
      <AppBar title="Filtros e etiquetas" />
      <section className="entity-section">
        <div className="row-between">
          <h2>Filtros</h2>
          <button type="button" className="icon-btn" aria-label="Adicionar filtro" onClick={() => openFilterDialog()}><Icon name="plus" size={18} /></button>
        </div>
        {filters.length === 0 ? (
          <p className="muted empty-line">Crie filtros para ver exatamente as tarefas que importam, como “hoje | atrasadas”.</p>
        ) : (
          <ul>
            {filters.map((f) => (
              <Row key={f.id} icon="filters" color={f.color} name={f.name} label={f.name} onOpen={() => navigate({ name: 'filter', id: f.id })} items={filterMenuItems(f)} />
            ))}
          </ul>
        )}
      </section>
      <section className="entity-section">
        <div className="row-between">
          <h2>Etiquetas</h2>
          <button type="button" className="icon-btn" aria-label="Adicionar etiqueta" onClick={() => openLabelDialog()}><Icon name="plus" size={18} /></button>
        </div>
        {labels.length === 0 ? (
          <p className="muted empty-line">Use etiquetas para agrupar tarefas de diferentes projetos, como @casa ou @espera.</p>
        ) : (
          <ul>
            {labels.map((l) => (
              <Row key={l.id} icon="tag" color={l.color} name={l.name} label={l.name} count={labelCounts.get(l.id) ?? 0} onOpen={() => navigate({ name: 'label', id: l.id })} items={labelMenuItems(l)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
