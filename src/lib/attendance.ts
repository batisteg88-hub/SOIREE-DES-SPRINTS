import type { AttendanceRecord, Heat, Swimmer } from '@/types';
import { normalizeName } from '@/lib/utils';

export function personKeyFromSwimmer(s: Pick<Swimmer, 'firstName' | 'lastName' | 'name'>): string {
  const composed = `${s.lastName || ''} ${s.firstName || ''}`.trim();
  return normalizeName(composed || s.name || '');
}

export function isRelaySwimmer(s: Swimmer): boolean {
  return (
    s.category === 'Relais' ||
    (s.name || '').toLowerCase().includes('relais') ||
    (s.firstName || '').toLowerCase() === 'relais'
  );
}

export function uniquePersonsFromSwimmers(swimmers: Swimmer[]) {
  const map = new Map<
    string,
    {
      personKey: string;
      firstName: string;
      lastName: string;
      name: string;
      team?: string;
      gender?: 'M' | 'F' | 'X';
      engagementIds: string[];
      events: string[];
    }
  >();

  for (const s of swimmers) {
    if (isRelaySwimmer(s)) continue;
    const personKey = personKeyFromSwimmer(s);
    if (!personKey) continue;
    const existing = map.get(personKey);
    if (existing) {
      existing.engagementIds.push(s.id);
      if (!existing.events.includes(s.event)) existing.events.push(s.event);
      if (!existing.team && s.team) existing.team = s.team;
    } else {
      map.set(personKey, {
        personKey,
        firstName: s.firstName,
        lastName: s.lastName,
        name: s.name || `${s.lastName} ${s.firstName}`.trim(),
        team: s.team,
        gender: s.gender,
        engagementIds: [s.id],
        events: [s.event],
      });
    }
  }
  return [...map.values()].sort((a, b) =>
    a.lastName.localeCompare(b.lastName, 'fr', { sensitivity: 'base' })
  );
}

export function makeCheckInToken(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Shared station check-in URL (one QR for everyone). */
export function stationCheckInUrl(origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/checkin`;
}

/** @deprecated personal tokens removed — prefer stationCheckInUrl */
export function checkInUrl(_token?: string, origin?: string): string {
  return stationCheckInUrl(origin);
}

/** Heat is completed when every lane has a non-empty result. */
export function isHeatCompleted(
  heat: Heat,
  results: Record<string, string> | null | undefined
): boolean {
  if (!heat.swimmers.length) return true;
  if (!results) return false;
  return heat.swimmers.every((s) => {
    const r = results[`${heat.id}-${s.id}`];
    return !!(r && (r.trim() !== '' || r.toUpperCase() === 'AT'));
  });
}

export function heatStillEditable(
  heat: Heat,
  results: Record<string, string> | null | undefined,
  activeHeatId: string | null
): boolean {
  if (isHeatCompleted(heat, results)) return false;
  // Once live has moved past this heat, don't silently re-add.
  if (activeHeatId && heat.id !== activeHeatId) {
    // Editable only if not completed — removal always ok; restore only if pending/progress.
    return true;
  }
  return true;
}

export function labelAttendanceStatus(status: AttendanceRecord['status']): string {
  if (status === 'present') return 'Présent';
  if (status === 'absent') return 'Absent';
  return 'En attente';
}

/** True when HH:mm cutoff is reached for today (local). */
export function isPastCutoffTime(cutoffHHmm: string | undefined | null, now = new Date()): boolean {
  if (!cutoffHHmm || !/^\d{1,2}:\d{2}$/.test(cutoffHHmm.trim())) return false;
  const [h, m] = cutoffHHmm.trim().split(':').map(Number);
  const cutoff = new Date(now);
  cutoff.setHours(h, m, 0, 0);
  return now.getTime() >= cutoff.getTime();
}
