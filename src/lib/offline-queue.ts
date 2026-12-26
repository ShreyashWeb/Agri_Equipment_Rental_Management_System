// Offline-first outbox for Operator field entries (Rule 8: Frontend Design PDF).
// When the mobile network is weak or offline in the field, operator submissions
// are queued in localStorage and sent later when connectivity returns.

export interface OfflineEntry {
  id: string;
  kind: "start_job" | "complete_job" | "diesel" | "breakdown";
  label: string;
  payload: Record<string, unknown>;
  bookingId?: number | string;
  createdAt: string;
}

const STORAGE_KEY = "dharti_operator_offline_queue";

export function getOfflineQueue(): OfflineEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OfflineEntry[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineEntry(
  entry: Omit<OfflineEntry, "id" | "createdAt">
): OfflineEntry {
  const item: OfflineEntry = {
    ...entry,
    id: `OQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    const list = getOfflineQueue();
    list.push(item);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }
  return item;
}

export function removeOfflineEntry(id: string): void {
  if (typeof window === "undefined") return;
  const next = getOfflineQueue().filter((item) => item.id !== id);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function clearOfflineQueue(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
