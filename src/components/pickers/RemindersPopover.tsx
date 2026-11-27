import { useState } from 'react';
import { Button, Icon, Popover } from '../ui';
import { actions, useData } from '../../lib/store';
import { formatRelativeDate, formatTime, parseLocalDateTime, toLocalDateTime, now } from '../../lib/dates';
import { notificationsSupported, relativeReminderLabel, requestNotificationPermission } from '../../lib/reminders';
import type { Reminder } from '../../lib/types';
import '../../styles/pickers.css';

const PRESETS: Array<[number, string]> = [
  [0, 'Na hora'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [1440, '1 dia antes'],
];

export function RemindersPopover({ anchor, taskId, onClose }: { anchor: HTMLElement | null; taskId: string; onClose: () => void }) {
  const { tasks, settings } = useData();
  const task = tasks.find((t) => t.id === taskId);
  const [urgent, setUrgent] = useState(false);
  const [custom, setCustom] = useState(() => toLocalDateTime(new Date(now().getTime() + 3600_000)));
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => (notificationsSupported() ? Notification.permission : 'unsupported'));
  if (!task) return null;

  const h24 = settings.timeFormat24h;
  const describe = (r: Reminder) => {
    if (r.kind === 'relative') return relativeReminderLabel(r.minutes ?? 0);
    const d = parseLocalDateTime(r.at ?? '');
    const date = toLocalDateTime(d).slice(0, 10);
    return `${formatRelativeDate(date)} às ${formatTime(toLocalDateTime(d).slice(11), h24)}`;
  };
  const toggleUrgent = (r: Reminder) => {
    actions.removeReminder(taskId, r.id);
    actions.addReminder(taskId, { kind: r.kind, minutes: r.minutes, at: r.at, urgent: !r.urgent });
  };
  const enable = async () => {
    const p = await requestNotificationPermission();
    setPermission(p);
    if (p === 'granted') actions.updateSettings({ notifications: true });
  };
  const hasTime = !!task.due?.time;
  const auto = settings.defaultReminderMinutes;

  return (
    <Popover anchor={anchor} onClose={onClose} className="pk" label="Lembretes">
      <div className="pk-pad">
        <div className="pk-title">Lembretes</div>
        {task.reminders.length > 0 && (
          <ul className="pk-rem-list">
            {task.reminders.map((r) => (
              <li key={r.id} className="pk-rem">
                <Icon name="bell" size={15} className="pk-muted" />
                <span className="pk-grow">{describe(r)}</span>
                <button
                  type="button" className={`icon-btn${r.urgent ? ' pk-urgent' : ''}`} aria-pressed={r.urgent}
                  aria-label={r.urgent ? 'Remover urgência' : 'Marcar como urgente'} title="Urgente" onClick={() => toggleUrgent(r)}
                >
                  <Icon name="zap" size={15} />
                </button>
                <button type="button" className="icon-btn" aria-label="Excluir lembrete" onClick={() => actions.removeReminder(taskId, r.id)}>
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {auto !== null && hasTime && (
          <p className="pk-note">Lembrete automático: {relativeReminderLabel(auto).toLowerCase()} (configurações).</p>
        )}
        {!hasTime && <p className="pk-note">Lembretes relativos exigem uma data com horário na tarefa.</p>}

        <label className="pk-check">
          <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          <span>Urgente (alerta em tela cheia)</span>
        </label>

        <div className="pk-chips">
          {PRESETS.map(([m, label]) => (
            <button
              key={m} type="button" className="pk-chip" disabled={!hasTime}
              onClick={() => actions.addReminder(taskId, { kind: 'relative', minutes: m, urgent })}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pk-custom">
          <input type="datetime-local" className="input" aria-label="Data e hora do lembrete" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <Button variant="ghost" disabled={!custom} onClick={() => actions.addReminder(taskId, { kind: 'absolute', at: custom, urgent })}>Adicionar</Button>
        </div>

        {permission !== 'granted' && (
          <div className="pk-notify">
            {permission === 'unsupported' ? (
              <p className="pk-note">Este navegador não oferece notificações.</p>
            ) : permission === 'denied' ? (
              <p className="pk-note">Notificações bloqueadas. Libere nas permissões do site para receber lembretes.</p>
            ) : (
              <>
                <p className="pk-note">Ative as notificações para ser avisado quando um lembrete disparar.</p>
                <Button variant="primary" onClick={enable}>Ativar notificações</Button>
              </>
            )}
          </div>
        )}
      </div>
    </Popover>
  );
}
