
"use client";

import { Trophy, Award, Medal, FileDown, Star } from 'lucide-react';
import type { Ranking, TeamScore, SwimmerPoint } from '@/types';
import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GENDERS_I18N, genderLabel } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { showCustomAlert } from '@/lib/alerts';
import { downloadAsCSV } from '@/lib/export';
import { formatRecordMargin, type BrokenRecordStory } from '@/lib/records';


type ResultsTabProps = {
    rankings: Ranking[];
    brokenRecords?: Ranking[];
    brokenRecordStories?: BrokenRecordStory[];
    teamScores: TeamScore[];
    swimmerPoints: SwimmerPoint[];
    eventNames: string[];
    isOfficial: boolean;
    isArchiveView?: boolean;
};


export function ResultsTab({
  rankings,
  brokenRecords = [],
  brokenRecordStories,
  teamScores,
  swimmerPoints,
  eventNames,
  isOfficial,
  isArchiveView = false,
}: ResultsTabProps) {
    const [genderFilter, setGenderFilter] = useState<'All' | 'M' | 'F' | 'X'>('All');
    const [categoryFilter, setCategoryFilter] = useState<'All' | 'Étudiant' | 'Personnel'>('All');
    const [eventFilter, setEventFilter] = useState<string>('All');

    const handleExportEventResults = () => {
        if (!rankingsByEvent || rankingsByEvent.length === 0) {
            showCustomAlert("Aucun résultat d'épreuve à exporter.", "warning");
            return;
        }
        const dataToExport = rankingsByEvent.flatMap(([eventKey, swimmers]) => 
            swimmers.map((r, index) => ({
                Épreuve_Sexe: eventKey,
                Rang: index + 1,
                Nom: r.name,
                Équipe: r.team,
                Catégorie: r.category,
                Temps_Final: r.finalTimeStr,
                Points: r.points
            }))
        );
        downloadAsCSV(dataToExport, "resultats_par_epreuve.csv");
    };

    const handleExportTeamScores = () => {
        if (!teamScores || teamScores.length === 0) {
            showCustomAlert("Aucun score d'équipe à exporter.", "warning");
            return;
        }
        const dataToExport = teamScores.map((ts, index) => ({
            Rang: index + 1,
            Équipe: ts.team,
            Score: ts.score
        }));
        downloadAsCSV(dataToExport, "classement_equipes.csv");
    };

    const handleExportIndividualPoints = () => {
        if (!filteredSwimmerPoints || filteredSwimmerPoints.length === 0) {
            showCustomAlert("Aucun point individuel à exporter.", "warning");
            return;
        }
        const dataToExport = filteredSwimmerPoints.map((s, index) => ({
            Rang: s.totalPoints > 0 ? index + 1 : '-',
            Nom: s.name,
            Sexe: s.gender,
            Catégorie: s.category,
            Équipe: s.team,
            Total_Points: s.totalPoints
        }));
        downloadAsCSV(dataToExport, "classement_individuel_points.csv");
    };

    const filteredSwimmerPoints = useMemo(() => {
        return swimmerPoints.filter(s => {
            const genderMatch = genderFilter === 'All' || s.gender === genderFilter;
            const categoryMatch = categoryFilter === 'All' || s.category === categoryFilter;
            return genderMatch && categoryMatch;
        });
    }, [swimmerPoints, genderFilter, categoryFilter]);


    const rankingsByEvent = useMemo(() => {
        if (!rankings || rankings.length === 0) {
            return [];
        }

        let filteredRankings = rankings;

        if (categoryFilter !== 'All') {
            filteredRankings = filteredRankings.filter(r => r.category === categoryFilter);
        }

        const grouped: { [key: string]: Ranking[] } = {};

        filteredRankings.forEach(ranking => {
            const key = `${ranking.event} - ${ranking.gender === 'X' ? 'Mixte' : (ranking.gender === 'M' ? 'Messieurs' : 'Dames')}`;
            if (!grouped[key]) {
                grouped[key] = [];
            }
            grouped[key].push(ranking);
        });
        
        Object.values(grouped).forEach(group => {
            group.sort((a, b) => a.finalTimeSec - b.finalTimeSec);
        });

        let sortedEntries = Object.entries(grouped).sort(([keyA], [keyB]) => keyA.localeCompare(keyB));
        
        if (eventFilter !== 'All') {
            sortedEntries = sortedEntries.filter(([key]) => key.startsWith(eventFilter));
        }

        if (genderFilter !== 'All' && genderFilter !== 'X') {
            const genderLabel = genderFilter === 'M' ? 'Messieurs' : 'Dames';
            sortedEntries = sortedEntries.filter(([key]) => key.includes(genderLabel));
        } else if (genderFilter === 'X') {
            sortedEntries = sortedEntries.filter(([key]) => key.includes('Mixte'));
        }

        return sortedEntries;

    }, [rankings, eventFilter, genderFilter, categoryFilter]);

    return (
        <div className="space-y-6 md:space-y-8">
             {/* SECTION RECORDS BATTUS — live + archives (beaten holder + chain) */}
             {(() => {
                const stories: BrokenRecordStory[] =
                  brokenRecordStories && brokenRecordStories.length > 0
                    ? brokenRecordStories
                    : brokenRecords.map((r) => ({
                        key: `${r.event}-${r.gender}-${r.id}`,
                        event: r.event,
                        gender: r.gender,
                        previous: { holder: '—', time: '—' },
                        chain: [{ holder: r.name, time: r.finalTimeStr }],
                      }));
                if (stories.length === 0) return null;
                return (
                <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-4 md:p-6 shadow-md animate-in fade-in zoom-in duration-500">
                    <h3 className="text-amber-800 font-black flex items-center gap-2 mb-4 uppercase tracking-tight text-base md:text-lg">
                        <Trophy className="w-6 h-6 text-amber-500" />
                        {isArchiveView ? 'Records établis' : 'Records battus ce soir !'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {stories.map((story) => {
                          const tip = story.chain[story.chain.length - 1];
                          const margin = formatRecordMargin(story.previous.time, tip.time);
                          return (
                            <div
                              key={story.key}
                              className="bg-white p-3 rounded-xl border border-amber-100 shadow-sm relative overflow-hidden group space-y-2"
                            >
                                <div className="absolute top-0 right-0 w-8 h-8 bg-amber-400/10 rounded-bl-full group-hover:bg-amber-400/20 transition-colors" />
                                <div className="flex justify-between items-start gap-2 relative z-10">
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest flex items-center gap-1 flex-wrap">
                                        <Star className="w-3 h-3 fill-amber-400 shrink-0" />
                                        {story.event}
                                        <span className="text-amber-400 font-bold normal-case tracking-normal">
                                          · {genderLabel(story.gender)}
                                        </span>
                                    </p>
                                    <p className="font-black text-slate-800 text-sm md:text-base uppercase tracking-tighter truncate">
                                      {tip.holder}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="text-lg md:text-2xl font-black text-amber-600 font-mono leading-none">{tip.time}</p>
                                    <p className="text-[10px] text-amber-600 font-black uppercase tracking-widest mt-1">🏆 record</p>
                                  </div>
                                </div>
                                {story.previous.holder !== '—' && (
                                  <p className="text-[10px] md:text-[11px] text-slate-600 font-medium relative z-10 leading-snug">
                                    a battu <span className="font-black text-slate-800 uppercase">{story.previous.holder}</span>
                                    {' '}
                                    <span className="font-mono font-bold">({story.previous.time})</span>
                                    {margin ? <span className="text-amber-700 font-bold"> — de {margin}</span> : null}
                                  </p>
                                )}
                                {story.chain.length > 1 && (
                                  <p className="text-[10px] text-slate-500 font-medium relative z-10 leading-relaxed">
                                    <span className="font-black uppercase tracking-wider text-amber-700">Chaîne </span>
                                    <span className="font-mono">
                                      {story.previous.holder} {story.previous.time}
                                      {story.chain.map((step) => (
                                        <span key={`${step.holder}-${step.time}`}>
                                          {' → '}
                                          <span className="font-black text-slate-700 uppercase">{step.holder}</span>
                                          {' '}{step.time}
                                        </span>
                                      ))}
                                    </span>
                                  </p>
                                )}
                            </div>
                          );
                        })}
                    </div>
                </div>
                );
             })()}

             <div className="bg-gradient-to-r from-indigo-600 to-blue-600 rounded-xl text-white p-4 md:p-6 shadow-lg">
                 <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-2">
                    <h3 className="text-lg md:text-xl font-bold flex items-center gap-2"><Trophy className="w-5 h-5 md:w-6 md:h-6 text-yellow-300" /> Classement Équipes</h3>
                    {isOfficial && !isArchiveView && (
                        <Button onClick={handleExportTeamScores} variant="outline" size="sm" className="w-full sm:w-auto bg-white/20 text-white hover:bg-white/30 border-white/30 text-xs">
                            <FileDown className="w-4 h-4 mr-2" />
                            Exporter (CSV)
                        </Button>
                    )}
                 </div>
                 <p className="text-[10px] md:text-xs text-white/70 font-medium mb-4 leading-relaxed">
                   Barème : record all-time de l&apos;épreuve = <span className="font-black text-amber-200">1000 pts</span>
                   {' '}· battre ce record → <span className="font-black text-amber-200">&gt; 1000</span>
                   {' '}· à la prochaine SDS, ce nouveau temps devient le plafond 1000.
                 </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                    {teamScores.map((ts, idx) => (
                        <div key={ts.team} className="bg-white/10 backdrop-blur-sm rounded-lg p-3 flex items-center justify-between border border-white/20">
                            <div className="flex items-center gap-3">
                                <div className={`w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center font-bold text-indigo-900 text-xs md:text-sm ${idx === 0 ? 'bg-yellow-400' : 'bg-white'}`}>{idx + 1}</div>
                                <span className="font-medium truncate max-w-[120px] text-sm md:text-base">{ts.team}</span>
                            </div>
                            <span className="text-xl md:text-2xl font-bold">{ts.score}</span>
                        </div>
                    ))}
                    {teamScores.length === 0 && <div className="col-span-full text-center italic opacity-70 py-4 text-sm">En attente de résultats...</div>}
                </div>
            </div>
            
            <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                <div className="p-4 border-b bg-slate-50 font-bold text-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-sm md:text-base"><Award className="w-5 h-5 text-orange-500" /> Classement Individuel</div>
                     <div className="flex flex-wrap gap-2">
                        <Select value={categoryFilter} onValueChange={(value: 'All' | 'Étudiant' | 'Personnel') => setCategoryFilter(value)}>
                            <SelectTrigger className="w-32 md:w-40 h-8 md:h-9 text-[10px] md:text-sm bg-white">
                                <SelectValue placeholder="Catégorie" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Toutes catégories</SelectItem>
                                <SelectItem value="Étudiant">Étudiant</SelectItem>
                                <SelectItem value="Personnel">Personnel</SelectItem>
                            </SelectContent>
                        </Select>
                        <Select value={genderFilter} onValueChange={(value: 'All' | 'M' | 'F' | 'X') => setGenderFilter(value)}>
                            <SelectTrigger className="w-24 md:w-32 h-8 md:h-9 text-[10px] md:text-sm bg-white">
                                <SelectValue placeholder="Catégorie" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Tous</SelectItem>
                                <SelectItem value="M">Messieurs</SelectItem>
                                <SelectItem value="F">Dames</SelectItem>
                                <SelectItem value="X">Mixtes</SelectItem>
                            </SelectContent>
                        </Select>
                        {isOfficial && !isArchiveView && (
                             <Button onClick={handleExportIndividualPoints} variant="outline" size="sm" className="h-8 md:h-9 text-[10px] md:text-sm">
                                <FileDown className="w-3 h-3 md:w-4 md:h-4 mr-1 md:mr-2" />
                                Export
                            </Button>
                        )}
                    </div>
                </div>
                <div className="max-h-[30rem] md:max-h-[40rem] overflow-x-auto touch-pan-x">
                    <table className="w-full text-[10px] md:text-sm text-left min-w-[500px]">
                        <thead className="bg-slate-100 text-slate-500 sticky top-0 z-10">
                            <tr>
                                <th className="p-3 font-medium text-center w-12">Rang</th>
                                <th className="p-3 font-medium text-left">Nom</th>
                                <th className="p-3 font-medium text-center w-24">Catégorie</th>
                                <th className="p-3 font-medium text-left w-24 md:w-32">Catégorie</th>
                                <th className="p-3 font-medium text-left">Équipe</th>
                                <th className="p-3 font-medium text-right w-20 md:w-24">Points</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {filteredSwimmerPoints.map((s, i) => (
                                <tr key={s.id} className="hover:bg-slate-50">
                                    <td className="p-3 text-center font-bold text-slate-400">{s.totalPoints > 0 ? i + 1 : '-'}</td>
                                    <td className="p-3 font-medium">{s.name}</td>
                                    <td className="p-3 text-center text-slate-600">{GENDERS_I18N.find(g => g.value === s.gender)?.label}</td>
                                    <td className="p-3 text-left text-slate-600">{s.category}</td>
                                    <td className="p-3 text-left text-slate-500 truncate max-w-[100px]">{s.team}</td>
                                    <td className="p-3 text-right font-bold text-orange-600">{s.totalPoints}</td>
                                </tr>
                            ))}
                            {filteredSwimmerPoints.length === 0 && <tr><td colSpan={6} className="text-center p-8 text-slate-400 italic text-sm">Aucun résultat.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                <div className="p-4 border-b bg-slate-50 font-bold text-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-4">
                     <div className="flex items-center gap-2 text-sm md:text-base">
                        <Medal className="w-5 h-5 text-green-600" /> Classement par Épreuve
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                         <Select value={eventFilter} onValueChange={(value) => setEventFilter(value)}>
                            <SelectTrigger className="w-full md:w-64 h-8 md:h-9 text-[10px] md:text-sm bg-white">
                                <SelectValue placeholder="Filtrer par épreuve" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Toutes les épreuves</SelectItem>
                                {eventNames.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        {isOfficial && !isArchiveView && (
                             <Button onClick={handleExportEventResults} variant="outline" size="sm" className="h-8 md:h-9 text-[10px] md:text-sm ml-auto">
                                <FileDown className="w-3 h-3 md:w-4 md:h-4 mr-1 md:mr-2" />
                                Export
                            </Button>
                        )}
                    </div>
                </div>
                <div className="p-3 md:p-4 space-y-6">
                    {rankingsByEvent.length > 0 ? (
                        rankingsByEvent.map(([eventKey, swimmers]) => (
                            <div key={eventKey} className="border rounded-lg overflow-hidden">
                                <div className={`p-2.5 md:p-3 font-bold text-white text-xs md:text-sm ${eventKey.includes(' - Messieurs') ? 'bg-blue-600' : eventKey.includes(' - Dames') ? 'bg-purple-600' : 'bg-gradient-to-r from-purple-600 to-blue-600'}`}>
                                    {eventKey}
                                </div>
                                <div className="overflow-x-auto touch-pan-x">
                                    <table className="w-full text-[10px] md:text-sm min-w-[500px]">
                                        <thead className="bg-slate-50 text-slate-500">
                                            <tr>
                                                <th className="p-2 font-medium text-center w-12">Rang</th>
                                                <th className="p-2 font-medium text-left">Nageur</th>
                                                <th className="p-2 font-medium text-center w-24">Catégorie</th>
                                                <th className="p-2 font-medium text-left w-24 md:w-32">Catégorie</th>
                                                <th className="p-2 font-medium text-left">Équipe</th>
                                                <th className="p-2 font-medium text-right w-20 md:w-24">Temps</th>
                                                <th className="p-2 font-medium text-right w-16 md:w-20">Pts</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {swimmers.map((swimmer, idx) => (
                                                <tr key={`${swimmer.id}-${swimmer.event}-${idx}`} className={`hover:bg-slate-50/50 ${swimmer.isRecord ? 'bg-amber-50/60' : ''}`}>
                                                    <td className="p-2 text-center font-bold text-slate-400">{idx + 1}</td>
                                                    <td className="p-2 font-medium">
                                                      <span className="inline-flex items-center gap-1.5 flex-wrap">
                                                        {swimmer.name}
                                                        {swimmer.isRecord && (
                                                          <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black uppercase border border-amber-300 whitespace-nowrap">
                                                            🏆 record
                                                          </span>
                                                        )}
                                                      </span>
                                                    </td>
                                                    <td className="p-2 text-center text-slate-600">{genderLabel(swimmer.gender)}</td>
                                                    <td className="p-2 text-slate-600">{swimmer.category}</td>
                                                    <td className="p-2 text-slate-500 truncate max-w-[80px] md:max-w-none">{swimmer.team}</td>
                                                    <td className={`p-2 text-right font-mono font-bold ${swimmer.isRecord ? 'text-amber-700' : 'text-slate-700'}`}>
                                                      <span className="inline-flex items-center justify-end gap-1.5">
                                                        {swimmer.finalTimeStr}
                                                        {swimmer.isRecord && <span className="text-[10px] font-black uppercase text-amber-700">🏆 record</span>}
                                                      </span>
                                                    </td>
                                                    <td className="p-2 text-right font-bold text-green-600">{swimmer.points}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ))
                    ) : (
                         <div className="text-center p-8 text-slate-400 italic text-sm">
                            Aucun résultat ne correspond aux filtres.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
