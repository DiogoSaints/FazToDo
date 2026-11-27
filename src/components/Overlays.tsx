import { useEffect } from 'react';
import { playGoal, stopAlarm } from '../lib/sound';
import { snoozeReminder } from '../lib/reminders';
import { actions, uiActions, useUI } from '../lib/store';
import { KARMA_RULES } from '../lib/karma';
import { Button, Icon, Modal } from './ui';

export function Toasts() {
  const { toasts } = useUI();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.message}</span>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                t.undo?.();
                uiActions.dismissToast(t.id);
              }}
            >
              Desfazer
            </button>
          )}
          <button type="button" className="toast-x" aria-label="Fechar" onClick={() => uiActions.dismissToast(t.id)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Celebration() {
  const { celebration } = useUI();
  useEffect(() => {
    if (celebration) playGoal();
  }, [celebration]);
  if (!celebration) return null;
  const daily = celebration === 'daily';
  return (
    <Modal onClose={() => uiActions.celebrate(null)} label="Objetivo alcançado">
      <div className="celebrate">
        <div className="big" aria-hidden="true">🎉</div>
        <h2 className="dialog-title">{daily ? 'Objetivo diário alcançado!' : 'Objetivo semanal alcançado!'}</h2>
        <p className="dialog-text">
          Você ganhou +{daily ? KARMA_RULES.dailyGoal : KARMA_RULES.weeklyGoal} de Karma. Continue assim!
        </p>
      </div>
      <div className="dialog-actions">
        <Button variant="primary" onClick={() => uiActions.celebrate(null)} autoFocus>Continuar</Button>
      </div>
    </Modal>
  );
}

/** Full-screen alert for reminders flagged "urgente". */
export function UrgentOverlay() {
  const { urgent } = useUI();
  const current = urgent[0];
  if (!current) return null;
  const finish = () => {
    uiActions.dismissUrgent(current.taskId);
    if (urgent.length <= 1) stopAlarm();
  };
  return (
    <div className="urgent-overlay" role="alertdialog" aria-label="Lembretes urgentes">
      <div className="urgent-card">
        <div style={{ fontSize: 48 }} aria-hidden="true">⏰</div>
        <h2>{current.content}</h2>
        <p>Lembretes urgentes</p>
        <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => { actions.completeTask(current.taskId); finish(); }}>Concluir</button>
          <button type="button" className="btn" onClick={() => { snoozeReminder(current.taskId, 10); finish(); }}>Adiar 10 min</button>
          <button type="button" className="btn" onClick={finish}>Dispensar</button>
        </div>
      </div>
    </div>
  );
}
