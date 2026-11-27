import { useState } from 'react';
import { Button, Icon, Menu, Popover, useAnchor, type IconName, type MenuItem } from '../ui';
import { Calendar } from './Calendar';
import { addDays, formatDuration, formatRelativeDate, formatTime, nextWeekday, today as todayStr, weekday, weekdayShort } from '../../lib/dates';
import { parseQuickAdd } from '../../lib/quickadd';
import { describeRecurrence, WEEKDAYS_ONLY } from '../../lib/recurrence';
import { useData } from '../../lib/store';
import type { Due, Recurrence } from '../../lib/types';
import '../../styles/pickers.css';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const UNIT_LABELS: Record<Recurrence['unit'], [string, string]> = { day: ['dia', 'dias'], week: ['semana', 'semanas'], month: ['mês', 'meses'], year: ['ano', 'anos'] };

const PRESETS: Array<{ label: string; rec: Recurrence | null }> = [
  { label: 'Nenhuma', rec: null },
  { label: 'Todo dia', rec: { unit: 'day', interval: 1, fromCompletion: false } },
  { label: 'Todo dia útil', rec: { unit: 'week', interval: 1, weekdays: WEEKDAYS_ONLY, fromCompletion: false } },
  { label: 'Toda semana', rec: { unit: 'week', interval: 1, fromCompletion: false } },
  { label: 'Todo mês', rec: { unit: 'month', interval: 1, fromCompletion: false } },
  { label: 'Todo ano', rec: { unit: 'year', interval: 1, fromCompletion: false } },
];

const sameWeekdays = (a?: number[], b?: number[]) => (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((x) => b?.includes(x));

function matchesPreset(rec: Recurrence | null, p: Recurrence | null): boolean {
  if (!rec || !p) return rec === p;
  return rec.unit === p.unit && rec.interval === p.interval && !rec.fromCompletion && !rec.endDate && rec.monthDay === undefined && sameWeekdays(rec.weekdays, p.weekdays);
}

function dueText(date: string, time: string | null, rec: Recurrence | null): string {
  const base = rec ? describeRecurrence(rec, date) : formatRelativeDate(date);
  return `${base.toLowerCase()}${time ? ` ${Number(time.slice(0, 2))}:${time.slice(3)}` : ''}`;
}

function CustomRecurrence({ initial, date, weekStartsOn, onApply, onBack }: { initial: Recurrence; date: string; weekStartsOn: 0 | 1; onApply: (r: Recurrence) => void; onBack: () => void }) {
  const [rec, setRec] = useState<Recurrence>({ ...initial, weekdays: initial.weekdays?.length ? initial.weekdays : [weekday(date)] });
  const patch = (p: Partial<Recurrence>) => setRec((r) => ({ ...r, ...p }));
  const order = Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);
  const toggle = (wd: number) => {
    const cur = rec.weekdays ?? [];
    const next = cur.includes(wd) ? cur.filter((x) => x !== wd) : [...cur, wd];
    if (next.length) patch({ weekdays: next });
  };
  return (
    <div className="pk-pad pk-custom-rec">
      <div className="pk-title">Repetição personalizada</div>
      <div className="pk-row">
        <span>A cada</span>
        <input
          type="number" min={1} max={999} className="input pk-num" aria-label="Intervalo" value={rec.interval}
          onChange={(e) => patch({ interval: Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1)) })}
        />
        <select className="select" aria-label="Unidade" value={rec.unit} onChange={(e) => patch({ unit: e.target.value as Recurrence['unit'] })}>
          {(Object.keys(UNIT_LABELS) as Recurrence['unit'][]).map((u) => (
            <option key={u} value={u}>{UNIT_LABELS[u][rec.interval === 1 ? 0 : 1]}</option>
          ))}
        </select>
      </div>
      {rec.unit === 'week' && (
        <div className="pk-wds" role="group" aria-label="Dias da semana">
          {order.map((wd) => (
            <button key={wd} type="button" className={`pk-wd${rec.weekdays?.includes(wd) ? ' on' : ''}`} aria-pressed={!!rec.weekdays?.includes(wd)} aria-label={weekdayShort(wd)} onClick={() => toggle(wd)}>
              {weekdayShort(wd).charAt(0).toUpperCase()}
            </button>
          ))}
        </div>
      )}
      <div className="pk-row">
        <span>Termina</span>
        <select className="select" aria-label="Término" value={rec.endDate === undefined ? 'never' : 'date'} onChange={(e) => patch({ endDate: e.target.value === 'never' ? undefined : (rec.endDate ?? addDays(date, 30)) })}>
          <option value="never">nunca</option>
          <option value="date">em data</option>
        </select>
        {rec.endDate !== undefined && (
          <input type="date" className="input" aria-label="Data final" value={rec.endDate} onChange={(e) => e.target.value && patch({ endDate: e.target.value })} />
        )}
      </div>
      <label className="pk-check">
        <input type="checkbox" checked={rec.fromCompletion} onChange={(e) => patch({ fromCompletion: e.target.checked })} />
        <span>Contar a partir da conclusão</span>
      </label>
      <div className="pk-footer-inline">
        <Button variant="quiet" onClick={onBack}>Voltar</Button>
        <Button variant="primary" onClick={() => onApply({ ...rec, weekdays: rec.unit === 'week' ? rec.weekdays : undefined })}>Aplicar</Button>
      </div>
    </div>
  );
}

export function DatePopover({ anchor, due, duration, onSelect, onClose }: {
  anchor: HTMLElement | null;
  due: Due | null;
  duration: number | null;
  onSelect: (due: Due | null, duration: number | null) => void;
  onClose: () => void;
}) {
  const { settings } = useData();
  const h24 = settings.timeFormat24h;
  const t = todayStr();
  const [date, setDate] = useState<string | null>(due?.date ?? null);
  const [time, setTime] = useState<string | null>(due?.time ?? null);
  const [rec, setRec] = useState<Recurrence | null>(due?.recurrence ?? null);
  const [dur, setDur] = useState<number | null>(duration);
  const [text, setText] = useState('');
  /** Set while the staged values come verbatim from the typed phrase, so Due.text matches parseQuickAdd. */
  const [typedText, setTypedText] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);
  const [repeatAnchor, setRepeatAnchor] = useAnchor();
  const [repeatOpen, setRepeatOpen] = useState(false);

  const parsed = text.trim() ? parseQuickAdd(text) : null;
  const effDate = date ?? t;

  const build = (over: { date?: string; time?: string | null; rec?: Recurrence | null } = {}): Due => {
    const d = over.date ?? effDate;
    const tm = over.time !== undefined ? over.time : time;
    const r = over.rec !== undefined ? over.rec : rec;
    return { date: d, time: tm, recurrence: r, text: typedText ?? dueText(d, tm, r) };
  };
  const finish = (d: Due | null, du: number | null) => {
    onSelect(d, d?.time ? du : null);
    onClose();
  };
  const confirm = () => finish(date || time || rec ? build() : null, dur);
  const pickDate = (d: string) => {
    setTypedText(null);
    setDate(d);
    finish({ date: d, time, recurrence: rec, text: dueText(d, time, rec) }, dur);
  };
  const stage = (fn: () => void) => {
    setTypedText(null);
    fn();
  };

  const onType = (value: string) => {
    setText(value);
    const p = value.trim() ? parseQuickAdd(value) : null;
    if (!p?.due) return;
    setDate(p.due.date);
    setTime(p.due.time);
    setRec(p.due.recurrence);
    if (p.duration !== null) setDur(p.duration);
    setTypedText(p.due.text);
  };

  const preview = (d: Due) => {
    const when = d.recurrence ? describeRecurrence(d.recurrence, d.date) : formatRelativeDate(d.date);
    return `${when}${d.time ? ` às ${formatTime(d.time, h24)}` : ''}`;
  };

  // Icons and tints follow the app's schedule colors (today green, tomorrow orange, weekend blue, next week purple).
  const quick: Array<{ label: string; icon: IconName; date: string; tint: string }> = [
    { label: 'Hoje', icon: 'today', date: t, tint: 'var(--due-today)' },
    { label: 'Amanhã', icon: 'sun', date: addDays(t, 1), tint: 'var(--due-tomorrow)' },
    ...(weekday(t) >= 1 && weekday(t) <= 3 ? [{ label: 'Mais tarde esta semana', icon: 'clock' as IconName, date: addDays(t, 2), tint: 'var(--fg-muted)' }] : []),
    { label: 'Este fim de semana', icon: 'weekend', date: nextWeekday(t, 6), tint: '#246fe0' },
    { label: 'Próxima semana', icon: 'postpone', date: nextWeekday(t, 1), tint: 'var(--due-week)' },
  ];

  const repeatItems: MenuItem[] = [
    ...PRESETS.map((p): MenuItem => ({
      label: p.label,
      checked: matchesPreset(rec, p.rec),
      onClick: () => stage(() => setRec(p.rec)),
    })),
    { label: 'Personalizado…', checked: !!rec && !PRESETS.some((p) => matchesPreset(rec, p.rec)), onClick: () => setCustom(true) },
  ];

  return (
    <Popover anchor={anchor} onClose={onClose} className="pk pk-date" label="Data">
      {custom ? (
        <CustomRecurrence
          initial={rec ?? { unit: 'day', interval: 1, fromCompletion: false }}
          date={effDate}
          weekStartsOn={settings.weekStartsOn}
          onBack={() => setCustom(false)}
          onApply={(r) => {
            stage(() => setRec(r));
            setDate((d) => d ?? t);
            setCustom(false);
          }}
        />
      ) : (
        <>
          <div className="pk-pad pk-nl">
            <input
              className="input" placeholder="Digite uma data, ex.: amanhã 9h" aria-label="Data em linguagem natural"
              value={text} autoFocus={!window.matchMedia('(max-width: 720px)').matches}
              onChange={(e) => onType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!parsed || parsed.due) confirm();
                }
              }}
            />
            {parsed && (
              <div className={`pk-preview${parsed.due ? '' : ' none'}`} aria-live="polite">
                <Icon name={parsed.due?.recurrence ? 'repeat' : 'calendar'} size={14} />
                {parsed.due ? preview(parsed.due) + (parsed.duration ? ` · ${formatDuration(parsed.duration)}` : '') : 'Data não reconhecida'}
              </div>
            )}
          </div>

          <ul className="pk-list" aria-label="Atalhos de data">
            {quick.map((q) => (
              <li key={q.label}>
                <button type="button" className="pk-item" onClick={() => pickDate(q.date)}>
                  <Icon name={q.icon} size={24} style={{ color: q.tint }} />
                  <span className="pk-grow">{q.label}</span>
                  <span className="pk-hint">{weekdayShort(weekday(q.date))}</span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button" className="pk-item"
                onClick={() => {
                  onSelect(null, null);
                  onClose();
                }}
              >
                <Icon name="x" size={24} className="pk-muted" />
                <span className="pk-grow">Sem data</span>
              </button>
            </li>
          </ul>

          <div className="pk-pad">
            <Calendar value={date} weekStartsOn={settings.weekStartsOn} onPick={pickDate} />
          </div>

          <div className="pk-pad pk-opts">
            {time === null ? (
              <button type="button" className="pk-opt" onClick={() => stage(() => setTime('09:00'))}>
                <Icon name="clock" size={16} className="pk-muted" />
                <span className="pk-grow">Adicionar horário</span>
              </button>
            ) : (
              <div className="pk-opt">
                <Icon name="clock" size={16} className="pk-muted" />
                <input type="time" className="input pk-time" aria-label="Horário" value={time} onChange={(e) => e.target.value && stage(() => setTime(e.target.value))} />
                <select className="select pk-dur" aria-label="Duração" value={dur ?? ''} onChange={(e) => setDur(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Duração</option>
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>{formatDuration(m)}</option>
                  ))}
                  {dur !== null && !DURATIONS.includes(dur) && <option value={dur}>{formatDuration(dur)}</option>}
                </select>
                <button type="button" className="icon-btn" aria-label="Sem horário" title="Sem horário" onClick={() => stage(() => { setTime(null); setDur(null); })}>
                  <Icon name="x" size={15} />
                </button>
              </div>
            )}
            <button ref={setRepeatAnchor} type="button" className="pk-opt" aria-haspopup="menu" onClick={() => setRepeatOpen(true)}>
              <Icon name="repeat" size={16} className="pk-muted" />
              <span className="pk-grow">Repetir</span>
              <span className="pk-hint pk-ellipsis">{rec ? describeRecurrence(rec, effDate) : 'Nenhuma'}</span>
            </button>
          </div>

          <div className="pk-footer">
            <Button
              variant="quiet"
              onClick={() => {
                onSelect(null, null);
                onClose();
              }}
            >
              Limpar
            </Button>
            <Button variant="primary" onClick={confirm}>Confirmar</Button>
          </div>
          {repeatOpen && <Menu anchor={repeatAnchor} onClose={() => setRepeatOpen(false)} items={repeatItems} label="Repetir" />}
        </>
      )}
    </Popover>
  );
}
