import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Menu, Plus, Search } from 'lucide-react';
import {
  ApiError,
  createTaskRequest,
  deleteTaskRequest,
  fetchTasks,
  getStoredSession,
  logoutAccount,
  updateTaskRequest,
} from './api/client.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Sidebar, type TaskViewFilter } from './components/Sidebar.tsx';
import { TaskFormModal } from './components/TaskFormModal.tsx';
import { TaskRow } from './components/TaskRow.tsx';
import { useTaskSync } from './hooks/useTaskSync.ts';
import type {
  CreateTaskPayload,
  PublicUser,
  Task,
  TaskPriority,
  TaskStatus,
  WsEvent,
} from './types.ts';

type SortOrder = 'updated' | 'due' | 'priority';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const initialSession = useMemo(() => getStoredSession(), []);
  const [user, setUser] = useState<PublicUser | null>(initialSession?.user ?? null);
  const [token, setToken] = useState<string | null>(initialSession?.token ?? null);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<TaskViewFilter>('all');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('updated');

  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('medium');
  const [creatingQuick, setCreatingQuick] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const todayIso = getTodayIso();

  const loadAllTasks = useCallback(async (authToken: string) => {
    setLoadingTasks(true);
    setLoadError(null);
    try {
      const res = await fetchTasks(authToken);
      setTasks(res.tasks);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setToken(null);
        setTasks([]);
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'Unable to load tasks.');
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void loadAllTasks(token);
  }, [token, loadAllTasks]);

  const handleSyncEvent = useCallback((event: WsEvent) => {
    if (event.type === 'task:created') {
      setTasks((prev) => {
        if (prev.some((item) => item.id === event.task.id)) return prev;
        return [event.task, ...prev];
      });
    } else if (event.type === 'task:updated') {
      setTasks((prev) =>
        prev.map((item) => (item.id === event.task.id ? event.task : item))
      );
    } else if (event.type === 'task:deleted') {
      setTasks((prev) => prev.filter((item) => item.id !== event.taskId));
    }
  }, []);

  const handleStorageReload = useCallback(() => {
    if (token) {
      void loadAllTasks(token);
    }
  }, [token, loadAllTasks]);

  useTaskSync({
    userId: user?.id ?? null,
    onEvent: handleSyncEvent,
    onStorageReload: handleStorageReload,
  });

  const counts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let done = 0;
    let overdue = 0;

    for (const task of tasks) {
      if (task.status === 'todo') todo += 1;
      if (task.status === 'in_progress') inProgress += 1;
      if (task.status === 'done') done += 1;
      if (task.dueDate && task.dueDate < todayIso && task.status !== 'done') overdue += 1;
    }

    return {
      all: tasks.length,
      todo,
      in_progress: inProgress,
      done,
      overdue,
    };
  }, [tasks, todayIso]);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of tasks) {
      const cat = task.category || 'General';
      map.set(cat, (map.get(cat) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = tasks.filter((task) => {
      if (activeCategory && task.category !== activeCategory) {
        return false;
      }

      if (!activeCategory) {
        if (activeView === 'todo' && task.status !== 'todo') return false;
        if (activeView === 'in_progress' && task.status !== 'in_progress') return false;
        if (activeView === 'done' && task.status !== 'done') return false;
        if (
          activeView === 'overdue' &&
          !(task.dueDate && task.dueDate < todayIso && task.status !== 'done')
        ) {
          return false;
        }
      }

      if (q) {
        const hay = `${task.title} ${task.description} ${task.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'priority') {
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
      } else if (sortOrder === 'due') {
        if (a.dueDate && b.dueDate) {
          const cmp = a.dueDate.localeCompare(b.dueDate);
          if (cmp !== 0) return cmp;
        } else if (a.dueDate) {
          return -1;
        } else if (b.dueDate) {
          return 1;
        }
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [tasks, activeCategory, activeView, searchQuery, sortOrder, todayIso]);

  if (!user || !token) {
    return (
      <AuthScreen
        onAuthenticated={(authUser, authToken) => {
          setUser(authUser);
          setToken(authToken);
        }}
      />
    );
  }

  async function handleLogout() {
    setUser(null);
    setToken(null);
    setTasks([]);
    await logoutAccount();
  }

  async function handleQuickAdd(e: FormEvent) {
    e.preventDefault();
    if (!token || !quickTitle.trim()) return;

    setCreatingQuick(true);
    setActionError(null);
    try {
      const { task } = await createTaskRequest(token, {
        title: quickTitle.trim(),
        priority: quickPriority,
        category: activeCategory ?? 'General',
        status: activeView === 'in_progress' ? 'in_progress' : 'todo',
      });
      setTasks((prev) => (prev.some((t) => t.id === task.id) ? prev : [task, ...prev]));
      setQuickTitle('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setCreatingQuick(false);
    }
  }

  async function handleSaveModal(payload: CreateTaskPayload) {
    if (!token) return;
    setActionError(null);
    if (editingTask) {
      const { task } = await updateTaskRequest(token, editingTask.id, payload);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
    } else {
      const { task } = await createTaskRequest(token, payload);
      setTasks((prev) => (prev.some((t) => t.id === task.id) ? prev : [task, ...prev]));
    }
  }

  async function handleToggleDone(task: Task) {
    if (!token) return;
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    setActionError(null);
    try {
      const { task: updated } = await updateTaskRequest(token, task.id, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update task.');
    }
  }

  async function handleChangeStatus(task: Task, status: TaskStatus) {
    if (!token || task.status === status) return;
    setActionError(null);
    try {
      const { task: updated } = await updateTaskRequest(token, task.id, { status });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  async function handleDeleteTask(task: Task) {
    if (!token) return;
    setActionError(null);
    try {
      await deleteTaskRequest(token, task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  }

  const currentHeading = activeCategory
    ? activeCategory
    : activeView === 'all'
      ? 'All tasks'
      : activeView === 'todo'
        ? 'To do'
        : activeView === 'in_progress'
          ? 'In progress'
          : activeView === 'done'
            ? 'Completed'
            : 'Overdue';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <Sidebar
        user={user}
        activeView={activeView}
        activeCategory={activeCategory}
        categories={categories}
        counts={counts}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onSelectView={setActiveView}
        onSelectCategory={setActiveCategory}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">Workspace</span>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{currentHeading}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="h-10 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New task</span>
          </button>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <section
            aria-label="Task summary"
            className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
          >
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Total tasks</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
                {counts.all}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">To do</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
                {counts.todo}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">In progress</p>
              <p className="mt-1 text-2xl font-semibold text-amber-700 font-mono-tabular">
                {counts.in_progress}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Completed</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700 font-mono-tabular">
                {counts.done}
              </p>
            </div>
          </section>

          <form
            onSubmit={handleQuickAdd}
            className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <input
              type="text"
              value={quickTitle}
              maxLength={160}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add a task and press Enter..."
              aria-label="Quick add task title"
              className="flex-1 h-10 px-3 text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <div className="flex items-center gap-2 justify-end">
              <select
                value={quickPriority}
                onChange={(e) => setQuickPriority(e.target.value as TaskPriority)}
                aria-label="Quick add priority"
                className="h-10 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 cursor-pointer"
              >
                <option value="low">Low priority</option>
                <option value="medium">Normal priority</option>
                <option value="high">High priority</option>
              </select>
              <button
                type="submit"
                disabled={creatingQuick || !quickTitle.trim()}
                className="h-10 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {creatingQuick ? 'Adding...' : 'Add'}
              </button>
            </div>
          </form>

          {actionError && (
            <div
              role="alert"
              className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-4"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-xs font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by title, notes, or category..."
                  aria-label="Search tasks"
                  className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3">
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {visibleTasks.length} {visibleTasks.length === 1 ? 'task' : 'tasks'}
                </span>
                <label htmlFor="sort-select" className="sr-only">
                  Sort tasks
                </label>
                <select
                  id="sort-select"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 cursor-pointer"
                >
                  <option value="updated">Sort: Recently updated</option>
                  <option value="due">Sort: Due date</option>
                  <option value="priority">Sort: Priority</option>
                </select>
              </div>
            </div>

            {loadingTasks ? (
              <div className="divide-y divide-slate-200" aria-busy="true">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="px-5 py-4 animate-pulse flex items-center gap-3">
                    <div className="w-5 h-5 rounded-md bg-slate-200" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-slate-200 rounded w-1/3" />
                      <div className="h-3 bg-slate-100 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="px-6 py-12 text-center space-y-3">
                <p className="text-sm text-red-700">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadAllTasks(token)}
                  className="h-9 px-4 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  {tasks.length === 0
                    ? 'No tasks yet'
                    : 'No tasks match your current filters'}
                </p>
                <p className="text-sm text-slate-500 max-w-sm mx-auto">
                  {tasks.length === 0
                    ? 'Use the quick add bar above or create a detailed task to get started.'
                    : 'Try clearing your search query or switching to another view.'}
                </p>
                {tasks.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setModalOpen(true);
                    }}
                    className="h-9 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Create first task
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visibleTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    todayIso={todayIso}
                    onToggleDone={handleToggleDone}
                    onChangeStatus={handleChangeStatus}
                    onEdit={(selected) => {
                      setEditingTask(selected);
                      setModalOpen(true);
                    }}
                    onDelete={handleDeleteTask}
                  />
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      <TaskFormModal
        open={modalOpen}
        editingTask={editingTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
        onSubmit={handleSaveModal}
      />
    </div>
  );
}
