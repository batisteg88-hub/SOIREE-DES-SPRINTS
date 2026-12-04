'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  Lock,
  Pencil,
  Save,
  Trash2,
  UserRound,
} from 'lucide-react';
import type { EngagementChangeRequestType, Profile, Swimmer } from '@/types';
import { genderLabel } from '@/lib/constants';
import { normalizeEventName, normalizeName, sanitizeTimeInput, timeToSeconds } from '@/lib/utils';
import { showCustomAlert } from '@/lib/alerts';
import {
  canRequestDelete,
  labelChangeRequestStatus,
  labelChangeRequestType,
} from '@/lib/engagement-change';
import { useEngagementChangeRequests } from '@/hooks/use-engagement-change-requests';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { SiteFeedbackPromptDialog } from '@/components/site-feedback-prompt-dialog';
import { ProfilePhotoEditor } from '@/components/profile/profile-photo-editor';

type EntryTimes = Record<string, string>;
type TimeErrors = Record<string, string>;

type VerifiedRegistrationPanelProps = {
  linkedProfile: Profile;
  eventNames: string[];
  swimmers: Swimmer[];
  authLink?: {
    authUid: string;
    authProvider?: 'email' | 'google' | 'twitter' | null;
    email?: string | null;
  };
  handleAddSwimmer: (
    swimmer: Omit<Swimmer, 'id' | 'status'>,
    authLink?: {
      authUid: string;
      authProvider?: 'email' | 'google' | 'twitter' | null;
      email?: string | null;
    }
  ) => Promise<boolean>;
};

export function VerifiedRegistrationPanel({
  linkedProfile,
  eventNames,
  swimmers,
  authLink,
  handleAddSwimmer,
}: VerifiedRegistrationPanelProps) {
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [entryTimes, setEntryTimes] = useState<EntryTimes>({});
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestFor, setRequestFor] = useState<Swimmer | null>(null);
  const [requestType, setRequestType] = useState<EngagementChangeRequestType>('change_time');
  const [requestTime, setRequestTime] = useState('');
  const [requestEvent, setRequestEvent] = useState('');
  const [requestReason, setRequestReason] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const [feedbackPromptOpen, setFeedbackPromptOpen] = useState(false);

  const { pendingBySwimmerId, createRequest } = useEngagementChangeRequests(
    authLink?.authUid || null
  );

  const profileKey = useMemo(
    () =>
      normalizeName(
        linkedProfile.name || `${linkedProfile.lastName} ${linkedProfile.firstName}`
      ),
    [linkedProfile]
  );

  const myEngagements = useMemo(() => {
    return swimmers.filter((s) => {
      const key = normalizeName(s.name || `${s.lastName || ''} ${s.firstName || ''}`);
      return key === profileKey;
    });
  }, [swimmers, profileKey]);

  const registeredEventKeys = useMemo(() => {
    return new Set(myEngagements.map((e) => normalizeEventName(e.event)));
  }, [myEngagements]);

  const availableEvents = useMemo(() => {
    return eventNames.filter((e) => !registeredEventKeys.has(normalizeEventName(e)));
  }, [eventNames, registeredEventKeys]);

  const existingHas25 = useMemo(
    () => myEngagements.some((e) => e.event.toLowerCase().includes('25m')),
    [myEngagements]
  );
  const existingHas50 = useMemo(
    () => myEngagements.some((e) => e.event.toLowerCase().includes('50m')),
    [myEngagements]
  );

  const timeErrors = useMemo<TimeErrors>(() => {
    const errors: TimeErrors = {};
    for (const eventName of selectedEvents) {
      const time = entryTimes[eventName];
      if (!time) continue;
      const timeInSeconds = timeToSeconds(time);
      if (eventName.includes('25m') && timeInSeconds < 9) {
        errors[eventName] = 'Temps trop rapide (< 9s)';
      }
      if (eventName.includes('50m') && timeInSeconds < 20) {
        errors[eventName] = 'Temps trop rapide (< 20s)';
      }
      const normalizedCurrent = normalizeEventName(eventName);
      const bestTimeKey = linkedProfile.bestTimes
        ? Object.keys(linkedProfile.bestTimes).find(
            (k) => normalizeEventName(k) === normalizedCurrent
          )
        : null;
      const officialBestTimeStr = bestTimeKey
        ? linkedProfile.bestTimes![bestTimeKey]
        : null;
      if (officialBestTimeStr && officialBestTimeStr !== 'AT') {
        const officialSec = timeToSeconds(officialBestTimeStr);
        if (timeInSeconds < officialSec) {
          errors[eventName] = `Impossible: > Record (${officialBestTimeStr})`;
        }
      }
    }
    return errors;
  }, [selectedEvents, entryTimes, linkedProfile.bestTimes]);

  const selectedHas25 = selectedEvents.some((e) => e.toLowerCase().includes('25m'));
  const selectedHas50 = selectedEvents.some((e) => e.toLowerCase().includes('50m'));
  const distanceRuleMet =
    (existingHas25 || selectedHas25) && (existingHas50 || selectedHas50);
  const areTimesValid = Object.keys(timeErrors).length === 0;
  const canSubmit =
    selectedEvents.length > 0 && areTimesValid && distanceRuleMet && availableEvents.length > 0;

  const handleEventToggle = (eventName: string) => {
    setSelectedEvents((prev) =>
      prev.includes(eventName) ? prev.filter((e) => e !== eventName) : [...prev, eventName]
    );
  };

  const handleTimeChange = (eventName: string, time: string) => {
    setEntryTimes((prev) => ({ ...prev, [eventName]: sanitizeTimeInput(time) }));
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      if (selectedEvents.length === 0) {
        showCustomAlert('Choisissez au moins une épreuve disponible.', 'warning');
      } else if (!distanceRuleMet) {
        showCustomAlert('Il faut au total une épreuve 25m ET une 50m (déjà prises ou nouvelles).', 'warning');
      } else if (!areTimesValid) {
        showCustomAlert('Corrigez les temps invalides.', 'warning');
      }
      return;
    }
    setIsDialogOpen(true);
  };

  const handleConfirmRegistration = async () => {
    setIsSubmitting(true);
    const fullName =
      linkedProfile.name ||
      `${(linkedProfile.lastName || '').toUpperCase()} ${linkedProfile.firstName || ''}`.trim();
    const teamToSubmit =
      !linkedProfile.team || linkedProfile.team === 'none'
        ? 'Indépendant'
        : linkedProfile.team.trim();

    try {
      const results = await Promise.all(
        selectedEvents.map((event) => {
          const normalizedCurrent = normalizeEventName(event);
          const bestTimeKey = linkedProfile.bestTimes
            ? Object.keys(linkedProfile.bestTimes).find(
                (k) => normalizeEventName(k) === normalizedCurrent
              )
            : null;
          const officialTime = bestTimeKey
            ? linkedProfile.bestTimes![bestTimeKey]
            : null;

          return handleAddSwimmer(
            {
              firstName: linkedProfile.firstName,
              lastName: linkedProfile.lastName,
              gender: linkedProfile.gender,
              category: linkedProfile.category || 'Étudiant',
              name: fullName,
              team: teamToSubmit,
              event,
              entryTime: officialTime || entryTimes[event] || '',
            },
            authLink
          );
        })
      );

      if (results.every(Boolean)) {
        showCustomAlert('Engagements mis à jour.', 'success');
        setSelectedEvents([]);
        setEntryTimes({});
        setIsDialogOpen(false);
        setFeedbackPromptOpen(true);
      } else {
        showCustomAlert('Certaines épreuves n’ont pas pu être ajoutées.', 'error');
      }
    } catch (error) {
      console.error(error);
      showCustomAlert('Une erreur est survenue.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 md:px-8 py-4 md:py-8 space-y-6">
      <Card className="bg-white p-4 md:p-6 shadow-sm border-slate-200 rounded-xl overflow-hidden">
        <CardHeader className="p-0 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <CardTitle className="text-xl md:text-2xl flex items-center gap-2 text-slate-800">
                <BadgeCheck className="w-6 h-6 text-emerald-600" />
                Mon engagement
              </CardTitle>
            </div>
            <Button asChild variant="outline" size="sm" className="h-9 rounded-xl font-black uppercase text-[10px] tracking-wider shrink-0">
              <Link href={`/nageurs/${encodeURIComponent(linkedProfile.id)}`}>
                <UserRound className="w-3.5 h-3.5 mr-1.5" /> Ma fiche
              </Link>
            </Button>
          </div>

          <div className="mt-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white px-4 py-4">
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              <ProfilePhotoEditor
                profileId={linkedProfile.id}
                displayName={
                  linkedProfile.name ||
                  `${linkedProfile.lastName || ''} ${linkedProfile.firstName || ''}`.trim()
                }
                photoUrl={linkedProfile.photoUrl}
                canEdit
                tone="light"
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700/80">
                  Profil synchronisé
                </p>
                <p className="font-black uppercase tracking-tight text-slate-900 text-2xl leading-tight mt-1">
                  {linkedProfile.lastName} {linkedProfile.firstName}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1">
                    {genderLabel(linkedProfile.gender)}
                  </span>
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1">
                    {linkedProfile.category || '—'}
                  </span>
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1">
                    {linkedProfile.team || 'Indépendant'}
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-slate-500 font-medium">
                  Ajoute ta photo ici — elle apparaît aussi sur ta fiche et la vitrine des
                  records.
                </p>
              </div>
            </div>
          </div>

          {flashMessage && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900"
            >
              {flashMessage}
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Engagements en cours
              </h3>
              <span className="text-[11px] font-bold text-slate-500">
                {myEngagements.length} épreuve{myEngagements.length > 1 ? 's' : ''}
              </span>
            </div>
            {myEngagements.length === 0 ? (
              <p className="text-sm text-slate-500 font-medium">
                Aucune épreuve encore validée pour cette édition.
              </p>
            ) : (
              <ul className="space-y-2">
                {myEngagements.map((eng) => {
                  const pending = pendingBySwimmerId.get(eng.id);
                  const canDelete = canRequestDelete(myEngagements, eng.id).ok;
                  return (
                  <li
                    key={eng.id}
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 text-sm">{eng.event}</span>
                      <span className="font-mono text-xs text-slate-500">
                        {eng.entryTime || '—'}
                      </span>
                    </div>
                    {pending ? (
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                        Demande {labelChangeRequestType(pending.type).toLowerCase()} ·{' '}
                        {labelChangeRequestStatus(pending.status)}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-[10px] font-black uppercase tracking-wider"
                          onClick={() => {
                            setRequestFor(eng);
                            setRequestType('change_time');
                            setRequestTime(eng.entryTime || '');
                            setRequestEvent('');
                            setRequestReason('');
                          }}
                        >
                          <Pencil className="w-3 h-3 mr-1" /> Temps
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-[10px] font-black uppercase tracking-wider"
                          onClick={() => {
                            setRequestFor(eng);
                            setRequestType('change_event');
                            setRequestTime('');
                            setRequestEvent('');
                            setRequestReason('');
                          }}
                        >
                          <Pencil className="w-3 h-3 mr-1" /> Épreuve
                        </Button>
                        {canDelete && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-[10px] font-black uppercase tracking-wider border-red-200 text-red-700"
                            onClick={() => {
                              setRequestFor(eng);
                              setRequestType('delete');
                              setRequestTime('');
                              setRequestEvent('');
                              setRequestReason('');
                            }}
                          >
                            <Trash2 className="w-3 h-3 mr-1" /> Supprimer
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}
          </section>

          {requestFor && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-900">
                Demande admin · {labelChangeRequestType(requestType)} · {requestFor.event}
              </h3>
              {requestType === 'change_time' && (
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-500">Nouveau temps</Label>
                  <Input
                    value={requestTime}
                    onChange={(e) => setRequestTime(sanitizeTimeInput(e.target.value))}
                    placeholder="ex: 32.50"
                    className="bg-white h-10 font-mono"
                  />
                </div>
              )}
              {requestType === 'change_event' && (
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-500">Nouvelle épreuve</Label>
                  <Select value={requestEvent || undefined} onValueChange={setRequestEvent}>
                    <SelectTrigger className="bg-white h-10">
                      <SelectValue placeholder="Choisir…" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableEvents.map((e) => (
                        <SelectItem key={e} value={e}>{e}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {requestType === 'delete' && (
                <p className="text-sm text-amber-900 font-medium">
                  Demande de suppression de « {requestFor.event} » (soumise à validation).
                </p>
              )}
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-500">Motif (optionnel)</Label>
                <Input
                  value={requestReason}
                  onChange={(e) => setRequestReason(e.target.value)}
                  className="bg-white h-10"
                  placeholder="Pourquoi cette modification ?"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={requestBusy || !authLink?.authUid}
                  className="font-bold"
                  onClick={async () => {
                    if (!authLink?.authUid || !requestFor) return;
                    setRequestBusy(true);
                    try {
                      const res = await createRequest({
                        type: requestType,
                        engagement: requestFor,
                        allEngagements: myEngagements,
                        profileId: linkedProfile.id,
                        authUid: authLink.authUid,
                        email: authLink.email,
                        requestedEntryTime: requestType === 'change_time' ? requestTime : undefined,
                        requestedEvent: requestType === 'change_event' ? requestEvent : undefined,
                        reason: requestReason,
                      });
                      if (!res.ok) {
                        showCustomAlert(res.error || 'Échec.', 'error');
                        setFlashMessage(res.error || 'Échec de l’envoi.');
                        return;
                      }
                      const okMsg =
                        'Demande envoyée à l’administration. Suivi dans Engagements + cloche Notifications.';
                      showCustomAlert(okMsg, 'success');
                      setFlashMessage(okMsg);
                      setRequestFor(null);
                    } finally {
                      setRequestBusy(false);
                    }
                  }}
                >
                  {requestBusy ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Envoyer la demande
                </Button>
                <Button type="button" variant="outline" onClick={() => setRequestFor(null)}>
                  Annuler
                </Button>
              </div>
            </section>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 mb-2">
                Ajouter des épreuves
              </h3>
              {availableEvents.length === 0 ? (
                <p className="text-sm text-emerald-700 font-medium bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-3">
                  Tu es déjà inscrit à toutes les épreuves ouvertes.
                </p>
              ) : (
                <>
                  {!distanceRuleMet && (
                    <div className="mb-4 p-3 bg-blue-50 border border-blue-100 rounded-lg text-[11px] md:text-xs text-blue-800 flex items-center gap-3">
                      <AlertTriangle className="w-5 h-5 shrink-0 text-blue-600" />
                      <p>
                        Au total (déjà pris + nouveaux), il faut au moins{' '}
                        <strong>un 25m et un 50m</strong>.
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {availableEvents.map((e) => {
                      const error = timeErrors[e];
                      const isSelected = selectedEvents.includes(e);
                      const normalizedCurrent = normalizeEventName(e);
                      const bestTimeKey = linkedProfile.bestTimes
                        ? Object.keys(linkedProfile.bestTimes).find(
                            (k) => normalizeEventName(k) === normalizedCurrent
                          )
                        : null;
                      const officialBestTime = bestTimeKey
                        ? linkedProfile.bestTimes![bestTimeKey]
                        : null;
                      const isLocked = !!officialBestTime;

                      return (
                        <div
                          key={e}
                          className={`flex flex-col p-3 rounded-xl border transition-all ${
                            isSelected
                              ? 'bg-slate-50 border-blue-200 shadow-sm'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-3 cursor-pointer text-sm font-bold text-slate-700 flex-grow">
                              <Checkbox
                                id={`verified-event-${e}`}
                                checked={isSelected}
                                onCheckedChange={() => handleEventToggle(e)}
                                className="w-5 h-5 rounded-md"
                              />
                              {e}
                            </label>
                            {isLocked && (
                              <div className="flex items-center gap-1 text-[9px] font-black text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-full border border-blue-100 uppercase">
                                <Lock className="w-3 h-3" />
                                Officiel
                              </div>
                            )}
                          </div>
                          {isSelected && (
                            <div className="mt-3">
                              <Input
                                placeholder="Votre temps (ex: 32.50)"
                                className={`h-10 font-mono text-sm ${
                                  isLocked ? 'bg-slate-100 font-bold border-blue-100' : 'bg-white'
                                } ${error ? 'border-red-500 ring-red-500' : ''}`}
                                value={
                                  isLocked
                                    ? officialBestTime || ''
                                    : entryTimes[e] || ''
                                }
                                onChange={(evt) => handleTimeChange(e, evt.target.value)}
                                disabled={isLocked}
                              />
                              {error && (
                                <p className="text-red-600 text-[10px] mt-1 font-bold ml-1">
                                  {error}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            {availableEvents.length > 0 && (
              <AlertDialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <AlertDialogTrigger asChild>
                  <button
                    type="submit"
                    disabled={isSubmitting || !canSubmit}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 rounded-xl font-black shadow-lg shadow-emerald-200 flex items-center justify-center gap-3 text-lg disabled:bg-slate-300 disabled:shadow-none transition-all active:scale-95"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <Save className="w-6 h-6" />
                    )}
                    {isSubmitting ? 'Envoi…' : 'Ajouter ces épreuves'}
                  </button>
                </AlertDialogTrigger>
                <AlertDialogContent className="rounded-2xl max-w-[90vw] md:max-w-md">
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-xl font-black">
                      Confirmer l’ajout ?
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                      <div className="space-y-3 pt-2">
                        <p className="text-slate-600">
                          Ajout pour{' '}
                          <strong className="text-emerald-700 font-black">
                            {linkedProfile.lastName} {linkedProfile.firstName}
                          </strong>
                          :
                        </p>
                        <div className="bg-slate-50 p-3 rounded-xl border space-y-1">
                          {selectedEvents.map((ev) => {
                            const normalizedCurrent = normalizeEventName(ev);
                            const bestTimeKey = linkedProfile.bestTimes
                              ? Object.keys(linkedProfile.bestTimes).find(
                                  (k) => normalizeEventName(k) === normalizedCurrent
                                )
                              : null;
                            const timeToShow =
                              (bestTimeKey
                                ? linkedProfile.bestTimes![bestTimeKey]
                                : null) ||
                              entryTimes[ev] ||
                              '--:--';
                            return (
                              <div
                                key={ev}
                                className="flex justify-between items-center text-sm"
                              >
                                <span className="font-bold text-slate-700">{ev}</span>
                                <span className="font-mono text-slate-500">{timeToShow}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="mt-6 gap-2">
                    <AlertDialogCancel className="h-11 rounded-xl">Annuler</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleConfirmRegistration}
                      disabled={isSubmitting}
                      className="h-11 rounded-xl bg-emerald-600 font-bold"
                    >
                      Valider
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </form>
        </CardContent>
      </Card>

      <SiteFeedbackPromptDialog
        open={feedbackPromptOpen}
        onOpenChange={setFeedbackPromptOpen}
      />
    </div>
  );
}
