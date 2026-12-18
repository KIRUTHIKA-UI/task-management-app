import { useEffect, useRef } from 'react';
import type { WsEvent } from '../types.ts';

const SYNC_CHANNEL = 'docket.sync.v1';
const TASKS_KEY = 'docket.tasks.v1';

interface UseTaskSyncOptions {
  userId: string | null;
  onEvent: (event: WsEvent) => void;
  onStorageReload: () => void;
}

export function useTaskSync({ userId, onEvent, onStorageReload }: UseTaskSyncOptions): void {
  const onEventRef = useRef(onEvent);
  const onStorageReloadRef = useRef(onStorageReload);

  onEventRef.current = onEvent;
  onStorageReloadRef.current = onStorageReload;

  useEffect(() => {
    if (!userId) return;

    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SYNC_CHANNEL) : null;

    if (channel) {
      channel.onmessage = (msg: MessageEvent<WsEvent>) => {
        const event = msg.data;
        if (!event) return;
        if (event.type === 'task:created' || event.type === 'task:updated') {
          if (event.task.userId !== userId) return;
        }
        onEventRef.current(event);
      };
    }

    function handleStorage(e: StorageEvent) {
      if (e.key === TASKS_KEY) {
        onStorageReloadRef.current();
      }
    }

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, [userId]);
}
