import { useMemo, useState } from 'react';
import { Icon, Popover } from '../ui';
import { actions, useData } from '../../lib/store';
import { fold } from '../../lib/quickadd';
import { colorHex } from '../../lib/themes';
import '../../styles/pickers.css';

export function LabelsPopover({ anchor, selected, onChange, onClose }: { anchor: HTMLElement | null; selected: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const { labels } = useData();
  const [query, setQuery] = useState('');
  const q = fold(query.trim().replace(/^@/, ''));
  const shown = useMemo(
    () => [...labels].sort((a, b) => a.order - b.order).filter((l) => !q || fold(l.name).includes(q)),
    [labels, q],
  );
  const name = query.trim().replace(/^@/, '');
  const canCreate = !!name && !/\s/.test(name) && !labels.some((l) => fold(l.name) === fold(name));

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const create = () => {
    const l = actions.addLabel(name);
    if (!l) return;
    onChange([...selected, l.id]);
    setQuery('');
  };

  return (
    <Popover anchor={anchor} onClose={onClose} className="pk" label="Etiquetas">
      <div className="pk-pad">
        <input
          className="input" placeholder="Buscar ou criar etiqueta" aria-label="Buscar etiqueta" value={query} autoFocus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (shown.length) toggle(shown[0].id);
            else if (canCreate) create();
          }}
        />
      </div>
      <ul className="pk-list pk-scroll" role="listbox" aria-multiselectable="true" aria-label="Etiquetas">
        {shown.map((l) => {
          const on = selected.includes(l.id);
          return (
            <li key={l.id} role="none">
              <button type="button" role="option" aria-selected={on} className="pk-item" onClick={() => toggle(l.id)}>
                <Icon name="tag" size={16} style={{ color: colorHex(l.color) }} />
                <span className="pk-grow pk-ellipsis">{l.name}</span>
                <span className={`pk-box${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
              </button>
            </li>
          );
        })}
        {canCreate && (
          <li role="none">
            <button type="button" className="pk-item" onClick={create}>
              <Icon name="plus" size={16} />
              <span className="pk-grow pk-ellipsis">Criar etiqueta “{name}”</span>
            </button>
          </li>
        )}
        {!shown.length && !canCreate && <li className="pk-empty">Nenhuma etiqueta encontrada</li>}
      </ul>
    </Popover>
  );
}
