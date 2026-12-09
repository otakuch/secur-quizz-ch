import data from '../../content/illustrations.json';
import { asset } from '../ui/assets';

/**
 * Illustrations des cas (lot démo, images générées par IA).
 *
 * L'affectation à un cas est une décision éditoriale, tenue dans
 * `content/illustrations.json` : une image n'est attachée qu'après
 * vérification qu'elle ne contredit pas le scénario et ne souffle pas la
 * réponse. Un cas sans illustration s'affiche normalement.
 */
export type CaseImage = { id: string; alt: string; width: number; height: number };
export type CaseMoment = 'briefing' | 'pma';

const images = data.images as Record<string, { alt: string; width: number; height: number }>;
const cases = data.cases as Record<string, Partial<Record<CaseMoment, string>>>;

export function caseIllustration(caseId: string, moment: CaseMoment): CaseImage | null {
  const id = cases[caseId]?.[moment];
  if (!id || !images[id]) return null;
  return { id, ...images[id] };
}

export function caseImageSources(id: string) {
  const at = (w: number) => asset(`cases/${id}-${w}.webp`);
  return { src: at(800), srcSet: `${at(400)} 400w, ${at(800)} 800w` };
}

export const illustratedCases = (): string[] => Object.keys(cases);
