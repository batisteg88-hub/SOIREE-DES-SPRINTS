'use client';

import {
  Auth,
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { firebaseAuthErrorMessage, isStrongPassword } from '@/lib/auth-errors';

export type AuthActionResult = { ok: true } | { ok: false; error: string };

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function sendVerificationQuietly(user: User | null): Promise<void> {
  if (!user || user.emailVerified) return;
  try {
    await sendEmailVerification(user);
  } catch {
    // Non-blocking: claim APIs still require verified email.
  }
}

/** Free email/password signup for swimmers claiming their own profile. */
export async function emailSignUp(
  auth: Auth,
  email: string,
  password: string
): Promise<AuthActionResult> {
  if (!isStrongPassword(password)) {
    return { ok: false, error: 'Mot de passe trop faible (8 caractères minimum).' };
  }
  const normalized = normalizeEmail(email);
  try {
    const cred = await createUserWithEmailAndPassword(auth, normalized, password);
    await sendVerificationQuietly(cred.user);
    return { ok: true };
  } catch (e) {
    const code =
      typeof e === 'object' && e && 'code' in e ? String((e as { code?: string }).code || '') : '';
    if (code === 'auth/email-already-in-use') {
      try {
        await signInWithEmailAndPassword(auth, normalized, password);
        await sendVerificationQuietly(auth.currentUser);
        return { ok: true };
      } catch (e2) {
        return { ok: false, error: firebaseAuthErrorMessage(e2) };
      }
    }
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}

/** Resend Firebase verification mail (claim requires emailVerified). */
export async function emailResendVerification(user: User): Promise<AuthActionResult> {
  if (user.emailVerified) {
    return { ok: true };
  }
  try {
    await sendEmailVerification(user);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}

async function refineInvalidCredentialMessage(email: string): Promise<string | null> {
  try {
    const res = await fetch('/api/auth-email-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      exists?: boolean;
      hasPassword?: boolean;
    };
    if (!json.ok) return null;
    if (!json.exists) {
      return 'Aucun compte pour cet e-mail. Créez un compte ou vérifiez l’adresse.';
    }
    if (!json.hasPassword) {
      return 'Ce compte n’a pas de mot de passe e-mail. Utilisez « Créer un compte » ou réinitialisez le mot de passe.';
    }
    return 'Mot de passe incorrect.';
  } catch {
    return null;
  }
}

function isAmbiguousCredentialError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error && 'code' in error
      ? String((error as { code?: string }).code || '')
      : '';
  return (
    code === 'auth/invalid-credential' ||
    code === 'auth/invalid-login-credentials' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  );
}

export async function emailSignIn(
  auth: Auth,
  email: string,
  password: string
): Promise<AuthActionResult> {
  const normalized = normalizeEmail(email);
  try {
    await signInWithEmailAndPassword(auth, normalized, password);
    return { ok: true };
  } catch (e) {
    if (isAmbiguousCredentialError(e)) {
      const refined = await refineInvalidCredentialMessage(normalized);
      if (refined) return { ok: false, error: refined };
    }
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}

export async function emailForgotPassword(auth: Auth, email: string): Promise<AuthActionResult> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return { ok: false, error: 'Indiquez votre e-mail.' };
  }
  try {
    await sendPasswordResetEmail(auth, normalized);
    return { ok: true };
  } catch (e) {
    const code =
      typeof e === 'object' && e && 'code' in e ? String((e as { code?: string }).code || '') : '';
    if (code === 'auth/user-not-found' || code === 'auth/invalid-email') {
      if (code === 'auth/invalid-email') {
        return { ok: false, error: 'Adresse e-mail invalide.' };
      }
      return { ok: true };
    }
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}

export async function emailChangePassword(
  user: User,
  currentPassword: string,
  newPassword: string
): Promise<AuthActionResult> {
  if (!user.email) {
    return { ok: false, error: 'Compte sans e-mail — impossible de changer le mot de passe.' };
  }
  if (!isStrongPassword(newPassword)) {
    return { ok: false, error: 'Nouveau mot de passe trop faible (8 caractères minimum).' };
  }
  if (currentPassword === newPassword) {
    return { ok: false, error: 'Le nouveau mot de passe doit être différent.' };
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}

export async function emailSignOut(auth: Auth): Promise<AuthActionResult> {
  try {
    await signOut(auth);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: firebaseAuthErrorMessage(e) };
  }
}
