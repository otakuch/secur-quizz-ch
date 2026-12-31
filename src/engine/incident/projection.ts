/**
 * VUE APPRENANT : ce que l'écran a le droit de connaître.
 *
 * L'état complet contient l'étape réelle de chaque victime et les
 * changements cachés. L'interface ne reçoit que cette projection : identité,
 * apparence, observations ACQUISES, catégorie posée, messages reçus.
 * (En solo hors ligne, le corpus reste inspectable dans le navigateur :
 * c'est une règle d'affichage, pas un secret technique.)
 */
import type { Category, Exam, IncidentDefinition, Region } from './schema';
import { needsAssessment, type IncidentEvent, type IncidentState } from './reducer';

export interface PatientView {
  id: string;
  label: string;
  location: string;
  appearance: string;
  observations: { exam: Exam; region: Region | null; result: string; simTimeMs: number }[];
  category: Category | null;
  classifiedAtMs: number | null;
  needsAssessment: boolean;
}

export interface LearnerView {
  status: IncidentState['status'];
  simTimeMs: number;
  durationMs: number;
  patients: PatientView[];
  /** Indique seulement si d'autres arrivées sont prévues, sans effectif. */
  pendingArrivals: boolean;
  journal: Exclude<IncidentEvent, { type: 'PATIENT_STAGE' }>[];
}

export function learnerView(def: IncidentDefinition, state: IncidentState): LearnerView {
  return {
    status: state.status,
    simTimeMs: state.simTimeMs,
    durationMs: def.durationMs,
    pendingArrivals: state.arrivedIds.length < state.order.length,
    patients: state.arrivedIds.map((id) => {
      const pd = def.patients.find((p) => p.id === id)!;
      const ps = state.patients[id];
      return {
        id,
        label: pd.label,
        location: pd.location,
        // L'apparence suit l'étape réelle : elle se voit sans examen.
        appearance: pd.stages[ps.stage].appearance,
        observations: ps.observations.map(({ exam, region, result, simTimeMs }) => ({ exam, region, result, simTimeMs })),
        category: ps.category,
        classifiedAtMs: ps.classifiedAtMs,
        needsAssessment: needsAssessment(ps),
      };
    }),
    journal: state.log.filter(
      (e): e is Exclude<IncidentEvent, { type: 'PATIENT_STAGE' }> => e.type !== 'PATIENT_STAGE'
    ),
  };
}
