import type { User } from 'firebase/auth';

/** Email/password Firebase user (not anonymous). */
export function isPasswordFirebaseUser(
  user: User | null | undefined
): user is User {
  return !!user && !user.isAnonymous;
}
