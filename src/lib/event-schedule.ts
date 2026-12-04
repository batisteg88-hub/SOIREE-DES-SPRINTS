/**
 * Public event schedule (arrival + end) from Gestion → Plateforme.
 * Times are HH:mm on the competition day (eventDate).
 */

export type EventScheduleTimes = {
  arrivalRecommendedTime: string;
  arrivalLatestTime: string;
  eventEndTime: string;
};

/** Defaults matching the current Soirée des Sprints schedule. */
export const DEFAULT_EVENT_SCHEDULE: EventScheduleTimes = {
  arrivalRecommendedTime: '18:15',
  arrivalLatestTime: '18:45',
  eventEndTime: '19:45',
};

const HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Normalize loose HH:mm input; returns null if invalid. */
export function normalizeHhMm(value: string | null | undefined): string | null {
  const raw = (value || '').trim();
  if (!raw) return null;
  const m = raw.match(HHMM_RE);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

export function resolveEventSchedule(partial?: {
  arrivalRecommendedTime?: string | null;
  arrivalLatestTime?: string | null;
  eventEndTime?: string | null;
} | null): EventScheduleTimes {
  return {
    arrivalRecommendedTime:
      normalizeHhMm(partial?.arrivalRecommendedTime) ||
      DEFAULT_EVENT_SCHEDULE.arrivalRecommendedTime,
    arrivalLatestTime:
      normalizeHhMm(partial?.arrivalLatestTime) ||
      DEFAULT_EVENT_SCHEDULE.arrivalLatestTime,
    eventEndTime:
      normalizeHhMm(partial?.eventEndTime) || DEFAULT_EVENT_SCHEDULE.eventEndTime,
  };
}

/** French clock: "18 h 15" or "18 h" when minutes are 00. */
export function formatFrenchClock(hhmm: string): string {
  const normalized = normalizeHhMm(hhmm);
  if (!normalized) return hhmm;
  const [h, m] = normalized.split(':');
  const hour = String(parseInt(h, 10));
  if (m === '00') return `${hour} h`;
  return `${hour} h ${m}`;
}

/** Homepage range: arrival conseillée → fin. */
export function formatEventHoursRange(schedule: EventScheduleTimes): string {
  return `${formatFrenchClock(schedule.arrivalRecommendedTime)} → ${formatFrenchClock(schedule.eventEndTime)}`;
}

/** Short note under the hours on the public homepage. */
export function formatArrivalNote(schedule: EventScheduleTimes): string {
  return `Arrivée conseillée à ${formatFrenchClock(schedule.arrivalRecommendedTime)} · possible jusqu’à ${formatFrenchClock(schedule.arrivalLatestTime)}`;
}

/** Calendar reminder body for the competition start. */
export function buildCompetitionReminderDescription(schedule: EventScheduleTimes): string {
  return (
    `Présentez-vous à ${formatFrenchClock(schedule.arrivalRecommendedTime)} pour l’échauffement. ` +
    `En cas de retard, arrivée possible jusqu’à ${formatFrenchClock(schedule.arrivalLatestTime)}. ` +
    `Fin prévue vers ${formatFrenchClock(schedule.eventEndTime)}. ` +
    `Piscine Les Océanautes (32 rue de Verdun, Nancy).`
  );
}

/**
 * Duration in minutes from competition start (eventDate) to event end time,
 * for calendar DTEND. Falls back to 90 if parsing fails.
 */
export function eventDurationMinutesFromStart(
  eventDateIso: string,
  eventEndTime: string
): number {
  const start = new Date(eventDateIso);
  if (isNaN(start.getTime())) return 90;
  const endNorm = normalizeHhMm(eventEndTime);
  if (!endNorm) return 90;
  const [eh, em] = endNorm.split(':').map((n) => parseInt(n, 10));
  const end = new Date(start);
  end.setHours(eh, em, 0, 0);
  const mins = Math.round((end.getTime() - start.getTime()) / 60000);
  return mins > 0 ? mins : 90;
}
