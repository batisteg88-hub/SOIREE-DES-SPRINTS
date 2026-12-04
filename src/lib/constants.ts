
// App Constants
export const GENDERS = ["M", "F"] as const;
/** Display labels for competition categories (stored codes stay M / F / X). */
export const GENDERS_I18N = [
  { value: "M", label: "Messieurs" },
  { value: "F", label: "Dames" },
] as const;

export const RELAY_GENDERS = ["M", "F", "X"] as const;
export const RELAY_GENDERS_I18N = [
  { value: "M", label: "Messieurs" },
  { value: "F", label: "Dames" },
  { value: "X", label: "Mixte" },
] as const;

export function genderLabel(code: string | undefined | null): string {
  if (code === "M") return "Messieurs";
  if (code === "F") return "Dames";
  if (code === "X") return "Mixte";
  return code || "";
}


export const ADD_NEW_TEAM_OPTION = 'AJOUTER_NOUVELLE_EQUIPE_ID';
export const ADD_NEW_EVENT_OPTION = 'AJOUTER_NOUVELLE_EPREUVE_ID';

// Default Data (Fallback for in-memory store)
export const INITIAL_TEAMS = ["Team A - Sciences", "Team B - Lettres", "Team C - Droit", "Team D - STAPS", "VECA", "MINES", "Hubert"];

export const STANDARD_EVENTS = [
    "25m Papillon", "25m Dos", "25m Brasse", "25m Crawl",
    "50m Papillon", "50m Dos", "50m Brasse", "50m Crawl"
];

export const INITIAL_EVENTS = [
    ...STANDARD_EVENTS,
    "Relais 4x50m Nage Libre", 
    "Relais 4x50m 4 Nages"
];

// Sample data for demo purposes if the database is empty
export const INITIAL_SWIMMERS_SAMPLE = [
    { category: "Étudiant", team: "Team A - Sciences", gender: "M", event: "50m Crawl", entryTime: "24.50", status: "registered", name: "Maxime Dubois" },
    { category: "Personnel", team: "Team B - Lettres", gender: "M", event: "50m Crawl", entryTime: "23.90", status: "registered", name: "Lucas Perrin" },
    { category: "Étudiant", team: "Team A - Sciences", gender: "M", event: "50m Crawl", entryTime: "25.00", status: "registered", name: "Hugo Morel" },
    { category: "Étudiant", team: "Team D - STAPS", gender: "F", event: "50m Crawl", entryTime: "27.00", status: "registered", name: "Camille Petit" },
    { category: "Personnel", team: "Team A - Sciences", gender: "F", event: "50m Crawl", entryTime: "29.80", status: "registered", name: "Léa Leroy" },
    { category: "Étudiant", team: "Team B - Lettres", gender: "M", event: "50m Brasse", entryTime: "38.50", status: "registered", name: "Charlie Durand" },
    { category: "Étudiant", team: "Team D - STAPS", gender: "F", event: "25m Papillon", entryTime: "29.00", status: "registered", name: "Diana Prince" },
    { category: "Personnel", team: "Team B - Lettres", gender: "M", event: "25m Papillon", entryTime: "26.55", status: "registered", name: "Romain V. Papillon" },
    { category: "Personnel", team: "Team A - Sciences", gender: "M", event: "25m Dos", entryTime: "32.10", status: "registered", name: "Bob Dupont" }
] as const;
