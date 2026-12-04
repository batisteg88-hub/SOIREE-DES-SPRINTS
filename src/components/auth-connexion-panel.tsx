'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { BadgeCheck, KeyRound, Loader2, LogOut, Search, UserPlus, UserRound } from 'lucide-react';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { usePublicRegistrationData } from '@/hooks/use-public-registration-data';
import {
  emailChangePassword,
  emailForgotPassword,
  emailSignIn,
  emailSignOut,
  emailSignUp,
} from '@/firebase/email-auth';
import { showCustomAlert } from '@/lib/alerts';
import { ADD_NEW_TEAM_OPTION, GENDERS_I18N } from '@/lib/constants';
import { cn, normalizeName } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Profile } from '@/types';

type GuestMode = 'login' | 'register' | 'forgot';

type AuthConnexionPanelProps = {
  className?: string;
  compact?: boolean;
  /** Softer chrome when embedded under Inscription (same create/login/claim flow). */
  embedded?: boolean;
  /**
   * Guest form start mode. Standalone /connexion defaults to login;
   * Inscription embedded defaults to register.
   */
  initialGuestMode?: GuestMode;
  /** QR émargement: force login-first copy (not inscription). */
  intent?: 'default' | 'attendance';
};

export function AuthConnexionPanel({
  className,
  compact,
  embedded,
  initialGuestMode,
  intent = 'default',
}: AuthConnexionPanelProps) {
  const {
    auth,
    firebaseUser,
    user,
    isUserLoading,
    isAuthenticated,
    linkedProfile,
    isProfileValidated,
    loadingLinked,
    findProfileByName,
    claimProfile,
  } = useLinkedProfile();

  const { teamNames, handleAddTeam } = usePublicRegistrationData(firebaseUser);

  const attendanceIntent = intent === 'attendance';
  const [guestMode, setGuestMode] = useState<GuestMode>(
    () =>
      initialGuestMode ??
      (attendanceIntent ? 'login' : embedded ? 'register' : 'login')
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [createGender, setCreateGender] = useState<'M' | 'F' | ''>('');
  const [createTeam, setCreateTeam] = useState('none');
  const [newTeamMode, setNewTeamMode] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [createCategory, setCreateCategory] = useState('Étudiant');
  const [candidate, setCandidate] = useState<Profile | null>(null);
  const [offerCreate, setOfferCreate] = useState(false);
  const [searching, setSearching] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [authFormError, setAuthFormError] = useState<string | null>(null);

  const handleLogin = async () => {
    setAuthFormError(null);
    if (!auth) {
      const msg = 'Service de connexion indisponible. Rechargez la page.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'error');
      return;
    }
    if (!email.trim() || !password) {
      const msg = 'Indiquez e-mail et mot de passe.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'warning');
      return;
    }
    setBusy('login');
    try {
      const res = await emailSignIn(auth, email, password);
      if (!res.ok) {
        setAuthFormError(res.error);
        showCustomAlert(res.error, 'error');
        return;
      }
      showCustomAlert('Connexion réussie.', 'success');
      setPassword('');
      setAuthFormError(null);
    } finally {
      setBusy(null);
    }
  };

  const handleRegister = async () => {
    setAuthFormError(null);
    if (!auth) {
      const msg = 'Service de connexion indisponible. Rechargez la page.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'error');
      return;
    }
    if (!email.trim() || !password) {
      const msg = 'Indiquez e-mail et mot de passe.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'warning');
      return;
    }
    if (password !== passwordConfirm) {
      const msg = 'Les mots de passe ne correspondent pas.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'warning');
      return;
    }
    setBusy('register');
    try {
      const res = await emailSignUp(auth, email, password);
      if (!res.ok) {
        setAuthFormError(res.error);
        showCustomAlert(res.error, 'error');
        return;
      }
      showCustomAlert(
        'Compte créé — ouvrez le lien de vérification dans votre e-mail, puis rattachez votre profil.',
        'success'
      );
      setPassword('');
      setPasswordConfirm('');
      setAuthFormError(null);
    } finally {
      setBusy(null);
    }
  };

  const handleForgot = async () => {
    setAuthFormError(null);
    if (!auth) {
      const msg = 'Service de connexion indisponible. Rechargez la page.';
      setAuthFormError(msg);
      showCustomAlert(msg, 'error');
      return;
    }
    setBusy('forgot');
    try {
      const res = await emailForgotPassword(auth, email);
      if (!res.ok) {
        setAuthFormError(res.error);
        showCustomAlert(res.error, 'error');
        return;
      }
      showCustomAlert(
        'Si un compte existe pour cet e-mail, un lien de réinitialisation vient d’être envoyé.',
        'success'
      );
      setGuestMode('login');
      setAuthFormError(null);
    } finally {
      setBusy(null);
    }
  };

  const handleGuestAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (guestMode === 'login') await handleLogin();
    else if (guestMode === 'register') await handleRegister();
    else await handleForgot();
  };

  const handleChangePassword = async () => {
    if (!firebaseUser) return;
    if (newPassword !== newPasswordConfirm) {
      showCustomAlert('Les nouveaux mots de passe ne correspondent pas.', 'warning');
      return;
    }
    setBusy('change');
    try {
      const res = await emailChangePassword(firebaseUser, currentPassword, newPassword);
      if (!res.ok) {
        showCustomAlert(res.error, 'error');
        return;
      }
      showCustomAlert('Mot de passe mis à jour.', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
      setShowChangePassword(false);
    } finally {
      setBusy(null);
    }
  };

  const handleSearch = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      showCustomAlert('Indiquez prénom et nom.', 'warning');
      return;
    }
    setSearching(true);
    setCandidate(null);
    setOfferCreate(false);
    try {
      const found = await findProfileByName(firstName.trim(), lastName.trim());
      if (!found) {
        setOfferCreate(true);
        showCustomAlert(
          'Aucun profil existant — créez votre fiche nageur ci-dessous.',
          'warning'
        );
        return;
      }
      // Status API never returns real uid/email — claimed uses sentinel __claimed__.
      if (found.authUid && found.authUid !== '__claimed__' && found.authUid !== user?.uid) {
        showCustomAlert('Ce profil est déjà lié à un autre compte.', 'error');
        return;
      }
      if (found.authVerified || found.authUid === '__claimed__') {
        // Already synced — user should log in with their linked account (claim API enforces email).
        showCustomAlert(
          'Profil déjà synchronisé — utilisez la connexion avec votre e-mail lié.',
          'warning'
        );
      }
      setOfferCreate(false);
      setCandidate(found);
    } finally {
      setSearching(false);
    }
  };

  const handleClaim = async () => {
    if (!candidate) return;
    setBusy('claim');
    try {
      const res = await claimProfile(candidate.id, {
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        name: candidate.name,
        team: candidate.team,
        gender: candidate.gender,
        category: candidate.category,
        bestTimes: candidate.bestTimes,
      });
      if (!res.ok) {
        showCustomAlert(res.error || 'Impossible de rattacher le profil.', 'error');
        return;
      }
      showCustomAlert(
        (candidate.email || '').trim()
          ? 'Profil rattaché et validé.'
          : 'Profil synchronisé — e-mail enregistré sur votre fiche.',
        'success'
      );
      setCandidate(null);
      setOfferCreate(false);
    } finally {
      setBusy(null);
    }
  };

  const onCreateTeamSelectChange = (value: string) => {
    if (value === ADD_NEW_TEAM_OPTION) {
      setNewTeamMode(true);
      setNewTeamName('');
      setCreateTeam(value);
      return;
    }
    setNewTeamMode(false);
    setNewTeamName('');
    setCreateTeam(value);
  };

  const handleCreateProfile = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      showCustomAlert('Indiquez prénom et nom.', 'warning');
      return;
    }
    if (createGender !== 'M' && createGender !== 'F') {
      showCustomAlert('Indiquez le genre (Messieurs / Dames).', 'warning');
      return;
    }
    if (createTeam === ADD_NEW_TEAM_OPTION && !newTeamName.trim()) {
      showCustomAlert('Indiquez le nom de la nouvelle équipe.', 'warning');
      return;
    }
    const profileId = normalizeName(
      `${lastName.trim().toUpperCase()} ${firstName.trim()}`.trim()
    );
    setBusy('create');
    try {
      let teamToSubmit = createTeam;
      if (createTeam === ADD_NEW_TEAM_OPTION) {
        const result = await handleAddTeam(newTeamName.trim());
        if (!result.success) {
          showCustomAlert("La nouvelle équipe n'a pas pu être créée.", 'error');
          return;
        }
        teamToSubmit = result.name;
        setCreateTeam(result.name);
        setNewTeamMode(false);
        setNewTeamName('');
      }
      if (!teamToSubmit || teamToSubmit === 'none') {
        teamToSubmit = 'Indépendant';
      }

      const res = await claimProfile(profileId, {
        firstName: firstName.trim(),
        lastName: lastName.trim().toUpperCase(),
        name: `${lastName.trim().toUpperCase()} ${firstName.trim()}`.trim(),
        team: teamToSubmit,
        gender: createGender,
        category: createCategory.trim() || 'Étudiant',
      });
      if (!res.ok) {
        showCustomAlert(res.error || 'Impossible de créer le profil.', 'error');
        return;
      }
      showCustomAlert('Profil nageur créé et lié à votre compte.', 'success');
      setOfferCreate(false);
      setCandidate(null);
      setCreateTeam('none');
      setNewTeamMode(false);
      setNewTeamName('');
    } finally {
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    setBusy('signout');
    try {
      await emailSignOut(auth);
      setCandidate(null);
      setShowChangePassword(false);
    } finally {
      setBusy(null);
    }
  };

  if (isUserLoading || (isAuthenticated && loadingLinked)) {
    return (
      <div
        className={cn(
          'rounded-3xl border border-white/10 bg-white/5 p-8 flex items-center justify-center gap-2 text-slate-400',
          className
        )}
      >
        <Loader2 className="w-5 h-5 animate-spin" />
        Chargement…
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-3xl border border-slate-200 bg-white shadow-xl overflow-hidden',
        compact && 'shadow-md',
        className
      )}
    >
      <div
        className={cn(
          'px-6 py-5',
          embedded ? 'bg-slate-100 border-b border-slate-200 text-slate-900' : 'bg-slate-900 text-white'
        )}
      >
        {!embedded && (
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/90 mb-1">
            {attendanceIntent ? 'Émargement' : 'Connexion nageur'}
          </p>
        )}
        <h3
          className={cn(
            'text-xl md:text-2xl font-black uppercase tracking-tight',
            embedded && 'text-slate-800'
          )}
        >
          {isProfileValidated
            ? 'Profil validé'
            : isAuthenticated
              ? 'Profil nageur'
              : guestMode === 'register'
                ? 'Créer un compte'
                : guestMode === 'forgot'
                  ? 'Mot de passe oublié'
                  : attendanceIntent
                    ? 'Connexion pour émarger'
                    : 'Se connecter'}
        </h3>
        <p
          className={cn(
            'text-sm mt-1 font-medium',
            embedded ? 'text-slate-600' : 'text-slate-400'
          )}
        >
          {embedded
            ? 'Compte e-mail → rattacher un profil existant, en créer un, ou se connecter si déjà sync.'
            : attendanceIntent && guestMode === 'login'
              ? 'Connectez-vous pour valider votre présence. Pas encore de compte ? Créez-en un ci-dessous.'
              : guestMode === 'register'
                ? 'Créez un compte e-mail, puis rattachez un profil existant ou ouvrez votre fiche nageur.'
                : guestMode === 'forgot'
                  ? 'Indiquez votre e-mail pour recevoir un lien de réinitialisation.'
                  : 'Connectez-vous avec votre e-mail. Pas encore de compte ? Créez-en un ci-dessous.'}
        </p>
      </div>

      <div className="p-6 space-y-5">
        {!isAuthenticated ? (
          <form className="space-y-4" onSubmit={handleGuestAuthSubmit} noValidate>
            <div className="space-y-1">
              <Label className="text-[10px] font-black uppercase text-slate-500">E-mail</Label>
              <Input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setAuthFormError(null);
                }}
                placeholder="nageur@email.com"
                required
              />
            </div>

            {guestMode !== 'forgot' && (
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-500">
                  Mot de passe
                </Label>
                <Input
                  type="password"
                  autoComplete={guestMode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setAuthFormError(null);
                  }}
                  placeholder="8 caractères minimum"
                  required
                />
              </div>
            )}

            {guestMode === 'register' && (
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-500">
                  Confirmer le mot de passe
                </Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirm}
                  onChange={(e) => {
                    setPasswordConfirm(e.target.value);
                    setAuthFormError(null);
                  }}
                  required
                />
              </div>
            )}

            {authFormError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800"
              >
                {authFormError}
              </p>
            )}

            {guestMode === 'login' && (
              <Button
                type="submit"
                disabled={!!busy}
                className="w-full h-12 rounded-2xl font-black uppercase tracking-wider"
              >
                {busy === 'login' ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Se connecter
              </Button>
            )}
            {guestMode === 'register' && (
              <Button
                type="submit"
                disabled={!!busy}
                className="w-full h-12 rounded-2xl font-black uppercase tracking-wider"
              >
                {busy === 'register' ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Créer mon compte
              </Button>
            )}
            {guestMode === 'forgot' && (
              <Button
                type="submit"
                disabled={!!busy}
                className="w-full h-12 rounded-2xl font-black uppercase tracking-wider"
              >
                {busy === 'forgot' ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Envoyer le lien de réinitialisation
              </Button>
            )}

            {guestMode === 'login' && (
              <Button
                type="button"
                variant="outline"
                className="w-full h-11 rounded-2xl font-black uppercase tracking-wider text-[11px]"
                onClick={() => {
                  setGuestMode('register');
                  setAuthFormError(null);
                }}
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Créer un compte
              </Button>
            )}

            <div className="flex flex-wrap gap-x-4 gap-y-1 justify-center text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {guestMode !== 'login' && (
                <button
                  type="button"
                  className="hover:text-slate-800"
                  onClick={() => {
                    setGuestMode('login');
                    setAuthFormError(null);
                  }}
                >
                  Déjà un compte ? Se connecter
                </button>
              )}
              {guestMode === 'forgot' && (
                <button
                  type="button"
                  className="hover:text-slate-800"
                  onClick={() => {
                    setGuestMode('register');
                    setAuthFormError(null);
                  }}
                >
                  Créer un compte
                </button>
              )}
              {guestMode !== 'forgot' && (
                <button
                  type="button"
                  className="hover:text-slate-800"
                  onClick={() => {
                    setGuestMode('forgot');
                    setAuthFormError(null);
                  }}
                >
                  Mot de passe oublié
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 rounded-2xl bg-slate-50 border border-slate-100 p-4">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Compte</p>
                <p className="font-bold text-slate-800 truncate">{user?.email || user?.uid}</p>
                <p className="text-xs text-slate-500 mt-0.5">Via e-mail / mot de passe</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                disabled={busy === 'signout'}
                className="shrink-0 text-slate-500"
              >
                {busy === 'signout' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setShowChangePassword((v) => !v)}
              className="w-full rounded-xl font-black uppercase text-xs tracking-wider"
            >
              <KeyRound className="w-4 h-4 mr-2" />
              {showChangePassword ? 'Masquer le changement de MDP' : 'Changer mon mot de passe'}
            </Button>

            {showChangePassword && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-500">
                    Mot de passe actuel
                  </Label>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-500">
                    Nouveau mot de passe
                  </Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="8 caractères minimum"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-500">
                    Confirmer le nouveau
                  </Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={newPasswordConfirm}
                    onChange={(e) => setNewPasswordConfirm(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  onClick={handleChangePassword}
                  disabled={busy === 'change'}
                  className="w-full rounded-xl font-black uppercase text-xs tracking-wider"
                >
                  {busy === 'change' ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Enregistrer le nouveau mot de passe
                </Button>
              </div>
            )}

            {isProfileValidated && linkedProfile ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 font-black uppercase text-xs tracking-widest">
                  <BadgeCheck className="w-4 h-4" /> Profil validé
                </div>
                <p className="font-black text-slate-900 uppercase tracking-tight text-lg">
                  {linkedProfile.name || `${linkedProfile.lastName} ${linkedProfile.firstName}`}
                </p>
                {linkedProfile.team && (
                  <p className="text-sm text-slate-600 font-medium">{linkedProfile.team}</p>
                )}
                <Button asChild className="w-full rounded-xl font-black uppercase text-xs tracking-wider">
                  <Link href={`/nageurs/${encodeURIComponent(linkedProfile.id)}`}>
                    <UserRound className="w-4 h-4 mr-2" /> Voir ma fiche
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-600 font-medium">
                  Déjà nagé ici ? Cherchez votre fiche. Première fois ? Cherchez aussi — si rien
                  n’existe, on créera votre profil avec{' '}
                  <span className="font-semibold text-slate-800">
                    {user?.email || 'votre e-mail'}
                  </span>
                  .
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-slate-500">Nom</Label>
                    <Input
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value.toUpperCase());
                        setOfferCreate(false);
                        setCandidate(null);
                      }}
                      placeholder="NOM"
                      className="uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-slate-500">Prénom</Label>
                    <Input
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        setOfferCreate(false);
                        setCandidate(null);
                      }}
                      placeholder="Prénom"
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={handleSearch}
                  disabled={searching}
                  variant="outline"
                  className="w-full rounded-xl font-black uppercase text-xs tracking-wider"
                >
                  {searching ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <Search className="w-4 h-4 mr-2" />
                  )}
                  Chercher mon profil
                </Button>
                {!offerCreate && !candidate && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full rounded-xl font-black uppercase text-[11px] tracking-wider text-sky-700"
                    onClick={() => {
                      if (!firstName.trim() || !lastName.trim()) {
                        showCustomAlert('Indiquez prénom et nom.', 'warning');
                        return;
                      }
                      setCandidate(null);
                      setOfferCreate(true);
                    }}
                  >
                    <UserPlus className="w-4 h-4 mr-2" />
                    Première fois — créer mon profil
                  </Button>
                )}

                {candidate && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                    <p className="font-black text-slate-900 uppercase tracking-tight">
                      {candidate.name || `${candidate.lastName} ${candidate.firstName}`}
                    </p>
                    <p className="text-sm text-slate-600">
                      {candidate.team || 'Indépendant'} · {candidate.category || '—'}
                    </p>
                    <Button
                      type="button"
                      onClick={handleClaim}
                      disabled={busy === 'claim'}
                      className="w-full rounded-xl font-black uppercase text-xs tracking-wider bg-emerald-600 hover:bg-emerald-700"
                    >
                      {busy === 'claim' ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <BadgeCheck className="w-4 h-4 mr-2" />
                      )}
                      Confirmer le rattachement
                    </Button>
                  </div>
                )}

                {offerCreate && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 space-y-3">
                    <p className="text-xs font-black uppercase tracking-widest text-sky-800">
                      Créer mon profil nageur
                    </p>
                    <p className="text-sm text-sky-900 font-medium">
                      {lastName.trim().toUpperCase()} {firstName.trim()} — aucune fiche trouvée.
                      On crée votre profil et on le synchronise avec{' '}
                      <strong>{user?.email || 'votre e-mail'}</strong>.
                    </p>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-slate-500">
                        Genre
                      </Label>
                      <Select
                        value={createGender || undefined}
                        onValueChange={(v) => setCreateGender(v as 'M' | 'F')}
                      >
                        <SelectTrigger className="h-11 rounded-lg bg-white">
                          <SelectValue placeholder="Messieurs / Dames" />
                        </SelectTrigger>
                        <SelectContent>
                          {GENDERS_I18N.map((g) => (
                            <SelectItem key={g.value} value={g.value}>
                              {g.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-slate-500">
                        Catégorie
                      </Label>
                      <Select value={createCategory} onValueChange={setCreateCategory}>
                        <SelectTrigger className="h-11 rounded-lg bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Étudiant">Étudiant</SelectItem>
                          <SelectItem value="Personnel">Personnel</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-slate-500">
                        Équipe (optionnel)
                      </Label>
                      <Select value={createTeam} onValueChange={onCreateTeamSelectChange}>
                        <SelectTrigger className="h-11 rounded-lg bg-white">
                          <SelectValue placeholder="Choisir ou créer…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">-- Sans équipe / Indépendant --</SelectItem>
                          {teamNames.map((t) => (
                            <SelectItem key={t} value={t}>
                              {t}
                            </SelectItem>
                          ))}
                          <SelectItem
                            value={ADD_NEW_TEAM_OPTION}
                            className="font-bold text-blue-600"
                          >
                            … ou créer une nouvelle équipe
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      {newTeamMode && (
                        <div className="pt-2 space-y-1 animate-in fade-in">
                          <Label className="text-[10px] font-black uppercase text-slate-500">
                            Nom de la nouvelle équipe
                          </Label>
                          <Input
                            autoFocus
                            value={newTeamName}
                            onChange={(e) => setNewTeamName(e.target.value)}
                            placeholder="Nom de l'équipe…"
                            className="h-11 rounded-lg bg-white"
                          />
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      onClick={handleCreateProfile}
                      disabled={busy === 'create'}
                      className="w-full rounded-xl font-black uppercase text-xs tracking-wider"
                    >
                      {busy === 'create' ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <UserPlus className="w-4 h-4 mr-2" />
                      )}
                      Créer mon profil
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!compact && (
          <p className="text-[11px] text-slate-400 text-center">
            Votre e-mail de connexion est enregistré sur la fiche nageur (création ou
            rattachement).
          </p>
        )}
      </div>
    </div>
  );
}
