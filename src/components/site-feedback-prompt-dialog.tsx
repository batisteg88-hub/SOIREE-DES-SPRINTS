'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SiteFeedbackForm } from '@/components/site-feedback-form';

type SiteFeedbackPromptDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Discreet post-inscription prompt to report a bug or idea. */
export function SiteFeedbackPromptDialog({
  open,
  onOpenChange,
}: SiteFeedbackPromptDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-black tracking-tight">
            Une idée pour améliorer le site ?
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-500">
            Inscription enregistrée. Si quelque chose vous a bloqué ou si vous avez une
            suggestion, dites-le-nous en quelques mots — optionnel.
          </DialogDescription>
        </DialogHeader>
        <SiteFeedbackForm
          source="post_inscription"
          onSubmitted={() => onOpenChange(false)}
        />
        <button
          type="button"
          className="text-center text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 w-full"
          onClick={() => onOpenChange(false)}
        >
          Non merci, plus tard
        </button>
      </DialogContent>
    </Dialog>
  );
}
