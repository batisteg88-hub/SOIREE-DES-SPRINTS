'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { useUser } from '@/firebase';
import { submitSiteFeedback, type FeedbackKind, type FeedbackSource } from '@/lib/site-feedback';
import { showCustomAlert } from '@/lib/alerts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type SiteFeedbackFormProps = {
  source?: FeedbackSource;
  compact?: boolean;
  onSubmitted?: () => void;
};

export function SiteFeedbackForm({
  source = 'widget',
  compact,
  onSubmitted,
}: SiteFeedbackFormProps) {
  const { user } = useUser();
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [message, setMessage] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const signedInEmail = user?.email || '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await submitSiteFeedback({
        message,
        kind,
        source,
        contactName: contactName.trim() || undefined,
        contactEmail: contactEmail.trim() || signedInEmail || undefined,
      });
      if (!res.ok) {
        showCustomAlert(res.error, 'error');
        return;
      }
      showCustomAlert('Merci — votre message a été transmis à l’équipe.', 'success');
      setMessage('');
      setContactName('');
      setContactEmail('');
      setKind('problem');
      onSubmitted?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label className="text-[10px] font-black uppercase text-slate-500">Type</Label>
        <Select value={kind} onValueChange={(v) => setKind(v as FeedbackKind)}>
          <SelectTrigger className="h-10 rounded-lg bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="problem">Problème / bug</SelectItem>
            <SelectItem value="idea">Idée d’amélioration</SelectItem>
            <SelectItem value="other">Autre</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Label className="text-[10px] font-black uppercase text-slate-500">Message</Label>
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Décrivez le problème ou l’idée…"
          className="min-h-[96px] rounded-lg bg-white text-sm"
          required
        />
      </div>

      {!signedInEmail && (
        <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
          <div className="space-y-1">
            <Label className="text-[10px] font-black uppercase text-slate-500">
              Nom (optionnel)
            </Label>
            <Input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Votre nom"
              className="h-10 rounded-lg bg-white"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] font-black uppercase text-slate-500">
              E-mail (optionnel)
            </Label>
            <Input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="pour vous répondre"
              className="h-10 rounded-lg bg-white"
            />
          </div>
        </div>
      )}

      {signedInEmail && (
        <p className="text-[11px] text-slate-500 font-medium">
          Envoyé en tant que <span className="font-semibold text-slate-700">{signedInEmail}</span>
        </p>
      )}

      <Button
        type="submit"
        disabled={busy}
        className="w-full rounded-xl font-black uppercase text-xs tracking-wider"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
        Envoyer
      </Button>
    </form>
  );
}
