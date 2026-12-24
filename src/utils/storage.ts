import type {
  AppSettings,
  AssistantMessage,
  BuildingRecord,
  SatelliteComparisonRecord,
  SavedLocation,
} from '../types';
import { DEFAULT_SETTINGS } from './constants';

const DB_NAME = 'sitescan_db';
const DB_VERSION = 2;

const STORES = {
  records: 'records',
  locations: 'locations',
  chat: 'chat',
  settings: 'settings',
  satComparisons: 'satComparisons',
} as const;

const LS_FALLBACK_KEYS = {
  records: 'sitescan_records_v1',
  locations: 'sitescan_locations_v1',
  chat: 'sitescan_chat_v1',
  settings: 'sitescan_settings_v1',
  satComparisons: 'sitescan_sat_comparisons_v1',
};

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.records)) {
          db.createObjectStore(STORES.records, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.locations)) {
          db.createObjectStore(STORES.locations, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.chat)) {
          db.createObjectStore(STORES.chat, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.satComparisons)) {
          db.createObjectStore(STORES.satComparisons, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getAllFromStore<T>(storeName: string, lsKey: string): Promise<T[]> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem(lsKey);
      return raw ? (JSON.parse(raw) as T[]) : [];
    } catch {
      return [];
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putInStore<T>(storeName: string, value: T, lsKey: string, idKey = 'id'): Promise<void> {
  const db = await openDb();
  if (!db) {
    const existing = await getAllFromStore<Record<string, unknown>>(storeName, lsKey);
    const valRecord = value as unknown as Record<string, unknown>;
    const idx = existing.findIndex((item) => item[idKey] === valRecord[idKey]);
    if (idx >= 0) existing[idx] = valRecord;
    else existing.push(valRecord);
    localStorage.setItem(lsKey, JSON.stringify(existing));
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save data locally.'));
  });
}

async function deleteFromStore(storeName: string, id: string, lsKey: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    const existing = await getAllFromStore<Record<string, unknown>>(storeName, lsKey);
    localStorage.setItem(
      lsKey,
      JSON.stringify(existing.filter((item) => item.id !== id))
    );
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete local record.'));
  });
}

async function clearStore(storeName: string, lsKey: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    localStorage.removeItem(lsKey);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear local store.'));
  });
}

export async function loadRecords(): Promise<BuildingRecord[]> {
  const list = await getAllFromStore<BuildingRecord>(
    STORES.records,
    LS_FALLBACK_KEYS.records
  );
  return list.sort(
    (a, b) => new Date(b.assessedAt).getTime() - new Date(a.assessedAt).getTime()
  );
}

export async function saveRecord(record: BuildingRecord): Promise<void> {
  await putInStore(STORES.records, record, LS_FALLBACK_KEYS.records);
}

export async function deleteRecord(id: string): Promise<void> {
  await deleteFromStore(STORES.records, id, LS_FALLBACK_KEYS.records);
}

export async function loadLocations(): Promise<SavedLocation[]> {
  const list = await getAllFromStore<SavedLocation>(
    STORES.locations,
    LS_FALLBACK_KEYS.locations
  );
  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function saveLocation(location: SavedLocation): Promise<void> {
  await putInStore(STORES.locations, location, LS_FALLBACK_KEYS.locations);
}

export async function deleteLocation(id: string): Promise<void> {
  await deleteFromStore(STORES.locations, id, LS_FALLBACK_KEYS.locations);
}

export async function loadChatMessages(): Promise<AssistantMessage[]> {
  const list = await getAllFromStore<AssistantMessage>(
    STORES.chat,
    LS_FALLBACK_KEYS.chat
  );
  return list.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export async function saveChatMessage(message: AssistantMessage): Promise<void> {
  await putInStore(STORES.chat, message, LS_FALLBACK_KEYS.chat);
}

export async function clearChatMessages(): Promise<void> {
  await clearStore(STORES.chat, LS_FALLBACK_KEYS.chat);
}

const THREADS_KEY = 'sitescan_chat_threads_v2';

export function loadChatThreads(): import('../types').ChatThread[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as import('../types').ChatThread[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveChatThreads(threads: import('../types').ChatThread[]): void {
  try {
    // Strip large inline previewUrl from persisted history to stay within storage quota
    const compact = threads.slice(0, 20).map((t) => ({
      ...t,
      messages: t.messages.slice(-40).map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({
          name: a.name,
          kind: a.kind,
        })),
      })),
    }));
    localStorage.setItem(THREADS_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota errors silently so chat stays responsive in memory
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEYS.settings);
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.settings, 'readonly');
      const req = tx.objectStore(STORES.settings).get('app');
      req.onsuccess = () => {
        const result = req.result as { key: string; value: Partial<AppSettings> } | undefined;
        resolve(result ? { ...DEFAULT_SETTINGS, ...result.value } : DEFAULT_SETTINGS);
      };
      req.onerror = () => resolve(DEFAULT_SETTINGS);
    } catch {
      resolve(DEFAULT_SETTINGS);
    }
  });
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDb();
  if (!db) {
    localStorage.setItem(LS_FALLBACK_KEYS.settings, JSON.stringify(settings));
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.settings, 'readwrite');
    tx.objectStore(STORES.settings).put({ key: 'app', value: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save settings.'));
  });
}

export async function loadSatComparisons(): Promise<SatelliteComparisonRecord[]> {
  const list = await getAllFromStore<SatelliteComparisonRecord>(
    STORES.satComparisons,
    LS_FALLBACK_KEYS.satComparisons
  );
  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function saveSatComparison(record: SatelliteComparisonRecord): Promise<void> {
  await putInStore(STORES.satComparisons, record, LS_FALLBACK_KEYS.satComparisons);
}

export async function deleteSatComparison(id: string): Promise<void> {
  await deleteFromStore(STORES.satComparisons, id, LS_FALLBACK_KEYS.satComparisons);
}

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    clearStore(STORES.records, LS_FALLBACK_KEYS.records),
    clearStore(STORES.locations, LS_FALLBACK_KEYS.locations),
    clearStore(STORES.chat, LS_FALLBACK_KEYS.chat),
    clearStore(STORES.satComparisons, LS_FALLBACK_KEYS.satComparisons),
  ]);
}
