interface SyncTriggerHandlers {
  syncNow: () => Promise<boolean>;
  autoSyncIfOnline: () => Promise<boolean>;
}

let handlers: SyncTriggerHandlers | null = null;

export function registerSyncTriggerHandlers(nextHandlers: SyncTriggerHandlers): void {
  handlers = nextHandlers;
}

export function requestSyncNow(): void {
  if (handlers) {
    void handlers.syncNow();
  }
}

export function requestAutoSync(): void {
  if (handlers) {
    void handlers.autoSyncIfOnline();
  }
}
