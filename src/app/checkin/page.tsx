'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { BadgeCheck, AlertTriangle, Loader2, LogIn } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { AuthConnexionPanel } from '@/components/auth-connexion-panel';
import {
  isHeatCompleted,
  isRelaySwimmer,
  personKeyFromSwimmer,
} from '@/lib/attendance';
import { normalizeName } from '@/lib/utils';
import type { Heat, Swimmer } from '@/types';

const appId = 'swim-meet-app';

type Phase = 'boot' | 'need-login' | 'need-profile' | 'working' | 'ok' | 'already' | 'error';

export default function StationCheckInPage() {
  const db = useFirestore();
  const {
    isUserLoading,
    isAuthenticated,
    linkedProfile,
    isProfileValidated,
    loadingLinked,
  } = useLinkedProfile();

  const [phase, setPhase] = useState<Phase>('boot');
  const [message, setMessage] = useState('');
  const [displayName, setDisplayName] = useState('');
  const ranForUid = useRef<string | null>(null);

  useEffect(() => {
    if (isUserLoading || loadingLinked) {
      setPhase('boot');
      return;
    }

    if (!isAuthenticated) {
      setPhase('need-login');
      setMessage('Connexion requise pour valider votre présence.');
      ranForUid.current = null;
      return;
    }

    if (!linkedProfile || !isProfileValidated) {
      setPhase('need-profile');
      setMessage(
        'Compte connecté — rattachez votre profil nageur pour finaliser l’émargement.'
      );
      return;
    }

    const personKey =
      linkedProfile.id ||
      normalizeName(
        `${linkedProfile.lastName || ''} ${linkedProfile.firstName || ''}`.trim() ||
          linkedProfile.name ||
          ''
      );

    setDisplayName(
      `${linkedProfile.lastName || ''} ${linkedProfile.firstName || ''}`.trim() ||
        linkedProfile.name
    );

    if (!db || !personKey) {
      setPhase('error');
      setMessage('Profil incomplet.');
      return;
    }

    if (ranForUid.current === personKey) return;
    ranForUid.current = personKey;

    let cancelled = false;
    (async () => {
      setPhase('working');
      try {
        const basePath = `artifacts/${appId}`;
        const attRef = doc(db, basePath, 'attendance', personKey);
        const [swimmersSnap, heatsSnap, resultsSnap] = await Promise.all([
          getDocs(collection(db, basePath, 'swimmers')),
          getDocs(collection(db, basePath, 'heats')),
          getDocs(collection(db, basePath, 'results')),
        ]);

        if (cancelled) return;

        const myEngagements: Swimmer[] = [];
        swimmersSnap.forEach((d) => {
          const s = { id: d.id, ...d.data() } as Swimmer;
          if (isRelaySwimmer(s)) return;
          if (personKeyFromSwimmer(s) !== personKey) return;
          myEngagements.push(s);
        });

        if (myEngagements.length === 0) {
          setPhase('error');
          setMessage(
            'Aucune inscription trouvée pour votre profil sur cette édition.'
          );
          return;
        }

        // Own attendance doc only (rules forbid listing all tokens).
        const existingSnap = await getDoc(attRef);
        const wasPresent = existingSnap.exists() && existingSnap.data()?.status === 'present';

        const batch = writeBatch(db);
        batch.set(
          attRef,
          {
            id: personKey,
            personKey,
            firstName: linkedProfile.firstName,
            lastName: linkedProfile.lastName,
            name:
              linkedProfile.name ||
              `${linkedProfile.lastName} ${linkedProfile.firstName}`.trim(),
            team: linkedProfile.team || '',
            gender: linkedProfile.gender || 'M',
            profileId: personKey,
            status: 'present',
            source: 'qr',
            checkedInAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const authUid = linkedProfile.authUid;
        for (const eng of myEngagements) {
          const patch: Record<string, unknown> = {
            status: 'registered',
            profileId: personKey,
          };
          if (authUid) patch.authUid = authUid;
          batch.update(doc(db, basePath, 'swimmers', eng.id), patch);
        }

        const results: Record<string, string> = {};
        resultsSnap.forEach((d) => {
          const t = (d.data() as { time?: string }).time;
          if (t) results[d.id] = t;
        });

        const heats = heatsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Heat));
        for (const eng of myEngagements) {
          const candidates = heats.filter(
            (h) =>
              h.event === eng.event &&
              h.gender === eng.gender &&
              !isHeatCompleted(h, results) &&
              !(h.swimmers || []).some((s) => s.id === eng.id)
          );
          if (candidates.length === 0) continue;
          const target = [...candidates].sort(
            (a, b) => (a.swimmers?.length || 0) - (b.swimmers?.length || 0)
          )[0];
          const usedLanes = new Set(
            (target.swimmers || []).map((s) => s.lane).filter(Boolean)
          );
          let lane = 3;
          for (const l of [3, 4, 2, 5, 1, 6]) {
            if (!usedLanes.has(l)) {
              lane = l;
              break;
            }
          }
          const next = [
            ...(target.swimmers || []),
            { ...eng, status: 'registered' as const, lane },
          ];
          batch.update(doc(db, basePath, 'heats', target.id), { swimmers: next });
          target.swimmers = next;
        }

        await batch.commit();
        if (cancelled) return;

        if (wasPresent) {
          setPhase('already');
          setMessage('Présence déjà enregistrée — bon échauffement !');
        } else {
          setPhase('ok');
          setMessage('Présence validée. Bonne compétition !');
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setPhase('error');
          setMessage('Impossible d’enregistrer la présence. Réessayez.');
          ranForUid.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    db,
    isUserLoading,
    loadingLinked,
    isAuthenticated,
    linkedProfile,
    isProfileValidated,
  ]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 md:p-8 text-center space-y-3">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-700">
            Accueil — Émargement
          </p>
          <h1 className="text-2xl font-black uppercase tracking-tight text-slate-900">
            Validation de présence
          </h1>

          {(phase === 'boot' || phase === 'working') && (
            <div className="py-8 space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-slate-400 mx-auto" />
              <p className="font-bold text-slate-600">
                {phase === 'working'
                  ? 'Validation automatique de votre présence…'
                  : 'Vérification de votre connexion…'}
              </p>
            </div>
          )}

          {(phase === 'ok' || phase === 'already') && (
            <div className="py-4 space-y-3">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                <BadgeCheck className="w-8 h-8 text-emerald-600" />
              </div>
              <p className="text-lg font-black uppercase tracking-tight text-slate-900">
                {displayName}
              </p>
              <p className="text-sm font-semibold text-emerald-800">{message}</p>
              <Link
                href="/"
                className="inline-flex h-10 items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-black uppercase tracking-wider text-white"
              >
                Retour à l’accueil
              </Link>
            </div>
          )}

          {phase === 'error' && (
            <div className="py-4 space-y-3">
              <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-8 h-8 text-amber-600" />
              </div>
              <p className="text-sm font-semibold text-amber-900">{message}</p>
              <Link
                href="/connexion"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 px-4 text-xs font-black uppercase tracking-wider text-slate-800"
              >
                Gérer mon compte
              </Link>
            </div>
          )}

          {phase === 'need-profile' && (
            <div className="py-4 space-y-3 text-left">
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-sm font-semibold text-amber-900">{message}</p>
              </div>
              <AuthConnexionPanel compact intent="attendance" initialGuestMode="login" />
            </div>
          )}
        </div>

        {phase === 'need-login' && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-3">
              <LogIn className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-left">
                <p className="text-sm font-bold text-slate-900">{message}</p>
                <p className="text-xs text-slate-600 font-medium">
                  Après connexion, votre présence sera validée automatiquement. Ce n’est
                  pas le parcours d’inscription à la compétition.
                </p>
              </div>
            </div>
            <AuthConnexionPanel compact intent="attendance" initialGuestMode="login" />
          </div>
        )}
      </div>
    </div>
  );
}
