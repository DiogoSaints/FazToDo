import { Icon, Popover } from '../ui';
import { PRIORITY_COLORS } from '../../lib/themes';
import type { Priority } from '../../lib/types';
import '../../styles/pickers.css';

const PRIORITIES: Priority[] = [1, 2, 3, 4];

export function PriorityPopover({ anchor, value, onSelect, onClose }: { anchor: HTMLElement | null; value: Priority; onSelect: (p: Priority) => void; onClose: () => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} className="pk" label="Prioridade">
      <ul className="pk-list" role="listbox" aria-label="Prioridade">
        {PRIORITIES.map((p) => (
          <li key={p} role="none">
            <button
              type="button" role="option" aria-selected={p === value} className="pk-item"
              onClick={() => {
                onSelect(p);
                onClose();
              }}
            >
              <Icon name="flag-fill" size={24} style={{ color: PRIORITY_COLORS[p].main }} />
              <span className="pk-grow">Prioridade {p}</span>
              {p === value && <Icon name="check" size={24} />}
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}
