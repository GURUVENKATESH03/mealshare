export type ActionToast = { id: number; type: 'success' | 'error'; message: string; createdAt: number };
const empty: readonly ActionToast[] = [];
let items: readonly ActionToast[] = empty;
let sequence = 0;
const listeners = new Set<() => void>();
function publish(next: readonly ActionToast[]) { items = next; for (const listener of listeners) listener(); }
function show(type: ActionToast['type'], message: string) {
  const existing = items.find(item => item.type === type && item.message === message);
  if (existing) { publish(items.map(item => item.id === existing.id ? { ...item, createdAt: Date.now() } : item)); return existing.id; }
  const item = { id: ++sequence, type, message, createdAt: Date.now() };
  publish([...items, item].slice(-3));
  return item.id;
}
export const actionToast = {
  success: (message: string) => show('success', message),
  error: (message: string) => show('error', message),
  dismiss: (id: number) => publish(items.filter(item => item.id !== id)),
  clear: () => publish(empty),
};
export const getActionToasts = () => items;
export const getServerToasts = () => empty;
export function subscribeActionToasts(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
