import { useMemo, useState } from 'react';
import { Icon } from '../ui';
import { addDays, capitalize, monthLong, parseDate, today as todayStr, toDateStr, weekdayShort } from '../../lib/dates';

/** Month grid shared by the date and deadline pickers. Past days are dimmed but selectable. */
export function Calendar({ value, weekStartsOn, onPick }: { value: string | null; weekStartsOn: 0 | 1; onPick: (date: string) => void }) {
  const todayS = todayStr();
  const base = parseDate(value ?? todayS);
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });

  const days = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const lead = (first.getDay() - weekStartsOn + 7) % 7;
    const start = addDays(toDateStr(first), -lead);
    const count = Math.ceil((lead + new Date(view.y, view.m + 1, 0).getDate()) / 7) * 7;
    return Array.from({ length: count }, (_, i) => addDays(start, i));
  }, [view, weekStartsOn]);

  const shift = (n: number) => setView((v) => {
    const d = new Date(v.y, v.m + n, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  return (
    <div className="pk-cal">
      <div className="pk-cal-head">
        <strong>{capitalize(monthLong(view.m))} {view.y}</strong>
        <span className="pk-cal-nav">
          <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => shift(-1)}><Icon name="chevron-left" size={16} /></button>
          <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => shift(1)}><Icon name="chevron-right" size={16} /></button>
        </span>
      </div>
      <div className="pk-cal-grid" role="grid">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pk-cal-wd" aria-hidden="true">{weekdayShort((weekStartsOn + i) % 7).charAt(0).toUpperCase()}</span>
        ))}
        {days.map((d) => {
          const cls = ['pk-cal-day'];
          if (parseDate(d).getMonth() !== view.m) cls.push('other');
          if (d < todayS) cls.push('past');
          if (d === todayS) cls.push('today');
          if (d === value) cls.push('selected');
          return (
            <button key={d} type="button" className={cls.join(' ')} aria-pressed={d === value} aria-label={d} onClick={() => onPick(d)}>
              {parseDate(d).getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
