import { useMemo, useState } from 'react';
import { TaskList } from '../components/TaskList';
import { Icon } from '../components/ui';
import { formatDayHeader, formatRelativeDate, parseDate, today as todayStr, weekdayShort } from '../lib/dates';
import { upcomingDays, visibleProjects } from '../lib/selectors';
import { actions, getData, uiActions, useData } from '../lib/store';
import { SectionHeader, TaskAdder, ViewHeader } from './ViewHeader';
import '../styles/views.css';

const DAYS = 30;
const STRIP = 7;
const MAX_OFFSET = 21;

/** Moves a dropped task to `date`, keeping its time and recurrence. */
function dropOnDay(taskId: string, date: string): void {
  const task = getData().tasks.find((t) => t.id === taskId);
  if (!task) return;
  const text = task.due?.recurrence ? task.due.text : formatRelativeDate(date).toLowerCase();
  actions.updateTask(taskId, { due: { date, time: task.due?.time ?? null, recurrence: task.due?.recurrence ?? null, text } });
}

export function UpcomingView() {
  const data = useData();
  const today = todayStr();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(today);

  const { overdue, days } = useMemo(() => {
    const ids = new Set(visibleProjects(data.projects).map((p) => p.id));
    return upcomingDays(data.tasks.filter((t) => !t.completedAt && ids.has(t.projectId)), DAYS, today);
  }, [data.tasks, data.projects, today]);

  const strip = days.slice(offset, offset + STRIP);

  const goTo = (date: string) => {
    setSelected(date);
    document.getElementById(`upc-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <ViewHeader title="Em breve" />
      <nav className="upc-strip" aria-label="Próximos dias">
        <button type="button" className="icon-btn" aria-label="Semana anterior" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - STRIP))}>
          <Icon name="chevron-left" />
        </button>
        <div className="upc-strip-days">
          {strip.map((d) => {
            const dt = parseDate(d.date);
            return (
              <button key={d.date} type="button" className={`upc-day${selected === d.date ? ' on' : ''}${d.date === today ? ' today' : ''}`} aria-label={formatDayHeader(d.date, today)} onClick={() => goTo(d.date)}>
                <span className="upc-day-wd">{weekdayShort(dt.getDay())}</span>
                <span className="upc-day-num">{dt.getDate()}</span>
                <span className={`upc-day-dot${d.tasks.length ? ' has' : ''}`} />
              </button>
            );
          })}
        </div>
        <button type="button" className="icon-btn" aria-label="Próxima semana" disabled={offset >= MAX_OFFSET} onClick={() => setOffset(Math.min(MAX_OFFSET, offset + STRIP))}>
          <Icon name="chevron-right" />
        </button>
      </nav>

      {overdue.length > 0 && (
        <section className="view-section">
          <SectionHeader
            title="Atrasadas"
            tone="overdue"
            count={overdue.length}
            actions={
              <button
                type="button"
                className="btn btn-quiet view-reschedule"
                onClick={() => {
                  const n = actions.rescheduleOverdue();
                  uiActions.toast(n === 1 ? '1 tarefa reagendada para hoje' : `${n} tarefas reagendadas para hoje`);
                }}
              >
                Reagendar
              </button>
            }
          />
          <TaskList tasks={overdue.map((t, i) => ({ ...t, order: i }))} showProject />
        </section>
      )}

      {days.map((d) => (
        <section key={d.date} className="view-section upc-section">
          <SectionHeader id={`upc-${d.date}`} title={formatDayHeader(d.date, today)} count={d.tasks.length || undefined} onDropTask={(id) => dropOnDay(id, d.date)} />
          {d.tasks.length > 0 && <TaskList tasks={d.tasks.map((t, i) => ({ ...t, order: i }))} showProject />}
          <TaskAdder defaults={{ due: { date: d.date, time: null, recurrence: null, text: d.date === today ? 'hoje' : formatRelativeDate(d.date).toLowerCase() } }} />
        </section>
      ))}
    </>
  );
}
