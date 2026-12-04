
"use client";

import React, { useState, useEffect } from 'react';
import { X, Activity, ArrowUp, ArrowDown, Users } from 'lucide-react';
import type { Event } from '@/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type OrderEventsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  events: Event[];
  onGenerate: (orderedEvents: Event[], lanesPerHeat: number) => void;
};

export function OrderEventsModal({ isOpen, onClose, events, onGenerate }: OrderEventsModalProps) {
  const [orderedEvents, setOrderedEvents] = useState<Event[]>([]);
  const [lanesPerHeat, setLanesPerHeat] = useState(6);

  useEffect(() => {
    if (isOpen) {
      setOrderedEvents(events);
    }
  }, [isOpen, events]);

  const moveEvent = (index: number, direction: 'up' | 'down') => {
    const newOrderedEvents = [...orderedEvents];
    const item = newOrderedEvents[index];
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    
    if (newIndex < 0 || newIndex >= newOrderedEvents.length) {
      return;
    }
    
    newOrderedEvents.splice(index, 1);
    newOrderedEvents.splice(newIndex, 0, item);
    
    setOrderedEvents(newOrderedEvents);
  };


  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md animate-in fade-in zoom-in duration-200 flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-lg text-slate-800">Générer les Séries</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-gray-400 hover:text-gray-600" /></button>
        </div>
        
        <div className="space-y-4">
            <div>
                 <p className="text-sm text-gray-600 mb-2">1. Utilisez les flèches pour définir l'ordre de passage des épreuves.</p>
                <div className="flex-grow overflow-y-auto pr-2 -mr-2 max-h-64 border rounded-lg p-2 bg-slate-50">
                    <ul className="space-y-2">
                        {orderedEvents.map((event, index) => (
                            <li
                                key={event.id}
                                className='p-3 rounded-lg flex items-center justify-between gap-3 transition-colors bg-white border'
                            >
                                <span className="font-medium text-slate-700">{index + 1}. {event.name}</span>
                                <div className="flex gap-1">
                                    <button onClick={() => moveEvent(index, 'up')} disabled={index === 0} className="p-1 rounded-md hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed">
                                        <ArrowUp className="w-4 h-4 text-slate-600" />
                                    </button>
                                     <button onClick={() => moveEvent(index, 'down')} disabled={index === orderedEvents.length - 1} className="p-1 rounded-md hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed">
                                        <ArrowDown className="w-4 h-4 text-slate-600" />
                                    </button>
                                </div>
                            </li>
                        ))}
                         {orderedEvents.length === 0 && <p className="text-center text-slate-400 p-4">Aucune épreuve configurée.</p>}
                    </ul>
                </div>
            </div>
            
            <div>
                 <p className="text-sm text-gray-600 mb-2">2. Choisissez le nombre de nageurs par série.</p>
                 <Select onValueChange={(value) => setLanesPerHeat(parseInt(value))} defaultValue={String(lanesPerHeat)}>
                  <SelectTrigger className="w-full h-10">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-slate-500" />
                        <SelectValue placeholder="Nombre de couloirs..." />
                      </div>
                  </SelectTrigger>
                  <SelectContent>
                      {[2, 3, 4, 5, 6].map(n => <SelectItem key={n} value={String(n)}>{n} nageurs par série</SelectItem>)}
                  </SelectContent>
                </Select>
            </div>
        </div>


        <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
            <Button variant="outline" onClick={onClose}>Annuler</Button>
            <Button onClick={() => onGenerate(orderedEvents, lanesPerHeat)} className="bg-emerald-600 hover:bg-emerald-700 text-white" disabled={orderedEvents.length === 0}>
                <Activity className="w-4 h-4 mr-2"/>
                Générer les séries
            </Button>
        </div>
      </div>
    </div>
  );
}
