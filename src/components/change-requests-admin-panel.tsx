'use client';

import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { useEngagementChangeRequests } from '@/hooks/use-engagement-change-requests';
import {
  labelChangeRequestStatus,
  labelChangeRequestType,
} from '@/lib/engagement-change';
import { showCustomAlert } from '@/lib/alerts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function ChangeRequestsAdminPanel() {
  const { pendingRequests, loadingPending, resolveRequest } = useEngagementChangeRequests(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const handleResolve = async (id: string, decision: 'approved' | 'rejected') => {
    const req = pendingRequests.find((r) => r.id === id);
    if (!req) return;
    setBusyId(id);
    try {
      const res = await resolveRequest(req, decision, notes[id]);
      if (!res.ok) {
        showCustomAlert(res.error || 'Échec.', 'error');
        return;
      }
      showCustomAlert(
        decision === 'approved' ? 'Demande validée.' : 'Demande refusée.',
        decision === 'approved' ? 'success' : 'warning'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="bg-white border-slate-200 shadow-sm rounded-xl">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-black uppercase tracking-tight">
          Demandes de modification
        </CardTitle>
        <p className="text-sm text-slate-500 font-medium">
          Validez ou refusez les demandes nageurs (suppression, temps, épreuve).
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {loadingPending ? (
          <div className="flex items-center gap-2 text-slate-400 py-8 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
          </div>
        ) : pendingRequests.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8 font-medium">
            Aucune demande en attente.
          </p>
        ) : (
          pendingRequests.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-black uppercase text-slate-900 tracking-tight">
                    {r.swimmerName}
                  </p>
                  <p className="text-sm text-slate-600 font-medium mt-0.5">
                    {labelChangeRequestType(r.type)} · {r.event}
                    {r.type === 'change_time' && r.requestedEntryTime
                      ? ` → ${r.requestedEntryTime}`
                      : ''}
                    {r.type === 'change_event' && r.requestedEvent
                      ? ` → ${r.requestedEvent}`
                      : ''}
                  </p>
                  {r.reason && (
                    <p className="text-xs text-slate-500 mt-1 italic">« {r.reason} »</p>
                  )}
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 mt-1">
                    {labelChangeRequestStatus(r.status)}
                  </p>
                </div>
              </div>
              <Input
                placeholder="Note admin (optionnel, visible si refus)"
                value={notes[r.id] || ''}
                onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                className="bg-white h-10"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void handleResolve(r.id, 'approved')}
                  className="bg-emerald-600 hover:bg-emerald-700 font-bold"
                >
                  {busyId === r.id ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <Check className="w-4 h-4 mr-2" />
                  )}
                  Valider
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busyId === r.id}
                  onClick={() => void handleResolve(r.id, 'rejected')}
                  className="border-red-200 text-red-700 hover:bg-red-50 font-bold"
                >
                  <X className="w-4 h-4 mr-2" /> Refuser
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
