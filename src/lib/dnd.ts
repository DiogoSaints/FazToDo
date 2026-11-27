import type { DragEvent } from 'react';

/** Drag payload shared by task rows, board cards, sidebar targets and section headers. */
export const TASK_DRAG_MIME = 'application/x-planner-task';

export function startTaskDrag(e: DragEvent, taskId: string): void {
  e.dataTransfer.setData(TASK_DRAG_MIME, taskId);
  e.dataTransfer.setData('text/plain', taskId);
  e.dataTransfer.effectAllowed = 'move';
}

export function isTaskDrag(e: DragEvent): boolean {
  return e.dataTransfer.types.includes(TASK_DRAG_MIME);
}

export function readDraggedTaskId(e: DragEvent): string | null {
  const id = e.dataTransfer.getData(TASK_DRAG_MIME);
  return id || null;
}
