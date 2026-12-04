
"use client";

import React, { useState, useMemo } from 'react';
import { useCollection, useFirestore } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, query, orderBy } from 'firebase/firestore';
import { Search, UserCircle, ChevronRight, Filter, Users, ShieldAlert } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Profile } from '@/types';
import { SwimmerProfileDetails } from '@/components/swimmer-profile-details';
import { genderLabel } from '@/lib/constants';

const appId = "swim-meet-app";

type SwimmerManagementTabProps = {
  onUpdateProfile: (oldProfile: Profile, newData: Partial<Profile>) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
  teamNames: string[];
}

export function SwimmerManagementTab({ onUpdateProfile, onDeleteProfile, teamNames }: SwimmerManagementTabProps) {
  const db = useFirestore();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [includeTests, setIncludeTests] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const profilesQuery = useMemoFirebase(
    () => db ? query(collection(db, `artifacts/${appId}/profiles`), orderBy('lastName', 'asc')) : null,
    [db]
  );

  const { data: profiles, isLoading } = useCollection<Profile>(profilesQuery);

  const filteredProfiles = useMemo(() => {
    if (!profiles) return [];
    return profiles.filter(p => {
      if (!includeTests && p.isTest === true) return false;

      const searchable = `${p.name} ${p.lastName} ${p.firstName} ${p.team}`.toLowerCase();
      const matchesSearch = searchable.includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [profiles, searchTerm, selectedCategory, includeTests]);

  if (selectedProfileId) {
    const profile = profiles?.find(p => p.id === selectedProfileId);
    return (
      <div className="space-y-4 animate-in slide-in-from-left-2 duration-300">
        <Button variant="ghost" onClick={() => setSelectedProfileId(null)} className="mb-2 hover:bg-slate-100 font-bold">
          ← Retour à la liste
        </Button>
        {profile && (
          <SwimmerProfileDetails 
            profile={profile} 
            onUpdateIdentity={(data) => onUpdateProfile(profile, data)}
            onDeleteProfile={async () => {
              await onDeleteProfile(profile.id);
              setSelectedProfileId(null);
            }}
            teamNames={teamNames}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <Card className="bg-white border-slate-200 shadow-xl rounded-2xl overflow-hidden">
        <CardHeader className="border-b bg-slate-50/50 p-6">
          <CardTitle className="text-2xl font-black flex items-center gap-3 text-slate-800 uppercase tracking-tighter">
            <Users className="w-8 h-8 text-primary" />
            Base de Données Nageurs
          </CardTitle>
          <p className="text-slate-500 text-sm font-medium">
            Consultez les fiches, records, et supprimez définitivement un nageur si besoin.
          </p>
        </CardHeader>
        <CardContent className="p-6">
          <div className="flex flex-col md:flex-row gap-4 mb-8">
            <div className="relative flex-grow">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <Input 
                placeholder="Rechercher par nom ou par équipe..." 
                className="pl-12 h-12 rounded-xl border-slate-200 focus:ring-primary text-base"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="min-w-[220px]">
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="h-12 rounded-xl border-slate-200 bg-white">
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-slate-400" />
                    <SelectValue placeholder="Catégorie" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">Toutes catégories</SelectItem>
                  <SelectItem value="Étudiant">Étudiant</SelectItem>
                  <SelectItem value="Personnel">Personnel</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              variant={includeTests ? 'default' : 'outline'}
              className="h-12 rounded-xl font-bold shrink-0"
              onClick={() => setIncludeTests((v) => !v)}
            >
              <ShieldAlert className="w-4 h-4 mr-2" />
              {includeTests ? 'Tests visibles' : 'Inclure les tests'}
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProfiles.map(p => {
              const fullName = p.lastName || p.firstName 
                ? `${p.lastName || ''} ${p.firstName || ''}`.trim()
                : (p.name || "Nageur Inconnu");

              return (
                <div 
                  key={p.id} 
                  onClick={() => setSelectedProfileId(p.id)}
                  className="group p-5 rounded-2xl border border-slate-100 bg-white hover:border-primary hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full -mr-12 -mt-12 group-hover:bg-primary/10 transition-colors" />
                  <div className="flex items-start gap-4 relative z-10">
                    <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-primary/10 group-hover:text-primary transition-all shadow-inner">
                      <UserCircle className="w-10 h-10" />
                    </div>
                    <div className="flex-grow">
                      <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg leading-tight mb-1 truncate max-w-[180px]">
                        {fullName}
                      </h4>
                      <p className="text-xs text-slate-500 font-bold italic mb-3 truncate max-w-[180px]">{p.team || 'Indépendant'}</p>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className="text-[10px] font-black uppercase bg-slate-50 border-slate-200">{genderLabel(p.gender)}</Badge>
                        <Badge variant="secondary" className="text-[10px] font-black uppercase bg-primary/10 text-primary border-none">{p.category}</Badge>
                        {p.isTest && (
                          <Badge className="text-[10px] font-black uppercase bg-orange-100 text-orange-800 border-orange-200">
                            Test
                          </Badge>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-6 h-6 text-slate-300 group-hover:text-primary group-hover:translate-x-1 transition-all mt-1" />
                  </div>
                </div>
              );
            })}
            
            {isLoading && (
              <div className="col-span-full py-20 text-center">
                <div className="inline-block w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4" />
                <p className="text-slate-400 font-bold">Accès à la base de données...</p>
              </div>
            )}
            
            {!isLoading && filteredProfiles.length === 0 && (
              <div className="col-span-full py-20 text-center border-2 border-dashed border-slate-100 rounded-3xl bg-slate-50/50">
                <ShieldAlert className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                <p className="text-slate-600 font-black uppercase mb-2">Aucun nageur réel trouvé</p>
                <p className="text-slate-400 text-sm max-w-md mx-auto mb-6">
                  {searchTerm ? `Aucun profil ne correspond à "${searchTerm}"` : "La base de données permanente est vide. Synchronisez vos données pour les faire apparaître."}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
