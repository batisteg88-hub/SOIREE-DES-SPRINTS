/**
 * Calendar reminders (iPhone via .ics, Android via Google Calendar).
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** UTC stamp for ICS: YYYYMMDDTHHMMSSZ */
export function toIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export type CalendarReminderKind = 'registration' | 'competition';

export type CalendarReminderInput = {
  date: string;
  kind?: CalendarReminderKind;
  title?: string;
  description?: string;
  durationMinutes?: number;
  /** @deprecated use `date` */
  openingDate?: string;
};

const DEFAULTS: Record<
  CalendarReminderKind,
  { title: string; description: string; durationMinutes: number; uidPrefix: string; fileName: string }
> = {
  registration: {
    title: 'Ouverture des inscriptions — Soirée des Sprints',
    description:
      'Les inscriptions à la Soirée des Sprints ouvrent maintenant. Revenez sur le site pour vous inscrire.',
    durationMinutes: 30,
    uidPrefix: 'sds-inscriptions',
    fileName: 'rappel-ouverture-inscriptions-sds.ics',
  },
  competition: {
    title: 'Début de la compétition — Soirée des Sprints',
    // Overridden from AppConfig when reminder buttons pass a description.
    description:
      'Présentez-vous à l’heure d’arrivée conseillée pour l’échauffement. Piscine Les Océanautes (32 rue de Verdun, Nancy).',
    durationMinutes: 90,
    uidPrefix: 'sds-competition',
    fileName: 'rappel-debut-competition-sds.ics',
  },
};

function resolveInput(input: CalendarReminderInput) {
  const kind = input.kind ?? 'registration';
  const defaults = DEFAULTS[kind];
  const date = input.date || input.openingDate;
  if (!date) throw new Error('Missing reminder date');
  return {
    kind,
    date,
    title: input.title ?? defaults.title,
    description: input.description ?? defaults.description,
    durationMinutes: input.durationMinutes ?? defaults.durationMinutes,
    uidPrefix: defaults.uidPrefix,
    fileName: defaults.fileName,
  };
}

export function buildCalendarReminderIcs(input: CalendarReminderInput): string {
  const { kind, date, title, description, durationMinutes, uidPrefix } = resolveInput(input);
  const start = new Date(date);
  if (isNaN(start.getTime())) {
    throw new Error('Invalid reminder date');
  }
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  const uid = `${uidPrefix}-${start.getTime()}@soiree-des-sprints`;
  const stamp = toIcsUtc(new Date());
  // Competition: present 10 min early for warm-up; registration stays 15 min.
  const earlyAlarm = kind === 'competition' ? '-PT10M' : '-PT15M';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Soiree des Sprints//Reminders//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'LOCATION:Piscine universitaire Les Océanautes\\, 32 rue de Verdun\\, Nancy',
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(title)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    `TRIGGER:${earlyAlarm}`,
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Rappel : ${title}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** Download .ics — works with iPhone Calendar and most Android calendar apps. */
export function downloadCalendarReminderIcs(input: CalendarReminderInput): void {
  const resolved = resolveInput(input);
  const ics = buildCalendarReminderIcs(input);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = resolved.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Google Calendar “create event” URL — convenient on Android / Chrome. */
export function buildGoogleCalendarReminderUrl(input: CalendarReminderInput): string {
  const { date, title, description, durationMinutes } = resolveInput(input);
  const start = new Date(date);
  if (isNaN(start.getTime())) {
    throw new Error('Invalid reminder date');
  }
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    details: description,
    location: 'Piscine universitaire Les Océanautes, 32 rue de Verdun, Nancy',
    dates: `${toIcsUtc(start)}/${toIcsUtc(end)}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** @deprecated Prefer downloadCalendarReminderIcs({ date, kind: 'registration' }) */
export function downloadRegistrationReminderIcs(input: { openingDate: string } & Omit<CalendarReminderInput, 'date' | 'kind'>): void {
  downloadCalendarReminderIcs({ ...input, date: input.openingDate, kind: 'registration' });
}
