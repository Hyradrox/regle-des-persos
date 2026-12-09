/** Signal « les données ont changé » : les écrans abonnés rechargent ce qu'ils affichent. */
const listeners = new Set<() => void>();

export function onDataChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitChange(): void {
  for (const fn of [...listeners]) fn();
}
