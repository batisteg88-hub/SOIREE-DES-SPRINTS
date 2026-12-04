
'use client';

import { useMemo, useState } from 'react';
import { useCollection, useFirestore } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, query, orderBy, doc, updateDoc, getDoc, getDocs, where, writeBatch } from 'firebase/firestore';
import { HardDrive, Loader2, Calendar, Edit, Save, X, Trophy, History } from 'lucide-react';
import type { ArchivedCompetition } from '@/types';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { showCustomAlert } from '@/lib/alerts';
import { useOfficialMode } from '@/context/official-mode-context';

const appId = "swim-meet-app";

export default function ArchivesPage() {
  const db = useFirestore();
  const { isOfficial } = useOfficialMode();
  // Archives are public past results — no login required.
  const shouldFetch = !!db;

  const [editingArchiveId, setEditingArchiveId] = useState<string | null>(null);
  const [newArchiveName, setNewArchiveName] = useState('');

  const basePath = `artifacts/${appId}`;
  const archivesQuery = useMemoFirebase(
    () => shouldFetch ? query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc')) : null,
    [shouldFetch, db, basePath]
  );
  
  const { data: archives, isLoading } = useCollection<ArchivedCompetition>(archivesQuery);

  const handleEditClick = (archive: ArchivedCompetition) => {
    setEditingArchiveId(archive.id);
    setNewArchiveName(archive.name);
  };

  const handleCancelEdit = () => {
    setEditingArchiveId(null);
    setNewArchiveName('');
  };

  const handleSaveName = async () => {
    if (!editingArchiveId || !newArchiveName.trim() || !db) return;

    const archiveDocRef = doc(db, basePath, 'archives', editingArchiveId);
    try {
      // 1. Obtenir les données de l'archive avant modification pour identifier la date
      const archiveSnap = await getDoc(archiveDocRef);
      if (!archiveSnap.exists()) return;
      
      const archiveData = archiveSnap.data();
      // On récupère la date de l'événement (format YYYY-MM-DD utilisé dans les performances)
      const eventDateStr = archiveData.eventDate ? archiveData.eventDate.split('T')[0] : null;

      // 2. Mettre à jour l'archive
      await updateDoc(archiveDocRef, { name: newArchiveName.trim() });

      // 3. Propagation vers les performances globales pour mettre à jour l'historique des profils
      // On cherche les performances à la date exacte de cette compétition
      if (eventDateStr) {
        const perfQuery = query(
          collection(db, basePath, 'performances'),
          where('date', '==', eventDateStr)
        );
        const perfSnaps = await getDocs(perfQuery);
        
        if (!perfSnaps.empty) {
          const batch = writeBatch(db);
          perfSnaps.forEach((pDoc) => {
            batch.update(pDoc.ref, { competitionName: newArchiveName.trim() });
          });
          await batch.commit();
        }
      }

      showCustomAlert("Titre mis à jour et propagé dans les profils.", 'success');
      handleCancelEdit();
    } catch (error) {
      console.error("Erreur lors de la mise à jour:", error);
      showCustomAlert("Erreur lors de la mise à jour.", 'error');
    }
  };

  const formattedArchives = useMemo(() => {
    if (!archives) return [];
    return archives.map((archive) => {
      let formattedArchiveDate = "Date inconnue";
      if (archive.archivedAt && archive.archivedAt.toDate) {
        formattedArchiveDate = format(archive.archivedAt.toDate(), "d MMMM yyyy 'à' HH:mm", { locale: fr });
      }

      let formattedEventDate = null;
      if (archive.eventDate) {
        try {
          formattedEventDate = format(new Date(archive.eventDate), "EEEE d MMMM yyyy", { locale: fr });
        } catch (e) {
          console.error("Format date événement invalide", archive.eventDate, e);
        }
      }
      
      return {
        ...archive,
        formattedArchiveDate,
        formattedEventDate,
      };
    });
  }, [archives]);


  if (isLoading) {
    return (
       <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-12 text-center h-96">
        <Loader2 className="w-16 h-16 text-slate-400 mb-4 animate-spin" />
        <h2 className="text-xl font-semibold text-slate-700">Chargement des archives...</h2>
      </div>
    )
  }

  if (!archives || archives.length === 0) {
    return (
      <div className="container mx-auto p-4 md:p-8">
        <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-12 text-center h-96">
          <HardDrive className="w-16 h-16 text-slate-400 mb-4" />
          <h2 className="text-xl font-semibold text-slate-700">Aucune archive pour le moment</h2>
          <p className="mt-2 text-slate-500">
            Les compétitions que vous archiverez depuis le mode officiel apparaîtront ici.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 md:p-8">
      <div className="mb-10">
        <h1 className="text-4xl font-black text-slate-800 mb-2 uppercase tracking-tight">Archives des Compétitions</h1>
        <p className="text-slate-500 font-medium">Consultez l'historique complet de vos soirées de sprints.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {formattedArchives.map(archive => (
          <div key={archive.id} className="bg-white border-2 border-slate-100 rounded-2xl shadow-sm hover:shadow-xl hover:border-blue-100 transition-all flex flex-col overflow-hidden group">
            <div className="p-6 flex-grow">
              {editingArchiveId === archive.id ? (
                <div className="space-y-3 animate-in fade-in zoom-in duration-200">
                  <label className="text-[10px] font-black uppercase text-blue-600 tracking-widest">Modifier le Titre</label>
                  <Input
                    autoFocus
                    value={newArchiveName}
                    onChange={(e) => setNewArchiveName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                    className="h-11 border-blue-200 focus:ring-blue-500"
                  />
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={handleSaveName} className="bg-blue-600 hover:bg-blue-700"><Save className="w-4 h-4 mr-2" />Sauvegarder</Button>
                    <Button size="sm" variant="ghost" onClick={handleCancelEdit}><X className="w-4 h-4 mr-2" />Annuler</Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex justify-between items-start gap-4">
                    <h3 className="text-xl font-black text-slate-800 leading-tight uppercase tracking-tighter group-hover:text-blue-700 transition-colors">
                      {archive.name}
                    </h3>
                    {isOfficial && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0 border-slate-100 text-slate-400 hover:text-blue-600 hover:border-blue-200"
                        onClick={() => handleEditClick(archive)}
                      >
                        <Edit className="w-4 h-4" />
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2 pt-2">
                    {archive.formattedEventDate && (
                      <div className="flex items-center text-xs font-bold text-slate-700 gap-2 bg-slate-50 p-2 rounded-lg border border-slate-100">
                        <Trophy className="w-4 h-4 text-amber-500"/>
                        <span>Compétition du {archive.formattedEventDate}</span>
                      </div>
                    )}
                    <div className="flex items-center text-[10px] font-black uppercase text-slate-400 gap-2 px-2">
                      <History className="w-3 h-3"/>
                      <span>Sauvegardée le {archive.formattedArchiveDate}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="bg-slate-50 px-6 py-4 border-t-2 border-slate-100 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-slate-400">ID: {archive.id.slice(0, 8)}</span>
                <Link href={`/archives/${archive.id}`} className="text-sm font-black text-blue-600 hover:text-blue-800 flex items-center gap-1 group/link">
                  Voir les résultats
                  <div className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center group-hover/link:translate-x-1 transition-transform">
                    <History className="w-3 h-3" />
                  </div>
                </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
