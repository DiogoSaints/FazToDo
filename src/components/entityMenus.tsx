import { actions, uiActions } from '../lib/store';
import { navigate, parseRoute } from '../lib/router';
import type { Filter, Label, Project } from '../lib/types';
import { confirmDialog, type MenuItem } from './ui';
import { openFilterDialog, openLabelDialog, openProjectDialog } from './dialogs';

const currentRoute = () => parseRoute(location.hash);

export function projectMenuItems(project: Project): MenuItem[] {
  const leaveIfOpen = () => {
    const r = currentRoute();
    if (r.name === 'project' && r.id === project.id) navigate({ name: 'inbox' });
  };
  return [
    { label: 'Editar', icon: 'edit', onClick: () => openProjectDialog({ projectId: project.id }) },
    { label: 'Adicionar subprojeto', icon: 'plus', onClick: () => openProjectDialog({ parentId: project.id }) },
    {
      label: project.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos',
      icon: 'star',
      onClick: () => actions.updateProject(project.id, { favorite: !project.favorite }),
    },
    { divider: true, label: '' },
    project.archived
      ? { label: 'Desarquivar', icon: 'archive', onClick: () => actions.updateProject(project.id, { archived: false }) }
      : {
          label: 'Arquivar',
          icon: 'archive',
          onClick: async () => {
            const ok = await confirmDialog({ title: `Arquivar “${project.name}”?`, message: 'O projeto e seus subprojetos ficam ocultos da barra lateral.', confirmLabel: 'Arquivar' });
            if (!ok) return;
            actions.updateProject(project.id, { archived: true });
            leaveIfOpen();
            uiActions.toast('Projeto arquivado.', () => actions.updateProject(project.id, { archived: false }));
          },
        },
    {
      label: 'Excluir',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const ok = await confirmDialog({
          title: `Excluir “${project.name}”?`,
          message: 'Todas as tarefas, seções e subprojetos deste projeto serão excluídos permanentemente.',
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!ok) return;
        leaveIfOpen();
        actions.deleteProject(project.id);
        uiActions.toast('Projeto excluído.');
      },
    },
  ];
}

export function labelMenuItems(label: Label): MenuItem[] {
  return [
    { label: 'Editar', icon: 'edit', onClick: () => openLabelDialog({ labelId: label.id }) },
    {
      label: label.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos',
      icon: 'star',
      onClick: () => actions.updateLabel(label.id, { favorite: !label.favorite }),
    },
    { divider: true, label: '' },
    {
      label: 'Excluir',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const ok = await confirmDialog({ title: `Excluir @${label.name}?`, message: 'A etiqueta será removida de todas as tarefas.', confirmLabel: 'Excluir', danger: true });
        if (!ok) return;
        const r = currentRoute();
        if (r.name === 'label' && r.id === label.id) navigate({ name: 'filters-labels' });
        actions.deleteLabel(label.id);
        uiActions.toast('Etiqueta excluída.');
      },
    },
  ];
}

export function filterMenuItems(filter: Filter): MenuItem[] {
  return [
    { label: 'Editar', icon: 'edit', onClick: () => openFilterDialog({ filterId: filter.id }) },
    {
      label: filter.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos',
      icon: 'star',
      onClick: () => actions.updateFilter(filter.id, { favorite: !filter.favorite }),
    },
    { divider: true, label: '' },
    {
      label: 'Excluir',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const ok = await confirmDialog({ title: `Excluir “${filter.name}”?`, confirmLabel: 'Excluir', danger: true });
        if (!ok) return;
        const r = currentRoute();
        if (r.name === 'filter' && r.id === filter.id) navigate({ name: 'filters-labels' });
        actions.deleteFilter(filter.id);
        uiActions.toast('Filtro excluído.');
      },
    },
  ];
}
