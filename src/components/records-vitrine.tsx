'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Crown, Loader2, Pause, Play, Sparkles, Trophy, User } from 'lucide-react';
import { useCollection, useFirestore, useUser } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, orderBy, query } from 'firebase/firestore';
import type { ArchivedCompetition, Performance, Profile } from '@/types';
import {
  SHOWCASE_CATEGORIES,
  buildIndividualBestLeaderboards,
  buildShowcasePodium,
  buildShowcaseRecords,
  recordKey,
  type ShowcaseCategory,
  type ShowcaseRecord,
} from '@/lib/records';
import { genderLabel, STANDARD_EVENTS } from '@/lib/constants';
import { compareSprintEvents, cn, normalizeName } from '@/lib/utils';
import { usePublicProfileCards } from '@/hooks/use-public-profile-cards';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const appId = 'swim-meet-app';
const SLIDE_MS = 6500;

type PodiumAthlete = {
  holder: string;
  holderNorm: string;
  team?: string;
  photoUrl?: string | null;
  profileId?: string;
  time?: string;
  recordCount?: number;
  category?: ShowcaseCategory;
};

type EventSlide = {
  kind: 'event';
  event: string;
  gender: 'M' | 'F';
  category: ShowcaseCategory;
  athletes: PodiumAthlete[];
};

type OverviewSlide = {
  kind: 'overview';
  category: ShowcaseCategory;
  dames: PodiumAthlete[];
  messieurs: PodiumAthlete[];
};

type VitrineSlide = OverviewSlide | EventSlide;

function HolderPhoto({
  holder,
  photoUrl,
  size = 'md',
}: {
  holder: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeCls =
    size === 'lg'
      ? 'w-28 h-28 md:w-36 md:h-36'
      : size === 'sm'
        ? 'w-16 h-16 md:w-20 md:h-20'
        : 'w-20 h-20 md:w-24 md:h-24';

  if (photoUrl) {
    return (
      <div className={cn('relative shrink-0 rounded-2xl overflow-hidden border-2 border-amber-300/60 shadow-lg', sizeCls)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt={holder} className="absolute inset-0 h-full w-full object-cover" />
      </div>
    );
  }

  const initials = holder
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={cn(
        'shrink-0 rounded-2xl border-2 border-dashed border-white/20 bg-gradient-to-br from-slate-800 to-slate-950 flex flex-col items-center justify-center text-slate-400 relative overflow-hidden',
        sizeCls
      )}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(251,191,36,0.12),transparent_55%)]" />
      {initials ? (
        <span className="relative text-lg md:text-2xl font-black text-amber-200/80 tracking-tight">{initials}</span>
      ) : (
        <User className="relative w-7 h-7 opacity-40" />
      )}
    </div>
  );
}

function PodiumStep({
  athlete,
  place,
  compact,
}: {
  athlete: PodiumAthlete;
  place: 1 | 2 | 3;
  compact?: boolean;
}) {
  const href = athlete.profileId ? `/nageurs/${encodeURIComponent(athlete.profileId)}` : null;
  const heights = compact
    ? { 1: 'pt-1 pb-4', 2: 'pt-6 pb-3', 3: 'pt-8 pb-3' }
    : { 1: 'pt-2 md:pt-4 pb-6 md:pb-8', 2: 'pt-8 md:pt-12 pb-5 md:pb-6', 3: 'pt-10 md:pt-14 pb-5 md:pb-6' };
  const barHeights = compact
    ? { 1: 'h-16 md:h-20', 2: 'h-12 md:h-14', 3: 'h-10 md:h-12' }
    : { 1: 'h-28 md:h-36', 2: 'h-20 md:h-28', 3: 'h-16 md:h-24' };
  const accents = {
    1: {
      ring: 'border-amber-300/70 shadow-[0_0_40px_rgba(251,191,36,0.18)]',
      bar: 'from-amber-400/30 via-amber-500/10 to-transparent',
      badge: 'bg-amber-400 text-slate-950',
    },
    2: {
      ring: 'border-slate-300/50',
      bar: 'from-slate-300/25 via-slate-400/10 to-transparent',
      badge: 'bg-slate-200 text-slate-900',
    },
    3: {
      ring: 'border-orange-400/45',
      bar: 'from-orange-400/25 via-orange-500/10 to-transparent',
      badge: 'bg-orange-400 text-slate-950',
    },
  } as const;
  const a = accents[place];
  const photoSize = compact ? (place === 1 ? 'md' : 'sm') : place === 1 ? 'lg' : 'md';

  const body = (
    <div className={cn('flex flex-col items-center text-center gap-2 md:gap-3', heights[place])}>
      <div className="relative">
        {place === 1 && (
          <Crown className={cn('absolute left-1/2 -translate-x-1/2 text-amber-300 drop-shadow', compact ? '-top-4 w-4 h-4' : '-top-5 w-6 h-6')} />
        )}
        <div className={cn('rounded-2xl border-2', a.ring)}>
          <HolderPhoto holder={athlete.holder} photoUrl={athlete.photoUrl} size={photoSize} />
        </div>
        <span
          className={cn(
            'absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] md:text-[10px] font-black uppercase tracking-widest shadow',
            a.badge
          )}
        >
          {place === 1 ? '1er' : place === 2 ? '2e' : '3e'}
        </span>
      </div>

      <div className={cn('mt-2 space-y-0.5 px-1', compact ? 'max-w-[8rem] md:max-w-[10rem]' : 'max-w-[11rem] md:max-w-[14rem]')}>
        <p className={cn('font-black text-white uppercase tracking-tighter leading-tight', compact ? 'text-xs md:text-sm' : 'text-sm md:text-lg')}>
          {athlete.holder}
        </p>
        {athlete.team && <p className="text-[10px] md:text-[11px] font-bold text-slate-400 truncate">{athlete.team}</p>}
        {athlete.time ? (
          <p className={cn('font-mono font-black text-amber-300 tabular-nums', compact ? 'text-base md:text-lg' : 'text-xl md:text-2xl')}>
            {athlete.time}
          </p>
        ) : athlete.recordCount != null ? (
          <p className={cn('font-black text-amber-300 uppercase tracking-wider', compact ? 'text-[10px] md:text-xs' : 'text-xs md:text-sm')}>
            <Trophy className="inline w-3 h-3 mr-1 -mt-0.5" />
            {athlete.recordCount} record{athlete.recordCount > 1 ? 's' : ''}
          </p>
        ) : null}
      </div>

      <div
        className={cn(
          'w-full rounded-t-2xl border border-white/10 bg-gradient-to-t',
          compact ? 'max-w-[6.5rem] md:max-w-[8rem]' : 'max-w-[9rem] md:max-w-[11rem]',
          a.bar,
          barHeights[place]
        )}
      />
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-3xl hover:scale-[1.02] transition-transform"
      >
        {body}
      </Link>
    );
  }
  return body;
}

function RecordsPodium({ athletes, compact }: { athletes: PodiumAthlete[]; compact?: boolean }) {
  const first = athletes[0];
  const second = athletes[1];
  const third = athletes[2];
  if (!first) return null;

  return (
    <div className={cn('grid grid-cols-3 items-end mx-auto', compact ? 'gap-1 md:gap-3 max-w-xl' : 'gap-2 md:gap-6 max-w-3xl')}>
      <div className="order-1">{second ? <PodiumStep athlete={second} place={2} compact={compact} /> : <div />}</div>
      <div className="order-2">{<PodiumStep athlete={first} place={1} compact={compact} />}</div>
      <div className="order-3">{third ? <PodiumStep athlete={third} place={3} compact={compact} /> : <div />}</div>
    </div>
  );
}

function SlideNav({
  progress,
  accent,
  index,
  total,
  paused,
  onPrev,
  onNext,
  onTogglePause,
}: {
  progress: number;
  accent: 'F' | 'M' | 'X';
  index: number;
  total: number;
  paused: boolean;
  onPrev: () => void;
  onNext: () => void;
  onTogglePause: () => void;
}) {
  if (total < 1) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-3 md:gap-4">
      <button
        type="button"
        aria-label="Slide précédent"
        onClick={onPrev}
        className="h-9 w-9 rounded-full border border-white/15 bg-white/5 text-white hover:bg-white/10 flex items-center justify-center transition-colors"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <div className="flex flex-col items-center gap-1.5 min-w-[9rem] md:min-w-[12rem]">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 tabular-nums">
            {index + 1} / {total}
          </span>
          <button
            type="button"
            aria-label={paused ? 'Lecture' : 'Pause'}
            onClick={onTogglePause}
            className={cn(
              'h-6 w-6 rounded-full border flex items-center justify-center transition-colors',
              paused
                ? 'border-amber-300/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
            )}
          >
            {paused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3 fill-current" />}
          </button>
        </div>
        <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full transition-none',
              accent === 'F' ? 'bg-purple-400/80' : accent === 'M' ? 'bg-sky-400/80' : 'bg-amber-400/80',
              paused && 'opacity-40'
            )}
            style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        aria-label="Slide suivant"
        onClick={onNext}
        className="h-9 w-9 rounded-full border border-white/15 bg-white/5 text-white hover:bg-white/10 flex items-center justify-center transition-colors"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
}

function RecordsTable({ records }: { records: ShowcaseRecord[] }) {
  const [genderFilter, setGenderFilter] = useState<'all' | 'M' | 'F'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ShowcaseCategory>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [queryText, setQueryText] = useState('');

  const events = useMemo(
    () =>
      Array.from(new Set(records.map((r) => r.event))).sort(compareSprintEvents),
    [records]
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return records
      .filter((r) => (genderFilter === 'all' ? true : r.gender === genderFilter))
      .filter((r) =>
        categoryFilter === 'all' ? true : r.category === categoryFilter
      )
      .filter((r) => (eventFilter === 'all' ? true : r.event === eventFilter))
      .filter((r) => {
        if (!q) return true;
        return (
          r.holder.toLowerCase().includes(q) ||
          (r.team || '').toLowerCase().includes(q) ||
          r.event.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const byEvent = compareSprintEvents(a.event, b.event);
        if (byEvent !== 0) return byEvent;
        if (a.category !== b.category) {
          return a.category === 'Étudiant' ? -1 : 1;
        }
        if (a.gender !== b.gender) return a.gender === 'F' ? -1 : 1;
        return a.holder.localeCompare(b.holder, 'fr');
      });
  }, [records, genderFilter, categoryFilter, eventFilter, queryText]);

  return (
    <div className="mt-14 md:mt-16 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <h3 className="text-xl md:text-2xl font-black uppercase tracking-tight text-white">
          Tableau des records
        </h3>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Rechercher…"
            className="h-10 rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-300/50 min-w-[10rem]"
          />
          <Select
            value={categoryFilter}
            onValueChange={(v: 'all' | ShowcaseCategory) => setCategoryFilter(v)}
          >
            <SelectTrigger className="h-10 w-full sm:w-[150px] rounded-xl border-white/15 bg-white/5 text-white">
              <SelectValue placeholder="Statut" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Étudiant + Personnel</SelectItem>
              <SelectItem value="Étudiant">Étudiant</SelectItem>
              <SelectItem value="Personnel">Personnel</SelectItem>
            </SelectContent>
          </Select>
          <Select value={genderFilter} onValueChange={(v: 'all' | 'M' | 'F') => setGenderFilter(v)}>
            <SelectTrigger className="h-10 w-full sm:w-[150px] rounded-xl border-white/15 bg-white/5 text-white">
              <SelectValue placeholder="Genre" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Dames + Messieurs</SelectItem>
              <SelectItem value="F">Dames</SelectItem>
              <SelectItem value="M">Messieurs</SelectItem>
            </SelectContent>
          </Select>
          <Select value={eventFilter} onValueChange={setEventFilter}>
            <SelectTrigger className="h-10 w-full sm:w-[180px] rounded-xl border-white/15 bg-white/5 text-white">
              <SelectValue placeholder="Épreuve" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes épreuves</SelectItem>
              {events.map((ev) => (
                <SelectItem key={ev} value={ev}>
                  {ev}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03]">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-400">
              <th className="px-4 py-3">Épreuve</th>
              <th className="px-4 py-3">Statut</th>
              <th className="px-4 py-3">Genre</th>
              <th className="px-4 py-3">Nageur</th>
              <th className="px-4 py-3">Équipe</th>
              <th className="px-4 py-3 text-right">Temps</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500 font-medium">
                  Aucun record pour ces filtres.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const href = r.profileId ? `/nageurs/${encodeURIComponent(r.profileId)}` : null;
                const name = (
                  <span className="font-black uppercase tracking-tight text-white">{r.holder}</span>
                );
                return (
                  <tr
                    key={`${r.category}-${r.gender}-${r.event}-${r.holderNorm}`}
                    className="border-b border-white/5 hover:bg-white/[0.04] transition-colors"
                  >
                    <td className="px-4 py-3 font-bold text-slate-200">{r.event}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                          r.category === 'Personnel'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        )}
                      >
                        {r.category}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                          r.gender === 'F' ? 'bg-purple-500/20 text-purple-200' : 'bg-sky-500/20 text-sky-200'
                        )}
                      >
                        {genderLabel(r.gender)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {r.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.photoUrl}
                            alt=""
                            className="h-8 w-8 rounded-lg object-cover border border-white/15"
                          />
                        ) : null}
                        {href ? (
                          <Link href={href} className="hover:text-amber-200 transition-colors">
                            {name}
                          </Link>
                        ) : (
                          name
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-400 font-medium">{r.team || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-amber-300 tabular-nums">
                      {r.time}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500 font-medium">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</p>
    </div>
  );
}

type RecordsVitrineProps = {
  teaser?: boolean;
  className?: string;
};

export function RecordsVitrine({ teaser = false, className }: RecordsVitrineProps) {
  const db = useFirestore();
  const { user } = useUser();
  const basePath = `artifacts/${appId}`;
  // Archives + performances are public; profile cards come via public API (photos/category).
  const ready = !!db;
  const canReadProfiles = !!user && !user.isAnonymous;
  const [slideIndex, setSlideIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [categoryFocus, setCategoryFocus] = useState<'all' | ShowcaseCategory>('all');

  const archivesQuery = useMemoFirebase(
    () => (ready ? query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc')) : null),
    [ready, db, basePath]
  );
  const performancesQuery = useMemoFirebase(
    () => (ready ? collection(db, basePath, 'performances') : null),
    [ready, db, basePath]
  );
  const profilesQuery = useMemoFirebase(
    () => (canReadProfiles ? collection(db, basePath, 'profiles') : null),
    [canReadProfiles, db, basePath]
  );

  const { data: archives, isLoading: loadingA } = useCollection<ArchivedCompetition>(archivesQuery);
  const { data: performances, isLoading: loadingP } = useCollection<Performance>(performancesQuery);
  const { data: firestoreProfiles, isLoading: loadingPr } = useCollection<Profile>(profilesQuery);
  const { profiles, loading: loadingCards } = usePublicProfileCards(firestoreProfiles);

  const profileByNorm = useMemo(() => {
    const map = new Map<string, Profile>();
    (profiles || []).forEach((p) => {
      const full = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
      const norm = normalizeName(full);
      if (norm) map.set(norm, p);
      if (p.id) map.set(normalizeName(p.id), p);
    });
    return map;
  }, [profiles]);

  const slides = useMemo(() => {
    const out: VitrineSlide[] = [];
    const categories =
      categoryFocus === 'all' ? SHOWCASE_CATEGORIES : [categoryFocus];

    categories.forEach((category) => {
      const toOverviewAthletes = (gender: 'M' | 'F'): PodiumAthlete[] =>
        buildShowcasePodium({
          archives,
          performances,
          profiles,
          events: STANDARD_EVENTS,
          gender,
          category,
          limit: 3,
        }).map((h) => ({
          holder: h.holder,
          holderNorm: h.holderNorm,
          team: h.team,
          photoUrl: h.photoUrl,
          profileId: h.profileId,
          recordCount: h.recordCount,
          category,
        }));

      const dames = toOverviewAthletes('F');
      const messieurs = toOverviewAthletes('M');
      if (dames.length > 0 || messieurs.length > 0) {
        out.push({ kind: 'overview', category, dames, messieurs });
      }
    });

    const events = [...STANDARD_EVENTS].sort(compareSprintEvents);
    const boards = buildIndividualBestLeaderboards({
      archives,
      performances,
      profiles,
    });

    events.forEach((event) => {
      categories.forEach((category) => {
        (['F', 'M'] as const).forEach((gender) => {
          const board =
            boards.get(recordKey(event, gender)) ||
            boards.get(`${event}-${gender}`);
          const entries = (board?.entries || [])
            .filter((e) => {
              const fromEntry = e.category;
              const fromProfile =
                profileByNorm.get(normalizeName(e.holder))?.category ||
                (e.swimmerId
                  ? profileByNorm.get(normalizeName(e.swimmerId))?.category
                  : undefined);
              return (fromEntry || fromProfile) === category;
            })
            .slice(0, 3);
          if (entries.length === 0) return;

          const athletes: PodiumAthlete[] = entries.map((e) => {
            const holderNorm = normalizeName(e.holder);
            const profile = profileByNorm.get(holderNorm);
            return {
              holder: e.holder,
              holderNorm,
              team: e.team || profile?.team,
              photoUrl: profile?.photoUrl || null,
              profileId: e.swimmerId || profile?.id || holderNorm,
              time: e.time,
              category,
            };
          });

          out.push({ kind: 'event', event, gender, category, athletes });
        });
      });
    });

    return out;
  }, [archives, performances, profiles, profileByNorm, categoryFocus]);

  const allRecords = useMemo(
    () =>
      buildShowcaseRecords({
        archives,
        performances,
        profiles,
        events: STANDARD_EVENTS,
      }).sort((a, b) => {
        const byEvent = compareSprintEvents(a.event, b.event);
        if (byEvent !== 0) return byEvent;
        if (a.category !== b.category) return a.category === 'Étudiant' ? -1 : 1;
        return a.gender === b.gender ? 0 : a.gender === 'F' ? -1 : 1;
      }),
    [archives, performances, profiles]
  );

  const counts = useMemo(
    () => ({
      F: allRecords.filter((r) => r.gender === 'F').length,
      M: allRecords.filter((r) => r.gender === 'M').length,
      etudiant: allRecords.filter((r) => r.category === 'Étudiant').length,
      personnel: allRecords.filter((r) => r.category === 'Personnel').length,
    }),
    [allRecords]
  );

  useEffect(() => {
    if (slides.length === 0) {
      setSlideIndex(0);
      return;
    }
    setSlideIndex((i) => i % slides.length);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length < 2 || paused) return;

    setProgress(0);
    const started = performance.now();
    let raf = 0;
    let timeout = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / SLIDE_MS);
      setProgress(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    timeout = window.setTimeout(() => {
      setSlideIndex((i) => (i + 1) % slides.length);
    }, SLIDE_MS);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timeout);
    };
  }, [slides.length, slideIndex, paused]);

  const current = slides[slideIndex] || null;
  const isLoading = loadingA || loadingP || (canReadProfiles && loadingPr) || loadingCards;

  const goTo = (next: number) => {
    if (slides.length === 0) return;
    setSlideIndex((next + slides.length) % slides.length);
    setProgress(0);
  };

  const jumpToGender = (g: 'M' | 'F') => {
    const idx = slides.findIndex(
      (s) =>
        s.kind === 'event' &&
        s.gender === g &&
        (categoryFocus === 'all' || s.category === categoryFocus)
    );
    if (idx >= 0) goTo(idx);
  };

  const activeGender: 'M' | 'F' | null =
    current?.kind === 'event' ? current.gender : null;
  const activeCategory: ShowcaseCategory | null = current
    ? current.category
    : null;

  return (
    <section className={cn('relative overflow-hidden', className)}>
      <div className="absolute inset-0 bg-slate-950" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-blue-600/25 via-transparent to-transparent" />
      <div className="absolute -right-24 top-10 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" />

      <div className="container relative mx-auto px-4 py-12 md:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 md:mb-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-amber-300/90 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5" /> Vitrine · Records SDS
            </p>
            <h2 className="text-3xl md:text-5xl font-black tracking-tighter uppercase text-white leading-none">
              {teaser ? 'Podium des records' : 'Hall of records'}
            </h2>
          </div>

          <div className="flex flex-col sm:items-end gap-2">
            <div className="flex rounded-full overflow-hidden border border-white/15 bg-white/5 p-1 w-fit">
              {(
                [
                  { id: 'all' as const, label: 'Tous' },
                  { id: 'Étudiant' as const, label: 'Étudiant' },
                  { id: 'Personnel' as const, label: 'Personnel' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategoryFocus(c.id);
                    setSlideIndex(0);
                    setProgress(0);
                  }}
                  className={cn(
                    'px-3.5 py-2 text-[11px] font-black uppercase tracking-wider rounded-full transition-colors',
                    categoryFocus === c.id
                      ? c.id === 'Personnel'
                        ? 'bg-emerald-600 text-white'
                        : c.id === 'Étudiant'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex rounded-full overflow-hidden border border-white/15 bg-white/5 p-1 w-fit">
              {(['F', 'M'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => jumpToGender(g)}
                  className={cn(
                    'px-4 py-2 text-[11px] font-black uppercase tracking-wider rounded-full transition-colors',
                    activeGender === g
                      ? g === 'F'
                        ? 'bg-purple-600 text-white'
                        : 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  {genderLabel(g)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <Loader2 className="w-10 h-10 animate-spin mb-3" />
            <p className="font-bold">Chargement des records…</p>
          </div>
        ) : !current ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-white/5 p-12 text-center text-slate-400">
            <Crown className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="font-bold">Aucun record pour l’instant.</p>
          </div>
        ) : (
          <div className="relative">
            {current.kind === 'overview' ? (
              <div key={`overview-${current.category}`} className="animate-in space-y-6">
                <p className="text-center text-[11px] font-black uppercase tracking-[0.2em] text-amber-300/90 flex items-center justify-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5" />
                  Podium multi-records · {current.category}
                </p>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">
                  <div>
                    <p className="mb-3 text-center text-lg md:text-xl font-black uppercase tracking-tight text-purple-300">
                      {genderLabel('F')} · {current.category}
                    </p>
                    {current.dames.length > 0 ? (
                      <RecordsPodium athletes={current.dames} compact />
                    ) : (
                      <p className="text-center text-slate-500 text-sm py-10">Aucun record</p>
                    )}
                  </div>
                  <div>
                    <p className="mb-3 text-center text-lg md:text-xl font-black uppercase tracking-tight text-sky-300">
                      {genderLabel('M')} · {current.category}
                    </p>
                    {current.messieurs.length > 0 ? (
                      <RecordsPodium athletes={current.messieurs} compact />
                    ) : (
                      <p className="text-center text-slate-500 text-sm py-10">Aucun record</p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center gap-2 mb-6 min-h-[3.5rem]">
                  <p
                    key={`${current.event}-${current.gender}-${current.category}-event`}
                    className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300/90 flex items-center gap-1.5 animate-in"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    {current.event}
                  </p>
                  <p
                    key={`${current.event}-${current.gender}-${current.category}-cat`}
                    className={cn(
                      'text-lg md:text-2xl font-black uppercase tracking-tight animate-in',
                      current.gender === 'F' ? 'text-purple-300' : 'text-sky-300'
                    )}
                  >
                    {genderLabel(current.gender)} · {current.category}
                  </p>
                </div>
                <div
                  key={`${current.event}-${current.gender}-${current.category}`}
                  className="animate-in"
                >
                  <RecordsPodium athletes={current.athletes} />
                </div>
              </>
            )}

            <SlideNav
              progress={progress}
              accent={current.kind === 'overview' ? 'X' : current.gender}
              index={slideIndex}
              total={slides.length}
              paused={paused}
              onPrev={() => goTo(slideIndex - 1)}
              onNext={() => goTo(slideIndex + 1)}
              onTogglePause={() => setPaused((p) => !p)}
            />
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <Badge className="bg-white/10 hover:bg-white/15 text-slate-200 border-white/15 font-bold text-[10px] uppercase tracking-widest">
            {counts.etudiant} Étudiant · {counts.personnel} Personnel · {counts.F} Dames · {counts.M}{' '}
            Messieurs
            {activeCategory ? ` · slide ${activeCategory}` : ''}
          </Badge>
          {teaser ? (
            <Button asChild className="rounded-full font-black uppercase text-xs tracking-wider bg-amber-400 text-slate-950 hover:bg-amber-300">
              <Link href="/vitrine">Voir toute la vitrine</Link>
            </Button>
          ) : (
            <Button asChild variant="outline" className="rounded-full font-black uppercase text-xs tracking-wider border-white/20 text-white hover:bg-white/10">
              <Link href="/classements">Comparer aux classements</Link>
            </Button>
          )}
        </div>

        {!teaser && !isLoading && allRecords.length > 0 && <RecordsTable records={allRecords} />}
      </div>
    </section>
  );
}
