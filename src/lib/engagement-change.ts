import type { EngagementChangeRequestType, Swimmer } from '@/types';
import { normalizeEventName } from '@/lib/utils';

export function labelChangeRequestType(type: EngagementChangeRequestType): string {
  if (type === 'delete') return 'Suppression';
  if (type === 'change_time') return 'Changement de temps';
  return 'Changement d’épreuve';
}

export function labelChangeRequestStatus(status: string): string {
  if (status === 'pending') return 'En attente';
  if (status === 'approved') return 'Validée';
  if (status === 'rejected') return 'Refusée';
  return status;
}

/** After removing `toRemove`, remaining engagements must still include ≥1×25m and ≥1×50m. */
export function canRequestDelete(
  engagements: Swimmer[],
  toRemoveId: string
): { ok: true } | { ok: false; error: string } {
  const remaining = engagements.filter((e) => e.id !== toRemoveId);
  if (remaining.length === 0) {
    return { ok: false, error: 'Impossible de tout supprimer — au moins une épreuve doit rester.' };
  }
  const has25 = remaining.some((e) => e.event.toLowerCase().includes('25m'));
  const has50 = remaining.some((e) => e.event.toLowerCase().includes('50m'));
  if (!has25 || !has50) {
    return {
      ok: false,
      error: 'Suppression refusée : il doit rester au moins un 25m et un 50m.',
    };
  }
  return { ok: true };
}

export function eventAlreadyTaken(
  engagements: Swimmer[],
  eventName: string,
  exceptSwimmerId?: string
): boolean {
  const key = normalizeEventName(eventName);
  return engagements.some(
    (e) =>
      e.id !== exceptSwimmerId &&
      e.status === 'registered' &&
      normalizeEventName(e.event) === key
  );
}
