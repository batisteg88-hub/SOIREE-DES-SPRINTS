'use client';

import { useMemo, useState } from 'react';
import { collection, deleteDoc, doc, orderBy, query, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Eye, Loader2, MessageSquareWarning, Trash2 } from 'lucide-react';
import { useCollection, useFirestore } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import type { SiteFeedback } from '@/types';
import { showCustomAlert } from '@/lib/alerts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const appId = 'swim-meet-app';

function formatWhen(row: SiteFeedback): string {
  if (row.createdAtIso) {
    try {
      return new Date(row.createdAtIso).toLocaleString('fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    } catch {
      /* fall through */
    }
  }
  const ts = row.createdAt as { toDate?: () => Date } | undefined;
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }
  return '—';
}

function reporterLabel(row: SiteFeedback): string {
  const email = row.reporterEmail || row.contactEmail;
  const name = row.contactName;
  if (name && email) return `${name} · ${email}`;
  if (email) return email;
  if (name) return name;
  if (row.reporterUid) return `Compte ${row.reporterUid.slice(0, 8)}…`;
  return 'Anonyme';
}

const KIND_LABEL: Record<string, string> = {
  problem: 'Problème',
  idea: 'Idée',
  other: 'Autre',
};

export function SiteFeedbackAdminPanel() {
  const db = useFirestore();
  const basePath = `artifacts/${appId}`;
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const feedbackQuery = useMemoFirebase(
    () => (db ? query(collection(db, basePath, 'siteFeedback'), orderBy('createdAt', 'desc')) : null),
    [db, basePath]
  );
  const { data: rows, isLoading } = useCollection<SiteFeedback>(feedbackQuery);

  const filtered = useMemo(() => {
    const list = rows || [];
    if (statusFilter === 'all') return list;
    return list.filter((r) => (r.status || 'new') === statusFilter);
  }, [rows, statusFilter]);

  const setStatus = async (id: string, status: 'new' | 'seen' | 'done') => {
    if (!db) return;
    setBusyId(id);
    try {
      await updateDoc(doc(db, basePath, 'siteFeedback', id), { status });
      showCustomAlert('Statut mis à jour.', 'success');
    } catch (e) {
      console.error(e);
      showCustomAlert('Impossible de mettre à jour.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    if (!db) return;
    setBusyId(id);
    try {
      await deleteDoc(doc(db, basePath, 'siteFeedback', id));
      showCustomAlert('Retour supprimé.', 'success');
    } catch (e) {
      console.error(e);
      showCustomAlert('Suppression impossible.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="bg-white border-slate-200 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
      <CardHeader className="bg-slate-50 border-b p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <CardTitle className="text-lg font-black flex items-center gap-2 text-slate-800 uppercase tracking-tight">
          <MessageSquareWarning className="w-5 h-5 text-amber-600" />
          Retours utilisateurs ({filtered.length})
        </CardTitle>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40 h-9 text-xs bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous</SelectItem>
            <SelectItem value="new">Nouveaux</SelectItem>
            <SelectItem value="seen">Vus</SelectItem>
            <SelectItem value="done">Traités</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
          </div>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-slate-400 italic text-sm">
            Aucun retour pour le moment.
          </p>
        ) : (
          <ul className="divide-y">
            {filtered.map((row) => {
              const status = row.status || 'new';
              return (
                <li key={row.id} className="p-4 md:p-5 space-y-2 hover:bg-slate-50/60">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="text-[10px] font-black uppercase">
                      {KIND_LABEL[row.kind] || row.kind}
                    </Badge>
                    <Badge
                      className={
                        status === 'done'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : status === 'seen'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-amber-100 text-amber-900 border-amber-200'
                      }
                    >
                      {status === 'done' ? 'Traité' : status === 'seen' ? 'Vu' : 'Nouveau'}
                    </Badge>
                    {row.source === 'post_inscription' && (
                      <Badge variant="secondary" className="text-[10px]">
                        Après inscription
                      </Badge>
                    )}
                    <span className="text-[11px] text-slate-400 font-medium ml-auto">
                      {formatWhen(row)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap">{row.message}</p>
                  <p className="text-xs text-slate-500">
                    <span className="font-bold text-slate-600">Par :</span> {reporterLabel(row)}
                    {row.pagePath ? (
                      <>
                        {' '}
                        · <span className="font-mono text-[11px]">{row.pagePath}</span>
                      </>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {status === 'new' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === row.id}
                        onClick={() => setStatus(row.id, 'seen')}
                        className="h-8 text-[11px] font-bold uppercase"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Marquer vu
                      </Button>
                    )}
                    {status !== 'done' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === row.id}
                        onClick={() => setStatus(row.id, 'done')}
                        className="h-8 text-[11px] font-bold uppercase"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Traité
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === row.id}
                      onClick={() => remove(row.id)}
                      className="h-8 text-[11px] font-bold uppercase text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Supprimer
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
