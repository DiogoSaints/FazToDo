import { useEffect, useMemo, useState } from 'react';
import '../styles/pages.css';
import { actions, projectDescendantIds, useData } from '../lib/store';
import { validateFilter } from '../lib/filters';
import { PROJECT_COLORS, colorHex } from '../lib/themes';
import { Button, Modal } from './ui';

type DialogRequest =
  | { kind: 'project'; projectId?: string; parentId?: string | null }
  | { kind: 'label'; labelId?: string }
  | { kind: 'filter'; filterId?: string }
  | { kind: 'section'; projectId: string; sectionId?: string };

let setRequest: ((r: DialogRequest | null) => void) | null = null;
const open = (r: DialogRequest) => setRequest?.(r);

export const openProjectDialog = (opts: { projectId?: string; parentId?: string | null } = {}): void => open({ kind: 'project', ...opts });
export const openLabelDialog = (opts: { labelId?: string } = {}): void => open({ kind: 'label', ...opts });
export const openFilterDialog = (opts: { filterId?: string } = {}): void => open({ kind: 'filter', ...opts });
export const openSectionDialog = (opts: { projectId: string; sectionId?: string }): void => open({ kind: 'section', ...opts });

export function DialogsHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  useEffect(() => {
    setRequest = setReq;
    return () => {
      setRequest = null;
    };
  }, []);
  if (!req) return null;
  const close = () => setReq(null);
  switch (req.kind) {
    case 'project': return <ProjectDialog projectId={req.projectId} parentId={req.parentId} onClose={close} />;
    case 'label': return <LabelDialog labelId={req.labelId} onClose={close} />;
    case 'filter': return <FilterDialog filterId={req.filterId} onClose={close} />;
    case 'section': return <SectionDialog projectId={req.projectId} sectionId={req.sectionId} onClose={close} />;
  }
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="color-grid" role="radiogroup" aria-label="Cor">
      {Object.entries(PROJECT_COLORS).map(([key, c]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          aria-label={c.name}
          title={c.name}
          className={`color-swatch ${value === key ? 'selected' : ''}`}
          style={{ background: colorHex(key) }}
          onClick={() => onChange(key)}
        />
      ))}
    </div>
  );
}

function FavoriteToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>Adicionar aos favoritos</span>
    </label>
  );
}

function DialogFrame({ title, onClose, onSubmit, canSubmit, submitLabel, children }: {
  title: string; onClose: () => void; onSubmit: () => void; canSubmit: boolean; submitLabel: string; children: React.ReactNode;
}) {
  return (
    <Modal onClose={onClose} label={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <div className="dialog-body"><h2 className="dialog-title">{title}</h2></div>
        <div className="dialog-form">{children}</div>
        <div className="dialog-actions">
          <Button variant="quiet" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" disabled={!canSubmit}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ProjectDialog({ projectId, parentId, onClose }: { projectId?: string; parentId?: string | null; onClose: () => void }) {
  const data = useData();
  const existing = data.projects.find((p) => p.id === projectId);
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? 'charcoal');
  const [parent, setParent] = useState<string>(existing ? existing.parentId ?? '' : parentId ?? '');
  const [favorite, setFavorite] = useState(existing?.favorite ?? false);
  const [layout, setLayout] = useState<'list' | 'board'>(existing?.layout ?? 'list');
  const parents = useMemo(() => {
    const blocked = new Set(existing ? [existing.id, ...projectDescendantIds(data.projects, existing.id)] : []);
    return data.projects.filter((p) => !p.inbox && !p.archived && !blocked.has(p.id));
  }, [data.projects, existing]);
  const submit = () => {
    const patch = { name: name.trim(), color, parentId: parent || null, favorite, layout };
    if (existing) actions.updateProject(existing.id, patch);
    else actions.addProject(patch);
    onClose();
  };
  return (
    <DialogFrame title={existing ? 'Editar projeto' : 'Adicionar projeto'} onClose={onClose} onSubmit={submit} canSubmit={!!name.trim()} submitLabel={existing ? 'Salvar' : 'Adicionar'}>
      <div className="field">
        <label htmlFor="pj-name">Nome</label>
        <input id="pj-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </div>
      <div className="field"><span className="field-label">Cor</span><ColorPicker value={color} onChange={setColor} /></div>
      <div className="field">
        <label htmlFor="pj-parent">Projeto pai</label>
        <select id="pj-parent" className="select" value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">Nenhum</option>
          {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="field-label">Layout</span>
        <div className="seg" role="radiogroup" aria-label="Layout">
          {([['list', 'Lista'], ['board', 'Quadro']] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={layout === v} className={layout === v ? 'on' : ''} onClick={() => setLayout(v)}>{l}</button>
          ))}
        </div>
      </div>
      <FavoriteToggle value={favorite} onChange={setFavorite} />
    </DialogFrame>
  );
}

function LabelDialog({ labelId, onClose }: { labelId?: string; onClose: () => void }) {
  const data = useData();
  const existing = data.labels.find((l) => l.id === labelId);
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? 'charcoal');
  const [favorite, setFavorite] = useState(existing?.favorite ?? false);
  const clean = name.replace(/^@+/, '').trim().replace(/\s+/g, '_');
  const duplicate = data.labels.some((l) => l.id !== existing?.id && l.name.toLowerCase() === clean.toLowerCase());
  const submit = () => {
    if (existing) actions.updateLabel(existing.id, { name: clean, color, favorite });
    else {
      const created = actions.addLabel(clean, color);
      if (created && favorite) actions.updateLabel(created.id, { favorite });
    }
    onClose();
  };
  return (
    <DialogFrame title={existing ? 'Editar etiqueta' : 'Adicionar etiqueta'} onClose={onClose} onSubmit={submit} canSubmit={!!clean && !duplicate} submitLabel={existing ? 'Salvar' : 'Adicionar'}>
      <div className="field">
        <label htmlFor="lb-name">Nome</label>
        <input id="lb-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
        {duplicate ? <span className="field-error">Já existe uma etiqueta com esse nome.</span> : <span className="field-hint">Espaços viram “_”.</span>}
      </div>
      <div className="field"><span className="field-label">Cor</span><ColorPicker value={color} onChange={setColor} /></div>
      <FavoriteToggle value={favorite} onChange={setFavorite} />
    </DialogFrame>
  );
}

const FILTER_EXAMPLES = ['hoje | atrasadas', 'p1 & @trabalho', '7 dias & !@espera', '#Casa & sem data', 'pesquisa: reunião'];

function FilterDialog({ filterId, onClose }: { filterId?: string; onClose: () => void }) {
  const data = useData();
  const existing = data.filters.find((f) => f.id === filterId);
  const [name, setName] = useState(existing?.name ?? '');
  const [query, setQuery] = useState(existing?.query ?? '');
  const [color, setColor] = useState(existing?.color ?? 'charcoal');
  const [favorite, setFavorite] = useState(existing?.favorite ?? false);
  const error = useMemo(
    () => (query.trim() ? validateFilter(query, { tasks: data.tasks, projects: data.projects, labels: data.labels }) : null),
    [query, data.tasks, data.projects, data.labels],
  );
  const submit = () => {
    const patch = { name: name.trim(), query: query.trim(), color, favorite };
    if (existing) actions.updateFilter(existing.id, patch);
    else actions.addFilter(patch);
    onClose();
  };
  return (
    <DialogFrame title={existing ? 'Editar filtro' : 'Adicionar filtro'} onClose={onClose} onSubmit={submit} canSubmit={!!name.trim() && !!query.trim() && !error} submitLabel={existing ? 'Salvar' : 'Adicionar'}>
      <div className="field">
        <label htmlFor="ft-name">Nome</label>
        <input id="ft-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="ft-query">Consulta</label>
        <input id="ft-query" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="hoje | atrasadas" aria-invalid={!!error} />
        {error ? <span className="field-error">{error}</span> : (
          <span className="field-hint">
            Use <code>&amp;</code> (e), <code>|</code> (ou), <code>!</code> (não) e parênteses. Exemplos:{' '}
            {FILTER_EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="example-chip" onClick={() => setQuery(ex)}>{ex}</button>
            ))}
          </span>
        )}
      </div>
      <div className="field"><span className="field-label">Cor</span><ColorPicker value={color} onChange={setColor} /></div>
      <FavoriteToggle value={favorite} onChange={setFavorite} />
    </DialogFrame>
  );
}

function SectionDialog({ projectId, sectionId, onClose }: { projectId: string; sectionId?: string; onClose: () => void }) {
  const data = useData();
  const existing = data.sections.find((s) => s.id === sectionId);
  const [name, setName] = useState(existing?.name ?? '');
  const submit = () => {
    if (existing) actions.updateSection(existing.id, { name: name.trim() });
    else actions.addSection(projectId, name.trim());
    onClose();
  };
  return (
    <DialogFrame title={existing ? 'Renomear seção' : 'Adicionar seção'} onClose={onClose} onSubmit={submit} canSubmit={!!name.trim()} submitLabel={existing ? 'Salvar' : 'Adicionar'}>
      <div className="field">
        <label htmlFor="sc-name">Nome</label>
        <input id="sc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </div>
    </DialogFrame>
  );
}
