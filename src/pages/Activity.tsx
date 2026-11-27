import { useMemo, useState } from 'react';
import '../styles/pages.css';
import { AppBar, Icon, type IconName } from '../components/ui';
import { uiActions, useData } from '../lib/store';
import { formatDayHeader, formatTime, toDateStr } from '../lib/dates';
import type { ActivityType } from '../lib/types';

const TYPE_FILTERS: Array<[ActivityType | 'all', string]> = [
  ['all', 'Todas as atividades'], ['added', 'Adicionou'], ['completed', 'Concluiu'], ['deleted', 'Excluiu'], ['commented', 'Comentou'],
];

const VERBS: Record<ActivityType, { icon: IconName; verb: string }> = {
  added: { icon: 'plus', verb: 'Você adicionou' },
  completed: { icon: 'check', verb: 'Você concluiu' },
  uncompleted: { icon: 'undo', verb: 'Você reabriu' },
  deleted: { icon: 'trash', verb: 'Você excluiu' },
  commented: { icon: 'comment', verb: 'Você comentou em' },
};

const PAGE = 100;

export function Activity() {
  const data = useData();
  const [type, setType] = useState<ActivityType | 'all'>('all');
  const [projectId, setProjectId] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(
    () => data.activity.filter((e) => (type === 'all' || e.type === type) && (!projectId || e.projectId === projectId)).reverse(),
    [data.activity, type, projectId],
  );
  const groups = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const e of filtered.slice(0, limit)) {
      const day = toDateStr(new Date(e.at));
      const list = map.get(day);
      if (list) list.push(e); else map.set(day, [e]);
    }
    return [...map.entries()];
  }, [filtered, limit]);
  const taskIds = useMemo(() => new Set(data.tasks.map((t) => t.id)), [data.tasks]);
  const projectName = (id: string | null) => data.projects.find((p) => p.id === id)?.name;

  return (
    <div className="activity">
      <AppBar title="Atividade" />
      <div className="row filter-row">
        <select className="select" aria-label="Tipo de atividade" value={type} onChange={(e) => { setType(e.target.value as ActivityType | 'all'); setLimit(PAGE); }}>
          {TYPE_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="select" aria-label="Projeto" value={projectId} onChange={(e) => { setProjectId(e.target.value); setLimit(PAGE); }}>
          <option value="">Todos os projetos</option>
          {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {groups.length === 0 && (
        <div className="empty-state"><div className="emoji">🕊️</div><h2>Nenhuma atividade</h2><p>Suas ações aparecerão aqui.</p></div>
      )}
      {groups.map(([day, events]) => (
        <section key={day} className="activity-day">
          <h2>{formatDayHeader(day)}</h2>
          <ul>
            {events.map((e) => {
              const v = VERBS[e.type];
              const canOpen = !!e.taskId && taskIds.has(e.taskId);
              const proj = projectName(e.projectId);
              return (
                <li key={e.id}>
                  <button type="button" className="activity-row" disabled={!canOpen} onClick={() => e.taskId && uiActions.openTask(e.taskId)}>
                    <span className={`activity-icon ${e.type}`}><Icon name={v.icon} size={14} /></span>
                    <span className="activity-text">
                      <span>{v.verb} <b className={e.type === 'completed' ? 'done-text' : ''}>{e.content}</b></span>
                      <span className="muted small">{formatTime(toLocalHm(e.at), data.settings.timeFormat24h)}{proj ? ` · ${proj}` : ''}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {filtered.length > limit && (
        <button type="button" className="btn btn-ghost load-more" onClick={() => setLimit(limit + PAGE)}>Carregar mais</button>
      )}
    </div>
  );
}

function toLocalHm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
