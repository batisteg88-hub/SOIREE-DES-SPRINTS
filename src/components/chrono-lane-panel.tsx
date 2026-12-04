'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Timer } from 'lucide-react';
import { useChronoDeviceId } from '@/hooks/use-chrono-device-id';
import { useChronoLive } from '@/hooks/use-chrono-live';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { formatElapsedMs } from '@/lib/chrono';

type Props = { lane: number; ticket: string };

export function ChronoLanePanel({ lane, ticket }: Props) {
  const deviceId = useChronoDeviceId();
  const { live, loading } = useChronoLive();
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [displayMs, setDisplayMs] = useState(0);
  const [frozenTime, setFrozenTime] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const t0Ref = useRef<number | null>(null);
  const sessionRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);

  const laneState = live.lanes[String(lane)];
  const isClaimer =
    Boolean(deviceId) &&
    Boolean(laneState?.claimerId) &&
    laneState?.claimerId === deviceId;

  const keepAwake =
    claimed &&
    (live.phase === 'marks' || live.phase === 'running' || live.phase === 'armed');
  useWakeLock(keepAwake);

  const claim = useCallback(async () => {
    if (!deviceId || !ticket) return;
    setClaiming(true);
    setClaimError(null);
    try {
      const res = await fetch('/api/chrono/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lane, deviceId, ticket }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        tookOver?: boolean;
      };
      if (!res.ok || !data.ok) {
        setClaimError(data.error || 'Prise en charge impossible.');
        setClaimed(false);
        return;
      }
      setClaimed(true);
    } catch {
      setClaimError('Réseau indisponible.');
    } finally {
      setClaiming(false);
    }
  }, [deviceId, lane, ticket]);

  // Auto-claim on open (scan = activate before the race)
  useEffect(() => {
    if (!deviceId || !ticket || claimed || claiming) return;
    void claim();
  }, [deviceId, ticket, claimed, claiming, claim]);

  // Start local clock when session becomes running for this claimer
  useEffect(() => {
    if (!isClaimer) return;
    if (live.phase === 'running' && live.sessionToken) {
      if (sessionRef.current !== live.sessionToken) {
        sessionRef.current = live.sessionToken;
        t0Ref.current = performance.now();
        setFrozenTime(null);
        setSaveError(null);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          try {
            navigator.vibrate(80);
          } catch {
            /* ignore */
          }
        }
      }
    }
    if (live.phase !== 'running') {
      if (live.phase === 'armed' || live.phase === 'marks' || live.phase === 'idle') {
        // New heat / reset — clear frozen display unless we already have a saved time on lane
        if (laneState?.status !== 'stopped') {
          t0Ref.current = null;
          if (live.phase !== 'marks') sessionRef.current = null;
        }
      }
    }
  }, [isClaimer, live.phase, live.sessionToken, laneState?.status]);

  // RAF display while running and not frozen
  useEffect(() => {
    if (!isClaimer || live.phase !== 'running' || frozenTime || !t0Ref.current) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }
    const tick = () => {
      if (t0Ref.current != null) {
        setDisplayMs(performance.now() - t0Ref.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isClaimer, live.phase, frozenTime]);

  const onStop = async () => {
    if (!deviceId || !t0Ref.current || !live.sessionToken || saving) return;
    // Local freeze is display-only; official mark comes from server start clock.
    const localMs = performance.now() - t0Ref.current;
    setFrozenTime(formatElapsedMs(localMs));
    setDisplayMs(localMs);
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/chrono/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lane,
          deviceId,
          sessionToken: live.sessionToken,
          ticket,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; time?: string };
      if (!res.ok || !data.ok) {
        setSaveError(data.error || 'Enregistrement échoué.');
        // Allow another STOP (last wins) if still running
        setFrozenTime(null);
        return;
      }
      setFrozenTime(data.time || formatElapsedMs(localMs));
    } catch {
      setSaveError('Réseau indisponible — retentez STOP.');
      setFrozenTime(null);
    } finally {
      setSaving(false);
    }
  };

  const shownTime =
    frozenTime ||
    laneState?.time ||
    (live.phase === 'running' && isClaimer ? formatElapsedMs(displayMs) : '—');

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col">
      <header className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-300/80 font-bold">
            Chrono couloir
          </p>
          <h1 className="text-3xl font-black tabular-nums">Coul. {lane}</h1>
        </div>
        <Link
          href="/chrono"
          className="text-xs font-semibold text-slate-400 underline-offset-2 hover:underline"
        >
          Changer
        </Link>
      </header>

      <div className="flex-1 flex flex-col px-4 pb-6 gap-4">
        {loading && !claimed ? (
          <div className="flex-1 flex items-center justify-center text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Activation…
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-1">
              <p className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
                Série active
              </p>
              <p className="text-lg font-bold">
                {live.heatId
                  ? `Série ${live.heatNumber ?? '—'} · ${live.event || ''}`
                  : 'En attente d’une série (starter)'}
              </p>
              <p className="text-2xl font-black truncate">
                {laneState?.swimmerName || '— Couloir vide —'}
              </p>
              {laneState?.team ? (
                <p className="text-sm text-slate-400">{laneState.team}</p>
              ) : null}
            </div>

            {claimError ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-100 text-sm">
                {claimError}
                <button
                  type="button"
                  onClick={() => void claim()}
                  className="mt-2 block text-xs font-bold uppercase tracking-wide underline"
                >
                  Réessayer
                </button>
              </div>
            ) : null}

            {claimed && isClaimer ? (
              <p className="text-center text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                Mode chrono actif sur ce couloir
              </p>
            ) : claimed && !isClaimer ? (
              <p className="text-center text-xs font-semibold text-amber-400">
                Un autre téléphone a repris ce couloir.
              </p>
            ) : null}

            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <Timer className="w-8 h-8 text-cyan-400/70" />
              <p className="font-mono text-5xl md:text-6xl font-black tabular-nums tracking-tight">
                {shownTime}
              </p>
              <p className="text-xs uppercase tracking-[0.25em] text-slate-500 font-bold">
                {live.phase === 'running'
                  ? frozenTime
                    ? 'Temps figé'
                    : 'Course'
                  : live.phase === 'marks'
                    ? 'Take your marks'
                    : live.phase === 'armed'
                      ? 'Prêt'
                      : 'En attente'}
              </p>
              {saveError ? (
                <p className="text-sm text-red-300 text-center">{saveError}</p>
              ) : null}
            </div>

            <button
              type="button"
              disabled={
                !isClaimer ||
                live.phase !== 'running' ||
                !laneState?.swimmerId ||
                saving
              }
              onClick={() => void onStop()}
              className="w-full min-h-[7.5rem] rounded-3xl bg-red-600 disabled:bg-slate-800 disabled:text-slate-500 text-white text-3xl font-black tracking-wide active:scale-[0.98] transition shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
            >
              {saving ? 'Enregistrement…' : frozenTime ? 'STOP (corriger)' : 'STOP'}
            </button>
            <p className="text-center text-[11px] text-slate-500 leading-snug">
              Scannez ce QR avant la course. Un nouvel STOP écrase le temps (correction).
              Un autre scan reprend le rôle de chrono.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
