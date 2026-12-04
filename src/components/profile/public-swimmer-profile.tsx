'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, Trophy, Medal, Waves, Users, Calendar, TrendingDown,
  Clock, Sparkles, Flag, Target, Activity, ChevronRight, BadgeCheck, ClipboardList, Trash2
} from 'lucide-react';
import type { ArchivedCompetition, Performance, Profile, Swimmer } from '@/types';
import {
  buildIndividualBestLeaderboards,
  getBestTimeRankBadge,
  type BestTimeRankBadge,
} from '@/lib/records';
import {
  normalizeName,
  normalizeEventName,
  canonicalEventName,
  academicSeasonFromDate,
  compareSprintEvents,
  timeToSeconds,
} from '@/lib/utils';
import { genderLabel } from '@/lib/constants';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useOfficialMode } from '@/context/official-mode-context';
import { useFirestore, useUser } from '@/firebase';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { deletePerformanceAndRecomputeBest } from '@/lib/delete-performance';
import { showCustomAlert } from '@/lib/alerts';
import { ProfilePhotoEditor } from '@/components/profile/profile-photo-editor';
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

type PublicSwimmerProfileProps = {
  profileId: string;
  profiles: Profile[] | null;
  performances: Performance[] | null;
  archives: ArchivedCompetition[] | null;
  /** Live edition registrations (artifacts/.../swimmers). */
  currentSwimmers?: Swimmer[] | null;
  isLoading?: boolean;
};

function medalTone(kind: BestTimeRankBadge['kind']) {
  if (kind === 'gold') return 'bg-amber-100 text-amber-800 border-amber-300';
  if (kind === 'silver') return 'bg-slate-200 text-slate-700 border-slate-300';
  if (kind === 'bronze') return 'bg-orange-100 text-orange-800 border-orange-300';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

function formatDeltaSec(delta: number): string {
  if (!Number.isFinite(delta) || delta <= 0) return '—';
  if (delta < 1) return `+${(delta * 100).toFixed(0)} cent.`;
  return `+${delta.toFixed(2)} s`;
}

function strokeFromEvent(label: string): string {
  const c = canonicalEventName(label) || label;
  const m = c.match(/\d+m\s+(.+)$/i);
  return m ? m[1] : c;
}

export function PublicSwimmerProfile({
  profileId,
  profiles,
  performances,
  archives,
  currentSwimmers,
  isLoading,
}: PublicSwimmerProfileProps) {
  const [historyEvent, setHistoryEvent] = useState<string>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingBestEvent, setDeletingBestEvent] = useState<string | null>(null);
  /** Controlled dialog — AlertDialogTrigger inside overflow tables often stays closed. */
  const [bestDeleteTarget, setBestDeleteTarget] = useState<{
    eventLabel: string;
    time: string;
  } | null>(null);
  /** Optimistic hide after successful clear (listener lag / recompute edge cases). */
  const [suppressedBestEvents, setSuppressedBestEvents] = useState<string[]>([]);
  const bestDeleteTargetRef = useRef<{ eventLabel: string; time: string } | null>(
    null
  );
  const { isOfficial } = useOfficialMode();
  const db = useFirestore();
  const { user } = useUser();
  const { linkedProfile } = useLinkedProfile();
  const [overridePhotoUrl, setOverridePhotoUrl] = useState<string | null | undefined>(
    undefined
  );

  const resolved = useMemo(() => {
    const id = decodeURIComponent(profileId || '').trim();
    const idNorm = normalizeName(id);
    const list = profiles || [];

    const byId = list.find((p) => p.id === id || p.id === idNorm);
    if (byId) return byId;

    const byName = list.find((p) => {
      const full = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
      return normalizeName(full) === idNorm;
    });
    return byName || null;
  }, [profiles, profileId]);

  const isOwner =
    (!!linkedProfile?.id &&
      !!resolved?.id &&
      linkedProfile.id === resolved.id) ||
    (!!user &&
      !user.isAnonymous &&
      !!resolved?.authUid &&
      resolved.authUid === user.uid);
  const canEditPhoto = Boolean(isOwner || isOfficial);

  const displayName = useMemo(() => {
    if (resolved) {
      return (
        resolved.name ||
        `${resolved.lastName || ''} ${resolved.firstName || ''}`.trim() ||
        'Nageur'
      );
    }
    // Fallback: show decoded slug when profile doc missing but history exists
    try {
      return decodeURIComponent(profileId).toUpperCase();
    } catch {
      return profileId;
    }
  }, [resolved, profileId]);

  const holderNorm = normalizeName(displayName);
  const gender = resolved?.gender || 'M';

  const liveEngagements = useMemo(() => {
    const rows = (currentSwimmers || []).filter((s) => {
      if (s.status === 'dns' || s.status === 'dq') return false;
      const key = normalizeName(s.name || `${s.lastName || ''} ${s.firstName || ''}`);
      return key === holderNorm;
    });
    return [...rows].sort((a, b) => compareSprintEvents(a.event || '', b.event || ''));
  }, [currentSwimmers, holderNorm]);

  const swimmerPerformances = useMemo(() => {
    const rows = (performances || []).filter((p) => {
      if (resolved && p.swimmerId === resolved.id) return true;
      if (p.swimmerName && normalizeName(p.swimmerName) === holderNorm) return true;
      return false;
    });
    return [...rows].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [performances, resolved, holderNorm]);

  const archiveAppearances = useMemo(() => {
    const rows: {
      archiveId: string;
      archiveName: string;
      date?: string;
      event: string;
      gender: string;
      time: string;
      points: number;
      team?: string;
    }[] = [];
    (archives || []).forEach((a) => {
      const date =
        a.eventDate?.split?.('T')?.[0] ||
        (a.archivedAt?.seconds
          ? new Date(a.archivedAt.seconds * 1000).toISOString().split('T')[0]
          : undefined);
      (a.data?.rankings || []).forEach((r) => {
        if (normalizeName(r.name) !== holderNorm) return;
        if (!r.finalTimeStr || r.finalTimeStr === 'AT') return;
        rows.push({
          archiveId: a.id,
          archiveName: a.name,
          date,
          event: canonicalEventName(r.event) || r.event,
          gender: r.gender,
          time: r.finalTimeStr,
          points: r.points || 0,
          team: r.team,
        });
      });
    });
    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [archives, holderNorm]);

  /** Ensure exclusions (official deletes) apply even if the profiles list is incomplete. */
  const profilesForBoards = useMemo(() => {
    const list = [...(profiles || [])];
    const localExcluded: Record<string, string> = {
      ...(resolved?.excludedBestTimes || {}),
    };
    suppressedBestEvents.forEach((e) => {
      localExcluded[normalizeEventName(e)] = '*';
    });
    if (!resolved && !Object.keys(localExcluded).length) return list;

    const base =
      resolved ||
      ({
        id: normalizeName(displayName) || profileId,
        name: displayName,
        firstName: '',
        lastName: '',
        team: '',
        gender: (gender as 'M' | 'F') || 'M',
        category: '',
      } as Profile);

    const merged: Profile = {
      ...base,
      excludedBestTimes: {
        ...(base.excludedBestTimes || {}),
        ...localExcluded,
      },
    };
    const idx = list.findIndex(
      (p) =>
        p.id === merged.id ||
        normalizeName(p.name || `${p.lastName || ''} ${p.firstName || ''}`) ===
          normalizeName(merged.name || '')
    );
    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        excludedBestTimes: {
          ...(list[idx].excludedBestTimes || {}),
          ...(merged.excludedBestTimes || {}),
        },
      };
    } else {
      list.push(merged);
    }
    return list;
  }, [
    profiles,
    resolved,
    suppressedBestEvents,
    displayName,
    profileId,
    gender,
  ]);

  const leaderboards = useMemo(
    () =>
      buildIndividualBestLeaderboards({
        archives,
        performances,
        profiles: profilesForBoards,
      }),
    [archives, performances, profilesForBoards]
  );

  const rankedBests = useMemo(() => {
    const rows: {
      eventLabel: string;
      time: string;
      timeSec: number;
      badge: BestTimeRankBadge;
      recordTime: string;
      recordSec: number;
      gapSec: number;
      competitionName?: string;
      date?: string;
    }[] = [];

    leaderboards.forEach((board) => {
      if (board.gender !== gender) return;
      const badge = getBestTimeRankBadge(leaderboards, board.eventLabel, gender, displayName);
      if (!badge) return;
      const entry = board.entries.find((e) => e.holderNorm === holderNorm);
      if (!entry) return;
      const record = board.entries[0];
      const gapSec = entry.timeSec - (record?.timeSec || entry.timeSec);
      rows.push({
        eventLabel: board.eventLabel,
        time: entry.time,
        timeSec: entry.timeSec,
        badge,
        recordTime: record?.time || entry.time,
        recordSec: record?.timeSec || entry.timeSec,
        gapSec,
        competitionName: entry.competitionName,
        date: entry.date,
      });
    });

    rows.sort((a, b) => {
      if (a.badge.rank !== b.badge.rank) return a.badge.rank - b.badge.rank;
      return compareSprintEvents(a.eventLabel, b.eventLabel);
    });
    const suppressed = new Set(
      suppressedBestEvents.map((e) => normalizeEventName(e))
    );
    return rows.filter((r) => !suppressed.has(normalizeEventName(r.eventLabel)));
  }, [leaderboards, gender, displayName, holderNorm, suppressedBestEvents]);

  const stats = useMemo(() => {
    const gold = rankedBests.filter((r) => r.badge.kind === 'gold').length;
    const silver = rankedBests.filter((r) => r.badge.kind === 'silver').length;
    const bronze = rankedBests.filter((r) => r.badge.kind === 'bronze').length;
    const seasons = new Set<string>();
    swimmerPerformances.forEach((p) => {
      const s = academicSeasonFromDate(p.date);
      if (s) seasons.add(s);
    });
    archiveAppearances.forEach((a) => {
      const s = academicSeasonFromDate(a.date);
      if (s) seasons.add(s);
    });
    const raceCount = swimmerPerformances.length + archiveAppearances.length;
    const avgRank =
      rankedBests.length > 0
        ? rankedBests.reduce((sum, r) => sum + r.badge.rank, 0) / rankedBests.length
        : null;
    const bestRank = rankedBests[0]?.badge.rank ?? null;
    const totalPoints = archiveAppearances.reduce((s, a) => s + (a.points || 0), 0);
    const team =
      resolved?.team ||
      archiveAppearances.find((a) => a.team && a.team !== 'Indépendant')?.team ||
      'Indépendant';

    // Stroke specialty: best percentile per stroke (lower rank% = stronger)
    const byStroke = new Map<string, number[]>();
    rankedBests.forEach((r) => {
      const stroke = strokeFromEvent(r.eventLabel);
      const pct = r.badge.total > 1 ? (r.badge.rank - 1) / (r.badge.total - 1) : 0;
      if (!byStroke.has(stroke)) byStroke.set(stroke, []);
      byStroke.get(stroke)!.push(1 - pct); // strength 0..1
    });
    const specialties = Array.from(byStroke.entries())
      .map(([stroke, vals]) => ({
        stroke,
        score: vals.reduce((a, b) => a + b, 0) / vals.length,
        events: vals.length,
      }))
      .sort((a, b) => b.score - a.score);

    return {
      gold,
      silver,
      bronze,
      seasons: Array.from(seasons).sort((a, b) => b.localeCompare(a)),
      raceCount,
      avgRank,
      bestRank,
      totalPoints,
      team,
      specialties,
      editions: new Set(archiveAppearances.map((a) => a.archiveId)).size,
    };
  }, [rankedBests, swimmerPerformances, archiveAppearances, resolved]);

  const historyRows = useMemo(() => {
    type Row = {
      key: string;
      date: string;
      event: string;
      time: string;
      timeSec: number;
      source: string;
      competitionName: string;
      /** Present for Live/Manuel rows — deletable by official. */
      performanceId?: string;
    };
    const rows: Row[] = [];

    swimmerPerformances.forEach((p) => {
      const event = canonicalEventName(`${p.distance} ${p.stroke}`) || `${p.distance} ${p.stroke}`;
      rows.push({
        key: `perf-${p.id}`,
        date: p.date || '',
        event,
        time: p.time,
        timeSec: timeToSeconds(p.time),
        source: p.source === 'manual' ? 'Manuel' : 'Live',
        competitionName: p.competitionName || 'Soirée des Sprints',
        performanceId: p.id,
      });
    });

    archiveAppearances.forEach((a, i) => {
      rows.push({
        key: `arch-${a.archiveId}-${a.event}-${i}`,
        date: a.date || '',
        event: a.event,
        time: a.time,
        timeSec: timeToSeconds(a.time),
        source: 'Archive',
        competitionName: a.archiveName,
      });
    });

    // Deduplicate same event+date+time
    const seen = new Set<string>();
    const deduped = rows.filter((r) => {
      const k = `${normalizeEventName(r.event)}|${r.date}|${r.time}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    deduped.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.timeSec - b.timeSec);

    if (historyEvent !== 'all') {
      return deduped.filter(
        (r) => normalizeEventName(r.event) === normalizeEventName(historyEvent)
      );
    }
    return deduped;
  }, [swimmerPerformances, archiveAppearances, historyEvent]);

  const historyEventOptions = useMemo(() => {
    const set = new Set<string>();
    swimmerPerformances.forEach((p) => {
      set.add(canonicalEventName(`${p.distance} ${p.stroke}`) || `${p.distance} ${p.stroke}`);
    });
    archiveAppearances.forEach((a) => set.add(a.event));
    return Array.from(set).sort(compareSprintEvents);
  }, [swimmerPerformances, archiveAppearances]);

  /** Progression deltas within selected event (oldest → newest). */
  const progressionHint = useMemo(() => {
    if (historyEvent === 'all') return null;
    const chron = [...historyRows]
      .filter((r) => r.timeSec > 0 && r.timeSec < 999999)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    if (chron.length < 2) return null;
    const first = chron[0];
    const last = chron[chron.length - 1];
    const delta = first.timeSec - last.timeSec; // positive = improved
    return {
      from: first.time,
      to: last.time,
      improved: delta > 0.005,
      deltaSec: Math.abs(delta),
      races: chron.length,
    };
  }, [historyRows, historyEvent]);

  const handleDeleteHistoryPerf = async (performanceId: string) => {
    if (!db || !isOfficial) return;
    setDeletingId(performanceId);
    try {
      const res = await deletePerformanceAndRecomputeBest(db, performanceId);
      if (!res.ok) {
        showCustomAlert(res.error || 'Suppression impossible.', 'error');
        return;
      }
      showCustomAlert('Temps supprimé (historique + records mis à jour).', 'success');
    } catch (e) {
      console.error(e);
      showCustomAlert('Erreur lors de la suppression.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const openBestDelete = (eventLabel: string, time: string) => {
    const target = { eventLabel, time };
    bestDeleteTargetRef.current = target;
    setBestDeleteTarget(target);
  };

  const handleDeleteBestTime = async () => {
    const target = bestDeleteTargetRef.current || bestDeleteTarget;
    if (!isOfficial || !target) return;
    const { eventLabel, time } = target;
    const pid =
      resolved?.id || normalizeName(displayName) || decodeURIComponent(profileId);
    if (!pid) {
      showCustomAlert('Profil introuvable pour la suppression.', 'error');
      return;
    }
    setDeletingBestEvent(eventLabel);
    try {
      const res = await fetch('/api/admin/clear-best-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          profileId: pid,
          eventLabel,
          time,
          swimmerName: displayName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        restoredBest?: string | null;
      };
      if (!res.ok) {
        const hint =
          res.status === 401 || res.status === 403
            ? ' Session officielle expirée — réactive le mode officiel.'
            : res.status === 503
              ? ' Service admin indisponible.'
              : '';
        showCustomAlert(
          (data.error || 'Suppression impossible.') + hint,
          'error'
        );
        return;
      }
      // Hide immediately even if Firestore listeners lag or a near-equal time remains briefly.
      setSuppressedBestEvents((prev) =>
        prev.includes(eventLabel) ? prev : [...prev, eventLabel]
      );
      bestDeleteTargetRef.current = null;
      setBestDeleteTarget(null);
      showCustomAlert(
        data.restoredBest
          ? `Record retiré. Nouveau meilleur : ${data.restoredBest}.`
          : 'Record retiré des meilleurs temps.',
        'success'
      );
    } catch (e) {
      console.error(e);
      showCustomAlert('Erreur réseau lors de la suppression.', 'error');
    } finally {
      setDeletingBestEvent(null);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center text-slate-400">
        <div className="text-center">
          <Waves className="w-10 h-10 mx-auto mb-3 animate-pulse opacity-40" />
          <p className="font-bold">Chargement du profil…</p>
        </div>
      </div>
    );
  }

  const hasAnyData =
    !!resolved || rankedBests.length > 0 || swimmerPerformances.length > 0 || archiveAppearances.length > 0;

  if (!hasAnyData) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-4 px-4">
        <Users className="w-12 h-12 text-slate-300" />
        <p className="font-black uppercase text-slate-500">Nageur introuvable</p>
        <Button asChild variant="outline" className="font-black uppercase text-xs tracking-wider">
          <Link href="/classements">
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" /> Retour aux classements
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="relative overflow-hidden bg-slate-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-blue-600/35 via-slate-900 to-slate-950" />
        <div className="absolute -left-16 bottom-0 w-72 h-72 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="container relative mx-auto px-4 py-8 md:py-12">
          <div className="mb-6">
            <Link
              href="/classements"
              className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-slate-300 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Classements
            </Link>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="flex flex-col sm:flex-row sm:items-end gap-5 max-w-3xl">
              {resolved?.id ? (
                <ProfilePhotoEditor
                  profileId={resolved.id}
                  displayName={displayName}
                  photoUrl={
                    overridePhotoUrl === undefined
                      ? resolved.photoUrl
                      : overridePhotoUrl
                  }
                  canEdit={canEditPhoto}
                  tone="dark"
                  size="lg"
                  onPhotoChange={(url) => setOverridePhotoUrl(url)}
                />
              ) : (
                <div className="relative h-24 w-24 md:h-28 md:w-28 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-300/50 bg-slate-800 shadow-xl">
                  <div className="absolute inset-0 flex items-center justify-center text-2xl md:text-3xl font-black tracking-tight text-amber-200/70">
                    {displayName
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase() || '')
                      .join('')}
                  </div>
                </div>
              )}
              <div className="space-y-3 min-w-0">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300/90 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5" /> Fiche nageur · Soirée des Sprints
              </p>
              <h1 className="text-3xl md:text-5xl font-black tracking-tighter uppercase leading-none">
                {displayName}
              </h1>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge className="bg-white/10 hover:bg-white/15 text-white border-white/15 font-black uppercase text-[10px] tracking-widest">
                  <Flag className="w-3 h-3 mr-1" />
                  {stats.team}
                </Badge>
                {resolved?.category && (
                  <Badge className="bg-white/10 hover:bg-white/15 text-white border-white/15 font-black uppercase text-[10px] tracking-widest">
                    {resolved.category}
                  </Badge>
                )}
                <Badge className="bg-white/10 hover:bg-white/15 text-white border-white/15 font-black uppercase text-[10px] tracking-widest">
                  {genderLabel(gender)}
                </Badge>
                {(resolved?.authVerified || resolved?.authUid) && (
                  <Badge className="bg-emerald-400/15 hover:bg-emerald-400/20 text-emerald-200 border-emerald-400/25 font-black uppercase text-[10px] tracking-widest">
                    <BadgeCheck className="w-3 h-3 mr-1" />
                    Profil validé
                  </Badge>
                )}
                {liveEngagements.length > 0 && (
                  <Badge className="bg-sky-400/20 hover:bg-sky-400/25 text-sky-100 border-sky-300/35 font-black uppercase text-[10px] tracking-widest">
                    <ClipboardList className="w-3 h-3 mr-1" />
                    Inscription en cours · {liveEngagements.length} épreuve
                    {liveEngagements.length > 1 ? 's' : ''}
                  </Badge>
                )}
                {stats.seasons[0] && (
                  <Badge className="bg-amber-400/15 hover:bg-amber-400/20 text-amber-200 border-amber-400/20 font-black uppercase text-[10px] tracking-widest">
                    <Calendar className="w-3 h-3 mr-1" />
                    {stats.seasons.length > 1
                      ? `${stats.seasons.length} saisons`
                      : `Saison ${stats.seasons[0]}`}
                  </Badge>
                )}
              </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 min-w-0 lg:min-w-[420px]">
              {[
                { label: 'Records', value: stats.gold, icon: Trophy, accent: true },
                { label: 'Podiums', value: stats.gold + stats.silver + stats.bronze, icon: Medal },
                { label: 'Courses', value: stats.raceCount, icon: Activity },
                { label: 'Épreuves', value: rankedBests.length, icon: Waves },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl bg-white/5 border border-white/10 px-3 py-3 backdrop-blur"
                >
                  <s.icon className={`w-4 h-4 mb-1 ${s.accent ? 'text-amber-300' : 'text-slate-300'}`} />
                  <div className="text-xl md:text-2xl font-black tabular-nums">{s.value}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 md:py-8 space-y-6">
        {liveEngagements.length > 0 && (
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white shadow-sm overflow-hidden">
            <div className="px-4 md:px-5 py-4 border-b border-sky-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black uppercase tracking-tight text-sky-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-sky-600" />
                  Inscription en cours
                </h2>
                <p className="text-[11px] text-sky-800/70 mt-0.5">
                  Engagements pour l&apos;édition actuelle de la Soirée des Sprints
                </p>
              </div>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-9 rounded-xl font-black uppercase text-[10px] tracking-wider border-sky-200 text-sky-800 hover:bg-sky-50"
              >
                <Link href="/inscription">Gérer / ajouter</Link>
              </Button>
            </div>
            <ul className="divide-y divide-sky-100">
              {liveEngagements.map((eng) => (
                <li
                  key={eng.id}
                  className="px-4 md:px-5 py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="font-black uppercase tracking-tight text-slate-800 text-sm">
                    {eng.event}
                  </span>
                  <div className="flex items-center gap-3 text-xs">
                    {eng.team && (
                      <span className="text-slate-500 font-medium truncate max-w-[140px]">
                        {eng.team}
                      </span>
                    )}
                    <span className="font-mono font-bold text-slate-700 tabular-nums">
                      {eng.entryTime || '—'}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 bg-sky-100 px-2 py-0.5 rounded">
                      {eng.status === 'registered' ? 'Inscrit' : eng.status}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Secondary stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
              Meilleur rang
            </div>
            <div className="text-2xl font-black text-slate-800 tabular-nums">
              {stats.bestRank != null ? `#${stats.bestRank}` : '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
              Rang moyen
            </div>
            <div className="text-2xl font-black text-slate-800 tabular-nums">
              {stats.avgRank != null ? stats.avgRank.toFixed(1) : '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
              Points archives
            </div>
            <div className="text-2xl font-black text-slate-800 tabular-nums">{stats.totalPoints}</div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
              Éditions
            </div>
            <div className="text-2xl font-black text-slate-800 tabular-nums">{stats.editions}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Personal bests */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 md:px-5 py-4 border-b bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black uppercase tracking-tight text-slate-800 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  Meilleurs temps
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Rang all-time · écart au record de l&apos;épreuve
                </p>
              </div>
              <div className="flex gap-1.5 text-[10px] font-black">
                {stats.gold > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                    🏆 {stats.gold}
                  </span>
                )}
                {stats.silver > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 border border-slate-300">
                    🥈 {stats.silver}
                  </span>
                )}
                {stats.bronze > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300">
                    🥉 {stats.bronze}
                  </span>
                )}
              </div>
            </div>

            {rankedBests.length === 0 ? (
              <div className="p-10 text-center text-slate-400 font-bold text-sm">
                Aucun meilleur temps référencé.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-white">
                    <tr>
                      <th className="p-3 text-left font-black">Épreuve</th>
                      <th className="p-3 text-center font-black">Rang</th>
                      <th className="p-3 text-right font-black">Temps</th>
                      <th className="p-3 text-right font-black hidden sm:table-cell">Écart record</th>
                      <th className="p-3 w-14" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rankedBests.map((r) => (
                      <tr key={r.eventLabel} className="hover:bg-slate-50/80">
                        <td className="p-3">
                          <div className="font-black uppercase tracking-tight text-slate-800">
                            {r.eventLabel}
                          </div>
                          {(r.competitionName || r.date) && (
                            <div className="text-[10px] text-slate-400 font-medium">
                              {r.competitionName || '—'}
                              {r.date ? ` · ${r.date}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-flex text-[10px] px-2 py-0.5 rounded font-black uppercase border ${medalTone(r.badge.kind)}`}
                            title={r.badge.longLabel}
                          >
                            {r.badge.kind === 'gold' && '🏆 '}
                            {r.badge.kind === 'silver' && '🥈 '}
                            {r.badge.kind === 'bronze' && '🥉 '}
                            {r.badge.rank}/{r.badge.total}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-black text-slate-800">
                          {r.time}
                        </td>
                        <td className="p-3 text-right text-xs font-bold text-slate-500 tabular-nums hidden sm:table-cell">
                          {r.badge.rank === 1 ? (
                            <span className="text-amber-600">Record</span>
                          ) : (
                            formatDeltaSec(r.gapSec)
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            {isOfficial ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={deletingBestEvent === r.eventLabel}
                                className="h-8 w-8 text-slate-300 hover:text-red-600"
                                title="Supprimer ce record"
                                aria-label={`Supprimer le record ${r.eventLabel}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openBestDelete(r.eventLabel, r.time);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                            <Link
                              href="/classements"
                              className="text-slate-300 hover:text-blue-600 p-1.5"
                              title="Voir le classement"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Specialty + seasons */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-4 border-b bg-slate-50">
                <h2 className="text-sm font-black uppercase tracking-tight text-slate-800 flex items-center gap-2">
                  <Target className="w-4 h-4 text-emerald-600" />
                  Spécialités
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Force relative par nage (rang parmi les meilleurs temps)
                </p>
              </div>
              <div className="p-4 space-y-3">
                {stats.specialties.length === 0 ? (
                  <p className="text-sm text-slate-400 font-medium text-center py-4">Pas encore assez de données.</p>
                ) : (
                  stats.specialties.map((s) => (
                    <div key={s.stroke}>
                      <div className="flex justify-between text-[11px] font-black uppercase tracking-wide mb-1">
                        <span className="text-slate-700">{s.stroke}</span>
                        <span className="text-slate-400">{Math.round(s.score * 100)}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-400"
                          style={{ width: `${Math.max(8, Math.round(s.score * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-4 border-b bg-slate-50">
                <h2 className="text-sm font-black uppercase tracking-tight text-slate-800 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  Saisons
                </h2>
              </div>
              <div className="p-4 flex flex-wrap gap-2">
                {stats.seasons.length === 0 ? (
                  <p className="text-sm text-slate-400 font-medium">Aucune saison datée.</p>
                ) : (
                  stats.seasons.map((s) => (
                    <span
                      key={s}
                      className="px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-700"
                    >
                      {s}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* History */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 md:px-5 py-4 border-b bg-blue-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black uppercase tracking-tight text-blue-900 flex items-center gap-2">
                <Clock className="w-4 h-4" />
                Historique des courses
              </h2>
              <p className="text-[11px] text-blue-800/70 mt-0.5">
                Performances live, manuelles et archives
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setHistoryEvent('all')}
                className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wide border transition-colors ${
                  historyEvent === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                }`}
              >
                Toutes
              </button>
              {historyEventOptions.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setHistoryEvent(e)}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wide border transition-colors ${
                    historyEvent === e
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>

          {progressionHint && (
            <div
              className={`px-4 py-3 border-b flex items-center gap-2 text-sm ${
                progressionHint.improved
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-100'
                  : 'bg-orange-50 text-orange-800 border-orange-100'
              }`}
            >
              <TrendingDown className="w-4 h-4 shrink-0" />
              <span className="font-bold">
                {progressionHint.improved ? 'Progression' : 'Évolution'} sur {progressionHint.races} courses :{' '}
                <span className="font-mono">{progressionHint.from}</span>
                {' → '}
                <span className="font-mono">{progressionHint.to}</span>
                {' '}
                ({progressionHint.improved ? '−' : '+'}
                {formatDeltaSec(progressionHint.deltaSec).replace(/^\+/, '')})
              </span>
            </div>
          )}

          {historyRows.length === 0 ? (
            <div className="p-12 text-center text-slate-400 font-bold text-sm">
              Aucune course dans l&apos;historique.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="p-3 text-left font-black">Date</th>
                    <th className="p-3 text-left font-black">Épreuve</th>
                    <th className="p-3 text-right font-black">Temps</th>
                    <th className="p-3 text-left font-black hidden md:table-cell">Compétition</th>
                    <th className="p-3 text-left font-black">Source</th>
                    {isOfficial ? (
                      <th className="p-3 text-right font-black w-14"> </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyRows.map((r) => (
                    <tr key={r.key} className="hover:bg-slate-50/80">
                      <td className="p-3 text-slate-500 font-medium tabular-nums whitespace-nowrap">
                        {r.date || '—'}
                      </td>
                      <td className="p-3 font-black uppercase tracking-tight text-slate-800">
                        {r.event}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-slate-800">{r.time}</td>
                      <td className="p-3 text-slate-500 text-xs hidden md:table-cell truncate max-w-[220px]">
                        {r.competitionName}
                      </td>
                      <td className="p-3">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                          {r.source}
                        </span>
                      </td>
                      {isOfficial ? (
                        <td className="p-3 text-right">
                          {r.performanceId ? (
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={deletingId === r.performanceId}
                                  className="h-8 w-8 text-slate-300 hover:text-red-600"
                                  title="Supprimer ce temps"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Supprimer {r.time} — {r.event} ?
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Ce temps sera retiré de l’historique et les records du
                                    profil seront recalculés. Les lignes « Archive » ne sont
                                    pas modifiables ici.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Annuler</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-red-600 hover:bg-red-700"
                                    onClick={() =>
                                      void handleDeleteHistoryPerf(r.performanceId!)
                                    }
                                  >
                                    Supprimer
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          ) : (
                            <span
                              className="text-[9px] text-slate-300 font-bold uppercase"
                              title="Les archives se gèrent séparément"
                            >
                              —
                            </span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-400 font-medium pb-8">
          Classements et écarts calculés sur les meilleurs temps individuels (un par nageur et par épreuve).
        </p>
      </div>

      <AlertDialog
        open={!!bestDeleteTarget}
        onOpenChange={(open) => {
          if (!open && !deletingBestEvent) {
            bestDeleteTargetRef.current = null;
            setBestDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {bestDeleteTarget?.time} — {bestDeleteTarget?.eventLabel} ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Ce record sera retiré des meilleurs temps du profil (y compris
              s&apos;il n&apos;apparaît plus dans l&apos;historique). Les
              performances live/manuelles du même temps sont aussi effacées.
              Les archives restent inchangées.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingBestEvent}>
              Annuler
            </AlertDialogCancel>
            {/* Plain button: AlertDialogAction auto-close raced and aborted the fetch. */}
            <Button
              type="button"
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={!!deletingBestEvent || !bestDeleteTarget}
              onClick={() => void handleDeleteBestTime()}
            >
              {deletingBestEvent ? 'Suppression…' : 'Supprimer'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
