
"use client";

import React, { useRef, useState, useMemo } from 'react';
import Link from 'next/link';
import { useCollection, useFirestore } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, query, where, addDoc, serverTimestamp, doc, deleteDoc, getDoc, setDoc, orderBy } from 'firebase/firestore';
import { 
  History, User, Plus, TrendingUp, Waves, Trash2, Clock, Edit, ShieldAlert, Trophy, ExternalLink, Target, Activity, Camera, Loader2
} from 'lucide-react';
import { compressProfilePhotoFile } from '@/lib/profile-photo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { ArchivedCompetition, Profile, Performance } from '@/types';
import { showCustomAlert } from '@/lib/alerts';
import { normalizeEventName, timeToSeconds, normalizeName } from '@/lib/utils';
import { genderLabel } from '@/lib/constants';
import {
  buildIndividualBestLeaderboards,
  getBestTimeRankBadge,
  type BestTimeRankBadge,
} from '@/lib/records';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const appId = "swim-meet-app";

type SwimmerProfileDetailsProps = {
  profile: Profile;
  onUpdateIdentity?: (data: Partial<Profile>) => Promise<void>;
  onDeleteProfile?: () => Promise<void>;
  teamNames?: string[];
};

export function SwimmerProfileDetails({ profile, onUpdateIdentity, onDeleteProfile, teamNames = [] }: SwimmerProfileDetailsProps) {
  const db = useFirestore();
  const [isAddingPerf, setIsAddingPerf] = useState(false);
  const [isEditingIdentity, setIsEditingIdentity] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Identity Edit State
  const [editData, setEditData] = useState<Partial<Profile>>({
    firstName: profile.firstName || '',
    lastName: profile.lastName || '',
    team: profile.team || 'Indépendant',
    category: profile.category || 'Étudiant',
    gender: profile.gender || 'M',
    photoUrl: profile.photoUrl || '',
  });

  const [newPerf, setNewPerf] = useState({
    distance: '50m',
    stroke: 'Nage Libre',
    time: '',
    date: new Date().toISOString().split('T')[0],
    location: '',
    competitionName: ''
  });

  const performancesQuery = useMemoFirebase(
    () => db ? query(
      collection(db, `artifacts/${appId}/performances`), 
      where('swimmerId', '==', profile.id)
    ) : null,
    [db, profile.id]
  );
  const { data: rawPerformances } = useCollection<Performance>(performancesQuery);

  const allPerformancesQuery = useMemoFirebase(
    () => (db ? collection(db, `artifacts/${appId}/performances`) : null),
    [db]
  );
  const profilesQuery = useMemoFirebase(
    () => (db ? collection(db, `artifacts/${appId}/profiles`) : null),
    [db]
  );
  const archivesQuery = useMemoFirebase(
    () => (db ? query(collection(db, `artifacts/${appId}/archives`), orderBy('archivedAt', 'desc')) : null),
    [db]
  );

  const { data: allPerformances } = useCollection<Performance>(allPerformancesQuery);
  const { data: allProfiles } = useCollection<Profile>(profilesQuery);
  const { data: archives } = useCollection<ArchivedCompetition>(archivesQuery);

  const performances = useMemo(() => {
    if (!rawPerformances) return [];
    return [...rawPerformances].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [rawPerformances]);

  const bestPerformances = useMemo(() => {
    const bests = new Map<string, Performance>();
    performances.forEach(p => {
      const normE = normalizeEventName(`${p.distance} ${p.stroke}`);
      if (!bests.has(normE) || timeToSeconds(p.time) < timeToSeconds(bests.get(normE)!.time)) {
        bests.set(normE, p);
      }
    });
    return Array.from(bests.values());
  }, [performances]);

  const displayName = profile.lastName || profile.firstName 
    ? `${profile.lastName || ''} ${profile.firstName || ''}`.trim()
    : (profile.name || "Nageur Inconnu");

  const leaderboards = useMemo(
    () =>
      buildIndividualBestLeaderboards({
        archives,
        performances: allPerformances,
        profiles: allProfiles,
      }),
    [archives, allPerformances, allProfiles]
  );

  const rankForEvent = (event: string, time?: string | null): BestTimeRankBadge | null =>
    getBestTimeRankBadge(leaderboards, event, profile.gender || 'M', displayName, time);

  /** Stacked podium / ranked bests for this swimmer (all events where they have a PB). */
  const rankedPersonalBests = useMemo(() => {
    const gender = profile.gender || 'M';
    const rows: {
      key: string;
      eventLabel: string;
      time: string;
      badge: BestTimeRankBadge;
    }[] = [];

    leaderboards.forEach((board) => {
      if (board.gender !== gender) return;
      const badge = getBestTimeRankBadge(leaderboards, board.eventLabel, gender, displayName);
      if (!badge) return;
      const entry = board.entries.find((e) => e.holderNorm === normalizeName(displayName));
      if (!entry) return;
      rows.push({
        key: board.key,
        eventLabel: board.eventLabel,
        time: entry.time,
        badge,
      });
    });

    rows.sort((a, b) => {
      if (a.badge.rank !== b.badge.rank) return a.badge.rank - b.badge.rank;
      return a.eventLabel.localeCompare(b.eventLabel, 'fr');
    });
    return rows;
  }, [leaderboards, displayName, profile.gender]);

  const podiumRows = useMemo(
    () => rankedPersonalBests.filter((r) => r.badge.rank <= 3),
    [rankedPersonalBests]
  );

  const profileStats = useMemo(() => {
    const gold = podiumRows.filter((r) => r.badge.kind === 'gold').length;
    const silver = podiumRows.filter((r) => r.badge.kind === 'silver').length;
    const bronze = podiumRows.filter((r) => r.badge.kind === 'bronze').length;
    const avgRank =
      rankedPersonalBests.length > 0
        ? rankedPersonalBests.reduce((s, r) => s + r.badge.rank, 0) / rankedPersonalBests.length
        : null;
    return {
      gold,
      silver,
      bronze,
      events: rankedPersonalBests.length,
      races: performances.length,
      avgRank,
      publicHref: `/nageurs/${encodeURIComponent(profile.id || normalizeName(displayName))}`,
    };
  }, [podiumRows, rankedPersonalBests, performances.length, profile.id, displayName]);

  const badgeTone = (kind: BestTimeRankBadge['kind']) => {
    if (kind === 'gold') return 'bg-amber-100 text-amber-800 border-amber-300';
    if (kind === 'silver') return 'bg-slate-200 text-slate-700 border-slate-300';
    if (kind === 'bronze') return 'bg-orange-100 text-orange-800 border-orange-300';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  const badgeDot = (kind: BestTimeRankBadge['kind']) => {
    if (kind === 'gold') return 'bg-amber-400';
    if (kind === 'silver') return 'bg-slate-400';
    if (kind === 'bronze') return 'bg-orange-400';
    return 'bg-slate-300';
  };

  const handleUpdateIdentity = async () => {
    if (!onUpdateIdentity) return;
    setIsSaving(true);
    try {
      await onUpdateIdentity(editData);
      setIsEditingIdentity(false);
    } catch (e) {
      console.error("Error updating swimmer identity:", e);
      showCustomAlert("Erreur lors de la modification.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhotoFile = async (file: File | null) => {
    if (!file || !onUpdateIdentity) return;
    setIsUploadingPhoto(true);
    try {
      const dataUrl = await compressProfilePhotoFile(file);
      setEditData((prev) => ({ ...prev, photoUrl: dataUrl }));
      await onUpdateIdentity({ photoUrl: dataUrl });
      showCustomAlert('Photo de profil enregistrée.', 'success');
    } catch (e) {
      console.error('profile photo upload', e);
      showCustomAlert(
        e instanceof Error ? e.message : 'Impossible d’enregistrer la photo.',
        'error'
      );
    } finally {
      setIsUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleAddManualPerformance = async () => {
    if (!db || !newPerf.time) return;
    try {
      const fullEventName = `${newPerf.distance} ${newPerf.stroke}`;
      const normEvent = normalizeEventName(fullEventName);
      
      // Add to performance history
      await addDoc(collection(db, `artifacts/${appId}/performances`), {
        ...newPerf,
        swimmerId: profile.id,
        swimmerName: profile.name || `${profile.lastName} ${profile.firstName}`.trim(),
        gender: profile.gender,
        source: 'manual',
        createdAt: serverTimestamp()
      });
      
      // Check if it's a new record for the profile
      const profileRef = doc(db, `artifacts/${appId}/profiles`, profile.id);
      const snap = await getDoc(profileRef);
      
      if (snap.exists()) {
        const data = snap.data();
        const currentBestTimes = { ...(data.bestTimes || {}) };
        
        const existingKey = Object.keys(currentBestTimes).find(k => normalizeEventName(k) === normEvent) || fullEventName;
        const prevTime = currentBestTimes[existingKey];
        
        if (!prevTime || timeToSeconds(newPerf.time) < timeToSeconds(prevTime)) {
          currentBestTimes[existingKey] = newPerf.time;
          await setDoc(profileRef, { 
            bestTimes: currentBestTimes, 
            updatedAt: serverTimestamp() 
          }, { merge: true });
        }
      }
      
      showCustomAlert("Performance ajoutée et records mis à jour.", "success");
      setIsAddingPerf(false);
      setNewPerf({ ...newPerf, time: '', competitionName: '' });
    } catch (e) {
      console.error("Error saving manual performance:", e);
      showCustomAlert("Erreur lors de l'enregistrement.", "error");
    }
  };

  const handleDeletePerformance = async (id: string) => {
    if (!db) return;
    try {
      const { deletePerformanceAndRecomputeBest } = await import(
        '@/lib/delete-performance'
      );
      const res = await deletePerformanceAndRecomputeBest(db, id);
      if (!res.ok) {
        showCustomAlert(res.error || 'Erreur.', 'error');
        return;
      }
      showCustomAlert('Performance supprimée (records mis à jour).', 'success');
    } catch (e) {
      console.error("Error deleting performance:", e);
      showCustomAlert("Erreur.", "error");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in duration-500">
      <div className="lg:col-span-1 space-y-6">
        <Card className="overflow-hidden border-slate-200 shadow-sm rounded-2xl">
          <div className="h-20 bg-primary" />
          <CardContent className="pt-0 -mt-10">
            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-2xl bg-white border-4 border-white shadow-lg flex items-center justify-center text-slate-300 mb-3 relative group overflow-hidden">
                {profile.photoUrl || editData.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={editData.photoUrl || profile.photoUrl}
                    alt={displayName}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <User className="w-12 h-12 text-primary/30" />
                )}
                {podiumRows.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-amber-400 text-amber-950 text-[10px] font-black rounded-full w-6 h-6 flex items-center justify-center border-2 border-white shadow z-10">
                    {podiumRows.length}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-black text-slate-800 uppercase tracking-tighter leading-tight">{displayName}</h2>
              <p className="text-xs text-slate-500 font-bold italic mb-3">{profile.team || 'Indépendant'}</p>
              <div className="flex flex-wrap justify-center gap-2 mb-4">
                <Badge variant="secondary" className="text-[10px] font-black uppercase bg-primary/10 text-primary border-none">{profile.category}</Badge>
                <Badge variant="outline" className="text-[10px] font-black uppercase border-slate-200">{genderLabel(profile.gender)}</Badge>
                {profileStats.gold > 0 && (
                  <Badge className="text-[10px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-100">
                    🏆 {profileStats.gold}
                  </Badge>
                )}
                {profileStats.silver > 0 && (
                  <Badge className="text-[10px] font-black uppercase bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-200">
                    🥈 {profileStats.silver}
                  </Badge>
                )}
                {profileStats.bronze > 0 && (
                  <Badge className="text-[10px] font-black uppercase bg-orange-100 text-orange-800 border border-orange-300 hover:bg-orange-100">
                    🥉 {profileStats.bronze}
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 w-full mb-3">
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2 text-center">
                  <Activity className="w-3.5 h-3.5 mx-auto text-blue-500 mb-0.5" />
                  <div className="text-sm font-black tabular-nums text-slate-800">{profileStats.races}</div>
                  <div className="text-[8px] font-black uppercase tracking-widest text-slate-400">Courses</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2 text-center">
                  <Waves className="w-3.5 h-3.5 mx-auto text-emerald-500 mb-0.5" />
                  <div className="text-sm font-black tabular-nums text-slate-800">{profileStats.events}</div>
                  <div className="text-[8px] font-black uppercase tracking-widest text-slate-400">Épreuves</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2 text-center">
                  <Target className="w-3.5 h-3.5 mx-auto text-amber-500 mb-0.5" />
                  <div className="text-sm font-black tabular-nums text-slate-800">
                    {profileStats.avgRank != null ? profileStats.avgRank.toFixed(1) : '—'}
                  </div>
                  <div className="text-[8px] font-black uppercase tracking-widest text-slate-400">Rang moy.</div>
                </div>
              </div>

              <Button asChild variant="secondary" size="sm" className="w-full h-9 mb-3 text-[10px] font-black uppercase tracking-widest gap-2">
                <Link href={profileStats.publicHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="w-3 h-3" /> Voir la fiche publique
                </Link>
              </Button>

              <div className="grid grid-cols-2 gap-2 w-full pt-4 border-t border-slate-100">
                <Dialog open={isEditingIdentity} onOpenChange={setIsEditingIdentity}>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 text-[10px] font-black uppercase tracking-widest gap-2">
                      <Edit className="w-3 h-3" /> Modifier
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-[450px]">
                    <DialogHeader>
                      <DialogTitle className="font-black uppercase tracking-tighter">Modifier l'identité</DialogTitle>
                      <DialogDescription>Corrigez les fautes d'orthographe ou changez le club. Les changements seront propagés partout.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <Label className="text-[10px] font-black uppercase text-slate-500">Nom</Label>
                          <Input value={editData.lastName} onChange={e => setEditData({...editData, lastName: e.target.value.toUpperCase()})} />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px] font-black uppercase text-slate-500">Prénom</Label>
                          <Input value={editData.firstName} onChange={e => setEditData({...editData, firstName: e.target.value})} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] font-black uppercase text-slate-500">Club / Équipe</Label>
                        <Select value={editData.team} onValueChange={(v) => setEditData({...editData, team: v})}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Indépendant">Indépendant</SelectItem>
                            {teamNames.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-500">Catégorie</Label>
                          <RadioGroup value={editData.category} onValueChange={(v) => setEditData({...editData, category: v})} className="flex gap-2">
                            <div className="flex items-center space-x-1">
                              <RadioGroupItem value="Étudiant" id="e-etud" /><Label htmlFor="e-etud" className="text-xs">Étudiant</Label>
                            </div>
                            <div className="flex items-center space-x-1">
                              <RadioGroupItem value="Personnel" id="e-pers" /><Label htmlFor="e-pers" className="text-xs">Pers.</Label>
                            </div>
                          </RadioGroup>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-500">Genre</Label>
                          <RadioGroup value={editData.gender} onValueChange={(v: any) => setEditData({...editData, gender: v})} className="flex gap-2">
                            <div className="flex items-center space-x-1">
                              <RadioGroupItem value="M" id="e-m" /><Label htmlFor="e-m" className="text-xs">Messieurs</Label>
                            </div>
                            <div className="flex items-center space-x-1">
                              <RadioGroupItem value="F" id="e-f" /><Label htmlFor="e-f" className="text-xs">Dames</Label>
                            </div>
                          </RadioGroup>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-[10px] font-black uppercase text-slate-500">
                          Photo de profil
                        </Label>
                        <div className="flex items-center gap-3">
                          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                            {editData.photoUrl || profile.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={editData.photoUrl || profile.photoUrl}
                                alt=""
                                className="absolute inset-0 h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-400">
                                <User className="h-6 w-6" />
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-2 min-w-0 flex-1">
                            <input
                              ref={photoInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) =>
                                void handlePhotoFile(e.target.files?.[0] || null)
                              }
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isUploadingPhoto || isSaving}
                              className="h-9 text-[10px] font-black uppercase tracking-widest gap-2 w-fit"
                              onClick={() => photoInputRef.current?.click()}
                            >
                              {isUploadingPhoto ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Camera className="w-3.5 h-3.5" />
                              )}
                              {isUploadingPhoto ? 'Compression…' : 'Choisir une photo'}
                            </Button>
                            {(editData.photoUrl || profile.photoUrl) && (
                              <button
                                type="button"
                                className="text-[10px] font-bold uppercase tracking-wider text-red-600 text-left hover:underline"
                                onClick={() =>
                                  setEditData({ ...editData, photoUrl: '' })
                                }
                              >
                                Retirer la photo
                              </button>
                            )}
                            <p className="text-[10px] text-slate-500 leading-snug">
                              Carré recadré automatiquement — visible sur la fiche et la
                              vitrine des records.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button onClick={handleUpdateIdentity} disabled={isSaving} className="w-full font-black uppercase tracking-widest">
                        {isSaving ? "Mise à jour..." : "Enregistrer les modifications"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 text-[10px] font-black uppercase tracking-widest gap-2 text-red-600 border-red-100 hover:bg-red-50 hover:text-red-700">
                      <Trash2 className="w-3 h-3" /> Supprimer
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2 text-red-600">
                        <ShieldAlert className="w-5 h-5" /> Supprimer définitivement ?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Action irréversible. Suppression complète de{' '}
                        <strong>{displayName}</strong> : profil, performances / records,
                        inscriptions de l’édition, places en séries, émargement et traces
                        dans les archives.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Annuler</AlertDialogCancel>
                      <AlertDialogAction onClick={onDeleteProfile} className="bg-red-600 hover:bg-red-700 font-bold uppercase tracking-widest">
                        Tout supprimer
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          </CardContent>
        </Card>

        {podiumRows.length > 0 && (
          <Card className="border-amber-300 shadow-sm overflow-hidden rounded-2xl ring-1 ring-amber-200">
            <CardHeader className="bg-amber-50 border-b border-amber-200 p-4">
              <CardTitle className="text-[10px] font-black uppercase tracking-widest text-amber-800 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-600" />
                Podium des meilleurs temps
              </CardTitle>
              <p className="text-[10px] text-amber-700/80 font-medium mt-1">
                Top 3 parmi les meilleurs temps individuels ({genderLabel(profile.gender)})
              </p>
            </CardHeader>
            <CardContent className="p-0">
              <div className="relative pl-3 pr-0 py-1">
                <div className="absolute left-5 top-3 bottom-3 w-0.5 bg-amber-200" aria-hidden />
                <div className="divide-y divide-amber-100">
                  {podiumRows.map((r) => (
                    <div
                      key={r.key}
                      className="relative flex justify-between items-center gap-3 p-3 pl-6 hover:bg-amber-50/80 transition-colors"
                    >
                      <span className={`absolute left-[0.7rem] top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow-sm z-10 ${badgeDot(r.badge.kind)}`} />
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-slate-800 uppercase truncate">{r.eventLabel}</div>
                        <div className={`text-[9px] font-bold uppercase tracking-widest ${
                          r.badge.kind === 'gold' ? 'text-amber-700' : r.badge.kind === 'silver' ? 'text-slate-600' : 'text-orange-700'
                        }`}>
                          {r.badge.kind === 'gold' && '🏆 record'}
                          {r.badge.kind === 'silver' && '🥈 2e meilleur temps'}
                          {r.badge.kind === 'bronze' && '🥉 3e meilleur temps'}
                          <span className="text-slate-400 font-medium normal-case tracking-normal ml-1">
                            ({r.badge.rank}/{r.badge.total})
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-black text-slate-800 shrink-0">{r.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-slate-200 shadow-sm overflow-hidden rounded-2xl">
          <CardHeader className="bg-slate-50 border-b p-4">
            <CardTitle className="text-[10px] font-black uppercase tracking-widest text-slate-600 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              Records Personnels (Best)
            </CardTitle>
            <p className="text-[10px] text-slate-400 font-medium mt-1">
              Classement = meilleurs temps individuels (1 par nageur), pas tous les chronos
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100">
              {bestPerformances.map(p => {
                const eventName = `${p.distance} ${p.stroke}`;
                const badge = rankForEvent(eventName, p.time);
                return (
                  <div key={p.id} className={`flex justify-between items-center gap-2 p-3 hover:bg-slate-50 transition-colors ${badge?.kind === 'gold' ? 'bg-amber-50/50' : badge?.kind === 'silver' ? 'bg-slate-50' : badge?.kind === 'bronze' ? 'bg-orange-50/40' : ''}`}>
                    <div className="text-[10px] font-black text-slate-700 uppercase flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="truncate">{p.distance} {p.stroke}</span>
                      {badge && badge.kind !== 'rank' && (
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase border whitespace-nowrap ${badgeTone(badge.kind)}`} title={badge.longLabel}>
                          {badge.kind === 'gold' && '🏆 record'}
                          {badge.kind === 'silver' && '🥈 2e meilleur temps'}
                          {badge.kind === 'bronze' && '🥉 3e meilleur temps'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`font-mono font-black ${badge?.kind === 'gold' ? 'text-amber-700' : 'text-emerald-600'}`}>{p.time}</span>
                      {badge && (
                        <span className="text-[9px] font-black text-slate-500 tabular-nums" title={badge.longLabel}>
                          {badge.rank}/{badge.total}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {bestPerformances.length === 0 && (
                <div className="p-8 text-center text-slate-400 italic text-xs">
                  Aucun record détecté.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-2 space-y-6">
        <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
          <CardHeader className="bg-blue-50/50 border-b p-4 flex justify-between items-center flex-row">
            <CardTitle className="text-sm font-black text-blue-800 uppercase flex items-center gap-2">
              <Waves className="w-4 h-4" /> Historique & Saisie Rétroactive
            </CardTitle>
            <Dialog open={isAddingPerf} onOpenChange={setIsAddingPerf}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="h-8 text-[10px] font-black uppercase bg-white border-blue-200 text-blue-700 hover:bg-blue-50">
                  <Plus className="w-3 h-3 mr-1" /> Ajouter un Temps
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[400px]">
                <DialogHeader><DialogTitle className="font-black uppercase">Saisie d'un Temps Passé</DialogTitle></DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-slate-500">Distance</Label>
                      <Select value={newPerf.distance} onValueChange={(v) => setNewPerf({...newPerf, distance: v})}>
                        <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="25m">25m</SelectItem>
                          <SelectItem value="50m">50m</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-slate-500">Nage</Label>
                      <Select value={newPerf.stroke} onValueChange={(v) => setNewPerf({...newPerf, stroke: v})}>
                        <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Papillon">Papillon</SelectItem>
                          <SelectItem value="Dos">Dos</SelectItem>
                          <SelectItem value="Brasse">Brasse</SelectItem>
                          <SelectItem value="Crawl">Crawl</SelectItem>
                          <SelectItem value="Nage Libre">Nage Libre</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-slate-500">Temps (MM:SS.ss)</Label>
                    <Input value={newPerf.time} onChange={e => setNewPerf({...newPerf, time: e.target.value})} placeholder="32.45" className="font-mono h-10" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-slate-500">Nom Compétition / Année</Label>
                    <Input value={newPerf.competitionName} onChange={e => setNewPerf({...newPerf, competitionName: e.target.value})} placeholder="Archive 2024" className="h-10" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-slate-500">Date</Label>
                    <Input type="date" value={newPerf.date} onChange={e => setNewPerf({...newPerf, date: e.target.value})} className="h-10" />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={handleAddManualPerformance} className="w-full font-bold bg-primary hover:bg-primary/90">
                    Enregistrer la Performance
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent className="p-4">
            <div className="space-y-2">
              {performances.map(p => {
                const badge = rankForEvent(`${p.distance} ${p.stroke}`, p.time);
                const podium = badge && badge.kind !== 'rank';
                return (
                <div key={p.id} className={`flex items-center justify-between p-3 bg-white border rounded-xl shadow-sm hover:border-blue-200 transition-colors ${
                  badge?.kind === 'gold' ? 'border-amber-300 bg-amber-50/40' :
                  badge?.kind === 'silver' ? 'border-slate-300 bg-slate-50' :
                  badge?.kind === 'bronze' ? 'border-orange-300 bg-orange-50/40' :
                  'border-slate-100'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      badge?.kind === 'gold' ? 'bg-amber-100 text-amber-700' :
                      badge?.kind === 'silver' ? 'bg-slate-200 text-slate-700' :
                      badge?.kind === 'bronze' ? 'bg-orange-100 text-orange-700' :
                      p.source === 'automatic' ? 'bg-blue-50 text-blue-600' : 'bg-orange-50 text-orange-600'
                    }`}>
                      {podium ? <Trophy className="w-4 h-4" /> : p.source === 'automatic' ? <Clock className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase text-slate-800 leading-tight flex items-center gap-1.5 flex-wrap">
                        {p.distance} {p.stroke}
                        {badge && badge.kind !== 'rank' && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase border ${badgeTone(badge.kind)}`} title={badge.longLabel}>
                            {badge.kind === 'gold' && '🏆 record'}
                            {badge.kind === 'silver' && '🥈 2e meilleur temps'}
                            {badge.kind === 'bronze' && '🥉 3e meilleur temps'}
                          </span>
                        )}
                      </p>
                      <p className="text-[9px] text-slate-400 font-bold uppercase">
                        {p.competitionName || 'Soirée des Sprints'} • {p.date || '—'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className={`font-mono font-black ${badge?.kind === 'gold' ? 'text-amber-700' : 'text-slate-700'}`}>
                      {p.time}
                      {badge && (
                        <span className="ml-2 text-[9px] font-black text-slate-500 tabular-nums" title={badge.longLabel}>
                          {badge.rank}/{badge.total}
                        </span>
                      )}
                    </span>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-200 hover:text-red-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Supprimer cette performance ?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Ce temps sera retiré de l&apos;historique et les records du
                            profil seront recalculés.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Annuler</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeletePerformance(p.id)} className="bg-red-600 hover:bg-red-700">Supprimer</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
                );
              })}
              {performances.length === 0 && (
                <div className="text-center p-12 bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl">
                  <History className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-400 font-bold text-sm">Aucun historique disponible pour ce nageur.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
