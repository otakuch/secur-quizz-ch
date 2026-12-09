import type { Flashcard } from './flashcards';

/**
 * FAMILLES DE CARTES
 *
 * Chaque famille correspond à un temps réel de la prise en charge, pas à une
 * catégorie décorative : un secouriste qui reconnaît « Circulation » sait déjà
 * de quoi la carte va parler avant de l'avoir lue.
 *
 * La famille est dérivée des domaines déjà tagués sur la question — aucune
 * donnée nouvelle à saisir, et le classement suit le contenu.
 */

export type FamilyId =
  | 'airway'
  | 'breathing'
  | 'circulation'
  | 'disability'
  | 'exposure'
  | 'methane'
  | 'triage'
  | 'pma'
  | 'tracer'
  | 'general';

export interface Family {
  id: FamilyId;
  label: string;
  /** Jeton CSS : la couleur vit dans la feuille de style, pas ici. */
  token: string;
}

export const FAMILIES: Record<FamilyId, Family> = {
  airway: { id: 'airway', label: 'Airway', token: '--family-airway' },
  breathing: { id: 'breathing', label: 'Breathing', token: '--family-breathing' },
  circulation: { id: 'circulation', label: 'Circulation', token: '--family-circulation' },
  disability: { id: 'disability', label: 'Disability', token: '--family-disability' },
  exposure: { id: 'exposure', label: 'Exposure', token: '--family-exposure' },
  methane: { id: 'methane', label: 'METHANE', token: '--family-methane' },
  triage: { id: 'triage', label: 'Triage START', token: '--family-triage' },
  pma: { id: 'pma', label: 'PMA', token: '--family-pma' },
  tracer: { id: 'tracer', label: 'TRACER', token: '--family-tracer' },
  general: { id: 'general', label: 'Doctrine', token: '--family-general' },
};

/**
 * Ordre d'évaluation volontaire : les domaines d'organisation (METHANE,
 * triage, PMA) l'emportent sur les domaines cliniques. Une question de triage
 * qui mentionne une hémorragie reste une question de triage.
 */
const DOMAIN_TO_FAMILY: [RegExp, FamilyId][] = [
  [/methane/, 'methane'],
  [/tracer/, 'tracer'],
  [/^algorithme-start|triage-imv|triage-pediatrique/, 'triage'],
  [/pma/, 'pma'],
  [/airway|spo/, 'airway'],
  [/inhalation|fumee|brulure/, 'breathing'],
  [/hemorragie|abcde|reanimation|cardio/, 'circulation'],
  [/psychologique|ethique|consentement/, 'disability'],
  [/traumatologie|immobilisation|naca/, 'exposure'],
];

export function familyOf(card: Pick<Flashcard, 'domains'>): Family {
  for (const [pattern, id] of DOMAIN_TO_FAMILY) {
    if (card.domains.some((d) => pattern.test(d))) return FAMILIES[id];
  }
  return FAMILIES.general;
}

/**
 * NIVEAU COGNITIF
 *
 * Décrit ce que la carte demande, pas sa difficulté ni une quelconque rareté :
 * il n'y a rien à collectionner ici.
 *
 * — Fondamental : restituer un repère (valeur seuil, ordre d'un protocole).
 * — Application : appliquer une règle à un patient donné.
 * — Situation complexe : arbitrer entre plusieurs conduites recevables.
 */
export type CognitiveLevel = 'fondamental' | 'application' | 'complexe';

export const COGNITIVE_LABELS: Record<CognitiveLevel, string> = {
  fondamental: 'Fondamental',
  application: 'Application',
  complexe: 'Situation complexe',
};

/**
 * Déduction heuristique, à défaut d'un champ saisi à la main.
 * Les constantes vitales signalent un cas particulier à interpréter ;
 * plusieurs conduites attendues signalent un arbitrage.
 */
export function cognitiveLevelOf(card: Pick<Flashcard, 'answer' | 'vitals'>): CognitiveLevel {
  if (card.answer.length > 1) return 'complexe';
  if (card.vitals) return 'application';
  return 'fondamental';
}
