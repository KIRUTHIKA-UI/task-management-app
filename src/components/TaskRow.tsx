import { Check, Pencil, Trash2 } from 'lucide-react';
import type { Task, TaskPriority, TaskStatus } from '../types.ts';

interface TaskRowProps {
  task: Task;
  todayIso: string;
  onToggleDone: (task: Task) => void;
  onChangeStatus: (task: Task, status: TaskStatus) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};

const PRIORITY_META: Record<TaskPriority, { label: string; className: string }> = {
  high: { label: 'High priority', className: 'text-red-700 font-medium' },
  medium: { label: 'Normal priority', className: 'text-amber-700' },
  low: { label: 'Low priority', className: 'text-slate-500' },
};

function formatDueDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function TaskRow({
  task,
  todayIso,
  onToggleDone,
  onChangeStatus,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const isDone = task.status === 'done';
  const isOverdue = Boolean(task.dueDate && task.dueDate < todayIso && !isDone);
  const priorityInfo = PRIORITY_META[task.priority];

  return (
    <div className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-start sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onToggleDone(task)}
          aria-label={isDone ? `Mark "${task.title}" as to do` : `Mark "${task.title}" as done`}
          className="mt-0.5 sm:mt-0 w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
        >
          <span
            className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
              isDone
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 bg-white text-transparent hover:border-blue-700'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <button
              type="button"
              onClick={() => onEdit(task)}
              className={`text-left text-sm font-medium transition-colors cursor-pointer truncate max-w-full ${
                isDone ? 'line-through text-slate-400' : 'text-slate-900 hover:text-blue-700'
              }`}
            >
              {task.title}
            </button>
          </div>

          {task.description && (
            <p className="mt-0.5 text-sm text-slate-600 line-clamp-1">{task.description}</p>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className={isDone ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
              {STATUS_LABEL[task.status]}
            </span>
            <span aria-hidden="true">·</span>
            <span className={priorityInfo.className}>{priorityInfo.label}</span>
            <span aria-hidden="true">·</span>
            <span>{task.category}</span>
            {task.dueDate && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono-tabular ${
                    isOverdue ? 'text-red-700 font-medium' : 'text-slate-500'
                  }`}
                >
                  {isOverdue ? `Overdue (${formatDueDate(task.dueDate)})` : `Due ${formatDueDate(task.dueDate)}`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <label className="sr-only" htmlFor={`status-${task.id}`}>
          Change status for {task.title}
        </label>
        <select
          id={`status-${task.id}`}
          value={task.status}
          onChange={(e) => onChangeStatus(task, e.target.value as TaskStatus)}
          className="hidden sm:block h-9 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 cursor-pointer"
        >
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="done">Done</option>
        </select>

        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Edit "${task.title}"`}
          title="Edit task"
          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Delete "${task.title}"`}
          title="Delete task"
          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
