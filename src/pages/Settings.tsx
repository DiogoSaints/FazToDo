import { useRef, useState, type ReactNode } from 'react';
import '../styles/pages.css';
import { AppBar, confirmDialog } from '../components/ui';
import { actions, uiActions, useData } from '../lib/store';
import { THEMES, resolveTheme } from '../lib/themes';
import { notificationsSupported, requestNotificationPermission } from '../lib/reminders';
import { toDateStr, weekdayShort } from '../lib/dates';

const REMINDER_OPTIONS: Array<[string, number | null]> = [
  ['Na hora', 0], ['5 minutos antes', 5], ['10 minutos antes', 10], ['15 minutos antes', 15], ['30 minutos antes', 30], ['1 hora antes', 60], ['Nenhum', null],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h2 className="settings-section-title">{title}</h2>
      {children}
    </section>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-text"><div className="setting-label">{label}</div>{hint && <div className="setting-hint">{hint}</div>}</div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Settings() {
  const { settings } = useData();
  const fileRef = useRef<HTMLInputElement>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(notificationsSupported() ? Notification.permission : 'unsupported');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const update = actions.updateSettings;

  const enableNotifications = async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    update({ notifications: result === 'granted' });
    if (result !== 'granted') uiActions.toast('Permissão de notificações não concedida.');
  };

  const exportData = () => {
    const blob = new Blob([actions.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planner-${toDateStr(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importData = async (file: File) => {
    const ok = await confirmDialog({ title: 'Importar dados?', message: 'Isso substituirá todos os dados atuais deste navegador.', confirmLabel: 'Importar', danger: true });
    if (!ok) return;
    const success = actions.importJSON(await file.text());
    uiActions.toast(success ? 'Dados importados.' : 'Arquivo inválido. Nada foi alterado.');
  };

  const resetAll = async () => {
    const ok = await confirmDialog({ title: 'Apagar tudo?', message: 'Todas as tarefas, projetos e configurações serão excluídos permanentemente.', confirmLabel: 'Apagar tudo', danger: true });
    if (!ok) return;
    actions.resetAll();
    uiActions.toast('Todos os dados foram apagados.');
  };

  return (
    <div className="settings">
      <AppBar title="Configurações" />

      <Section title="Geral">
        <div className="field setting-pad">
          <span className="field-label">Tema</span>
          <div className="theme-grid" role="radiogroup" aria-label="Tema">
            {[{ key: 'auto', name: 'Automático' }, ...THEMES].map((t) => {
              const theme = resolveTheme(t.key === 'auto' ? 'auto' : t.key, prefersDark);
              return (
                <button key={t.key} type="button" role="radio" aria-checked={settings.theme === t.key} className={`theme-card ${settings.theme === t.key ? 'selected' : ''}`} onClick={() => update({ theme: t.key })}>
                  <span className="theme-preview" style={{ background: theme.window, borderColor: theme.divider }}>
                    <span style={{ background: theme.card }} />
                    <i style={{ background: theme.accent }} />
                    <i style={{ background: theme.raised }} />
                  </span>
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>
        </div>
        <Setting label="Iniciar a semana em">
          <Segmented label="Iniciar a semana em" value={settings.weekStartsOn} options={[[0, 'Domingo'], [1, 'Segunda']]} onChange={(v) => update({ weekStartsOn: v })} />
        </Setting>
        <Setting label="Formato de hora">
          <Segmented label="Formato de hora" value={settings.timeFormat24h ? '24' : '12'} options={[['24', '24h'], ['12', '12h']]} onChange={(v) => update({ timeFormat24h: v === '24' })} />
        </Setting>
        <Setting label="Posição de novas tarefas">
          <Segmented label="Posição de novas tarefas" value={settings.newTaskPlacement} options={[['start', 'No início'], ['end', 'No fim']]} onChange={(v) => update({ newTaskPlacement: v })} />
        </Setting>
      </Section>

      <Section title="Produtividade">
        <Setting label="Objetivo diário" hint="Tarefas concluídas por dia">
          <input className="input num" type="number" min={0} max={999} aria-label="Objetivo diário" value={settings.dailyGoal} onChange={(e) => update({ dailyGoal: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
        </Setting>
        <Setting label="Objetivo semanal" hint="Tarefas concluídas por semana">
          <input className="input num" type="number" min={0} max={9999} aria-label="Objetivo semanal" value={settings.weeklyGoal} onChange={(e) => update({ weeklyGoal: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
        </Setting>
        <Setting label="Dias de folga" hint="Não interrompem a sequência diária">
          <div className="chip-row">
            {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
              const on = settings.daysOff.includes(wd);
              return (
                <button key={wd} type="button" aria-pressed={on} className={`toggle-chip ${on ? 'on' : ''}`} onClick={() => update({ daysOff: on ? settings.daysOff.filter((d) => d !== wd) : [...settings.daysOff, wd].sort() })}>
                  {weekdayShort(wd).replace('.', '')}
                </button>
              );
            })}
          </div>
        </Setting>
        <Setting label="Modo férias" hint="Pausa objetivos e sequências">
          <input type="checkbox" className="switch" role="switch" aria-label="Modo férias" checked={settings.vacationMode} onChange={(e) => update({ vacationMode: e.target.checked })} />
        </Setting>
      </Section>

      <Section title="Lembretes">
        <Setting label="Lembrete padrão" hint="Aplicado a tarefas com horário">
          <select className="select" aria-label="Lembrete padrão" value={String(settings.defaultReminderMinutes)} onChange={(e) => update({ defaultReminderMinutes: e.target.value === 'null' ? null : Number(e.target.value) })}>
            {REMINDER_OPTIONS.map(([l, v]) => <option key={l} value={String(v)}>{l}</option>)}
          </select>
        </Setting>
        <Setting
          label="Notificações do navegador"
          hint={permission === 'unsupported' ? 'Este navegador não oferece suporte.' : permission === 'denied' ? 'Bloqueadas no navegador. Libere nas configurações do site.' : permission === 'granted' ? 'Permissão concedida.' : 'Permissão ainda não concedida.'}
        >
          {permission === 'granted' ? (
            <input type="checkbox" className="switch" role="switch" aria-label="Notificações" checked={settings.notifications} onChange={(e) => update({ notifications: e.target.checked })} />
          ) : (
            <button type="button" className="btn btn-ghost" disabled={permission === 'unsupported' || permission === 'denied'} onClick={enableNotifications}>Ativar</button>
          )}
        </Setting>
        <Setting label="Som de conclusão">
          <input type="checkbox" className="switch" role="switch" aria-label="Som de conclusão" checked={settings.completionSound} onChange={(e) => update({ completionSound: e.target.checked })} />
        </Setting>
      </Section>

      <Section title="Dados">
        <Setting label="Exportar JSON" hint="Baixe uma cópia de todos os seus dados.">
          <button type="button" className="btn btn-ghost" onClick={exportData}>Exportar</button>
        </Setting>
        <Setting label="Importar JSON" hint="Substitui os dados atuais.">
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>Importar</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importData(file);
            }}
          />
        </Setting>
        <Setting label="Apagar tudo" hint="Remove permanentemente todos os dados.">
          <button type="button" className="btn btn-danger" onClick={resetAll}>Apagar tudo</button>
        </Setting>
      </Section>

      <Section title="Sobre">
        <p className="setting-label setting-pad">Planner · versão 1.0</p>
        <p className="setting-hint setting-pad">Seus dados ficam apenas neste navegador. Nada é enviado a servidores; limpe os dados do site e eles serão perdidos, por isso exporte backups com frequência.</p>
      </Section>
    </div>
  );
}
