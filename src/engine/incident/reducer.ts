/**
 * NOYAU DE SIMULATION D'INCIDENT : pur, déterministe, sans React ni DOM.
 *
 *   commande validée → événements ajoutés au journal → nouvel état
 *
 * Pas de Date.now() ni de Math.random() : le temps avance par la commande
 * ADVANCE_TIME (horloge logique), l'aléa vient de la graine. Même
 * définition, même graine, mêmes commandes dans le même ordre : même état,
 * à l'octet près (voir replay.ts et les tests).
 *
 * Une commande invalide est REJETÉE avec son motif ; l'état ne change pas.
 */
import { createRng, shuffle } from '../rng';
import type { Difficulty } from '../difficulty';
import { EXAM_REGIONS, type Category, type Exam, type IncidentDefinition, type Region } from './schema';

export const ENGINE_VERSION = '0.2.0';

export type Role = 'secouriste' | 'formateur';

interface Base {
  /** Identifiant unique : une commande rejouée deux fois n'agit qu'une fois. */
  id: string;
  actorId: string;
  role: Role;
  /** Révision de l'état vue par l'émetteur ; absente = pas de contrôle (solo). */
  expectedRevision?: number;
}
export type Command =
  | (Base & { type: 'START' })
  | (Base & { type: 'PAUSE' })
  | (Base & { type: 'RESUME' })
  | (Base & { type: 'ADVANCE_TIME'; deltaMs: number })
  | (Base & { type: 'ARRIVE_NEXT' })
  | (Base & { type: 'EXAMINE'; patientId: string; exam: Exam; region?: Region })
  | (Base & { type: 'CLASSIFY'; patientId: string; category: Category })
  | (Base & { type: 'END' });

export type IncidentEvent = {
  id: string;
  sequence: number;
  simTimeMs: number;
  actorId: string;
  commandId: string;
} & (
  | { type: 'STARTED' | 'PAUSED' | 'RESUMED' | 'ENDED' }
  | { type: 'ARRIVED'; patientId: string }
  | { type: 'MESSAGE'; from: string; text: string; scheduledId: string }
  /** Changement d'état réel : réservé au formateur et au débriefing. */
  | { type: 'PATIENT_STAGE'; patientId: string; stage: number; scheduledId: string; hidden: true }
  | { type: 'OBSERVED'; patientId: string; exam: Exam; region: Region | null; result: string; stage: number }
  | { type: 'CLASSIFIED'; patientId: string; category: Category; previous: Category | null; stage: number }
);

export interface Observation {
  patientId: string;
  exam: Exam;
  /** Région examinée, quand l'examen a été lancé depuis le corps. */
  region: Region | null;
  result: string;
  simTimeMs: number;
  /** Étape réelle au moment de l'examen : sert au débriefing, pas à la vue apprenant. */
  stage: number;
}

export interface PatientState {
  id: string;
  stage: number;
  observations: Observation[];
  category: Category | null;
  classifiedAtMs: number | null;
  /** Étape réelle au moment du dernier classement. */
  classifiedAtStage: number | null;
}

export interface IncidentState {
  incidentId: string;
  scenarioVersion: string;
  engineVersion: string;
  seed: number;
  status: 'ready' | 'running' | 'paused' | 'ended';
  simTimeMs: number;
  revision: number;
  /** Ordre de présentation des victimes, tiré de la graine. */
  order: string[];
  /** Mode de distribution et liste des victimes déjà accueillies. */
  difficulty: Difficulty;
  arrivedIds: string[];
  patients: Record<string, PatientState>;
  firedEvents: string[];
  appliedCommands: string[];
  log: IncidentEvent[];
}

export type Result = { ok: true; state: IncidentState } | { ok: false; reason: string; state: IncidentState };

/** Une file en temps réel indépendante du chronomètre clinique facultatif. */
export const arrivalDelayMs = (difficulty: Difficulty, waiting: boolean): number | null =>
  difficulty === 'decouverte' ? null : waiting ? 2_000 : difficulty === 'confirme' ? 12_000 : 7_000;

export const needsAssessment = (patient: PatientState): boolean =>
  patient.category === null || patient.classifiedAtStage !== patient.stage;

export function initIncident(def: IncidentDefinition, seed: number, difficulty: Difficulty = 'decouverte'): IncidentState {
  const ids = def.patients.map((p) => p.id);
  const shuffled = shuffle(ids, createRng(seed));
  // Présenter dès l'ouverture les dossiers évolutifs, sans faire varier leur
  // horaire clinique parce qu'ils arrivent plus tard dans la file.
  const evolving = new Set(def.events.flatMap(e => e.type === 'patient_stage' ? [e.patientId] : []));
  const order = difficulty === 'decouverte' ? shuffled : [...shuffled.filter(id => evolving.has(id)), ...shuffled.filter(id => !evolving.has(id))];
  const initial = difficulty === 'decouverte' ? order.length : Math.max(evolving.size, difficulty === 'confirme' ? 2 : 1);
  return {
    incidentId: def.id,
    scenarioVersion: def.version,
    engineVersion: ENGINE_VERSION,
    seed,
    status: 'ready',
    simTimeMs: 0,
    revision: 0,
    order,
    difficulty,
    arrivedIds: order.slice(0, initial),
    patients: Object.fromEntries(
      ids.map((id) => [
        id,
        { id, stage: 0, observations: [], category: null, classifiedAtMs: null, classifiedAtStage: null },
      ])
    ),
    firedEvents: [],
    appliedCommands: [],
    log: [],
  };
}

const reject = (state: IncidentState, reason: string): Result => ({ ok: false, reason, state });

export function dispatch(def: IncidentDefinition, state: IncidentState, cmd: Command): Result {
  if (state.appliedCommands.includes(cmd.id)) return { ok: true, state }; // idempotence
  if (cmd.expectedRevision !== undefined && cmd.expectedRevision !== state.revision)
    return reject(state, 'État modifié entre-temps : commande à rejouer sur la révision courante.');
  if (state.status === 'ended') return reject(state, "L'exercice est terminé.");

  // Copie de travail : l'état d'entrée n'est jamais muté.
  const next: IncidentState = {
    ...state,
    patients: { ...state.patients },
    arrivedIds: [...state.arrivedIds],
    firedEvents: [...state.firedEvents],
    log: [...state.log],
  };
  const emit = (e: Record<string, unknown> & { type: IncidentEvent['type'] }) => {
    const sequence = next.log.length;
    next.log.push({
      id: `${next.incidentId}:${sequence}`,
      sequence,
      simTimeMs: next.simTimeMs,
      actorId: cmd.actorId,
      commandId: cmd.id,
      ...e,
    } as IncidentEvent);
  };

  switch (cmd.type) {
    case 'START':
      if (state.status !== 'ready') return reject(state, "L'exercice a déjà commencé.");
      next.status = 'running';
      emit({ type: 'STARTED' });
      break;

    case 'ARRIVE_NEXT': {
      if (state.status !== 'running') return reject(state, "Arrivée impossible : l'exercice n'est pas en cours.");
      const id = next.order.find(id => !next.arrivedIds.includes(id));
      if (!id) return reject(state, 'Toutes les victimes sont déjà arrivées.');
      next.arrivedIds.push(id);
      emit({ type: 'ARRIVED', patientId: id });
      break;
    }

    case 'PAUSE':
      if (state.status !== 'running') return reject(state, "L'exercice n'est pas en cours.");
      next.status = 'paused';
      emit({ type: 'PAUSED' });
      break;

    case 'RESUME':
      if (state.status !== 'paused') return reject(state, "L'exercice n'est pas en pause.");
      next.status = 'running';
      emit({ type: 'RESUMED' });
      break;

    case 'ADVANCE_TIME': {
      if (state.status !== 'running') return reject(state, 'Le temps ne passe que pendant un exercice en cours.');
      if (!Number.isInteger(cmd.deltaMs) || cmd.deltaMs <= 0) return reject(state, 'Durée invalide.');
      const target = Math.min(def.durationMs, state.simTimeMs + cmd.deltaMs);
      // Événements programmés dans ]ancien, nouveau], par heure puis par identifiant : ordre stable.
      const due = def.events
        .filter((e) => !next.firedEvents.includes(e.id) && e.atMs > state.simTimeMs && e.atMs <= target)
        .sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id));
      for (const e of due) {
        next.simTimeMs = e.atMs;
        next.firedEvents.push(e.id);
        if (e.type === 'message') emit({ type: 'MESSAGE', from: e.from, text: e.text, scheduledId: e.id });
        else {
          next.patients[e.patientId] = { ...next.patients[e.patientId], stage: e.stage };
          emit({ type: 'PATIENT_STAGE', patientId: e.patientId, stage: e.stage, scheduledId: e.id, hidden: true });
          if (e.cue) emit({ type: 'MESSAGE', from: e.cue.from, text: e.cue.text, scheduledId: e.id });
        }
      }
      next.simTimeMs = target;
      if (target >= def.durationMs) {
        next.status = 'ended';
        emit({ type: 'ENDED' });
      }
      break;
    }

    case 'EXAMINE': {
      if (state.status !== 'running') return reject(state, "Examen impossible : l'exercice n'est pas en cours.");
      const p = next.patients[cmd.patientId];
      const pd = def.patients.find((x) => x.id === cmd.patientId);
      if (!p || !pd) return reject(state, `Victime inconnue : ${cmd.patientId}`);
      if (!state.arrivedIds.includes(p.id)) return reject(state, 'Cette victime n’est pas encore arrivée.');
      if (state.difficulty !== 'decouverte' && !needsAssessment(p)) return reject(state, 'Cette victime a déjà quitté le pré-triage.');
      const result = pd.stages[p.stage].findings[cmd.exam];
      if (!result) return reject(state, `Examen non prévu : ${cmd.exam}`);
      if (cmd.region && !EXAM_REGIONS[cmd.exam].includes(cmd.region))
        return reject(state, 'Cet examen ne se pratique pas sur cette région.');
      const region = cmd.region ?? null;
      next.patients[p.id] = {
        ...p,
        observations: [
          ...p.observations,
          { patientId: p.id, exam: cmd.exam, region, result, simTimeMs: next.simTimeMs, stage: p.stage },
        ],
      };
      emit({ type: 'OBSERVED', patientId: p.id, exam: cmd.exam, region, result, stage: p.stage });
      break;
    }

    case 'CLASSIFY': {
      if (state.status !== 'running') return reject(state, "Classement impossible : l'exercice n'est pas en cours.");
      const p = next.patients[cmd.patientId];
      if (!p) return reject(state, `Victime inconnue : ${cmd.patientId}`);
      if (!state.arrivedIds.includes(p.id)) return reject(state, 'Cette victime n’est pas encore arrivée.');
      if (state.difficulty !== 'decouverte' && !needsAssessment(p)) return reject(state, 'Cette victime a déjà quitté le pré-triage.');
      if (p.category === cmd.category && p.classifiedAtStage === p.stage)
        return reject(state, 'Victime déjà classée dans cette catégorie.');
      next.patients[p.id] = {
        ...p,
        category: cmd.category,
        classifiedAtMs: next.simTimeMs,
        classifiedAtStage: p.stage,
      };
      emit({ type: 'CLASSIFIED', patientId: p.id, category: cmd.category, previous: p.category, stage: p.stage });
      break;
    }

    case 'END':
      if (state.status === 'ready') return reject(state, "L'exercice n'a pas commencé.");
      if (state.difficulty !== 'decouverte' && (state.arrivedIds.length < state.order.length || state.arrivedIds.some(id => needsAssessment(state.patients[id]))))
        return reject(state, 'Attendez les prochaines arrivées et validez les évaluations en cours.');
      next.status = 'ended';
      emit({ type: 'ENDED' });
      break;
  }

  next.appliedCommands = [...state.appliedCommands, cmd.id];
  next.revision = state.revision + 1;
  return { ok: true, state: next };
}
