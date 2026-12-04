"use client";

import { Clock, ChevronDown, ChevronUp, Trophy, Star, Crown, Megaphone, Copy, Check, X } from 'lucide-react';
import type { Heat, Swimmer } from '@/types';
import { useState, useEffect } from 'react';
import { normalizeName } from '@/lib/utils';
import { genderLabel } from '@/lib/constants';
import { formatRecordMargin, isSwimmerSessionRecord } from '@/lib/records';
import { showCustomAlert } from '@/lib/alerts';

type HeatsTabProps = {
  heats: Heat[];
  results: Record<string, string>;
  isOfficial: boolean;
  activeHeatId: string | null;
  historyRecords: Record<string, { time: string, holder: string }>;
  toggleHeatCollapse: (id: string, forceOpen?: boolean) => void;
  handleTimeEntry: (heatId: string, swimmerId: string, time: string, isFinal: boolean) => void;
  onGenerateHeats: () => void;
  setActiveHeatId: (id: string | null) => void;
};

export function HeatsTab({
  heats,
  results,
  isOfficial,
  activeHeatId,
  historyRecords,
  toggleHeatCollapse,
  handleTimeEntry,
  onGenerateHeats,
  setActiveHeatId,
}: HeatsTabProps) {

  const [localTimes, setLocalTimes] = useState<Record<string, string>>({});
  const [copiedHeatId, setCopiedHeatId] = useState<string | null>(null);
  
  const handleTimeChange = (key: string, value: string) => {
    setLocalTimes(prev => ({...prev, [key]: value}));
  };

  const copyMicAnnouncement = async (heatId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHeatId(heatId);
      showCustomAlert('Texte micro copié.', 'success');
      setTimeout(() => setCopiedHeatId((id) => (id === heatId ? null : id)), 2000);
    } catch {
      showCustomAlert('Impossible de copier le texte.', 'error');
    }
  };

  const visibleHeats = heats ? heats.filter(h => h.swimmers.length > 0) : [];

  useEffect(() => {
    if (visibleHeats.length === 0) return;
  
    let firstInProgressIndex = -1;
    for (let i = 0; i < visibleHeats.length; i++) {
      const heat = visibleHeats[i];
      const total = heat.swimmers.length;
      const done = heat.swimmers.filter(s => {
        const resultKey = `${heat.id}-${s.id}`;
        return results[resultKey] && (results[resultKey].trim() !== '' || results[resultKey].toUpperCase() === 'AT');
      }).length;
  
      if (done < total) {
        firstInProgressIndex = i;
        break;
      }
    }
  
    const newActiveHeatId = firstInProgressIndex !== -1 ? visibleHeats[firstInProgressIndex].id : null;
  
    if (newActiveHeatId !== activeHeatId) {
      setActiveHeatId(newActiveHeatId);
      if (newActiveHeatId) {
        toggleHeatCollapse(newActiveHeatId, true);
      }
    }
  
  }, [visibleHeats, results, setActiveHeatId, toggleHeatCollapse, activeHeatId]);


  if (visibleHeats.length === 0) {
    return (
      <div className="text-center p-8 md:p-12 border-2 border-dashed rounded-xl bg-slate-50">
        <Clock className="w-10 h-10 md:w-12 md:h-12 text-slate-300 mx-auto mb-4" />
        <p className="text-slate-500 text-sm md:text-base">Aucune série générée.</p>
        {isOfficial && <button onClick={onGenerateHeats} className="mt-4 text-blue-600 font-bold hover:underline text-sm">Générer maintenant</button>}
      </div>
    );
  }
  
  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid gap-4 md:gap-6">
        {visibleHeats.map((h) => {
          const total = h.swimmers.length;
          const done = h.swimmers.filter(s => {
            const resultKey = `${h.id}-${s.id}`;
            return results[resultKey] && (results[resultKey].trim() !== '' || results[resultKey].toUpperCase() === 'AT');
          }).length;
          
          let status : 'completed' | 'progress' | 'pending';
          const isCurrentRace = h.id === activeHeatId;

          if (done === total && total > 0) {
            status = 'completed';
          } else if (isCurrentRace) {
            status = 'progress';
          } else {
            status = 'pending';
          }
          
          let colorClass = h.gender === 'M' ? 'bg-blue-600' : h.gender === 'F' ? 'bg-purple-600' : 'bg-gradient-to-r from-purple-600 to-blue-600';
          
          const isCollapsed = h.isCollapsed;
          const maxLane = Math.max(6, ...h.swimmers.map(s => s.lane || 0));
          const swimmersByLane = new Map<number, Swimmer>();
          h.swimmers.forEach(s => { if(s.lane) swimmersByLane.set(s.lane, s); });
          const lanes = Array.from({ length: maxLane }, (_, i) => maxLane - i);

          const ctx = h.recordContext;
          const historicalBeatMargin =
            ctx?.historicalRecord?.time && ctx?.historicalBrokenBy?.time
              ? formatRecordMargin(ctx.historicalRecord.time, ctx.historicalBrokenBy.time)
              : null;

          return (
            <div key={h.id} className={`bg-white rounded-xl shadow-sm border overflow-hidden transition-all duration-300 ${!isCurrentRace && status !== 'progress' ? 'opacity-70' : ''} ${isCurrentRace ? 'ring-4 ring-amber-400 ring-offset-2' : ''}`}>
               <div 
                onClick={() => toggleHeatCollapse(h.id)} 
                className={`${colorClass} text-white p-3 md:p-4 flex flex-col md:flex-row justify-between items-start md:items-center cursor-pointer hover:opacity-90 relative gap-2`}
              >
                {isCurrentRace && <span className="absolute inset-0 bg-white/20 animate-pulse"></span>}
                
                <div className="flex flex-col gap-1 relative z-10">
                  <div className="font-bold flex flex-wrap items-center gap-2 md:gap-3">
                    <span className="bg-white/20 px-2 py-0.5 rounded text-[10px] md:text-xs uppercase whitespace-nowrap">{h.event} - {h.gender === 'X' ? 'Mixte' : h.gender === 'M' ? 'Messieurs' : 'Dames'}</span>
                    <span className="text-base md:text-lg">Série {h.number}</span>
                    {status === 'completed' && <span className="text-[10px] md:text-xs font-normal bg-white/25 px-1.5 py-0.5 rounded-full">Terminée</span>}
                    {status === 'progress' && <span className="text-[10px] md:text-xs font-normal bg-amber-400 text-amber-900 px-1.5 py-0.5 rounded-full shadow-sm">En cours...</span>}
                  </div>
                  
                  <div className="flex flex-col gap-1">
                    {/* Historical baseline stays visible for the whole live, even after it is broken. */}
                    {ctx?.historicalRecord?.time ? (
                      <div className="text-[10px] text-white/70 font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <Star className="w-3 h-3 text-amber-300 shrink-0" />
                        <span>
                          Record Historique à battre :{' '}
                          <span className="font-black text-white">{ctx.historicalRecord.time}</span>
                          {' '}({ctx.historicalRecord.holder})
                        </span>
                        {ctx.historicalBrokenBy?.holder && (
                          <span className="text-amber-200 font-black uppercase tracking-wide">
                            · vient d&apos;être battu par {ctx.historicalBrokenBy.holder}
                            {ctx.historicalBrokenBy.time ? (
                              <>
                                <span className="font-mono font-black"> ({ctx.historicalBrokenBy.time})</span>
                                {historicalBeatMargin ? (
                                  <span className="font-black normal-case tracking-normal">
                                    {' '}
                                    — de {historicalBeatMargin}
                                  </span>
                                ) : null}
                              </>
                            ) : null}
                          </span>
                        )}
                      </div>
                    ) : !ctx?.currentBest && !ctx?.sessionRecord && !ctx?.isBroken ? (
                      <div className="text-[10px] text-white/40 font-medium italic">Aucun record historique enregistré</div>
                    ) : null}

                    {ctx?.isBroken ? (
                      <div className="bg-amber-400 text-amber-900 px-2 py-0.5 rounded text-[10px] font-black uppercase flex items-center gap-1.5 animate-bounce w-fit">
                        🏆 record : {ctx.newRecord?.time} par {ctx.newRecord?.holder}
                        {ctx.oldRecord?.time && (
                          <span className="opacity-60 font-normal italic lowercase ml-1">
                            (Ancien: {ctx.oldRecord.time} par {ctx.oldRecord.holder})
                          </span>
                        )}
                      </div>
                    ) : ctx?.sessionRecord &&
                      (!ctx.historicalRecord?.time ||
                        normalizeName(ctx.sessionRecord.holder) !== normalizeName(ctx.historicalRecord.holder) ||
                        ctx.sessionRecord.time !== ctx.historicalRecord.time) ? (
                      <div className="text-[10px] text-white/80 font-medium flex items-center gap-1.5">
                        🏆 record actuel (soirée) :{' '}
                        <span className="font-black text-white">{ctx.sessionRecord.time}</span>
                        {' '}({ctx.sessionRecord.holder})
                      </div>
                    ) : !ctx?.historicalRecord?.time && ctx?.currentBest ? (
                      <div className="text-[10px] text-white/70 font-medium flex items-center gap-1.5">
                        <Star className="w-3 h-3 text-emerald-300" />
                        Record de la soirée à battre :{' '}
                        <span className="font-black text-white">{ctx.currentBest.time}</span>
                        {' '}({ctx.currentBest.holder})
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs md:text-sm relative ml-auto">
                  <span className="font-mono">{done}/{total}</span>
                  {isCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
                </div>
              </div>

              {!isCollapsed && (
                <>
                <div className="overflow-x-auto overflow-y-hidden touch-pan-x">
                  <table className="w-full text-xs md:text-sm min-w-[500px]">
                    <thead className="bg-slate-50 text-slate-500 border-b">
                      <tr>
                          <th className="p-2 w-12 text-center font-medium">Coul.</th>
                          <th className="p-2 text-left font-medium">Nageur</th>
                          <th className="p-2 w-24 text-center font-medium">Catégorie</th>
                          <th className="p-2 text-left font-medium">Équipe</th>
                          <th className="p-2 w-20 text-right font-medium">Eng.</th>
                          <th className="p-2 w-32 text-center font-medium bg-yellow-50">Chrono</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {lanes.map(laneNumber => {
                          const s = swimmersByLane.get(laneNumber);
                          if (!s) return <tr key={`empty-${laneNumber}`} className="h-12 bg-slate-50/30"><td className="p-2 text-center font-bold text-slate-300">{laneNumber}</td><td colSpan={5} className="p-2 text-slate-300 italic text-[10px] md:text-xs">— Couloir Vide —</td></tr>;
                          
                          const resultKey = `${h.id}-${s.id}`, finalTime = results[resultKey], localTime = localTimes[resultKey];
                          const holdsSessionRecord = isSwimmerSessionRecord(h, s, finalTime);
                          const isPriorHolder = ctx?.currentBest && normalizeName(s.name) === normalizeName(ctx.currentBest.holder) && !holdsSessionRecord;

                          return (
                             <tr key={s.id} className={`${isCurrentRace ? 'bg-yellow-50/10' : ''} ${holdsSessionRecord ? 'bg-amber-50/40' : ''}`}>
                              <td className="p-2 text-center font-bold text-slate-400">
                                <div className="flex flex-col items-center justify-center">
                                  <span>{s.lane || '-'}</span>
                                  {holdsSessionRecord && <Crown className="w-3 h-3 text-amber-500 mt-0.5" />}
                                </div>
                              </td>
                              <td className="p-2 font-medium truncate max-w-[120px]">
                                <div className="flex flex-col gap-0.5">
                                  <span className="flex items-center gap-1.5 flex-wrap">
                                    {s.name}
                                    {holdsSessionRecord && (
                                      <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black uppercase border border-amber-300 whitespace-nowrap">
                                        🏆 record
                                      </span>
                                    )}
                                    {isPriorHolder && (
                                      <span className="text-[8px] bg-slate-100 text-slate-500 px-1 py-0.5 rounded font-bold uppercase border border-slate-200">
                                        Ancien détenteur
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </td>
                              <td className="p-2 text-center text-slate-600">{genderLabel(s.gender)}</td>
                              <td className="p-2 text-slate-500 truncate max-w-[100px]">{s.team}</td>
                              <td className="p-2 text-right font-mono text-slate-400">{s.entryTime || 'AT'}</td>
                              <td className={`p-1.5 border-l ${isCurrentRace ? 'bg-yellow-50' : ''} ${holdsSessionRecord ? 'bg-amber-50' : ''}`}>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      disabled={!isOfficial}
                                      value={localTime ?? finalTime ?? ''}
                                      onChange={e => handleTimeChange(resultKey, e.target.value)}
                                      onBlur={e => handleTimeEntry(h.id, s.id, e.target.value, true)}
                                      onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                                      className={`w-full text-center font-mono font-bold p-1 border rounded focus:ring-2 focus:ring-blue-500 h-8 ${!isOfficial ? 'bg-slate-100 cursor-not-allowed' : 'bg-white'}`}
                                      placeholder="--:--"
                                      title="Videz le champ ou cliquez × pour annuler le temps (résultat + record)"
                                    />
                                    {isOfficial && (localTime ?? finalTime) ? (
                                      <button
                                        type="button"
                                        title="Annuler ce temps (compétition + records)"
                                        onClick={() => {
                                          handleTimeChange(resultKey, '');
                                          handleTimeEntry(h.id, s.id, '', true);
                                        }}
                                        className="shrink-0 h-8 w-8 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    ) : null}
                                    {holdsSessionRecord && (
                                      <div className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px] font-black uppercase flex items-center gap-1 shrink-0 border border-amber-300">
                                        🏆 record
                                      </div>
                                    )}
                                  </div>
                              </td>
                              </tr>
                          );
                      })}
                    </tbody>
                  </table>
                </div>

                {ctx?.isBroken && ctx.newRecord && (
                  <div
                    className={`m-3 md:m-4 rounded-xl border-2 p-4 md:p-5 ${
                      status === 'completed'
                        ? 'bg-amber-50 border-amber-400 shadow-md ring-2 ring-amber-200'
                        : 'bg-amber-50/70 border-amber-200'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-2 min-w-0">
                        <p className="flex items-center gap-2 text-amber-900 font-black uppercase tracking-tight text-sm md:text-base">
                          <Megaphone className="w-5 h-5 text-amber-600 shrink-0" />
                          {status === 'completed'
                            ? 'Annonce micro — fin de série'
                            : 'Record en cours — à annoncer en fin de série'}
                        </p>
                        <p className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-amber-700">
                          {ctx.brokeHistorical ? '🏆 Record officiel (base complète)' : '🏆 Record de la soirée'}
                          {' · '}
                          {genderLabel(h.gender)} · {h.event} · Série {h.number}
                        </p>
                        <p className="text-base md:text-xl font-black text-slate-900 leading-snug">
                          Nouveau record : {ctx.newRecord.holder} en{' '}
                          <span className="font-mono text-amber-700">{ctx.newRecord.time}</span>
                        </p>
                        {ctx.oldRecord?.time && (
                          <p className="text-sm text-slate-600">
                            Ancien record : <span className="font-semibold">{ctx.oldRecord.holder}</span>
                            {' '}en <span className="font-mono font-bold">{ctx.oldRecord.time}</span>
                            {ctx.historicalRecord?.time &&
                              ctx.brokeHistorical &&
                              normalizeName(ctx.oldRecord.holder) === normalizeName(ctx.historicalRecord.holder) && (
                                <span className="text-slate-400"> (détenteur officiel)</span>
                              )}
                          </p>
                        )}
                      </div>
                      {ctx.micAnnouncement && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            copyMicAnnouncement(h.id, ctx.micAnnouncement!);
                          }}
                          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs md:text-sm px-3 py-2"
                        >
                          {copiedHeatId === h.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          {copiedHeatId === h.id ? 'Copié' : 'Copier pour le micro'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
