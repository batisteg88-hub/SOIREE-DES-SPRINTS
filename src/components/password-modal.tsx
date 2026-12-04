'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { useAuth } from '@/firebase';

type PasswordModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function PasswordModal({ isOpen, onClose, onSuccess }: PasswordModalProps) {
  const auth = useAuth();
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPwd('');
    setErr('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        setPwd('');
        setErr('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleValidate = async () => {
    setBusy(true);
    setErr('');
    try {
      const user = auth?.currentUser;
      if (!user || user.isAnonymous) {
        setErr('Connectez-vous d’abord via Profil / Connexion (compte e-mail).');
        return;
      }
      const idToken = await user.getIdToken(true);
      const res = await fetch('/api/official/unlock', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code: pwd, idToken }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        warning?: string;
      };
      if (!res.ok || !data.ok) {
        setErr(
          data.error ||
            (res.status === 502 || res.status === 504
              ? 'Serveur indisponible — réessayez dans un instant.'
              : res.status === 503
                ? 'Secrets serveur manquants (OFFICIAL_CODE / session / e-mails officiels).'
                : 'Code incorrect')
        );
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      onSuccess();
      onClose();
      setPwd('');
      setErr('');
    } catch {
      setErr('Impossible de vérifier le code (réseau).');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = () => {
    onClose();
    setPwd('');
    setErr('');
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-access-title"
      data-testid="official-password-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={panelRef}
        className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm animate-in fade-in zoom-in duration-200 relative z-[201]"
        data-testid="official-password-panel"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between mb-4">
          <h3 id="official-access-title" className="font-bold text-lg">
            Accès Officiel
          </h3>
          <button type="button" onClick={handleClose} aria-label="Fermer">
            <X className="w-5 h-5 text-gray-400" />
          </button>
        </div>
        <p className="text-sm text-gray-600 mb-4">
          Connectez un compte e-mail (Profil), puis entrez le code officiel.
          Seuls les comptes élevés dans la liste des officiels peuvent gérer la
          compétition.
        </p>
        <input
          ref={inputRef}
          type="password"
          value={pwd}
          onChange={(e) => setPwd(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !busy && void handleValidate()}
          className="w-full border p-3 rounded-lg mb-2 text-base"
          placeholder="Code..."
          autoFocus
          autoComplete="off"
          data-testid="official-password-input"
        />
        {err && <p className="text-red-500 text-xs mb-2">{err}</p>}
        <button
          type="button"
          onClick={() => void handleValidate()}
          disabled={busy}
          className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-semibold disabled:opacity-60 flex items-center justify-center gap-2"
          data-testid="official-password-submit"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Valider
        </button>
      </div>
    </div>
  );
}
