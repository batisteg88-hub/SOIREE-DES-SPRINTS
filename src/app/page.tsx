'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { ArrowRight, MapPin, Trophy, UserPlus, Target, Calendar, Flag, Compass, Clock, Loader2 } from 'lucide-react';
import { CountdownTimer } from '@/components/countdown-timer';
import { RegistrationReminderButtons } from '@/components/registration-reminder-buttons';
import { RecordsVitrine } from '@/components/records-vitrine';
import { LaneLineScroll } from '@/components/lane-line-scroll';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { Card, CardContent } from '@/components/ui/card';
import { usePublicRegistrationData } from '@/hooks/use-public-registration-data';
import { useUser } from '@/firebase';
import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  buildCompetitionReminderDescription,
  eventDurationMinutesFromStart,
  formatArrivalNote,
  formatEventHoursRange,
  resolveEventSchedule,
} from '@/lib/event-schedule';

export default function HomePage() {
  const { user } = useUser();
  const publicData = usePublicRegistrationData(user);
  const heroImage = PlaceHolderImages.find(img => img.id === 'hero-swimmer');
  
  const [isRegistrationUpcoming, setIsRegistrationUpcoming] = useState(false);
  const [isCompetitionUpcoming, setIsCompetitionUpcoming] = useState(false);
  const competitionDate = publicData.eventDate || "2026-03-23T18:30:00";
  const eventSchedule = useMemo(
    () =>
      resolveEventSchedule({
        arrivalRecommendedTime: publicData.arrivalRecommendedTime,
        arrivalLatestTime: publicData.arrivalLatestTime,
        eventEndTime: publicData.eventEndTime,
      }),
    [
      publicData.arrivalRecommendedTime,
      publicData.arrivalLatestTime,
      publicData.eventEndTime,
    ]
  );

  useEffect(() => {
    if (!publicData.registrationOpeningDate || publicData.isRegistrationOpenManual) {
      setIsRegistrationUpcoming(false);
      return;
    }
    const checkStatus = () => {
      const now = new Date();
      const opening = new Date(publicData.registrationOpeningDate!);
      setIsRegistrationUpcoming(now < opening);
    };
    checkStatus();
    const interval = setInterval(checkStatus, 1000);
    return () => clearInterval(interval);
  }, [publicData.registrationOpeningDate, publicData.isRegistrationOpenManual]);

  useEffect(() => {
    const checkCompetition = () => {
      const start = new Date(competitionDate);
      setIsCompetitionUpcoming(!isNaN(start.getTime()) && Date.now() < start.getTime());
    };
    checkCompetition();
    const interval = setInterval(checkCompetition, 1000);
    return () => clearInterval(interval);
  }, [competitionDate]);

  const formattedEventDate = useMemo(() => {
    try {
      const dateStr = publicData.eventDate || "2026-03-23T18:30:00";
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return "Lundi 23 mars 2026";
      return format(date, "EEEE d MMMM yyyy", { locale: fr });
    } catch (e) {
      console.error("Error formatting event date:", e);
      return "Lundi 23 mars 2026";
    }
  }, [publicData.eventDate]);

  const formattedEventHours = useMemo(
    () => formatEventHoursRange(eventSchedule),
    [eventSchedule]
  );
  const arrivalNote = useMemo(() => formatArrivalNote(eventSchedule), [eventSchedule]);
  const competitionReminderDescription = useMemo(
    () => buildCompetitionReminderDescription(eventSchedule),
    [eventSchedule]
  );
  const competitionDurationMinutes = useMemo(
    () =>
      eventDurationMinutesFromStart(
        competitionDate,
        eventSchedule.eventEndTime
      ),
    [competitionDate, eventSchedule.eventEndTime]
  );

  return (
    <div className="flex flex-col min-h-screen relative">
      <LaneLineScroll />

      <main className="flex-grow">
        {/* Hero — compact brand + CTAs */}
        <section className="relative min-h-[280px] md:min-h-[38vh] flex items-center justify-center text-center text-white bg-slate-900 overflow-hidden py-8 md:py-10">
          {heroImage && (
            <Image
              src={heroImage.imageUrl}
              alt={heroImage.description}
              fill
              sizes="100vw"
              className="object-cover opacity-40"
              priority
              quality={60}
              data-ai-hint={heroImage.imageHint}
            />
          )}
          <div className="relative z-10 p-4 w-full max-w-6xl mx-auto">
            <h1 className="text-4xl md:text-6xl font-black leading-tight mb-3 tracking-tight drop-shadow-2xl px-2">
              Soirée des <span className="text-primary italic">Sprints</span>
            </h1>
            <p className="text-sm md:text-lg text-gray-300 mb-7 max-w-2xl mx-auto font-medium px-4">
              La compétition universitaire à la piscine Les Océanautes de Nancy
            </p>

            <div className="flex flex-col sm:flex-row gap-3 md:gap-5 justify-center items-center px-6">
              <Button size="lg" asChild className="w-full sm:w-auto bg-accent hover:bg-accent/90 text-white text-base md:text-lg px-8 py-6 md:py-7 rounded-full shadow-lg transition-all active:scale-95 group border-2 border-white/20">
                <Link href="/inscription" className="flex items-center justify-center">
                  S&apos;inscrire
                  <UserPlus className="ml-3 h-5 w-5 group-hover:rotate-12 transition-transform" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="w-full sm:w-auto bg-white/5 border-white/20 text-white hover:bg-white/10 text-sm md:text-base px-8 py-6 rounded-full backdrop-blur-sm transition-all">
                <Link href="/live" className="flex items-center justify-center">
                  Accéder au Direct
                  <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="w-full sm:w-auto bg-amber-400/10 border-amber-300/40 text-amber-100 hover:bg-amber-400/20 text-sm md:text-base px-8 py-6 rounded-full backdrop-blur-sm transition-all">
                <Link href="/classements" className="flex items-center justify-center">
                  Classements
                  <Trophy className="ml-2 h-5 w-5" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Countdown */}
        <section className="relative bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white py-10 md:py-14 overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-blue-600/20 via-transparent to-transparent" />
          <div className="container relative mx-auto px-4 md:pl-12">
            {publicData.isLoading ? (
              <div className="flex flex-col items-center gap-4 py-8">
                <Loader2 className="w-10 h-10 animate-spin text-white/50" />
                <p className="text-xs text-white/30 uppercase tracking-widest">Initialisation des décomptes...</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-12 w-full max-w-5xl mx-auto">
                {isRegistrationUpcoming && publicData.registrationOpeningDate && (
                  <div className="flex flex-col items-center p-6 rounded-3xl bg-blue-900/20 backdrop-blur-sm border border-blue-500/20 animate-in fade-in zoom-in duration-700">
                    <p className="text-xs font-black text-blue-300 uppercase tracking-[0.2em] mb-6 drop-shadow-md">
                      Ouverture des inscriptions
                    </p>
                    <CountdownTimer targetDate={publicData.registrationOpeningDate} />
                    <RegistrationReminderButtons
                      date={publicData.registrationOpeningDate}
                      kind="registration"
                      variant="dark"
                      className="mt-6"
                    />
                  </div>
                )}

                <div className={`flex flex-col items-center p-6 rounded-3xl bg-slate-900/40 backdrop-blur-sm border border-white/10 animate-in fade-in zoom-in duration-1000 ${!isRegistrationUpcoming ? 'lg:col-span-2 max-w-xl mx-auto' : ''}`}>
                  <p className="text-xs font-black text-emerald-400 uppercase tracking-[0.2em] mb-6 drop-shadow-md">
                    Début de la compétition
                  </p>
                  <CountdownTimer targetDate={competitionDate} />
                  {isCompetitionUpcoming && (
                    <RegistrationReminderButtons
                      date={competitionDate}
                      kind="competition"
                      variant="dark"
                      className="mt-6"
                      description={competitionReminderDescription}
                      durationMinutes={competitionDurationMinutes}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        <RecordsVitrine teaser className="md:pl-8" />

        {/* SDS info / programme — after vitrine */}
        <section className="py-12 md:py-24 bg-white">
          <div className="container mx-auto px-4 md:pl-12">
            <div className="max-w-5xl mx-auto">
              <div className="text-center mb-12 md:mb-16">
                <h2 className="text-3xl md:text-6xl font-black text-slate-900 mb-4 uppercase tracking-tight leading-tight">
                  SOIREE DES SPRINTS n°{publicData.editionNumber}
                </h2>
                <div className="inline-block bg-primary/10 text-primary px-6 py-2 rounded-full font-black text-sm md:text-xl mb-8 tracking-widest">
                  SAISON {publicData.seasonLabel}
                </div>
                <p className="text-lg md:text-2xl text-slate-600 max-w-3xl mx-auto leading-relaxed font-medium">
                  Participez à une compétition de natation conviviale et chronométrée, ouverte à tous les étudiants et personnels Universitaires !
                </p>
                <div className="mt-8 p-5 bg-amber-50 border border-amber-200 rounded-2xl inline-flex items-center gap-4 text-amber-800 font-bold text-sm md:text-lg text-left shadow-sm">
                  <Target className="w-8 h-8 shrink-0 text-amber-600" />
                  <span>Choisir minimum une course par distance</span>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-8 md:gap-12">
                <Card className="border-none shadow-2xl bg-slate-50 overflow-hidden rounded-3xl">
                  <div className="bg-primary p-5 text-white font-black uppercase tracking-widest flex items-center gap-3">
                    <Trophy className="w-6 h-6" /> À la clé
                  </div>
                  <CardContent className="p-8 space-y-6">
                    <div className="flex gap-5 items-start">
                      <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shrink-0 shadow-md text-2xl">🏅</div>
                      <div>
                        <p className="font-black text-slate-800 text-lg uppercase tracking-tight">Records officiels à battre</p>
                        <p className="text-slate-500 font-medium">Pour les étudiants et personnels de l&apos;université.</p>
                      </div>
                    </div>
                    <div className="flex gap-5 items-start">
                      <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shrink-0 shadow-md text-2xl">🥇</div>
                      <div>
                        <p className="font-black text-slate-800 text-lg uppercase tracking-tight">Podiums individuels</p>
                        <p className="text-slate-500 font-medium">Récompenses pour les trois premiers de chaque épreuve.</p>
                      </div>
                    </div>
                    <div className="flex gap-5 items-start">
                      <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shrink-0 shadow-md text-2xl">🏆</div>
                      <div>
                        <p className="font-black text-slate-800 text-lg uppercase tracking-tight">Podium d’équipe</p>
                        <p className="text-slate-500 font-medium">Plus vous nagez, plus vous rapportez de points à votre équipe !</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-2xl bg-slate-50 overflow-hidden rounded-3xl">
                  <div className="bg-emerald-600 p-5 text-white font-black uppercase tracking-widest flex items-center gap-3">
                    <Calendar className="w-6 h-6" /> Détails de l’événement
                  </div>
                  <CardContent className="p-8 space-y-8 text-slate-700">
                    <div className="flex items-start gap-4">
                      <div className="font-black text-emerald-600 shrink-0 uppercase text-[10px] md:text-xs pt-1 w-20">Date</div>
                      <p className="font-black text-xl md:text-2xl capitalize text-slate-800">{formattedEventDate}</p>
                    </div>
                    <div className="flex items-start gap-4 border-t pt-6">
                      <div className="font-black text-emerald-600 shrink-0 uppercase text-[10px] md:text-xs pt-1 w-20">Horaires</div>
                      <div>
                        <p className="font-black text-xl md:text-2xl text-slate-800">{formattedEventHours}</p>
                        <p className="text-sm text-slate-500 font-bold italic mt-2 flex items-center gap-2">
                          <Clock className="w-4 h-4 text-emerald-500 shrink-0" /> {arrivalNote}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-4 border-t pt-6">
                      <div className="font-black text-emerald-600 shrink-0 uppercase text-[10px] md:text-xs pt-1 w-20">Lieu</div>
                      <div>
                        <p className="font-black text-lg md:text-xl leading-tight text-slate-800">Piscine universitaire Les Océanautes</p>
                        <p className="text-sm text-slate-500 font-bold flex items-center gap-2 mt-2">
                          <MapPin className="w-4 h-4 text-emerald-500" /> 32 rue de Verdun, Nancy
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="mt-12 md:mt-20 bg-slate-900 rounded-3xl md:rounded-[3rem] p-8 md:p-16 text-white shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-96 h-96 bg-primary/20 rounded-full blur-3xl -mr-48 -mt-48"></div>
                <div className="relative z-10">
                  <div className="flex items-center gap-4 mb-10">
                    <Flag className="w-8 h-8 md:w-12 md:h-12 text-primary" />
                    <h3 className="text-2xl md:text-4xl font-black uppercase tracking-tight">Programme des courses</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-10 mb-12">
                    <div className="p-6 md:p-8 bg-white/5 border border-white/10 rounded-3xl hover:bg-white/10 transition-colors">
                      <p className="text-primary font-black text-xs md:text-sm uppercase tracking-[0.3em] mb-4">Sprints Courts</p>
                      <p className="text-xl md:text-3xl font-black">25 BRASSE / 25 CRAWL</p>
                    </div>
                    <div className="p-6 md:p-8 bg-white/5 border border-white/10 rounded-3xl hover:bg-white/10 transition-colors">
                      <p className="text-emerald-400 font-black text-xs md:text-sm uppercase tracking-[0.3em] mb-4">Sprints Longs</p>
                      <p className="text-xl md:text-3xl font-black">50 DOS / 50 PAPILLON</p>
                    </div>
                  </div>
                  <div className="p-5 bg-white/5 rounded-2xl border-l-4 border-primary inline-block mb-12">
                    <p className="text-sm md:text-base text-slate-300 italic font-medium">
                      Les séries seront établies selon les inscriptions, en fonction des temps indiqués lors de l&apos;enregistrement.
                    </p>
                  </div>
                  <div className="flex items-center gap-5 pt-10 border-t border-white/10">
                    <Compass className="w-8 h-8 md:w-10 md:h-10 text-amber-400 shrink-0" />
                    <div>
                      <p className="font-black uppercase tracking-widest text-[10px] md:text-xs text-slate-400 mb-1">Fin de compétition</p>
                      <p className="text-lg md:text-2xl font-black">Podiums individuels et Podium total points d&apos;équipe</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
