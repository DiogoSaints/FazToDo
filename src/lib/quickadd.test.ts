import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickadd';

// Wednesday.
const T = '2026-11-25';
const NOW = new Date(2026, 10, 25, 10, 0, 0);
const p = (s: string, ctx = {}) => parseQuickAdd(s, { today: T, now: NOW, ...ctx });

describe('parseQuickAdd', () => {
  it('extracts date, time, project, label and priority; leaves the rest as content', () => {
    const r = p('Reunião com João amanhã às 9h #Trabalho @foco p1');
    expect(r.content).toBe('Reunião com João');
    expect(r.due).toMatchObject({ date: '2026-11-26', time: '09:00', recurrence: null });
    expect(r.projectName).toBe('Trabalho');
    expect(r.labelNames).toEqual(['foco']);
    expect(r.priority).toBe(1);
  });

  it('matches known multi-word project names and keeps accents', () => {
    const r = p('Comprar pão #Casa nova', { projectNames: ['Casa nova', 'Casa'] });
    expect(r.projectName).toBe('Casa nova');
    expect(r.content).toBe('Comprar pão');
  });

  it('resolves weekdays strictly after today and "next" into the following week', () => {
    expect(p('pagar conta quarta').due?.date).toBe('2026-12-02');
    expect(p('pagar conta sexta').due?.date).toBe('2026-11-27');
    expect(p('pagar conta próxima sexta').due?.date).toBe('2026-12-04');
    expect(p('call next monday').due?.date).toBe('2026-11-30');
  });

  it('parses day/month, "dd de mês" and rolls past dates into next year', () => {
    expect(p('boleto 15/12').due?.date).toBe('2026-12-15');
    expect(p('aniversário 3 de março').due?.date).toBe('2027-03-03');
    expect(p('x 2027-01-02').due?.date).toBe('2027-01-02');
    expect(p('dia 10').due?.date).toBe('2026-12-10');
  });

  it('does not turn an impossible date into a due date', () => {
    const r = p('relatório 31/02');
    expect(r.due).toBeNull();
    expect(r.content).toBe('relatório 31/02');
  });

  it('parses relative amounts', () => {
    expect(p('x em 3 dias').due?.date).toBe('2026-11-28');
    expect(p('x in 2 weeks').due?.date).toBe('2026-12-09');
    expect(p('x em 90 min').due).toMatchObject({ date: '2026-11-25', time: '11:30' });
  });

  it('parses time formats', () => {
    expect(p('x hoje 14:30').due?.time).toBe('14:30');
    expect(p('x hoje 5pm').due?.time).toBe('17:00');
    expect(p('x hoje 12am').due?.time).toBe('00:00');
    expect(p('x hoje às 9').due?.time).toBe('09:00');
    expect(p('x hoje 25h').due?.time).toBeNull();
  });

  it('time alone means today', () => {
    expect(p('ligar 18h').due).toMatchObject({ date: T, time: '18:00' });
  });

  it('parses recurrence in pt and en', () => {
    expect(p('regar plantas todo dia').due?.recurrence).toMatchObject({ unit: 'day', interval: 1 });
    expect(p('treino toda segunda e quarta').due).toMatchObject({
      date: '2026-11-25',
      recurrence: { unit: 'week', weekdays: [1, 3] },
    });
    expect(p('x every 2 weeks').due?.recurrence).toMatchObject({ unit: 'week', interval: 2 });
    expect(p('x dias úteis').due?.recurrence?.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(p('aluguel todo dia 5').due).toMatchObject({ date: '2026-12-05', recurrence: { unit: 'month', monthDay: 5 } });
    expect(p('x every! month').due?.recurrence?.fromCompletion).toBe(true);
    expect(p('x every other day').due?.recurrence).toMatchObject({ unit: 'day', interval: 2 });
  });

  it('parses duration, deadline and relative reminders', () => {
    const r = p('estudar amanhã 10h por 1,5h {30/11} !15mb !1hb');
    expect(r.content).toBe('estudar');
    expect(r.duration).toBe(90);
    expect(r.deadline).toBe('2026-11-30');
    expect(r.reminders).toEqual([{ minutes: 15 }, { minutes: 60 }]);
  });

  it('highlights point at the original text', () => {
    const input = 'Pagar luz amanhã #Casa';
    const r = p(input);
    const spans = r.highlights.map((h) => [h.kind, input.slice(h.start, h.end)]);
    expect(spans).toEqual([['date', 'amanhã'], ['project', '#Casa']]);
  });

  it('keeps ordinary words that merely look like tokens', () => {
    expect(p('ver o mar').due).toBeNull();
    expect(p('comprar 3 maçãs').due).toBeNull();
    expect(p('email@exemplo.com').labelNames).toEqual([]);
  });
});
