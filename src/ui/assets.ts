/**
 * Chemins des ressources graphiques locales (public/assets/secur-quiz/).
 *
 * Toujours construits sur `import.meta.env.BASE_URL` : sous GitHub Pages
 * l'application est servie depuis un sous-répertoire (/secur-quizz-ch/),
 * où un chemin absolu « /assets/… » viserait la racine du domaine et
 * renverrait une 404. Aucun CDN : tout est dans le dépôt et précaché par
 * le service worker.
 */
export const ASSET_BASE = `${import.meta.env.BASE_URL}assets/secur-quiz/`;

export const asset = (path: string): string => `${ASSET_BASE}${path}`;

/** Identifiants présents dans icons/sprite.svg — vérifiés par tests/assets.test.ts. */
export const ICONS = [
  'home',
  'intervention',
  'catastrophe',
  'flashcards',
  'practice',
  'scope',
  'progress',
  'groups',
  'formateur',
  'profile',
  'offline',
  'sync',
  'lock',
  'calendar',
  'debrief',
  'check',
  'review',
  'zoom-in',
  'zoom-out',
  'recenter',
  'rotate',
  'airway',
  'breathing',
  'circulation',
  'disability',
  'exposure',
  'methane',
  'start',
  'pma',
  'tracer',
  'export',
  'help',
] as const;

export type IconName = (typeof ICONS)[number];

/**
 * Illustrations de terrain. Générées par IA pour SECUR-QUIZ : elles
 * illustrent un contexte, elles ne documentent ni un matériel ni une
 * doctrine. Chaque photo existe en 400 et 800 px de large.
 */
export const PHOTOS = {
  intervention: {
    file: 'intervention-routiere',
    alt: "Équipe de secours prenant en charge une victime au bord d'une route de montagne",
  },
  pma: {
    file: 'poste-medical-avance',
    alt: 'Tente de poste médical avancé avec brancards déployés sur une prairie',
  },
  alpin: {
    file: 'secours-alpin',
    alt: "Deux secouristes s'avançant vers un hélicoptère posé en altitude",
  },
  monitorage: {
    file: 'materiel-monitorage',
    alt: 'Moniteur portable et trois électrodes rouge, jaune et verte',
  },
} as const;

export type PhotoName = keyof typeof PHOTOS;

export function photoSources(name: PhotoName) {
  const { file } = PHOTOS[name];
  return {
    src: asset(`photos/${file}-800.webp`),
    srcSet: `${asset(`photos/${file}-400.webp`)} 400w, ${asset(`photos/${file}-800.webp`)} 800w`,
  };
}
