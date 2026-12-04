'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useCollection, useFirestore, useUser } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, orderBy, query } from 'firebase/firestore';
import {
  Trophy, Search, Medal, Filter, Users, Waves, Crown, Sparkles, Loader2, Flag
} from 'lucide-react';
import type { ArchivedCompetition, Performance, Profile, Swimmer } from '@/types';
import {
  buildAggregatedTeamStandings,
  buildIndividualBestLeaderboards,
  countUniqueIndividualEvents,
  listLeaderboardEvents,
  recordKey,
  type IndividualBestEntry,
} from '@/lib/records';
import { genderLabel, STANDARD_EVENTS } from '@/lib/constants';
import {
  normalizeName,
  normalizeEventName,
  canonicalEventName,
  academicSeasonFromDate,
  normalizeSeasonLabel,
  compareSprintEvents,
} from '@/lib/utils';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
function profileHref(entry: Pick<IndividualBestEntry, 'holderNorm' | 'swimmerId' | 'holder'>) {
  const id = entry.holderNorm || normalizeName(entry.holder) || entry.swimmerId;
  return id ? `/nageurs/${encodeURIComponent(id)}` : null;
}

const appId = 'swim-meet-app';

type ViewMode = 'epreuve' | 'nageur' | 'equipes';

function medalForRank(rank: number) {
  if (rank === 1) return { emoji: '🏆', label: 'Record', className: 'bg-amber-100 text-amber-800 border-amber-300' };
  if (rank === 2) return { emoji: '🥈', label: '2e meilleur temps', className: 'bg-slate-200 text-slate-700 border-slate-300' };
  if (rank === 3) return { emoji: '🥉', label: '3e meilleur temps', className: 'bg-orange-100 text-orange-800 border-orange-300' };
  return null;
}

function RankCell({ rank, total }: { rank: number; total: number }) {
  const medal = medalForRank(rank);
  if (medal) {
    return (
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-lg leading-none">{medal.emoji}</span>
        <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">{rank}/{total}</span>
      </div>
    );
  }
  return (
    <div className="text-center">
      <span className="font-black text-slate-500 tabular-nums text-sm">{rank}</span>
      <span className="text-[9px] text-slate-400 font-bold block">/{total}</span>
    </div>
  );
}

export default function ClassementsPage() {
  const db = useFirestore();
  const { user } = useUser();
  const basePath = `artifacts/${appId}`;
  // Archives, performances, and live swimmers are public (like archives pages).
  // Profiles stay gated — PII; list is owner/official-only under rules.
  const ready = !!db;
  const canReadProfiles = !!user && !user.isAnonymous;

  const [mode, setMode] = useState<ViewMode>('epreuve');
  const [gender, setGender] = useState<'M' | 'F'>('M');
  const [selectedEvent, setSelectedEvent] = useState<string>('25m Papillon');
  const [seasonFilter, setSeasonFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(50);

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
  const swimmersQuery = useMemoFirebase(
    () => (ready ? collection(db, basePath, 'swimmers') : null),
    [ready, db, basePath]
  );

  const { data: archives, isLoading: loadingArchives } = useCollection<ArchivedCompetition>(archivesQuery);
  const { data: performances, isLoading: loadingPerfs } = useCollection<Performance>(performancesQuery);
  const { data: profiles, isLoading: loadingProfiles } = useCollection<Profile>(profilesQuery);
  const { data: currentSwimmers, isLoading: loadingSwimmers } = useCollection<Swimmer>(swimmersQuery);

  const isLoading =
    loadingArchives || loadingPerfs || (canReadProfiles && loadingProfiles) || loadingSwimmers;

  const seasonKey = seasonFilter === 'all' ? null : normalizeSeasonLabel(seasonFilter);

  const leaderboards = useMemo(
    () =>
      buildIndividualBestLeaderboards({
        archives,
        performances,
        profiles,
        season: seasonKey,
      }),
    [archives, performances, profiles, seasonKey]
  );

  const eventOptions = useMemo(() => {
    const fromData = listLeaderboardEvents(leaderboards, { individualOnly: true });
    const merged = new Set(
      [...STANDARD_EVENTS, ...fromData].map((e) => canonicalEventName(e) || e)
    );
    return Array.from(merged).sort(compareSprintEvents);
  }, [leaderboards]);

  const seasons = useMemo(() => {
    const set = new Set<string>();
    (performances || []).forEach((p) => {
      const s = academicSeasonFromDate(p.date);
      if (s) set.add(s);
    });
    (archives || []).forEach((a) => {
      const s =
        academicSeasonFromDate(a.eventDate) ||
        academicSeasonFromDate(a.archivedAt);
      if (s) set.add(s);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [performances, archives]);

  // Keep selection valid when options load / season changes
  const activeEvent = useMemo(() => {
    if (eventOptions.includes(selectedEvent)) return selectedEvent;
    return eventOptions[0] || '25m Papillon';
  }, [selectedEvent, eventOptions]);

  const currentBoard = useMemo(() => {
    const direct = leaderboards.get(recordKey(activeEvent, gender));
    if (direct) return direct;
    return (
      Array.from(leaderboards.values()).find(
        (b) =>
          b.gender === gender &&
          normalizeEventName(b.eventLabel) === normalizeEventName(activeEvent)
      ) || null
    );
  }, [leaderboards, gender, activeEvent]);

  const filteredEntries = useMemo(() => {
    if (!currentBoard) return [] as IndividualBestEntry[];
    let rows = currentBoard.entries;
    if (search.trim() && mode === 'epreuve') {
      const q = search.toLowerCase().trim();
      rows = rows.filter(
        (e) =>
          e.holder.toLowerCase().includes(q) ||
          (e.team || '').toLowerCase().includes(q)
      );
    }
    // Season already applied when building leaderboards; re-rank after filters
    return rows;
  }, [currentBoard, search, mode]);

  const swimmerResults = useMemo(() => {
    if (mode !== 'nageur' || !search.trim()) return [];
    const q = normalizeName(search);
    const raw = search.toLowerCase().trim();
    const hits: {
      eventLabel: string;
      gender: string;
      rank: number;
      total: number;
      entry: IndividualBestEntry;
    }[] = [];

    // Name search across Dames + Messieurs — sexe/affiliation come from the profile itself
    leaderboards.forEach((board) => {
      board.entries.forEach((entry, idx) => {
        if (
          entry.holderNorm.includes(q) ||
          entry.holder.toLowerCase().includes(raw)
        ) {
          hits.push({
            eventLabel: board.eventLabel,
            gender: board.gender,
            rank: idx + 1,
            total: board.entries.length,
            entry,
          });
        }
      });
    });

    hits.sort((a, b) => a.rank - b.rank || a.eventLabel.localeCompare(b.eventLabel, 'fr'));
    return hits;
  }, [mode, search, leaderboards]);

  const teamStandings = useMemo(
    () =>
      buildAggregatedTeamStandings({
        archives,
        season: seasonKey,
        currentSwimmers,
        profiles,
      }),
    [archives, seasonKey, currentSwimmers, profiles]
  );

  const filteredTeams = useMemo(() => {
    if (!search.trim() || mode !== 'equipes') return teamStandings;
    const q = search.toLowerCase().trim();
    return teamStandings.filter((t) => t.team.toLowerCase().includes(q));
  }, [teamStandings, search, mode]);

  const totalSwimmers = filteredEntries.length;
  const visibleEntries = filteredEntries.slice(0, limit);
  const visibleTeams = filteredTeams.slice(0, limit);

  const stats = useMemo(() => {
    const events = countUniqueIndividualEvents(leaderboards);
    let records = 0;
    const swimmers = new Set<string>();
    leaderboards.forEach((b) => {
      if (b.entries[0]) records += 1;
      b.entries.forEach((e) => swimmers.add(e.holderNorm + b.gender));
    });
    const teams = buildAggregatedTeamStandings({
      archives,
      season: seasonKey,
      currentSwimmers,
      profiles,
    }).length;
    return { events, swimmers: swimmers.size, records, teams };
  }, [leaderboards, archives, seasonKey, currentSwimmers, profiles]);

  if (!ready) {
    return (
      <div className="flex flex-col items-center justify-center min-h-96 p-12">
        <Loader2 className="w-12 h-12 text-slate-400 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero band */}
      <div className="relative overflow-hidden bg-slate-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-600/40 via-slate-900 to-slate-950" />
        <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="container relative mx-auto px-4 py-10 md:py-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300/90 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5" /> All-time · Soirée des Sprints
              </p>
              <h1 className="text-3xl md:text-5xl font-black tracking-tighter uppercase leading-none">
                Classements
              </h1>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4">
              {[
                { label: 'Épreuves', value: stats.events, icon: Waves },
                { label: 'Nageurs', value: stats.swimmers, icon: Users },
                { label: 'Équipes', value: stats.teams, icon: Flag },
                { label: 'Records', value: stats.records, icon: Trophy },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl bg-white/5 border border-white/10 px-3 py-3 md:px-4 backdrop-blur">
                  <s.icon className="w-4 h-4 text-amber-300 mb-1" />
                  <div className="text-xl md:text-2xl font-black tabular-nums">{s.value}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 md:py-8 space-y-6">
        {/* Mode switch */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === 'epreuve' ? 'default' : 'outline'}
            onClick={() => setMode('epreuve')}
            className={`rounded-full font-black uppercase text-xs tracking-wider ${mode === 'epreuve' ? 'bg-slate-900' : ''}`}
          >
            <Medal className="w-3.5 h-3.5 mr-1.5" />
            Classement par épreuve
          </Button>
          <Button
            type="button"
            variant={mode === 'equipes' ? 'default' : 'outline'}
            onClick={() => { setMode('equipes'); setSearch(''); setLimit(50); }}
            className={`rounded-full font-black uppercase text-xs tracking-wider ${mode === 'equipes' ? 'bg-slate-900' : ''}`}
          >
            <Flag className="w-3.5 h-3.5 mr-1.5" />
            Classement d&apos;équipes
          </Button>
          <Button
            type="button"
            variant={mode === 'nageur' ? 'default' : 'outline'}
            onClick={() => setMode('nageur')}
            className={`rounded-full font-black uppercase text-xs tracking-wider ${mode === 'nageur' ? 'bg-slate-900' : ''}`}
          >
            <Search className="w-3.5 h-3.5 mr-1.5" />
            Recherche nageur
          </Button>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 md:p-5">
          <div className="flex items-center gap-2 mb-3 text-slate-500">
            <Filter className="w-4 h-4" />
            <span className="text-[10px] font-black uppercase tracking-widest">Filtres</span>
          </div>

          {mode === 'nageur' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-400">Saison universitaire</label>
                <Select value={seasonFilter} onValueChange={setSeasonFilter}>
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue placeholder="Saison" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Toutes saisons (all-time)</SelectItem>
                    {seasons.map((s) => (
                      <SelectItem key={s} value={s}>Saison {s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-400">Nom du nageur</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Ex. Loschi…"
                    className="pl-9 h-10 rounded-xl"
                  />
                </div>
              </div>
            </div>
          ) : mode === 'equipes' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-400">Saison universitaire</label>
                <Select value={seasonFilter} onValueChange={setSeasonFilter}>
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue placeholder="Saison" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Toutes saisons (all-time)</SelectItem>
                    {seasons.map((s) => (
                      <SelectItem key={s} value={s}>Saison {s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-400">Nom d&apos;équipe</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Ex. Polytech…"
                    className="pl-9 h-10 rounded-xl"
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Catégorie</label>
                  <div className="flex rounded-xl overflow-hidden border border-slate-200">
                    {(['M', 'F'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGender(g)}
                        className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wide transition-colors ${
                          gender === g
                            ? g === 'M'
                              ? 'bg-blue-600 text-white'
                              : 'bg-purple-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {genderLabel(g)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Saison universitaire</label>
                  <Select value={seasonFilter} onValueChange={setSeasonFilter}>
                    <SelectTrigger className="h-10 rounded-xl">
                      <SelectValue placeholder="Saison" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes saisons (all-time)</SelectItem>
                      {seasons.map((s) => (
                        <SelectItem key={s} value={s}>Saison {s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Filtrer le tableau</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Nom ou équipe…"
                      className="pl-9 h-10 rounded-xl"
                    />
                  </div>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Épreuve</label>
                <div className="flex flex-wrap gap-2">
                  {eventOptions.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setSelectedEvent(e)}
                      className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wide border transition-colors ${
                        activeEvent === e
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400">
            <Loader2 className="w-10 h-10 animate-spin mb-3" />
            <p className="font-bold">Chargement des classements…</p>
          </div>
        ) : mode === 'epreuve' ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className={`px-4 md:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              gender === 'M' ? 'bg-blue-600' : 'bg-purple-600'
            } text-white`}>
              <div>
                <h2 className="text-lg md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-300" />
                  {activeEvent} · {genderLabel(gender)}
                </h2>
                <p className="text-white/80 text-xs font-medium mt-0.5">
                  {totalSwimmers} meilleur{totalSwimmers > 1 ? 's' : ''} temps individuel{totalSwimmers > 1 ? 's' : ''}
                  {seasonKey ? ` · saison ${seasonKey}` : ' · all-time'}
                </p>
              </div>
              <Badge className="bg-white/15 hover:bg-white/20 text-white border-white/20 font-black uppercase text-[10px] tracking-widest w-fit">
                Ranking SDS
              </Badge>
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Trophy className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-bold">Aucun temps pour ces filtres.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[640px]">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="p-3 w-16 text-center font-black">Rang</th>
                      <th className="p-3 text-left font-black">Nageur</th>
                      <th className="p-3 text-left font-black">Équipe</th>
                      <th className="p-3 text-left font-black hidden md:table-cell">Affiliation</th>
                      <th className="p-3 text-right font-black">Temps</th>
                      <th className="p-3 text-left font-black hidden lg:table-cell">Compétition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleEntries.map((entry, idx) => {
                      const rank = idx + 1;
                      const medal = medalForRank(rank);
                      const href = profileHref(entry);
                      return (
                        <tr
                          key={`${entry.holderNorm}-${entry.time}`}
                          className={`hover:bg-slate-50/80 ${
                            rank === 1 ? 'bg-amber-50/60' : rank === 2 ? 'bg-slate-50' : rank === 3 ? 'bg-orange-50/50' : ''
                          }`}
                        >
                          <td className="p-3">
                            <RankCell rank={rank} total={totalSwimmers} />
                          </td>
                          <td className="p-3">
                            {href ? (
                              <Link
                                href={href}
                                className="font-black uppercase tracking-tight text-slate-800 hover:text-blue-700 hover:underline underline-offset-2 decoration-2"
                              >
                                {entry.holder}
                              </Link>
                            ) : (
                              <div className="font-black uppercase tracking-tight text-slate-800">{entry.holder}</div>
                            )}
                            {medal && (
                              <div className={`inline-flex mt-1 text-[9px] px-1.5 py-0.5 rounded font-black uppercase border ${medal.className}`}>
                                {medal.emoji} {medal.label}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-slate-500 font-medium truncate max-w-[140px]">
                            {entry.team || '—'}
                          </td>
                          <td className="p-3 text-slate-500 hidden md:table-cell">
                            {entry.category || '—'}
                          </td>
                          <td className="p-3 text-right">
                            <span className={`font-mono font-black text-base ${rank === 1 ? 'text-amber-700' : 'text-slate-800'}`}>
                              {entry.time}
                            </span>
                            {!medal && (
                              <span className="block text-[9px] font-black text-slate-400 tabular-nums">{rank}/{totalSwimmers}</span>
                            )}
                          </td>
                          <td className="p-3 text-slate-400 text-xs hidden lg:table-cell">
                            <div className="font-bold uppercase tracking-tight text-slate-600 truncate max-w-[200px]">
                              {entry.competitionName || '—'}
                            </div>
                            <div>{entry.date || ''}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {totalSwimmers > limit && (
              <div className="p-4 border-t border-slate-100 text-center">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLimit((n) => n + 50)}
                  className="font-black uppercase text-xs tracking-wider"
                >
                  Voir plus ({Math.min(limit, totalSwimmers)}/{totalSwimmers})
                </Button>
              </div>
            )}
          </div>
        ) : mode === 'equipes' ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 md:px-6 py-4 bg-indigo-700 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                  <Flag className="w-5 h-5 text-amber-300" />
                  Classement d&apos;équipes
                </h2>
                <p className="text-white/80 text-xs font-medium mt-0.5">
                  {filteredTeams.length} équipe{filteredTeams.length > 1 ? 's' : ''} · points cumulés
                  {seasonKey ? ` · saison ${seasonKey}` : ' · all-time'}
                </p>
              </div>
              <Badge className="bg-white/15 hover:bg-white/20 text-white border-white/20 font-black uppercase text-[10px] tracking-widest w-fit">
                Points SDS
              </Badge>
            </div>

            {visibleTeams.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Flag className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-bold">Aucune équipe pour ces filtres.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="p-3 w-16 text-center font-black">Rang</th>
                      <th className="p-3 text-left font-black">Équipe</th>
                      <th className="p-3 text-right font-black">Points</th>
                      <th className="p-3 text-right font-black hidden sm:table-cell">
                        Nageurs
                        <span className="block text-[9px] font-bold normal-case tracking-normal text-slate-400">
                          actuels / total
                        </span>
                      </th>
                      <th className="p-3 text-right font-black hidden md:table-cell">Éditions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleTeams.map((row, idx) => {
                      const rank = idx + 1;
                      const medal = medalForRank(rank);
                      return (
                        <tr
                          key={row.team}
                          className={`hover:bg-slate-50/80 ${
                            rank === 1 ? 'bg-amber-50/60' : rank === 2 ? 'bg-slate-50' : rank === 3 ? 'bg-orange-50/50' : ''
                          }`}
                        >
                          <td className="p-3">
                            <RankCell rank={rank} total={filteredTeams.length} />
                          </td>
                          <td className="p-3">
                            <div className="font-black uppercase tracking-tight text-slate-800">{row.team}</div>
                            {medal && (
                              <div className={`inline-flex mt-1 text-[9px] px-1.5 py-0.5 rounded font-black uppercase border ${medal.className}`}>
                                {medal.emoji} {medal.label}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <span className={`font-mono font-black text-base ${rank === 1 ? 'text-amber-700' : 'text-slate-800'}`}>
                              {row.score}
                            </span>
                          </td>
                          <td
                            className="p-3 text-right text-slate-500 font-bold tabular-nums hidden sm:table-cell"
                            title={`${row.swimmersCurrent} encore inscrits · ${row.swimmersTotal} ont intégré l’équipe`}
                          >
                            <span className="text-slate-800">{row.swimmersCurrent}</span>
                            <span className="text-slate-400 font-black mx-0.5">/</span>
                            <span>{row.swimmersTotal}</span>
                          </td>
                          <td className="p-3 text-right text-slate-500 font-bold tabular-nums hidden md:table-cell">
                            {row.editions}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredTeams.length > limit && (
              <div className="p-4 border-t border-slate-100 text-center">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLimit((n) => n + 50)}
                  className="font-black uppercase text-xs tracking-wider"
                >
                  Voir plus ({Math.min(limit, filteredTeams.length)}/{filteredTeams.length})
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 md:px-6 py-4 bg-slate-900 text-white">
              <h2 className="text-lg md:text-xl font-black uppercase tracking-tight flex items-center gap-2">
                <Search className="w-5 h-5 text-amber-300" />
                Fiche performances
              </h2>
              <p className="text-white/70 text-xs mt-0.5">
                Meilleurs temps personnels et rang all-time par épreuve (inspiré ExtraNat / FFN)
              </p>
            </div>

            {!search.trim() ? (
              <div className="p-12 text-center text-slate-400">
                <Search className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-bold">Tapez un nom pour afficher ses meilleurs temps et son ranking.</p>
              </div>
            ) : swimmerResults.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <p className="font-bold">Aucun nageur trouvé pour « {search} ».</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[640px]">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="p-3 text-left font-black">Épreuve</th>
                      <th className="p-3 text-left font-black">Nageur</th>
                      <th className="p-3 text-center font-black">Rang</th>
                      <th className="p-3 text-right font-black">Temps</th>
                      <th className="p-3 text-left font-black hidden md:table-cell">Compétition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {swimmerResults.map((r) => {
                      const medal = medalForRank(r.rank);
                      const href = profileHref(r.entry);
                      return (
                        <tr key={`${r.eventLabel}-${r.gender}-${r.entry.holderNorm}`} className="hover:bg-slate-50/80">
                          <td className="p-3">
                            <div className="font-black uppercase text-slate-800 tracking-tight">{r.eventLabel}</div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">{genderLabel(r.gender)}</div>
                          </td>
                          <td className="p-3">
                            {href ? (
                              <Link
                                href={href}
                                className="font-bold uppercase text-slate-700 hover:text-blue-700 hover:underline underline-offset-2"
                              >
                                {r.entry.holder}
                              </Link>
                            ) : (
                              <span className="font-bold text-slate-700">{r.entry.holder}</span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-col items-center gap-1">
                              <RankCell rank={r.rank} total={r.total} />
                              {medal && (
                                <span className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase border ${medal.className}`}>
                                  {medal.label}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-right font-mono font-black text-slate-800">{r.entry.time}</td>
                          <td className="p-3 text-xs text-slate-500 hidden md:table-cell">
                            {r.entry.competitionName || '—'}
                            {r.entry.date ? ` · ${r.entry.date}` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <p className="text-center text-[11px] text-slate-400 font-medium pb-8">
          {mode === 'equipes'
            ? 'Points d’équipe cumulés depuis les archives (relais exclus, Indépendant exclus) — même barème que le live.'
            : 'Classement basé sur le meilleur temps individuel de chaque nageur (profils, performances et archives) — pas sur l’ensemble des chronos.'}
        </p>
      </div>
    </div>
  );
}
