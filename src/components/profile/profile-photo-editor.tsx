'use client';

import { useRef, useState } from 'react';
import { Camera, Loader2, User } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { compressProfilePhotoFile } from '@/lib/profile-photo';
import { showCustomAlert } from '@/lib/alerts';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const appId = 'swim-meet-app';

type ProfilePhotoEditorProps = {
  profileId: string;
  displayName: string;
  photoUrl?: string | null;
  /** Owner or official — when false, display-only. */
  canEdit: boolean;
  size?: 'md' | 'lg';
  className?: string;
  onPhotoChange?: (photoUrl: string | null) => void;
  /** Dark hero (public fiche) vs light card (inscription). */
  tone?: 'dark' | 'light';
};

/**
 * Square face for a swimmer profile. Connected owners (and officials) can
 * upload/replace/remove; guests only see the image or initials.
 */
export function ProfilePhotoEditor({
  profileId,
  displayName,
  photoUrl,
  canEdit,
  size = 'lg',
  className,
  onPhotoChange,
  tone = 'dark',
}: ProfilePhotoEditorProps) {
  const db = useFirestore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [localUrl, setLocalUrl] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const shown = localUrl === undefined ? photoUrl || null : localUrl;
  const sizeCls = size === 'lg' ? 'h-24 w-24 md:h-28 md:w-28' : 'h-20 w-20';
  const borderCls =
    tone === 'dark'
      ? 'border-amber-300/50 bg-slate-800 text-amber-200/70'
      : 'border-emerald-200 bg-white text-slate-400';

  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const persist = async (next: string | null) => {
    if (!db || !profileId) throw new Error('Profil indisponible.');
    await updateDoc(doc(db, `artifacts/${appId}/profiles`, profileId), {
      photoUrl: next || '',
      updatedAt: serverTimestamp(),
    });
    setLocalUrl(next);
    onPhotoChange?.(next);
  };

  const onFile = async (file: File | null) => {
    if (!file || !canEdit) return;
    setBusy(true);
    try {
      const dataUrl = await compressProfilePhotoFile(file);
      await persist(dataUrl);
      showCustomAlert('Photo de profil enregistrée.', 'success');
    } catch (e) {
      console.error('profile photo', e);
      showCustomAlert(
        e instanceof Error ? e.message : 'Impossible d’enregistrer la photo.',
        'error'
      );
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const onRemove = async () => {
    if (!canEdit) return;
    setBusy(true);
    try {
      await persist(null);
      showCustomAlert('Photo retirée.', 'success');
    } catch (e) {
      console.error('profile photo remove', e);
      showCustomAlert('Impossible de retirer la photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col items-start gap-2', className)}>
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-2xl border-2 shadow-xl',
          sizeCls,
          borderCls
        )}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shown}
            alt={displayName}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-2xl md:text-3xl font-black tracking-tight">
            {initials || <User className="h-8 w-8 opacity-50" />}
          </div>
        )}
      </div>

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0] || null)}
          />
          <Button
            type="button"
            size="sm"
            variant={tone === 'dark' ? 'secondary' : 'outline'}
            disabled={busy}
            className={cn(
              'h-8 text-[10px] font-black uppercase tracking-widest gap-1.5',
              tone === 'dark' && 'bg-white/10 text-white border-white/20 hover:bg-white/20'
            )}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            {busy ? 'Envoi…' : shown ? 'Changer la photo' : 'Ajouter une photo'}
          </Button>
          {shown ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRemove()}
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider hover:underline disabled:opacity-50',
                tone === 'dark' ? 'text-slate-300' : 'text-red-600'
              )}
            >
              Retirer
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
