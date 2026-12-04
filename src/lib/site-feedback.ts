'use client';

import { getAuth } from 'firebase/auth';

export type FeedbackKind = 'problem' | 'idea' | 'other';
export type FeedbackSource = 'widget' | 'post_inscription';

export type SubmitSiteFeedbackInput = {
  message: string;
  kind?: FeedbackKind;
  source?: FeedbackSource;
  pagePath?: string;
  contactEmail?: string;
  contactName?: string;
};

export async function submitSiteFeedback(
  input: SubmitSiteFeedbackInput
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const message = (input.message || '').trim();
  if (message.length < 8) {
    return { ok: false, error: 'Décrivez un peu plus (8 caractères minimum).' };
  }

  let idToken: string | undefined;
  try {
    const user = getAuth().currentUser;
    if (user) idToken = await user.getIdToken();
  } catch {
    /* guest OK */
  }

  try {
    const res = await fetch('/api/site-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        kind: input.kind || 'problem',
        source: input.source || 'widget',
        pagePath:
          input.pagePath ||
          (typeof window !== 'undefined' ? window.location.pathname : ''),
        contactEmail: input.contactEmail,
        contactName: input.contactName,
        idToken,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.id) {
      return { ok: false, error: json.error || 'Envoi impossible.' };
    }
    return { ok: true, id: json.id };
  } catch {
    return { ok: false, error: 'Réseau indisponible. Réessayez.' };
  }
}
