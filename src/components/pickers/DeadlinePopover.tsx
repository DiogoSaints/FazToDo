import { Button, Popover } from '../ui';
import { Calendar } from './Calendar';
import { addDays, nextWeekday, today as todayStr } from '../../lib/dates';
import { useData } from '../../lib/store';
import '../../styles/pickers.css';

export function DeadlinePopover({ anchor, value, onSelect, onClose }: { anchor: HTMLElement | null; value: string | null; onSelect: (date: string | null) => void; onClose: () => void }) {
  const { settings } = useData();
  const pick = (d: string | null) => {
    onSelect(d);
    onClose();
  };
  const t = todayStr();
  const quick: Array<[string, string]> = [['Hoje', t], ['Amanhã', addDays(t, 1)], ['Próxima semana', nextWeekday(t, 1)]];
  return (
    <Popover anchor={anchor} onClose={onClose} className="pk" label="Prazo">
      <div className="pk-pad">
        <div className="pk-title">Prazo final</div>
        <div className="pk-chips">
          {quick.map(([label, d]) => (
            <button key={label} type="button" className="pk-chip" onClick={() => pick(d)}>{label}</button>
          ))}
        </div>
        <Calendar value={value} weekStartsOn={settings.weekStartsOn} onPick={pick} />
      </div>
      <div className="pk-footer">
        <Button variant="quiet" disabled={!value} onClick={() => pick(null)}>Remover prazo</Button>
      </div>
    </Popover>
  );
}
