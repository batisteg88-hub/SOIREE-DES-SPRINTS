'use client';

import { UserCheck } from 'lucide-react';
import type { Swimmer } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type InscriptionsBoardProps = {
  swimmers: Swimmer[];
};

export function InscriptionsBoard({ swimmers }: InscriptionsBoardProps) {
  const uniqueSwimmersCount = new Set(swimmers.map((s) => s.name)).size;

  return (
    <Card className="bg-white shadow-sm border border-slate-200 overflow-hidden rounded-xl">
      <CardHeader className="p-4 bg-slate-50 border-b">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
            <UserCheck className="w-4 h-4" />
            Tableau des inscriptions
          </CardTitle>
          <div className="flex items-center gap-4 bg-white/50 px-3 py-1.5 rounded-lg border border-slate-100 shadow-inner">
            <div className="flex flex-col">
              <span className="text-[9px] font-black text-slate-400 uppercase leading-none mb-1">
                Nageurs
              </span>
              <span className="text-sm font-black text-blue-600 leading-none tracking-tighter">
                {uniqueSwimmersCount}
              </span>
            </div>
            <div className="w-px h-6 bg-slate-200" />
            <div className="flex flex-col">
              <span className="text-[9px] font-black text-slate-400 uppercase leading-none mb-1">
                Engagements
              </span>
              <span className="text-sm font-black text-emerald-600 leading-none tracking-tighter">
                {swimmers.length}
              </span>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto touch-pan-x">
          <table className="w-full text-xs text-left min-w-[400px]">
            <thead className="bg-slate-100 text-slate-600 uppercase tracking-tighter">
              <tr>
                <th className="p-3 font-bold">Nageur</th>
                <th className="p-3 font-bold">Équipe</th>
                <th className="p-3 font-bold">Épreuve</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {swimmers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50">
                  <td className="p-3 font-bold text-slate-800">{s.name}</td>
                  <td className="p-3 text-slate-500 truncate max-w-[100px]">{s.team}</td>
                  <td className="p-3 text-slate-600">{s.event}</td>
                </tr>
              ))}
              {swimmers.length === 0 && (
                <tr>
                  <td colSpan={3} className="p-8 text-center text-slate-400 italic">
                    Aucun inscrit pour le moment. Soyez le premier !
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
