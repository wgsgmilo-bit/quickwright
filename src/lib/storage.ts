/**
 * Local persistence helpers (IndexedDB with graceful fallback).
 * Used for autosave and the rig library. Project files themselves are saved as `.qwr` files.
 */
import type { Project, RigLibraryEntry } from './types';

const DB_NAME = 'quickwright';
const DB_VERSION = 1;
const STORE = 'kv';
const AUTOSAVE_KEY = 'autosave-project';
const LIBRARY_KEY = 'rig-library';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage when IndexedDB is unavailable (e.g. private mode).
    try {
      const raw = localStorage.getItem(`quickwright:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    try {
      localStorage.setItem(`quickwright:${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

export async function saveAutosave(project: Project): Promise<boolean> {
  return idbSet(AUTOSAVE_KEY, project);
}

export async function loadAutosave(): Promise<Project | null> {
  return idbGet<Project>(AUTOSAVE_KEY);
}

export async function clearAutosave(): Promise<void> {
  await idbSet(AUTOSAVE_KEY, null);
}

export async function loadRigLibrary(): Promise<RigLibraryEntry[]> {
  const data = await idbGet<RigLibraryEntry[]>(LIBRARY_KEY);
  return Array.isArray(data) ? data : [];
}

export async function saveRigLibrary(entries: RigLibraryEntry[]): Promise<boolean> {
  return idbSet(LIBRARY_KEY, entries);
}

export function hasSeenTutorial(): boolean {
  try {
    return localStorage.getItem('quickwright:tutorial-seen') === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  try {
    localStorage.setItem('quickwright:tutorial-seen', '1');
  } catch {
    /* ignore */
  }
}

export function loadLayout(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem('quickwright:layout');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveLayout(layout: Record<string, unknown>): void {
  try {
    localStorage.setItem('quickwright:layout', JSON.stringify(layout));
  } catch {
    /* ignore */
  }
}
