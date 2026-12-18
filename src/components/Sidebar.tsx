import { LogOut, X } from 'lucide-react';
import type { PublicUser } from '../types.ts';

export type TaskViewFilter = 'all' | 'todo' | 'in_progress' | 'done' | 'overdue';

interface SidebarProps {
  user: PublicUser;
  activeView: TaskViewFilter;
  activeCategory: string | null;
  categories: { name: string; count: number }[];
  counts: {
    all: number;
    todo: number;
    in_progress: number;
    done: number;
    overdue: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: TaskViewFilter) => void;
  onSelectCategory: (category: string | null) => void;
  onLogout: () => void;
}

const VIEW_ITEMS: { id: TaskViewFilter; label: string }[] = [
  { id: 'all', label: 'All tasks' },
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Completed' },
  { id: 'overdue', label: 'Overdue' },
];

export function Sidebar({
  user,
  activeView,
  activeCategory,
  categories,
  counts,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onSelectCategory,
  onLogout,
}: SidebarProps) {
  const content = (
    <div className="h-full flex flex-col bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Docket
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Task views">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-slate-500">Views</p>
          <ul className="space-y-0.5">
            {VIEW_ITEMS.map((item) => {
              const isActive = activeView === item.id && activeCategory === null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory(null);
                      onSelectView(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full min-h-[40px] px-3 rounded-lg flex items-center justify-between text-sm transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span
                      className={`font-mono-tabular text-xs ${
                        isActive ? 'text-blue-700' : 'text-slate-500'
                      }`}
                    >
                      {counts[item.id]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {categories.length > 0 && (
          <div>
            <div className="px-3 mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Categories</p>
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => onSelectCategory(null)}
                  className="text-xs text-blue-700 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <ul className="space-y-0.5">
              {categories.map((cat) => {
                const isActive = activeCategory === cat.name;
                return (
                  <li key={cat.name}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory(isActive ? null : cat.name);
                        onCloseMobile();
                      }}
                      className={`w-full min-h-[40px] px-3 rounded-lg flex items-center justify-between text-sm transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 text-blue-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-100 font-medium'
                      }`}
                    >
                      <span className="truncate">{cat.name}</span>
                      <span
                        className={`font-mono-tabular text-xs ${
                          isActive ? 'text-blue-700' : 'text-slate-500'
                        }`}
                      >
                        {cat.count}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{content}</aside>
        </div>
      )}
    </>
  );
}
