'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { Loader2, Save, UserCheck } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { showCustomAlert } from '@/lib/alerts';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const appId = 'swim-meet-app';

/** Optional official tool — not required for swimmer self-registration. */
export function ClubMembersPanel() {
  const db = useFirestore();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!db) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, `artifacts/${appId}/config/members`));
        if (cancelled) return;
        const emails = (snap.data()?.emails || {}) as Record<string, boolean>;
        setText(
          Object.keys(emails)
            .filter((e) => emails[e])
            .sort()
            .join('\n')
        );
      } catch {
        if (!cancelled) setText('');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db]);

  const save = () => {
    if (!db) return;
    setSaving(true);
    const emails: Record<string, boolean> = {};
    text
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
      .forEach((e) => {
        emails[e] = true;
      });
    setDocumentNonBlocking(
      doc(db, `artifacts/${appId}/config/members`),
      { emails, updatedAt: serverTimestamp() },
      { merge: true }
    );
    showCustomAlert(
      `${Object.keys(emails).length} e-mail(s) enregistré(s) (liste optionnelle).`,
      'success'
    );
    setSaving(false);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 shadow-sm md:col-span-2 xl:col-span-3">
      <Label className="text-[10px] font-black text-slate-700 uppercase flex items-center gap-2 tracking-widest">
        <UserCheck className="w-3 h-3" /> Liste optionnelle (outil club)
      </Label>
      <p className="text-xs text-slate-500">
        Optionnel — les nageurs créent leur propre compte avec l’e-mail d’inscription. Cette liste
        n’est plus requise pour synchroniser un profil.
      </p>
      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
      ) : (
        <Textarea
          className="min-h-[120px] bg-white font-mono text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'coach@club.fr\nnageur@email.com'}
        />
      )}
      <Button
        type="button"
        size="sm"
        onClick={save}
        disabled={saving || loading || !db}
        className="self-start"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
        Enregistrer la liste
      </Button>
    </div>
  );
}
