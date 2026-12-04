'use client';

/**
 * Anonymous Firebase sign-in is intentionally disabled.
 * Competition data requires an email/password session so rules can
 * deny world-readable access via the public web API key.
 */
export function initiateAnonymousSignIn(_authInstance: unknown): void {
  // no-op — do not create anonymous sessions
}
