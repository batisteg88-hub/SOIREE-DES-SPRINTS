'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Megaphone, Square, Timer, Volume2 } from 'lucide-react';
import { useOfficialMode } from '@/context/official-mode-context';
import { useChronoLive } from '@/hooks/use-chrono-live';
import { playStartBeep, playTakeYourMarks, unlockChronoAudio } from '@/lib/chrono-audio';
import { CHRONO_LANE_MAX, CHRONO_LANE_MIN } from '@/lib/chrono';
import { StationQr } from '@/components/station-qr';

type HeatBrief = {
  id: string;
  number: number;
  event: string;
  gender: string;
  swimmerCount: number;
  swimmers: Array<{
    id: string;
    name: string;
    team: string;
    lane: number | null;
    entryTime: string;
    gender: string;
  }>;
};

function genderLabel(g: string): string {
  if (g === 'F') return 'Dames';
  if (g === 'X') return 'Mixte';
  if (g === 'M') return 'Messieurs';
  return g || '—';
}

export function ChronoStarterPanel() {
  const { isOfficial, isReady, toggleOfficial } = useOfficialMode();
  const { live, loading } = useChronoLive();
  const [heats, setHeats] = useState<HeatBrief[]>([]);
  const [heatsError, setHeatsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');
  const [tickets, setTickets] = useState<Record<string, string>>({});
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const autoAdvancedFromRef = useRef<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const loadHeats = useCallback(async () => {
    if (!isOfficial) return;
    setHeatsError(null);
    try {
      const res = await fetch('/api/chrono/heats', { cache: 'no-store' });
      const data = (await res.json()) as {
        ok?: boolean;
        heats?: HeatBrief[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setHeatsError(data.error || 'Impossible de charger les séries.');
        return;
      }
      setHeats(data.heats || []);
    } catch {
      setHeatsError('Réseau indisponible.');
    }
  }, [isOfficial]);

  const loadTickets = useCallback(async () => {
    if (!isOfficial) return;
    setTicketsError(null);
    try {
      const res = await fetch('/api/chrono/tickets', { cache: 'no-store' });
      const data = (await res.json()) as {
        ok?: boolean;
        tickets?: Record<string, string>;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.tickets) {
        setTicketsError(data.error || 'Tickets QR indisponibles.');
        return;
      }
      setTickets(data.tickets);
    } catch {
      setTicketsError('Réseau indisponible (tickets).');
    }
  }, [isOfficial]);

  useEffect(() => {
    void loadHeats();
    void loadTickets();
  }, [loadHeats, loadTickets]);

  const post = useCallback(async (path: string, body?: object) => {
    setBusy(path);
    setActionError(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Action impossible.');
        return false;
      }
      return true;
    } catch {
      setActionError('Réseau indisponible.');
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  const activeHeat = useMemo(
    () => heats.find((h) => h.id === live.heatId) || null,
    [heats, live.heatId]
  );

  const activeLaneRows = useMemo(() => {
    const rows: Array<{
      lane: number;
      swimmer: HeatBrief['swimmers'][number] | null;
      chrono: string | null;
      claimer: boolean;
    }> = [];
    // Display high→low so lane 1 is bottom-left like Live / pool reality.
    // Mapping lane ↔ swimmer stays unchanged; only visual order is inverted.
    for (let lane = CHRONO_LANE_MAX; lane >= CHRONO_LANE_MIN; lane--) {
      const fromHeat =
        activeHeat?.swimmers.find((s) => s.lane === lane) || null;
      const liveLane = live.lanes[String(lane)];
      rows.push({
        lane,
        swimmer: fromHeat,
        chrono: liveLane?.time || null,
        claimer: Boolean(liveLane?.claimerId),
      });
    }
    return rows;
  }, [activeHeat, live.lanes]);

  const occupiedWithTimes = useMemo(() => {
    const occupied = activeLaneRows.filter((r) => r.swimmer);
    if (!occupied.length) return { done: false, total: 0, recorded: 0 };
    const recorded = occupied.filter((r) => Boolean(r.chrono)).length;
    return {
      done: recorded === occupied.length,
      total: occupied.length,
      recorded,
    };
  }, [activeLaneRows]);

  // When all chronos are in, arm the next heat automatically (ready for marks/START).
  useEffect(() => {
    if (!isOfficial || busy || !live.heatId || !occupiedWithTimes.done) return;
    if (live.phase === 'marks') return;
    if (autoAdvancedFromRef.current === live.heatId) return;

    const idx = heats.findIndex((h) => h.id === live.heatId);
    if (idx < 0 || idx >= heats.length - 1) return;
    const next = heats[idx + 1];
    if (!next) return;

    autoAdvancedFromRef.current = live.heatId;
    void (async () => {
      const ok = await post('/api/chrono/arm', { heatId: next.id });
      if (ok) {
        setAutoNote(
          `Série terminée → suivante armée : Série ${next.number} · ${next.event}`
        );
      }
    })();
  }, [
    isOfficial,
    busy,
    live.heatId,
    live.phase,
    occupiedWithTimes.done,
    heats,
    post,
  ]);

  if (!isReady) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center text-slate-500 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
      </div>
    );
  }

  if (!isOfficial) {
    return (
      <div className="max-w-lg mx-auto mt-10 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-center">
        <Megaphone className="w-10 h-10 mx-auto text-slate-700" />
        <h1 className="text-xl font-black uppercase tracking-tight">Starter chrono</h1>
        <p className="text-sm text-slate-600">
          Réservé au mode officiel (comme Gestion).
        </p>
        <button
          type="button"
          onClick={toggleOfficial}
          className="inline-flex items-center justify-center rounded-xl bg-slate-900 text-white px-5 py-3 text-sm font-bold uppercase tracking-wide"
        >
          Accès officiel
        </button>
        <p>
          <Link href="/chrono" className="text-sm text-slate-500 underline">
            Retour choix couloir
          </Link>
        </p>
      </div>
    );
  }

  const headerColor =
    activeHeat?.gender === 'F'
      ? 'bg-purple-600'
      : activeHeat?.gender === 'X'
        ? 'bg-gradient-to-r from-purple-600 to-blue-600'
        : 'bg-blue-600';

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <header className="space-y-1">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-700">
          Outil starter
        </p>
        <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2">
          <Timer className="w-7 h-7" /> Chrono — départ
        </h1>
        <p className="text-sm text-slate-600">
          Sons sur ce téléphone. Les chronométreurs scannent leur QR couloir{' '}
          <strong>avant</strong> la course. Fin de série → série suivante armée
          automatiquement.
        </p>
      </header>

      {actionError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm px-4 py-3">
          {actionError}
        </div>
      ) : null}
      {autoNote ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-sm px-4 py-3">
          {autoNote}
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black uppercase text-sm tracking-wide">Série</h2>
          <button
            type="button"
            onClick={() => void loadHeats()}
            className="text-xs font-semibold text-slate-500 underline"
          >
            Rafraîchir
          </button>
        </div>
        {heatsError ? (
          <p className="text-sm text-amber-700">{heatsError}</p>
        ) : heats.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune série — générez-les dans Gestion.</p>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {heats.map((h) => {
                const active = live.heatId === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    disabled={busy !== null || live.phase === 'running'}
                    onClick={() => {
                      autoAdvancedFromRef.current = null;
                      setAutoNote(null);
                      void post('/api/chrono/arm', { heatId: h.id });
                    }}
                    className={`shrink-0 rounded-lg border px-3 py-2 text-left text-xs ${
                      active
                        ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-300'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    } disabled:opacity-50`}
                  >
                    <div className="font-black">
                      S{h.number} · {h.event}
                    </div>
                    <div className="text-slate-500">
                      {h.gender} · {h.swimmerCount} nageurs
                    </div>
                  </button>
                );
              })}
            </div>

            {activeHeat ? (
              <div
                className={`rounded-xl shadow-sm border overflow-hidden ${
                  live.phase === 'running' ? 'ring-4 ring-amber-400 ring-offset-2' : ''
                }`}
              >
                <div
                  className={`${headerColor} text-white p-3 md:p-4 flex flex-col md:flex-row justify-between gap-2`}
                >
                  <div className="font-bold flex flex-wrap items-center gap-2">
                    <span className="bg-white/20 px-2 py-0.5 rounded text-[10px] md:text-xs uppercase">
                      {activeHeat.event} — {genderLabel(activeHeat.gender)}
                    </span>
                    <span className="text-base md:text-lg">
                      Série {activeHeat.number}
                    </span>
                    {live.phase === 'running' ? (
                      <span className="text-[10px] md:text-xs font-normal bg-amber-400 text-amber-900 px-1.5 py-0.5 rounded-full">
                        En cours…
                      </span>
                    ) : occupiedWithTimes.done ? (
                      <span className="text-[10px] md:text-xs font-normal bg-white/25 px-1.5 py-0.5 rounded-full">
                        Terminée
                      </span>
                    ) : (
                      <span className="text-[10px] md:text-xs font-normal bg-white/20 px-1.5 py-0.5 rounded-full">
                        {live.phase}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-sm self-end md:self-center">
                    {occupiedWithTimes.recorded}/{occupiedWithTimes.total}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs md:text-sm min-w-[480px]">
                    <thead className="bg-slate-50 text-slate-500 border-b">
                      <tr>
                        <th className="p-2 w-12 text-center font-medium">Coul.</th>
                        <th className="p-2 text-left font-medium">Nageur</th>
                        <th className="p-2 text-left font-medium">Équipe</th>
                        <th className="p-2 w-20 text-right font-medium">Eng.</th>
                        <th className="p-2 w-28 text-center font-medium bg-yellow-50">
                          Chrono
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {activeLaneRows.map((row) => {
                        if (!row.swimmer) {
                          return (
                            <tr
                              key={`empty-${row.lane}`}
                              className="h-11 bg-slate-50/30"
                            >
                              <td className="p-2 text-center font-bold text-slate-300">
                                {row.lane}
                              </td>
                              <td
                                colSpan={4}
                                className="p-2 text-slate-300 italic text-[10px]"
                              >
                                — Couloir vide —
                              </td>
                            </tr>
                          );
                        }
                        return (
                          <tr
                            key={row.swimmer.id}
                            className={
                              live.phase === 'running' ? 'bg-yellow-50/20' : ''
                            }
                          >
                            <td className="p-2 text-center font-bold text-slate-400">
                              {row.lane}
                              {row.claimer ? (
                                <div className="text-[9px] text-cyan-600 font-black uppercase">
                                  chrono
                                </div>
                              ) : null}
                            </td>
                            <td className="p-2 font-medium truncate max-w-[140px]">
                              {row.swimmer.name}
                            </td>
                            <td className="p-2 text-slate-500 truncate max-w-[100px]">
                              {row.swimmer.team}
                            </td>
                            <td className="p-2 text-right font-mono text-slate-400">
                              {row.swimmer.entryTime || 'AT'}
                            </td>
                            <td className="p-2 text-center font-mono font-bold bg-yellow-50 border-l">
                              {row.chrono || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Sélectionnez une série ci-dessus pour l’armer.
              </p>
            )}
          </>
        )}
        <p className="text-xs text-slate-500">
          Active :{' '}
          {live.heatId
            ? `Série ${live.heatNumber} · ${live.event} · phase ${live.phase}`
            : 'aucune'}
          {loading ? ' …' : ''}
        </p>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          disabled={!live.heatId || live.phase === 'running' || busy !== null}
          onClick={async () => {
            await unlockChronoAudio();
            const ok = await post('/api/chrono/marks');
            if (ok) await playTakeYourMarks();
          }}
          className="rounded-2xl bg-amber-500 text-white font-black uppercase tracking-wide py-6 px-3 disabled:opacity-40 flex flex-col items-center gap-2 active:scale-[0.99]"
        >
          <Volume2 className="w-6 h-6" />
          Take your marks
        </button>
        <button
          type="button"
          disabled={!live.heatId || busy !== null}
          onClick={async () => {
            await unlockChronoAudio();
            autoAdvancedFromRef.current = null;
            const startPromise = post('/api/chrono/start');
            await playStartBeep();
            await startPromise;
          }}
          className="rounded-2xl bg-emerald-600 text-white font-black uppercase tracking-wide py-6 px-3 disabled:opacity-40 flex flex-col items-center gap-2 active:scale-[0.99] text-lg"
        >
          <Megaphone className="w-7 h-7" />
          START
        </button>
        <button
          type="button"
          disabled={
            busy !== null ||
            !live.heatId ||
            !(
              live.phase === 'running' ||
              live.phase === 'marks' ||
              Object.values(live.lanes || {}).some(
                (l) => Boolean(l?.time) || l?.status === 'stopped'
              )
            )
          }
          onClick={() => {
            autoAdvancedFromRef.current = null;
            void post('/api/chrono/abort');
          }}
          className="rounded-2xl bg-slate-800 text-white font-black uppercase tracking-wide py-6 px-3 disabled:opacity-40 flex flex-col items-center gap-2"
          title="Annule les temps enregistrés et remet la série à zéro"
        >
          <Square className="w-6 h-6" />
          Faux départ
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black uppercase text-sm tracking-wide">Couloirs</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {Array.from({ length: CHRONO_LANE_MAX - CHRONO_LANE_MIN + 1 }, (_, i) => {
            const n = i + CHRONO_LANE_MIN;
            const L = live.lanes[String(n)];
            return (
              <div
                key={n}
                className={`rounded-xl border px-3 py-2 ${
                  L?.status === 'stopped'
                    ? 'border-emerald-300 bg-emerald-50'
                    : L?.status === 'running'
                      ? 'border-amber-300 bg-amber-50'
                      : L?.claimerId
                        ? 'border-cyan-200 bg-cyan-50'
                        : 'border-slate-200 bg-slate-50'
                }`}
              >
                <p className="text-[10px] font-black uppercase text-slate-500">
                  Coul. {n}
                </p>
                <p className="text-sm font-bold truncate">
                  {L?.swimmerName || '—'}
                </p>
                <p className="text-xs font-mono font-bold text-slate-700">
                  {L?.time || (L?.claimerId ? 'chrono OK' : 'libre')}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black uppercase text-sm tracking-wide">QR couloirs</h2>
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="text-xs font-semibold text-slate-500 underline"
          >
            Régénérer tickets
          </button>
        </div>
        <p className="text-xs text-slate-500">
          À imprimer pour la soirée. Chaque QR porte un ticket sécurisé : scannez{' '}
          <strong>avant</strong> la course. Un autre scan reprend le rôle de chrono.
        </p>
        {ticketsError ? (
          <p className="text-sm text-amber-700">{ticketsError}</p>
        ) : null}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {Array.from({ length: CHRONO_LANE_MAX - CHRONO_LANE_MIN + 1 }, (_, i) => {
            const n = i + CHRONO_LANE_MIN;
            const ticket = tickets[String(n)];
            const url =
              origin && ticket
                ? `${origin}/chrono/lane/${n}?t=${encodeURIComponent(ticket)}`
                : '';
            return (
              <div key={n} className="flex flex-col items-center gap-2">
                {url ? (
                  <StationQr
                    url={url}
                    size={140}
                    alt={`QR couloir ${n}`}
                    className="w-28 h-28 rounded-xl border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl border border-dashed border-slate-200 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                  </div>
                )}
                <p className="text-xs font-black">Couloir {n}</p>
              </div>
            );
          })}
        </div>
      </section>

      <p className="text-center text-sm">
        <Link href="/live" className="underline text-slate-600">
          Retour Live
        </Link>
      </p>
    </div>
  );
}
