
'use server';

/**
 * @fileOverview Flow to generate a summary of the swim meet.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const RecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  team: z.string(),
  gender: z.enum(['M' as const, 'F' as const, 'X' as const]),
  event: z.string(),
  entryTime: z.string(),
  category: z.string(),
  status: z.enum(['registered' as const, 'dq' as const, 'dns' as const]),
  finalTimeStr: z.string(),
  finalTimeSec: z.number(),
  points: z.number(),
});

const GenerateSummaryInputSchema = z.object({
  records: z
    .array(RecordSchema)
    .describe(
      'List of all the new records set during the competition. One for each event/gender combination.'
    ),
  participantCount: z
    .number()
    .describe('The total number of unique participants in the competition.'),
});
type GenerateSummaryInput = z.infer<typeof GenerateSummaryInputSchema>;

const GenerateSummaryOutputSchema = z.object({
  report: z.string().describe('The full competition summary report, formatted in HTML.'),
});
type GenerateSummaryOutput = z.infer<typeof GenerateSummaryOutputSchema>;

export async function generateSummary(
  input: GenerateSummaryInput
): Promise<GenerateSummaryOutput> {
  const { cookies } = await import('next/headers');
  const {
    OFFICIAL_COOKIE,
    parseOfficialSessionCookie,
  } = await import('@/lib/official-session');
  const { isUidOfficial, getFirebaseAdminApp } = await import(
    '@/lib/firebase-admin'
  );
  const jar = await cookies();
  const session = await parseOfficialSessionCookie(
    jar.get(OFFICIAL_COOKIE)?.value
  );
  if (!session) {
    throw new Error('Accès officiel requis pour générer le bilan.');
  }
  if (!getFirebaseAdminApp()) {
    throw new Error('Service Firebase Admin indisponible — bilan refusé.');
  }
  const roleOk = await isUidOfficial(session.uid);
  if (!roleOk) {
    throw new Error('Rôle officiel Firebase requis pour générer le bilan.');
  }
  return generateSummaryFlow(input);
}

const generateSummaryFlow = ai.defineFlow(
  {
    name: 'generateSummaryFlow',
    inputSchema: GenerateSummaryInputSchema,
    outputSchema: GenerateSummaryOutputSchema,
  },
  async (input) => {
    
    const {output} = await ai.generate({
      model: 'googleai/gemini-1.5-flash',
      prompt: `
        Tu es l'assistant de communication pour la compétition de natation "Les Océanautes".
        Génère un bilan de la soirée au format HTML.
        
        Le bilan doit contenir :
        1.  Un titre principal : <h2>Bilan de la compétition "Les Océanautes"</h2>
        2.  Une section de remerciements (<h2>Remerciements</h2>) dans un paragraphe <p>, remerciant les ${input.participantCount} participants et les bénévoles pour leur esprit sportif.
        3.  Un résumé sportif (<h2>Bilan Sportif</h2>) dans un paragraphe <p>.
        4.  Un tableau HTML des records (<h2>Records de la Soirée</h2>) avec les colonnes "Épreuve", "Temps", "Nageur", et "Catégorie".
            - Le tableau doit avoir la classe CSS: class="min-w-full divide-y divide-gray-200"
            - Utilise les données suivantes pour remplir le tableau :
              ${input.records.map(r => `
                - Épreuve: ${r.event}
                - Temps: ${r.finalTimeStr}
                - Nageur: ${r.name}
                - Catégorie: ${r.category}
              `).join('')}
        5.  Une section "Les stars de la soirée" (<h3>) qui met en avant quelques nageurs des records.

        Toute la sortie doit être une unique chaîne de caractères HTML.
      `,
      output: {
        format: 'json',
        schema: GenerateSummaryOutputSchema,
      },
      config: {
        temperature: 0.5,
      }
    });

    const { sanitizeSummaryHtml } = await import('@/lib/sanitize-html');
    if (!output?.report) {
      return { report: "Erreur: Le modèle n'a pas pu générer de bilan." };
    }
    return { report: sanitizeSummaryHtml(output.report) };
  }
);
