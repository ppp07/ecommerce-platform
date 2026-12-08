"use client";

import { useSyncExternalStore } from "react";

/** In-memory external store (not persisted). Holds server-owned state mirrored in the browser. */
export function createMemoryStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((l) => l());
    },
    useStore: () =>
      useSyncExternalStore(
        (cb) => {
          listeners.add(cb);
          return () => listeners.delete(cb);
        },
        () => value,
        () => initial,
      ),
  };
}
