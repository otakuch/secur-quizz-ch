/**
 * RÉFÉRENTIEL DE TRIAGE : START, tel qu'il est enseigné dans le corpus
 * existant de SECUR-QUIZ. Version à faire relire par un instructeur
 * (doctrineRef.reviewed dans chaque incident). Un autre référentiel
 * (SAP Suisse, par exemple) serait un module distinct, jamais un mélange.
 */
import type { Category, TriageFacts } from './schema';

export const START_VERSION = 'corpus-v4 (non relu)';

export interface TriageResult {
  category: Category;
  /** Étapes de l'algorithme réellement parcourues, pour le débriefing. */
  path: string[];
}

export function startTriage(f: TriageFacts): TriageResult {
  const path: string[] = [];
  if (f.walks) {
    path.push('Marche : oui');
    return { category: 'vert', path };
  }
  path.push('Marche : non');
  if (!f.breathes) {
    path.push('Respire : non');
    if (!f.breathesAfterAirway) {
      path.push('Après libération des voies aériennes : ne respire pas');
      return { category: 'noir', path };
    }
    path.push('Après libération des voies aériennes : respire');
    return { category: 'rouge', path };
  }
  path.push('Respire : oui');
  if (f.respiratoryRate > 30) {
    path.push(`Fréquence respiratoire ${f.respiratoryRate}/min : supérieure à 30`);
    return { category: 'rouge', path };
  }
  path.push(`Fréquence respiratoire ${f.respiratoryRate}/min : 30 ou moins`);
  if (!f.radialPulse) {
    path.push('Pouls radial : absent');
    return { category: 'rouge', path };
  }
  path.push('Pouls radial : présent');
  if (!f.obeysCommands) {
    path.push('Ordres simples : non exécutés');
    return { category: 'rouge', path };
  }
  path.push('Ordres simples : exécutés');
  return { category: 'jaune', path };
}

/** Gravité croissante, pour qualifier un écart (sur-triage ou sous-triage). */
export const SEVERITY: Record<Category, number> = { vert: 0, jaune: 1, rouge: 2, noir: 3 };
