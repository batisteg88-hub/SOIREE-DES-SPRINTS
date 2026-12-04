/** Map Firebase Auth error codes to short French messages. */
export function firebaseAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error && 'code' in error
      ? String((error as { code?: string }).code || '')
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'Cet e-mail est déjà utilisé.';
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/weak-password':
      return 'Mot de passe trop faible (8 caractères minimum).';
    case 'auth/user-not-found':
      return 'Aucun compte pour cet e-mail. Créez un compte ou vérifiez l’adresse.';
    case 'auth/wrong-password':
      return 'Mot de passe incorrect.';
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      // Prefer refineInvalidCredentialMessage in emailSignIn; this is the fallback.
      return 'E-mail ou mot de passe incorrect.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez plus tard.';
    case 'auth/network-request-failed':
      return 'Problème réseau. Vérifiez votre connexion.';
    case 'auth/requires-recent-login':
      return 'Reconnectez-vous avant de changer le mot de passe.';
    case 'auth/missing-password':
      return 'Indiquez un mot de passe.';
    case 'auth/operation-not-allowed':
      return 'La connexion e-mail/mot de passe n’est pas activée sur Firebase.';
    case 'auth/unauthorized-domain':
      return 'Ce domaine n’est pas autorisé pour la connexion Firebase (Console → Authentication → Settings → Authorized domains).';
    case 'auth/user-disabled':
      return 'Ce compte est désactivé.';
    case 'auth/internal-error':
      return 'Erreur Firebase. Réessayez dans un instant.';
    default:
      return code
        ? `Connexion impossible (${code}). Réessayez.`
        : 'Une erreur est survenue. Réessayez.';
  }
}

export function isStrongPassword(password: string): boolean {
  return password.length >= 8;
}
