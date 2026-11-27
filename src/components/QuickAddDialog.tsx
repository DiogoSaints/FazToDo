import '../styles/task.css';
import { formatRelativeDate } from '../lib/dates';
import { uiActions, useData, useUI } from '../lib/store';
import { InlineTaskEditor } from './TaskEditor';
import { Modal } from './ui';

export function QuickAddDialog() {
  const { quickAdd } = useUI();
  const data = useData();
  if (!quickAdd.open) return null;
  const project = data.projects.find((p) => p.id === quickAdd.projectId && !p.archived);
  const due = quickAdd.dueDate ? { date: quickAdd.dueDate, time: null, recurrence: null, text: formatRelativeDate(quickAdd.dueDate).toLowerCase() } : null;
  return (
    <Modal onClose={uiActions.closeQuickAdd} label="Adicionar tarefa" className="quick-add">
      <div className="sheet-grip" aria-hidden="true" />
      <InlineTaskEditor
        defaults={{ projectId: project?.id, due }}
        onClose={uiActions.closeQuickAdd}
        onAdded={(task) => {
          const p = data.projects.find((x) => x.id === task.projectId);
          uiActions.toast(`Tarefa adicionada${p ? ` em ${p.name}` : ''}`);
        }}
      />
    </Modal>
  );
}
