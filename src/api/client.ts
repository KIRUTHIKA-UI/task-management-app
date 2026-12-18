import type {
  CreateTaskPayload,
  PublicUser,
  Task,
  UpdateTaskPayload,
  WsEvent,
} from '../types.ts';

const USERS_KEY = 'docket.users.v1';
const TASKS_KEY = 'docket.tasks.v1';
const SESSION_KEY = 'docket.session.v1';
const SYNC_CHANNEL = 'docket.sync.v1';

interface StoredLocalUser extends PublicUser {
  passwordHash: string;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function emitSyncEvent(event: WsEvent): void {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(SYNC_CHANNEL);
    channel.postMessage(event);
    channel.close();
  }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateId(): string {
  if (typeof window.crypto?.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function toPublicUser(user: StoredLocalUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function requireUserBySession(sessionToken: string): PublicUser {
  const session = readJson<{ userId: string } | null>(SESSION_KEY, null);
  const users = readJson<StoredLocalUser[]>(USERS_KEY, []);
  const userId = session?.userId || sessionToken;
  const user = users.find((u) => u.id === userId);
  if (!user) {
    throw new ApiError('Session is invalid or expired.', 401);
  }
  return toPublicUser(user);
}

export function getStoredSession(): { user: PublicUser; token: string } | null {
  const session = readJson<{ userId: string } | null>(SESSION_KEY, null);
  if (!session?.userId) return null;
  const users = readJson<StoredLocalUser[]>(USERS_KEY, []);
  const user = users.find((u) => u.id === session.userId);
  if (!user) {
    window.localStorage.removeItem(SESSION_KEY);
    return null;
  }
  return { user: toPublicUser(user), token: user.id };
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (name.length < 2 || name.length > 80) {
    throw new ApiError('Name must be between 2 and 80 characters.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError('Please provide a valid email address.', 400);
  }
  if (password.length < 8) {
    throw new ApiError('Password must be at least 8 characters.', 400);
  }

  const users = readJson<StoredLocalUser[]>(USERS_KEY, []);
  if (users.some((u) => u.email === email)) {
    throw new ApiError('An account with this email already exists.', 409);
  }

  const id = generateId();
  const passwordHash = await hashPassword(password, id);
  const newUser: StoredLocalUser = {
    id,
    name,
    email,
    role: 'member',
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  writeJson(USERS_KEY, [...users, newUser]);
  writeJson(SESSION_KEY, { userId: newUser.id });

  return { user: toPublicUser(newUser), token: newUser.id };
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new ApiError('Email and password are required.', 400);
  }

  const users = readJson<StoredLocalUser[]>(USERS_KEY, []);
  const existing = users.find((u) => u.email === email);
  if (!existing) {
    throw new ApiError('Invalid email or password.', 401);
  }

  const candidateHash = await hashPassword(password, existing.id);
  if (candidateHash !== existing.passwordHash) {
    throw new ApiError('Invalid email or password.', 401);
  }

  writeJson(SESSION_KEY, { userId: existing.id });
  return { user: toPublicUser(existing), token: existing.id };
}

export async function logoutAccount(): Promise<{ ok: boolean }> {
  window.localStorage.removeItem(SESSION_KEY);
  return { ok: true };
}

export async function fetchTasks(token: string): Promise<{ tasks: Task[] }> {
  const user = requireUserBySession(token);
  const allTasks = readJson<Task[]>(TASKS_KEY, []);
  const userTasks = allTasks
    .filter((t) => t.userId === user.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { tasks: userTasks };
}

export async function createTaskRequest(
  token: string,
  payload: CreateTaskPayload
): Promise<{ task: Task }> {
  const user = requireUserBySession(token);
  const title = payload.title.trim();
  if (!title || title.length > 160) {
    throw new ApiError('Task title must be between 1 and 160 characters.', 400);
  }

  const now = new Date().toISOString();
  const task: Task = {
    id: generateId(),
    userId: user.id,
    title,
    description: (payload.description ?? '').trim(),
    status: payload.status ?? 'todo',
    priority: payload.priority ?? 'medium',
    category: (payload.category ?? 'General').trim() || 'General',
    dueDate: payload.dueDate ?? null,
    createdAt: now,
    updatedAt: now,
  };

  const allTasks = readJson<Task[]>(TASKS_KEY, []);
  writeJson(TASKS_KEY, [task, ...allTasks]);
  emitSyncEvent({ type: 'task:created', task });
  return { task };
}

export async function updateTaskRequest(
  token: string,
  taskId: string,
  payload: UpdateTaskPayload
): Promise<{ task: Task }> {
  const user = requireUserBySession(token);
  const allTasks = readJson<Task[]>(TASKS_KEY, []);
  const idx = allTasks.findIndex((t) => t.id === taskId);
  if (idx === -1) {
    throw new ApiError('Task not found.', 404);
  }

  const current = allTasks[idx];
  if (current.userId !== user.id) {
    throw new ApiError('You do not have permission to update this task.', 403);
  }

  const nextTitle = payload.title !== undefined ? payload.title.trim() : current.title;
  if (!nextTitle || nextTitle.length > 160) {
    throw new ApiError('Task title must be between 1 and 160 characters.', 400);
  }

  const updated: Task = {
    ...current,
    ...(payload.title !== undefined ? { title: nextTitle } : {}),
    ...(payload.description !== undefined ? { description: payload.description.trim() } : {}),
    ...(payload.status !== undefined ? { status: payload.status } : {}),
    ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
    ...(payload.category !== undefined
      ? { category: payload.category.trim() || 'General' }
      : {}),
    ...(payload.dueDate !== undefined ? { dueDate: payload.dueDate } : {}),
    updatedAt: new Date().toISOString(),
  };

  allTasks[idx] = updated;
  writeJson(TASKS_KEY, allTasks);
  emitSyncEvent({ type: 'task:updated', task: updated });
  return { task: updated };
}

export async function deleteTaskRequest(
  token: string,
  taskId: string
): Promise<{ deletedId: string }> {
  const user = requireUserBySession(token);
  const allTasks = readJson<Task[]>(TASKS_KEY, []);
  const existing = allTasks.find((t) => t.id === taskId);
  if (!existing) {
    throw new ApiError('Task not found.', 404);
  }
  if (existing.userId !== user.id) {
    throw new ApiError('You do not have permission to delete this task.', 403);
  }

  writeJson(
    TASKS_KEY,
    allTasks.filter((t) => t.id !== taskId)
  );
  emitSyncEvent({ type: 'task:deleted', taskId });
  return { deletedId: taskId };
}
