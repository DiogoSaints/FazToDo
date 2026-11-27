import { useMemo, useState } from 'react';
import '../styles/pages.css';
import { AppBar, Button, Modal } from '../components/ui';
import { actions, useData } from '../lib/store';
import { addDays, formatDayHeader, parseDate, startOfWeek, toDateStr, today as todayFn, weekdayShort } from '../lib/dates';
import { KARMA_LEVELS, completionsByDay, dailyStreak, karmaLevel, karmaTotal, karmaTrend, weekTotal, weeklyStreak } from '../lib/karma';
import type { KarmaReason } from '../lib/types';

type Tab = 'daily' | 'weekly' | 'karma';

const REASONS: Record<KarmaReason, string> = {
  add: 'Você adicionou tarefas.',
  complete: 'Você concluiu tarefas',
  daily_goal: 'Objetivo diário alcançado.',
  weekly_goal: 'Objetivo semanal alcançado.',
  overdue: 'Você tem tarefas que estão atrasadas há mais de 4 dias.',
  undo: 'Desfeito.',
};

function Ring({ value, goal }: { value: number; goal: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  return (
    <svg className="ring" viewBox="0 0 120 120" role="img" aria-label={`${value} de ${goal}`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--bg-raised)" strokeWidth="10" />
      <circle
        cx="60" cy="60" r={r} fill="none" stroke={pct >= 1 ? 'var(--success)' : 'var(--accent)'} strokeWidth="10" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 60 60)"
      />
      <text x="60" y="58" textAnchor="middle" className="ring-value">{value}</text>
      <text x="60" y="76" textAnchor="middle" className="ring-goal">/ {goal}</text>
    </svg>
  );
}

function BarChart({ bars, goal }: { bars: Array<{ label: string; value: number }>; goal: number }) {
  const W = 480, H = 180, top = 16, bottom = 24;
  const max = Math.max(goal, ...bars.map((b) => b.value), 1);
  const bw = W / bars.length;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Gráfico de tarefas concluídas">
      {bars.map((b, i) => {
        const h = H - bottom - y(b.value);
        return (
          <g key={i}>
            <rect x={i * bw + bw * 0.2} y={y(b.value)} width={bw * 0.6} height={Math.max(h, 0)} rx="4" fill={b.value >= goal ? 'var(--success)' : 'var(--accent)'} opacity={b.value ? 1 : 0.25} />
            {b.value > 0 && <text x={i * bw + bw / 2} y={y(b.value) - 4} textAnchor="middle" className="chart-val">{b.value}</text>}
            <text x={i * bw + bw / 2} y={H - 8} textAnchor="middle" className="chart-lbl">{b.label}</text>
          </g>
        );
      })}
      <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke="var(--fg-muted)" strokeDasharray="4 4" />
      <text x={W - 2} y={y(goal) - 4} textAnchor="end" className="chart-lbl">objetivo {goal}</text>
    </svg>
  );
}

function AreaChart({ points }: { points: Array<{ date: string; points: number }> }) {
  const W = 480, H = 180, pad = 24;
  const vals = points.map((p) => p.points);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => (W * i) / Math.max(points.length - 1, 1);
  const y = (v: number) => pad + (H - 2 * pad) * (1 - (v - min) / span);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.points).toFixed(1)}`).join(' ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tendência do Karma nos últimos 30 dias">
      <path d={`${line} L${W} ${H - pad / 2} L0 ${H - pad / 2} Z`} fill="var(--accent)" opacity="0.14" />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
      <text x="2" y={y(max) - 6} className="chart-lbl">{max}</text>
      <text x="2" y={H - 2} className="chart-lbl">{min}</text>
    </svg>
  );
}

function GoalDialog({ onClose }: { onClose: () => void }) {
  const { settings } = useData();
  const [daily, setDaily] = useState(String(settings.dailyGoal));
  const [weekly, setWeekly] = useState(String(settings.weeklyGoal));
  const d = Math.max(0, Math.floor(Number(daily)));
  const w = Math.max(0, Math.floor(Number(weekly)));
  const ok = Number.isFinite(d) && Number.isFinite(w) && daily !== '' && weekly !== '';
  return (
    <Modal onClose={onClose} label="Editar objetivo">
      <form onSubmit={(e) => { e.preventDefault(); if (ok) { actions.updateSettings({ dailyGoal: d, weeklyGoal: w }); onClose(); } }}>
        <div className="dialog-body"><h2 className="dialog-title">Editar objetivo</h2></div>
        <div className="dialog-form">
          <div className="field">
            <label htmlFor="g-d">Objetivo diário</label>
            <input id="g-d" className="input" type="number" min={0} max={999} value={daily} onChange={(e) => setDaily(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="g-w">Objetivo semanal</label>
            <input id="g-w" className="input" type="number" min={0} max={9999} value={weekly} onChange={(e) => setWeekly(e.target.value)} />
          </div>
        </div>
        <div className="dialog-actions">
          <Button variant="quiet" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" disabled={!ok}>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}

export function Productivity() {
  const data = useData();
  const { settings } = data;
  const [tab, setTab] = useState<Tab>('daily');
  const [editing, setEditing] = useState(false);
  const today = todayFn();

  const byDay = useMemo(() => completionsByDay(data.activity), [data.activity]);
  const daily = useMemo(() => dailyStreak(byDay, settings, today), [byDay, settings, today]);
  const weekly = useMemo(() => weeklyStreak(byDay, settings, today), [byDay, settings, today]);
  const points = useMemo(() => karmaTotal(data.karma), [data.karma]);
  const { level, next, progress } = karmaLevel(points);
  const trend = useMemo(() => karmaTrend(data.karma, today, 30), [data.karma, today]);
  const recent = useMemo(() => [...data.karma].reverse().slice(0, 12), [data.karma]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), [today]);
  const dayBars = days.map((d) => ({ label: weekdayShort(parseDate(d).getDay()).replace('.', ''), value: byDay.get(d) ?? 0 }));
  const thisWeek = startOfWeek(today, settings.weekStartsOn);
  const weekBars = Array.from({ length: 4 }, (_, i) => {
    const w = addDays(thisWeek, (i - 3) * 7);
    const d = parseDate(w);
    return { label: `${d.getDate()}/${d.getMonth() + 1}`, value: weekTotal(byDay, w, settings.weekStartsOn) };
  });
  const todayCount = byDay.get(today) ?? 0;
  const weekCount = weekTotal(byDay, today, settings.weekStartsOn);
  const last7 = dayBars.reduce((s, b) => s + b.value, 0);
  const last4 = weekBars.reduce((s, b) => s + b.value, 0);

  const tabs: Array<[Tab, string]> = [['daily', 'Diário'], ['weekly', 'Semanal'], ['karma', 'Karma']];
  const toggleOff = (wd: number) => {
    const set = new Set(settings.daysOff);
    if (set.has(wd)) set.delete(wd); else set.add(wd);
    actions.updateSettings({ daysOff: [...set].sort() });
  };

  return (
    <div className="prod">
      <AppBar title="Produtividade" />
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab !== 'karma' && (
        <>
          <section className="card goal-card">
            <Ring value={tab === 'daily' ? todayCount : weekCount} goal={tab === 'daily' ? settings.dailyGoal : settings.weeklyGoal} />
            <div className="goal-info">
              <div className="card-title">{tab === 'daily' ? 'Objetivo diário' : 'Objetivo semanal'}</div>
              <div className="muted">{tab === 'daily' ? 'Concluídas hoje' : 'Concluídas nesta semana'}</div>
              <div className="stats">
                <div><b>{tab === 'daily' ? daily.current : weekly.current}</b><span>Sequência atual</span></div>
                <div><b>{tab === 'daily' ? daily.longest : weekly.longest}</b><span>Mais longo</span></div>
              </div>
              <Button onClick={() => setEditing(true)}>Editar objetivo</Button>
            </div>
          </section>
          <section className="card">
            <div className="card-title">{tab === 'daily' ? 'Concluídas nos últimos 7 dias' : 'Concluídas nas últimas 4 semanas'}</div>
            <div className="muted">{tab === 'daily' ? last7 : last4} tarefas</div>
            <BarChart bars={tab === 'daily' ? dayBars : weekBars} goal={tab === 'daily' ? settings.dailyGoal : settings.weeklyGoal} />
          </section>
          <section className="card">
            <div className="card-title">Dias de folga</div>
            <div className="muted">Dias de folga não interrompem sua sequência diária.</div>
            <div className="chip-row">
              {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                <button key={wd} type="button" aria-pressed={settings.daysOff.includes(wd)} className={`toggle-chip ${settings.daysOff.includes(wd) ? 'on' : ''}`} onClick={() => toggleOff(wd)}>
                  {weekdayShort(wd).replace('.', '')}
                </button>
              ))}
            </div>
            <label className="check-row">
              <input type="checkbox" checked={settings.vacationMode} onChange={(e) => actions.updateSettings({ vacationMode: e.target.checked })} />
              <span>Modo férias (pausa objetivos e sequências)</span>
            </label>
          </section>
        </>
      )}

      {tab === 'karma' && (
        <>
          <section className="card">
            <div className="card-title">Nível de Karma</div>
            <div className="karma-head">
              <span className="karma-points">{points}</span>
              <span className="karma-level">{level.name}</span>
            </div>
            <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className="muted">
              {next ? `Faltam ${Math.max(next.min - points, 0)} para chegar a ${next.name}` : 'Você dominou os segredos de produtividade do universo!'}
            </div>
            <ul className="level-list">
              {KARMA_LEVELS.map((l) => (
                <li key={l.index} className={l.index === level.index ? 'current' : points >= l.min ? 'done' : ''}>
                  <span>{l.name}</span><span className="muted">{l.min}+</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <div className="card-title">Tendência do Karma</div>
            <div className="muted">Últimos 30 dias</div>
            <AreaChart points={trend} />
          </section>
          <section className="card">
            <div className="card-title">Atualizações recentes</div>
            {recent.length === 0 ? <p className="muted">Nenhuma atualização ainda. Conclua tarefas para ganhar Karma.</p> : (
              <ul className="karma-list">
                {recent.map((e) => (
                  <li key={e.id}>
                    <span className={`delta ${e.delta < 0 ? 'neg' : 'pos'}`}>{e.delta > 0 ? '+' : ''}{e.delta}</span>
                    <span className="karma-reason">{REASONS[e.reason]}</span>
                    <span className="muted">{formatDayHeader(toDateStr(new Date(e.at))).split(' • ')[0]}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {editing && <GoalDialog onClose={() => setEditing(false)} />}
    </div>
  );
}
