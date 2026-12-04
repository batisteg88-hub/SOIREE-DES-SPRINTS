'use client';

import { useMemo } from 'react';
import { useCollection, useDoc, useFirestore } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, doc, orderBy, query } from 'firebase/firestore';
import { Loader2, ServerCrash } from 'lucide-react';
import { ResultsTab } from '@/components/results-tab';
import type { ArchivedCompetition, Performance } from '@/types';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import {
  annotateRankingsWithRecords,
  buildBaselineRecords,
  computeBrokenRecordStories,
  computeBrokenRecords,
  deriveScoresFromRankings,
  rescoreRankings,
} from '@/lib/records';

const appId = "swim-meet-app";

export default function ArchiveDetailsPage({ params }: { params: { archiveId: string } }) {
  const { archiveId } = params;
  const db = useFirestore();

  const basePath = `artifacts/${appId}`;
  const archiveDocRef = useMemoFirebase(
    () => (db && archiveId ? doc(db, basePath, 'archives', archiveId) : null),
    [db, archiveId, basePath]
  );

  const archivesQuery = useMemoFirebase(
    () => (db ? query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc')) : null),
    [db, basePath]
  );
  const performancesQuery = useMemoFirebase(
    () => (db ? collection(db, basePath, 'performances') : null),
    [db, basePath]
  );
  // Profiles stay club-gated (emails/phones) — baselines use archives + performances only.

  const { data: archive, isLoading } = useDoc<ArchivedCompetition>(archiveDocRef);
  const { data: allArchives, isLoading: archivesLoading } = useCollection<ArchivedCompetition>(archivesQuery);
  const { data: allPerformances } = useCollection<Performance>(performancesQuery);
  const allProfiles = null;

  const historicalBaseline = useMemo(() => {
    const eventDateStr = archive?.eventDate?.split?.('T')?.[0]
      || (archive?.archivedAt?.seconds
        ? new Date(archive.archivedAt.seconds * 1000).toISOString().split('T')[0]
        : undefined);

    // Full site DB, excluding this archive's own rankings so we compare against prior marks.
    // Also strip performances that belong to this same competition night when possible.
    const performances = (allPerformances || []).filter((p) => {
      if (!eventDateStr) return true;
      if (p.date === eventDateStr && p.competitionName === 'Soirée des Sprints') return false;
      return true;
    });

    return buildBaselineRecords({
      archives: allArchives,
      performances,
      profiles: allProfiles,
      eventDateStr,
      excludeArchiveId: archiveId,
    });
  }, [allArchives, allPerformances, allProfiles, archive, archiveId]);

  // True all-time record (includes every archive) — reference for the 1000-pt scale.
  const allTimeBaseline = useMemo(
    () =>
      buildBaselineRecords({
        archives: allArchives,
        performances: allPerformances,
        profiles: allProfiles,
      }),
    [allArchives, allPerformances, allProfiles]
  );

  const annotatedRankings = useMemo(() => {
    if (!archive?.data?.rankings) return [];
    // Points vs all-time record (1000); badges vs prior historical baseline.
    const rescored = rescoreRankings(archive.data.rankings, allTimeBaseline);
    return annotateRankingsWithRecords(rescored, historicalBaseline);
  }, [archive, allTimeBaseline, historicalBaseline]);

  const brokenRecords = useMemo(
    () => computeBrokenRecords(annotatedRankings, historicalBaseline),
    [annotatedRankings, historicalBaseline]
  );

  const brokenRecordStories = useMemo(
    () =>
      computeBrokenRecordStories({
        rankings: annotatedRankings,
        baselineRecords: historicalBaseline,
      }),
    [annotatedRankings, historicalBaseline]
  );

  const rescoredArchiveScores = useMemo(() => {
    if (!archive?.data?.rankings?.length) {
      return {
        teamScores: archive?.data?.teamScores || [],
        swimmerPoints: archive?.data?.swimmerPoints || [],
      };
    }
    return deriveScoresFromRankings(
      archive.data.rankings,
      archive.data.swimmers,
      allTimeBaseline
    );
  }, [archive, allTimeBaseline]);

  if (isLoading || archivesLoading) {
    return (
      <div className="flex h-96 flex-col items-center justify-center text-slate-500">
        <Loader2 className="h-12 w-12 animate-spin text-slate-400" />
        <p className="mt-4 text-lg">Chargement de l'archive...</p>
      </div>
    );
  }

  if (!archive) {
    return (
      <div className="flex h-96 flex-col items-center justify-center text-center text-red-600">
        <ServerCrash className="h-12 w-12" />
        <h2 className="mt-4 text-2xl font-bold">Archive non trouvée</h2>
        <p className="mt-2 max-w-md text-base text-slate-600">
          Impossible de charger les données pour cette archive. Elle a peut-être été supprimée ou le lien est incorrect.
        </p>
         <Button asChild className="mt-6">
            <Link href="/archives">Retour aux archives</Link>
        </Button>
      </div>
    );
  }

  const archivedData = archive.data;
  const allEventNames = archivedData.events?.map(e => e.name) || [];

  return (
    <div className="container mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-800">{archive.name}</h1>
        <p className="text-slate-500">
          Résultats de la compétition archivée le {new Date(archive.archivedAt.seconds * 1000).toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>
      <ResultsTab 
        rankings={annotatedRankings}
        brokenRecords={brokenRecords}
        brokenRecordStories={brokenRecordStories}
        teamScores={rescoredArchiveScores.teamScores}
        swimmerPoints={rescoredArchiveScores.swimmerPoints}
        eventNames={allEventNames}
        isOfficial={false}
        isArchiveView={true}
      />
    </div>
  );
}
