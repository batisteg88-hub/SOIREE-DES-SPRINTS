/**
 * @fileoverview This file initializes the Genkit AI singleton.
 */
import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';

// Local/publish: set GEMINI_API_KEY via Cursor app secrets (or env). No key ships in source.
const apiKey = process.env.GEMINI_API_KEY;

export const ai = genkit({
  plugins: [
    googleAI(apiKey ? { apiKey } : undefined),
  ],
});
