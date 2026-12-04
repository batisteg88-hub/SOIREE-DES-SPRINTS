'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useCollection } from '@/firebase/firestore/use-collection';
import { useMemoFirebase } from '@/firebase/memo';
import type { AppConfig, AttendanceRecord, Heat, Swimmer } from '@/types';
import {
  heatStillEditable,
  isPastCutoffTime,
  uniquePersonsFromSwimmers,
} from '@/lib/attendance';
import { showCustomAlert } from '@/lib/alerts';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';

const appId = 'swim-meet-app';

type MarkSource = 'manual' | 'qr' | 'auto';

export function useAttendance(opts: {
  swimmers: Swimmer[] | null;
  heats: Heat[];
  results: Record<string, string>;
  activeHeatId: string | null;
  appConfig?: AppConfig | null;
  onUpdateConfig?: (patch: Partial<AppConfig>) => void;
}) {
  const { swimmers, heats, results, activeHeatId, appConfig, onUpdateConfig } = opts;
  const db = useFirestore();
  const basePath = `artifacts/${appId}`;

  const attendanceQuery = useMemoFirebase(() => {
    if (!db) return null;
    return collection(db, basePath, 'attendance');
  }, [db, basePath]);

  const { data: attendanceRaw, isLoading } = useCollection<AttendanceRecord>(attendanceQuery);

  const attendanceByKey = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    (attendanceRaw || []).forEach((a) => map.set(a.personKey || a.id, a));
    return map;
  }, [attendanceRaw]);

  const persons = useMemo(
    () => uniquePersonsFromSwimmers(swimmers || []),
    [swimmers]
  );

  // Ensure an attendance row exists for every inscribed person.
  const syncingRef = useRef(false);
  useEffect(() => {
    if (!db || !swimmers || syncingRef.current) return;
    const missing = persons.filter((p) => !attendanceByKey.has(p.personKey));
    if (missing.length === 0) return;
    syncingRef.current = true;
    (async () => {
      try {
        const batch = writeBatch(db);
        for (const p of missing) {
          const allDns = p.engagementIds.every((id) => {
            const s = swimmers.find((x) => x.id === id);
            return s?.status === 'dns';
          });
          const ref = doc(db, basePath, 'attendance', p.personKey);
          batch.set(
            ref,
            {
              id: p.personKey,
              personKey: p.personKey,
              firstName: p.firstName,
              lastName: p.lastName,
              name: p.name,
              team: p.team || '',
              gender: p.gender || 'M',
              profileId: p.personKey,
              status: allDns ? 'absent' : 'pending',
              updatedAt: serverTimestamp(),
            } satisfies Omit<AttendanceRecord, 'checkedInAt' | 'source' | 'checkInToken'>,
            { merge: true }
          );
        }
        await batch.commit();
      } catch (e) {
        console.error(e);
      } finally {
        syncingRef.current = false;
      }
    })();
  }, [db, basePath, persons, attendanceByKey, swimmers]);

  const stripFromEditableHeats = useCallback(
    async (engagementIds: Set<string>) => {
      if (!db || engagementIds.size === 0) return;
      const batch = writeBatch(db);
      let changed = 0;
      for (const heat of heats) {
        if (!heatStillEditable(heat, results, activeHeatId)) continue;
        const next = (heat.swimmers || []).filter((s) => !engagementIds.has(s.id));
        if (next.length === (heat.swimmers || []).length) continue;
        batch.update(doc(db, basePath, 'heats', heat.id), { swimmers: next });
        changed += 1;
      }
      if (changed > 0) await batch.commit();
    },
    [db, basePath, heats, results, activeHeatId]
  );

  const restoreIntoEditableHeats = useCallback(
    async (engagements: Swimmer[]) => {
      if (!db || engagements.length === 0) return;
      const batch = writeBatch(db);
      let changed = 0;

      for (const eng of engagements) {
        const candidates = heats.filter(
          (h) =>
            h.event === eng.event &&
            h.gender === eng.gender &&
            heatStillEditable(h, results, activeHeatId) &&
            // Don't restore into a heat that live has already left behind if it has started taking times
            !(
              activeHeatId &&
              results &&
              Object.keys(results).some(
                (k) => k.startsWith(`${h.id}-`) && results[k]?.trim()
              )
            )
        );
        if (candidates.length === 0) continue;
        // Prefer heat that already contains a slot / fewest swimmers
        const already = candidates.find((h) =>
          (h.swimmers || []).some((s) => s.id === eng.id)
        );
        if (already) continue;
        const target = [...candidates].sort(
          (a, b) => (a.swimmers?.length || 0) - (b.swimmers?.length || 0)
        )[0];
        const usedLanes = new Set((target.swimmers || []).map((s) => s.lane).filter(Boolean));
        let lane = 3;
        for (const l of [3, 4, 2, 5, 1, 6]) {
          if (!usedLanes.has(l)) {
            lane = l;
            break;
          }
        }
        batch.update(doc(db, basePath, 'heats', target.id), {
          swimmers: [...(target.swimmers || []), { ...eng, status: 'registered', lane }],
        });
        changed += 1;
      }
      if (changed > 0) await batch.commit();
      return changed;
    },
    [db, basePath, heats, results, activeHeatId]
  );

  const markAttendance = useCallback(
    async (
      personKey: string,
      status: 'present' | 'absent' | 'pending',
      source: MarkSource = 'manual'
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!db || !swimmers) return { ok: false, error: 'Base indisponible.' };
      const person = persons.find((p) => p.personKey === personKey);
      const record = attendanceByKey.get(personKey);
      if (!person && !record) return { ok: false, error: 'Nageur introuvable.' };

      try {
        const batch = writeBatch(db);
        const attRef = doc(db, basePath, 'attendance', personKey);
        const payload: Record<string, unknown> = {
          id: personKey,
          personKey,
          firstName: person?.firstName || record?.firstName || '',
          lastName: person?.lastName || record?.lastName || '',
          name: person?.name || record?.name || '',
          team: person?.team || record?.team || '',
          gender: person?.gender || record?.gender || 'M',
          profileId: personKey,
          status,
          source,
          updatedAt: serverTimestamp(),
        };
        if (status === 'present') {
          payload.checkedInAt = serverTimestamp();
        }
        batch.set(attRef, payload, { merge: true });

        const engagementIds = person?.engagementIds || [];
        const nextSwimmerStatus = status === 'absent' ? 'dns' : 'registered';
        for (const id of engagementIds) {
          batch.update(doc(db, basePath, 'swimmers', id), { status: nextSwimmerStatus });
        }

        await batch.commit();

        if (status === 'absent') {
          await stripFromEditableHeats(new Set(engagementIds));
        } else if (status === 'present' || status === 'pending') {
          const restored = (swimmers || []).filter((s) => engagementIds.includes(s.id));
          // After status flip, re-add with registered
          await restoreIntoEditableHeats(
            restored.map((s) => ({ ...s, status: 'registered' as const }))
          );
        }

        return { ok: true };
      } catch (e) {
        console.error(e);
        return { ok: false, error: 'Impossible de mettre à jour la présence.' };
      }
    },
    [
      db,
      basePath,
      swimmers,
      persons,
      attendanceByKey,
      stripFromEditableHeats,
      restoreIntoEditableHeats,
    ]
  );

  /** Personal QR tokens removed — use station /checkin with linked profile. */
  const markPresentByToken = useCallback(
    async (_token: string): Promise<{ ok: boolean; error?: string; name?: string }> => {
      return {
        ok: false,
        error: 'Utilisez le QR de la station (/checkin) après connexion.',
      };
    },
    []
  );

  const runAutoAbsent = useCallback(async () => {
    if (!appConfig?.attendanceAutoAbsentEnabled) return 0;
    if (!isPastCutoffTime(appConfig.attendanceCutoffTime)) return 0;
    const pending = persons.filter((p) => {
      const st = attendanceByKey.get(p.personKey)?.status || 'pending';
      return st === 'pending';
    });
    let count = 0;
    for (const p of pending) {
      const res = await markAttendance(p.personKey, 'absent', 'auto');
      if (res.ok) count += 1;
    }
    if (count > 0) {
      showCustomAlert(
        `${count} nageur${count > 1 ? 's' : ''} marqué${count > 1 ? 's' : ''} absent${count > 1 ? 's' : ''} (horaire dépassé).`,
        'warning'
      );
    }
    return count;
  }, [appConfig, persons, attendanceByKey, markAttendance]);

  // Auto-absent ticker while panel is mounted / hook used.
  useEffect(() => {
    if (!appConfig?.attendanceAutoAbsentEnabled || !appConfig.attendanceCutoffTime) return;
    const tick = () => {
      void runAutoAbsent();
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [appConfig?.attendanceAutoAbsentEnabled, appConfig?.attendanceCutoffTime, runAutoAbsent]);

  const saveCutoff = useCallback(
    (time: string, enabled: boolean) => {
      if (!db) return;
      const patch = {
        attendanceCutoffTime: time,
        attendanceAutoAbsentEnabled: enabled,
      };
      setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), patch, { merge: true });
      onUpdateConfig?.(patch);
      showCustomAlert('Paramètres d’émargement enregistrés.', 'success');
    },
    [db, basePath, onUpdateConfig]
  );

  const rows = useMemo(() => {
    return persons.map((p) => {
      const att = attendanceByKey.get(p.personKey);
      const engagements = (swimmers || []).filter((s) => p.engagementIds.includes(s.id));
      return {
        ...p,
        attendance: att || null,
        status: (att?.status || 'pending') as AttendanceRecord['status'],
        checkInToken: '',
        engagements,
      };
    });
  }, [persons, attendanceByKey, swimmers]);

  const stats = useMemo(() => {
    const present = rows.filter((r) => r.status === 'present').length;
    const absent = rows.filter((r) => r.status === 'absent').length;
    const pending = rows.filter((r) => r.status === 'pending').length;
    return { total: rows.length, present, absent, pending };
  }, [rows]);

  return {
    rows,
    stats,
    isLoading,
    markAttendance,
    markPresentByToken,
    runAutoAbsent,
    saveCutoff,
    attendanceByToken: new Map<string, AttendanceRecord>(),
  };
}
