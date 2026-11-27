import { addDays, diffDays, today as todayFn } from './dates';
import { fold, parseDatePhrase } from './quickadd';
import type { Label, Project, Task } from './types';

/**
 * Filter query language (subset of Todoist's, with pt-BR aliases):
 *   hoje|today, amanhã|tomorrow, atrasadas|vencidas|overdue, sem data|no date, 7 dias|7 days, próximos 5 dias|next 5 days,
 *   data: <data>, antes: <data>, depois: <data>, p1..p4, sem prioridade, #Projeto, ##Projeto (com subprojetos),
 *   @etiqueta, sem etiquetas, recorrente, subtarefa, prazo|deadline, sem prazo, pesquisa: texto
 * Operators: `&` (e), `|` (ou), `!` (não), parênteses.
 */

export interface FilterContext {
  tasks: Task[];
  projects: Project[];
  labels: Label[];
  today?: string;
}

export type TaskPredicate = (task: Task) => boolean;

export class FilterSyntaxError extends Error {}

type Tok = { t: 'and' | 'or' | 'not' | 'lp' | 'rp' } | { t: 'term'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let cur = '';
  const flush = () => {
    const v = cur.trim();
    if (v) out.push({ t: 'term', v });
    cur = '';
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '&') { flush(); out.push({ t: 'and' }); }
    else if (ch === '|') { flush(); out.push({ t: 'or' }); }
    else if (ch === '(') { flush(); out.push({ t: 'lp' }); }
    else if (ch === ')') { flush(); out.push({ t: 'rp' }); }
    else if (ch === '!' && cur.trim() === '') { out.push({ t: 'not' }); }
    else cur += ch;
  }
  flush();
  return out;
}

function descendants(projects: Project[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of projects) {
      if (p.parentId && ids.has(p.parentId) && !ids.has(p.id)) {
        ids.add(p.id);
        grew = true;
      }
    }
  }
  return ids;
}

const NEXT_DAYS = /^(?:next|proximos?)\s+(\d+)\s+(?:days?|dias?)$/;
const N_DAYS = /^(\d+)\s+(?:days?|dias?)$/;

function termPredicate(raw: string, ctx: FilterContext): TaskPredicate {
  const today = ctx.today ?? todayFn();
  const term = raw.trim();
  const f = fold(term);
  const dueDate = (t: Task) => t.due?.date ?? null;

  if (f === 'hoje' || f === 'today') return (t) => dueDate(t) === today;
  if (f === 'amanha' || f === 'tomorrow') return (t) => dueDate(t) === addDays(today, 1);
  if (['atrasadas', 'atrasada', 'vencidas', 'overdue', 'od'].includes(f)) {
    return (t) => {
      const d = dueDate(t);
      return d !== null && diffDays(d, today) < 0;
    };
  }
  if (['sem data', 'no date', 'no due date', 'sem prazo de entrega'].includes(f)) return (t) => t.due === null;
  if (f === 'sem prioridade' || f === 'no priority') return (t) => t.priority === 4;
  if (f === 'sem etiquetas' || f === 'no labels') return (t) => t.labels.length === 0;
  if (f === 'recorrente' || f === 'recurring') return (t) => !!t.due?.recurrence;
  if (f === 'subtarefa' || f === 'subtask') return (t) => t.parentId !== null;
  if (f === 'prazo' || f === 'deadline') return (t) => t.deadline !== null;
  if (f === 'sem prazo' || f === 'no deadline') return (t) => t.deadline === null;
  if (f === 'view all' || f === 'ver tudo' || f === 'all') return () => true;

  const next = NEXT_DAYS.exec(f);
  if (next) {
    const n = Number(next[1]);
    return (t) => {
      const d = dueDate(t);
      return d !== null && diffDays(d, today) >= 0 && diffDays(d, today) < n;
    };
  }
  const nd = N_DAYS.exec(f);
  if (nd) {
    const n = Number(nd[1]);
    return (t) => {
      const d = dueDate(t);
      return d !== null && diffDays(d, today) < n;
    };
  }

  const pr = /^p([1-4])$/.exec(f);
  if (pr) return (t) => t.priority === Number(pr[1]);

  const dateCmp = /^(data|date|antes|before|depois|after)\s*:\s*(.+)$/.exec(f);
  if (dateCmp) {
    const hit = parseDatePhrase(dateCmp[2], today);
    if (!hit) throw new FilterSyntaxError(`Data inválida: ${dateCmp[2]}`);
    const kind = dateCmp[1];
    return (t) => {
      const d = dueDate(t);
      if (d === null) return false;
      if (kind === 'data' || kind === 'date') return d === hit.date;
      if (kind === 'antes' || kind === 'before') return diffDays(d, hit.date) < 0;
      return diffDays(d, hit.date) > 0;
    };
  }

  const search = /^(?:pesquisa|search)\s*:\s*(.+)$/.exec(f);
  if (search) {
    const needle = search[1].trim();
    return (t) => fold(t.content).includes(needle) || fold(t.description).includes(needle);
  }

  if (term.startsWith('##') || term.startsWith('#')) {
    const withSub = term.startsWith('##');
    const name = fold(term.replace(/^#+/, '').trim());
    const project = ctx.projects.find((p) => fold(p.name) === name);
    if (!project) return () => false;
    const ids = withSub ? descendants(ctx.projects, project.id) : new Set([project.id]);
    return (t) => ids.has(t.projectId);
  }

  if (term.startsWith('@')) {
    const name = fold(term.slice(1).trim());
    const label = ctx.labels.find((l) => fold(l.name) === name);
    if (!label) return () => false;
    return (t) => t.labels.includes(label.id);
  }

  throw new FilterSyntaxError(`Termo não reconhecido: ${term}`);
}

/** Compiles a query into a predicate. Throws FilterSyntaxError on invalid input. */
export function compileFilter(query: string, ctx: FilterContext): TaskPredicate {
  const toks = tokenize(query);
  if (toks.length === 0) throw new FilterSyntaxError('Consulta vazia');
  let pos = 0;

  const parseOr = (): TaskPredicate => {
    let left = parseAnd();
    while (toks[pos]?.t === 'or') {
      pos++;
      const l = left;
      const r = parseAnd();
      left = (t) => l(t) || r(t);
    }
    return left;
  };
  const parseAnd = (): TaskPredicate => {
    let left = parseNot();
    while (toks[pos]?.t === 'and') {
      pos++;
      const l = left;
      const r = parseNot();
      left = (t) => l(t) && r(t);
    }
    return left;
  };
  const parseNot = (): TaskPredicate => {
    if (toks[pos]?.t === 'not') {
      pos++;
      const inner = parseNot();
      return (t) => !inner(t);
    }
    return parseAtom();
  };
  const parseAtom = (): TaskPredicate => {
    const tok = toks[pos++];
    if (!tok) throw new FilterSyntaxError('Expressão incompleta');
    if (tok.t === 'lp') {
      const inner = parseOr();
      if (toks[pos++]?.t !== 'rp') throw new FilterSyntaxError('Parêntese não fechado');
      return inner;
    }
    if (tok.t === 'term') return termPredicate(tok.v, ctx);
    throw new FilterSyntaxError('Operador inesperado');
  };

  const result = parseOr();
  if (pos < toks.length) throw new FilterSyntaxError('Texto inesperado após a expressão');
  return result;
}

/** Validates a query; returns an error message or null. */
export function validateFilter(query: string, ctx: FilterContext): string | null {
  try {
    compileFilter(query, ctx);
    return null;
  } catch (e) {
    if (e instanceof FilterSyntaxError) return e.message;
    throw e;
  }
}
