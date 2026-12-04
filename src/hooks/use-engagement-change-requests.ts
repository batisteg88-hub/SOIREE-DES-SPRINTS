'use client';

import { useCallback, useMemo } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  query,
  where,
  updateDoc,
  deleteDoc,
  addDoc,
} from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useCollection } from '@/firebase/firestore/use-collection';
import { useMemoFirebase } from '@/firebase/memo';
import { addDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import type {
  EngagementChangeRequest,
  EngagementChangeRequestType,
  Swimmer,
} from '@/types';
import { canRequestDelete, eventAlreadyTaken } from '@/lib/engagement-change';

const appId = 'swim-meet-app';

export function useEngagementChangeRequests(authUid: string | null) {
  const db = useFirestore();
  const basePath = `artifacts/${appId}`;

  // Single-field where only (no composite index). Sort client-side.
  const mineQuery = useMemoFirebase(() => {
    if (!db || !authUid) return null;
    return query(
      collection(db, basePath, 'changeRequests'),
      where('authUid', '==', authUid)
    );
  }, [db, basePath, authUid]);

  const pendingAdminQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(
      collection(db, basePath, 'changeRequests'),
      where('status', '==', 'pending')
    );
  }, [db, basePath]);

  const { data: myRequestsRaw, isLoading: loadingMine } =
    useCollection<EngagementChangeRequest>(mineQuery);
  const { data: pendingRequestsRaw, isLoading: loadingPending } =
    useCollection<EngagementChangeRequest>(pendingAdminQuery);

  const myRequests = useMemo(() => {
    return [...(myRequestsRaw || [])].sort((a, b) => {
      const ta = a.createdAt?.seconds || 0;
      const tb = b.createdAt?.seconds || 0;
      return tb - ta;
    });
  }, [myRequestsRaw]);

  const pendingRequests = useMemo(() => {
    return [...(pendingRequestsRaw || [])].sort((a, b) => {
      const ta = a.createdAt?.seconds || 0;
      const tb = b.createdAt?.seconds || 0;
      return tb - ta;
    });
  }, [pendingRequestsRaw]);

  const pendingBySwimmerId = useMemo(() => {
    const map = new Map<string, EngagementChangeRequest>();
    (myRequests || [])
      .filter((r) => r.status === 'pending')
      .forEach((r) => map.set(r.swimmerId, r));
    return map;
  }, [myRequests]);

  const createRequest = useCallback(
    async (input: {
      type: EngagementChangeRequestType;
      engagement: Swimmer;
      allEngagements: Swimmer[];
      profileId: string;
      authUid: string;
      email?: string | null;
      requestedEntryTime?: string;
      requestedEvent?: string;
      reason?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!db) return { ok: false, error: 'Base indisponible.' };

      if (pendingBySwimmerId.has(input.engagement.id)) {
        return { ok: false, error: 'Une demande est déjà en cours pour cette épreuve.' };
      }

      if (input.type === 'delete') {
        const check = canRequestDelete(input.allEngagements, input.engagement.id);
        if (!check.ok) return check;
      }

      if (input.type === 'change_time') {
        if (!input.requestedEntryTime?.trim()) {
          return { ok: false, error: 'Indiquez le nouveau temps.' };
        }
      }

      if (input.type === 'change_event') {
        if (!input.requestedEvent?.trim()) {
          return { ok: false, error: 'Indiquez la nouvelle épreuve.' };
        }
        if (
          eventAlreadyTaken(
            input.allEngagements,
            input.requestedEvent,
            input.engagement.id
          )
        ) {
          return { ok: false, error: 'Vous êtes déjà inscrit à cette épreuve.' };
        }
      }

      // Firestore rejects documents that contain `undefined` fields.
      const payload: Record<string, unknown> = {
        type: input.type,
        status: 'pending',
        swimmerId: input.engagement.id,
        event: input.engagement.event,
        currentEntryTime: input.engagement.entryTime || '',
        profileId: input.profileId,
        swimmerName: input.engagement.name,
        authUid: input.authUid,
        createdAt: serverTimestamp(),
      };
      if (input.requestedEntryTime?.trim()) {
        payload.requestedEntryTime = input.requestedEntryTime.trim();
      }
      if (input.requestedEvent?.trim()) {
        payload.requestedEvent = input.requestedEvent.trim();
      }
      if (input.reason?.trim()) {
        payload.reason = input.reason.trim();
      }
      if (input.email) {
        payload.email = input.email;
      }

      try {
        const typeLabel =
          input.type === 'delete'
            ? 'suppression'
            : input.type === 'change_time'
              ? 'changement de temps'
              : 'changement d’épreuve';
        const created = await addDoc(collection(db, basePath, 'changeRequests'), payload);

        // Immediate in-app message so the header bell is never empty after submit.
        addDocumentNonBlocking(collection(db, basePath, 'notifications'), {
          authUid: input.authUid,
          title: 'Demande envoyée',
          body: `Votre demande de ${typeLabel} sur « ${input.engagement.event} » est en attente de validation.`,
          kind: 'change_request',
          relatedRequestId: created.id,
          read: false,
          createdAt: serverTimestamp(),
        });

        return { ok: true };
      } catch (e) {
        console.error(e);
        return { ok: false, error: 'Impossible d’envoyer la demande.' };
      }
    },
    [db, basePath, pendingBySwimmerId]
  );

  const resolveRequest = useCallback(
    async (
      request: EngagementChangeRequest,
      decision: 'approved' | 'rejected',
      adminNote?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!db) return { ok: false, error: 'Base indisponible.' };
      if (request.status !== 'pending') {
        return { ok: false, error: 'Demande déjà traitée.' };
      }

      const reqRef = doc(db, basePath, 'changeRequests', request.id);

      try {
        if (decision === 'approved') {
          const swimmerRef = doc(db, basePath, 'swimmers', request.swimmerId);
          if (request.type === 'delete') {
            await deleteDoc(swimmerRef);
          } else if (request.type === 'change_time') {
            await updateDoc(swimmerRef, {
              entryTime: request.requestedEntryTime || '',
            });
          } else if (request.type === 'change_event') {
            await updateDoc(swimmerRef, {
              event: request.requestedEvent || request.event,
            });
          }
        }

        const resolution: Record<string, unknown> = {
          status: decision,
          resolvedAt: serverTimestamp(),
        };
        if (adminNote?.trim()) {
          resolution.adminNote = adminNote.trim();
        }
        await updateDoc(reqRef, resolution);

        const title =
          decision === 'approved'
            ? 'Demande d’engagement validée'
            : 'Demande d’engagement refusée';
        const body =
          decision === 'approved'
            ? `Votre demande sur « ${request.event} » a été validée.`
            : `Votre demande sur « ${request.event} » a été refusée.${
                adminNote ? ` Motif : ${adminNote}` : ''
              }`;

        addDocumentNonBlocking(collection(db, basePath, 'notifications'), {
          authUid: request.authUid,
          title,
          body,
          kind: 'change_request',
          relatedRequestId: request.id,
          read: false,
          createdAt: serverTimestamp(),
        });

        if (request.email) {
          addDocumentNonBlocking(collection(db, basePath, 'mailQueue'), {
            to: request.email,
            subject: title,
            body,
            relatedRequestId: request.id,
            createdAt: serverTimestamp(),
            sent: false,
          });
        }

        return { ok: true };
      } catch (e) {
        console.error(e);
        return { ok: false, error: 'Échec du traitement de la demande.' };
      }
    },
    [db, basePath]
  );

  return {
    myRequests: myRequests || [],
    pendingRequests: pendingRequests || [],
    pendingBySwimmerId,
    loadingMine,
    loadingPending,
    createRequest,
    resolveRequest,
  };
}
