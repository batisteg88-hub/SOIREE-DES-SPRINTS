'use client';

import { useState } from 'react';
import { MessageSquarePlus, X } from 'lucide-react';
import { SiteFeedbackForm } from '@/components/site-feedback-form';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Floating corner panel: « Signaler un problème · Aidez à améliorer le site ».
 */
export function SiteFeedbackWidget() {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)]">
      {open && (
        <div
          className={cn(
            'w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white shadow-2xl',
            'animate-in fade-in slide-in-from-bottom-2 duration-200'
          )}
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 bg-slate-50 rounded-t-2xl">
            <div>
              <p className="text-sm font-black text-slate-800 tracking-tight">
                Signaler un problème
              </p>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                Aidez à améliorer le site — idée ou bug.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4">
            <SiteFeedbackForm source="widget" compact onSubmitted={() => setOpen(false)} />
          </div>
        </div>
      )}

      <Button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'h-11 rounded-full shadow-lg font-black uppercase text-[11px] tracking-wider px-4',
          open
            ? 'bg-slate-800 hover:bg-slate-900'
            : 'bg-blue-600 hover:bg-blue-700'
        )}
        aria-expanded={open}
      >
        <MessageSquarePlus className="w-4 h-4 mr-2" />
        {open ? 'Fermer' : 'Signaler un problème'}
      </Button>
    </div>
  );
}
