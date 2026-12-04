'use client';

import { useCallback } from 'react';
import { Bell, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  buildGoogleCalendarReminderUrl,
  downloadCalendarReminderIcs,
  type CalendarReminderKind,
} from '@/lib/calendar-reminder';
import { showCustomAlert } from '@/lib/alerts';
import { cn } from '@/lib/utils';

type CalendarReminderButtonsProps = {
  date: string;
  kind?: CalendarReminderKind;
  /** Dark hero (homepage) vs light card (inscription). */
  variant?: 'light' | 'dark';
  className?: string;
  /** Override calendar event body (e.g. schedule from AppConfig). */
  description?: string;
  /** Override event duration for DTEND. */
  durationMinutes?: number;
  /** @deprecated use `date` */
  openingDate?: string;
};

const LABELS: Record<CalendarReminderKind, { heading: string }> = {
  registration: {
    heading: "Recevoir un rappel à l'ouverture",
  },
  competition: {
    heading: 'Recevoir un rappel pour le début',
  },
};

export function RegistrationReminderButtons({
  date,
  openingDate,
  kind = 'registration',
  variant = 'light',
  className,
  description,
  durationMinutes,
}: CalendarReminderButtonsProps) {
  const targetDate = date || openingDate || '';
  const labels = LABELS[kind];

  const handleIphoneReminder = useCallback(() => {
    try {
      downloadCalendarReminderIcs({
        date: targetDate,
        kind,
        description,
        durationMinutes,
      });
      showCustomAlert(
        'Fichier calendrier téléchargé — ouvrez-le pour l’ajouter à l’agenda iPhone.',
        'success'
      );
    } catch (e) {
      console.error(e);
      showCustomAlert('Impossible de créer le rappel calendrier.', 'error');
    }
  }, [targetDate, kind, description, durationMinutes]);

  const handleAndroidReminder = useCallback(() => {
    try {
      const url = buildGoogleCalendarReminderUrl({
        date: targetDate,
        kind,
        description,
        durationMinutes,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      console.error(e);
      showCustomAlert('Impossible d’ouvrir Google Agenda.', 'error');
    }
  }, [targetDate, kind, description, durationMinutes]);

  if (!targetDate) return null;

  const isDark = variant === 'dark';
  const accent =
    kind === 'competition'
      ? {
          icon: isDark ? 'text-emerald-300' : 'text-emerald-600',
          heading: isDark ? 'text-emerald-100' : 'text-slate-600',
          outline: isDark
            ? 'border-emerald-300/40 bg-emerald-500/20 text-emerald-50 hover:bg-emerald-500/30'
            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
        }
      : {
          icon: isDark ? 'text-blue-300' : 'text-blue-600',
          heading: isDark ? 'text-blue-100' : 'text-slate-600',
          outline: isDark
            ? 'border-blue-300/40 bg-blue-500/20 text-blue-50 hover:bg-blue-500/30'
            : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100',
        };

  return (
    <div className={cn('w-full space-y-3', className)}>
      <p className={cn('text-sm font-bold flex items-center justify-center gap-2', accent.heading)}>
        <Bell className={cn('w-4 h-4', accent.icon)} />
        {labels.heading}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button
          type="button"
          onClick={handleIphoneReminder}
          className={cn(
            'h-12 rounded-xl font-bold',
            isDark
              ? 'bg-white text-slate-900 hover:bg-white/90'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          )}
        >
          <Smartphone className="w-4 h-4 mr-2" />
          Rappel iPhone (.ics)
        </Button>
        <Button
          type="button"
          onClick={handleAndroidReminder}
          variant="outline"
          className={cn('h-12 rounded-xl font-bold', accent.outline)}
        >
          <Bell className="w-4 h-4 mr-2" />
          Rappel Android (Google)
        </Button>
      </div>
    </div>
  );
}

/** Alias for clarity when used for competition start. */
export const CalendarReminderButtons = RegistrationReminderButtons;
