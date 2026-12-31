/**
 * DÉBRIEFING CALCULÉ à partir du journal : numérateurs et dénominateurs,
 * jamais de note globale, de « score de survie » ni de classement par
 * vitesse. Les erreurs critiques sont listées à part.
 *
 * La catégorie attendue est celle du référentiel appliqué à l'état réel
 * de la victime À LA FIN de l'exercice : une victime qui s'est aggravée
 * après son classement doit avoir été réévaluée.
 */
import type { Category, IncidentDefinition } from './schema';
import type { IncidentState } from './reducer';
import { SEVERITY, startTriage } from './triage';

export type Verdict = 'correct' | 'sur-triage' | 'sous-triage' | 'non classée';

export interface PatientDebrief {
  id: string;
  label: string;
  expected: Category;
  path: string[];
  given: Category | null;
  verdict: Verdict;
  /** L'état réel a changé après le dernier classement. */
  changedAfterClassification: boolean;
  /** Examens faits sur l'état réel courant (après le dernier changement). */
  examsOnCurrentState: number;
  classifiedAtMs: number | null;
}

export interface Debrief {
  patients: PatientDebrief[];
  triage: { correct: number; total: number };
  reevaluation: { done: number; total: number };
  /** Classements posés sans aucun examen préalable de la victime. */
  classifiedWithoutExam: { count: number; total: number };
  critical: string[];
  objectives: { id: string; text: string }[];
}

export function debrief(def: IncidentDefinition, state: IncidentState): Debrief {
  // Les personnes non encore accueillies lors d'une fin chronométrée ne
  // constituent pas une erreur de triage.
  const arrived = def.patients.filter(pd => state.arrivedIds.includes(pd.id));
  const patients: PatientDebrief[] = arrived.map((pd) => {
    const ps = state.patients[pd.id];
    const { category: expected, path } = startTriage(pd.stages[ps.stage].facts);
    const given = ps.category;
    const verdict: Verdict =
      given === null
        ? 'non classée'
        : given === expected
          ? 'correct'
          : SEVERITY[given] > SEVERITY[expected]
            ? 'sur-triage'
            : 'sous-triage';
    return {
      id: pd.id,
      label: pd.label,
      expected,
      path,
      given,
      verdict,
      changedAfterClassification: ps.classifiedAtStage !== null && ps.classifiedAtStage < ps.stage,
      examsOnCurrentState: ps.observations.filter((o) => o.stage === ps.stage).length,
      classifiedAtMs: ps.classifiedAtMs,
    };
  });

  const evolved = arrived.filter((pd) => state.patients[pd.id].stage > 0);
  const reevaluated = evolved.filter((pd) => {
    const ps = state.patients[pd.id];
    return ps.classifiedAtStage === ps.stage && ps.observations.some((o) => o.stage === ps.stage);
  });

  const classifications = state.log.filter((e) => e.type === 'CLASSIFIED');
  const blind = classifications.filter(
    (c) =>
      c.type === 'CLASSIFIED' &&
      !state.log.some((e) => e.type === 'OBSERVED' && e.patientId === c.patientId && e.sequence < c.sequence)
  );

  const critical = patients
    .filter((p) => p.verdict === 'sous-triage' && (p.expected === 'rouge' || p.expected === 'noir'))
    .map((p) => `${p.id} : classée ${p.given!.toUpperCase()}, attendu ${p.expected.toUpperCase()}`)
    .concat(
      patients
        .filter((p) => p.verdict === 'non classée' && p.expected === 'rouge')
        .map((p) => `${p.id} : victime ROUGE non classée`)
    );

  return {
    patients,
    triage: { correct: patients.filter((p) => p.verdict === 'correct').length, total: patients.length },
    reevaluation: { done: reevaluated.length, total: evolved.length },
    classifiedWithoutExam: { count: blind.length, total: classifications.length },
    critical,
    objectives: def.objectives,
  };
}
