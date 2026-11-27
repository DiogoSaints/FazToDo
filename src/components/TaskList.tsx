import { useMemo, useState, type DragEvent } from 'react';
import '../styles/task.css';
import { isTaskDrag, readDraggedTaskId } from '../lib/dnd';
import { buildTree, type TaskNode } from '../lib/selectors';
import { actions } from '../lib/store';
import type { Task } from '../lib/types';
import { TaskItem } from './TaskItem';

export interface TaskListProps {
  /** Flat list; nested via buildTree() unless `hideSubtasks`, in which case rows keep the given order. */
  tasks: Task[];
  showProject?: boolean;
  sortable?: boolean;
  hideSubtasks?: boolean;
}

export function TaskList({ tasks, showProject, sortable, hideSubtasks }: TaskListProps) {
  const nodes = useMemo<TaskNode[]>(() => (hideSubtasks ? tasks.map((task) => ({ task, children: [] })) : buildTree(tasks)), [tasks, hideSubtasks]);
  const [overEnd, setOverEnd] = useState(false);
  const last = nodes[nodes.length - 1]?.task;

  const onEndOver = (e: DragEvent) => {
    if (!isTaskDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOverEnd(true);
  };
  const onEndDrop = (e: DragEvent) => {
    setOverEnd(false);
    if (!last || !isTaskDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const id = readDraggedTaskId(e);
    if (id && id !== last.id) actions.moveTask(id, { projectId: last.projectId, sectionId: last.sectionId, parentId: last.parentId }, null);
  };

  if (nodes.length === 0) return <div className="task-list" role="list" />;
  return (
    <div className="task-list" role="list">
      {nodes.map((n) => (
        <TaskItem key={n.task.id} node={n} showProject={showProject} sortable={sortable} hideSubtasks={hideSubtasks} />
      ))}
      {sortable && <div className={`task-drop-end${overEnd ? ' over' : ''}`} onDragOver={onEndOver} onDragLeave={() => setOverEnd(false)} onDrop={onEndDrop} />}
    </div>
  );
}
