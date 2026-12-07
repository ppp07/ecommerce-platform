"use client";

import { useSyncExternalStore } from "react";

/**
 * Tiny external store backed by localStorage, for DEMO persistence only.
 * Device-local, unauthenticated and unsynchronised. It is NOT account storage and must be
 * replaced by authenticated, database-backed repositories (see docs/DATA-ARCHITECTURE.md).
 * Server snapshots always return `empty`, so hydration never mismatches.
 */
export function createLocalStore<T>(key: string, empty: T) {
  let cache: T | undefined;
  const listeners = new Set<() => void>();

  const read = (): T => {
    if (cache !== undefined) return cache;
    try {
      const raw = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
      cache = raw ? (JSON.parse(raw) as T) : empty;
    } catch {
      cache = empty;
    }
    return cache;
  };

  const notify = () => listeners.forEach((l) => l());

  const set = (next: T) => {
    cache = next;
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private mode / quota: keep in-memory state */
    }
    notify();
  };

  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        cache = undefined; // another tab changed it
        cb();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  };

  const useStore = () => useSyncExternalStore(subscribe, read, () => empty);
  return { useStore, set, read };
}
