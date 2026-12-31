/**
 * REJEU : l'état se reconstruit en rejouant les commandes acceptées.
 * `stateAt` s'arrête après la n-ième commande, pour naviguer pas à pas.
 */
import type { IncidentDefinition } from './schema';
import type { Difficulty } from '../difficulty';
import { dispatch, initIncident, type Command, type IncidentState } from './reducer';

export function replay(def: IncidentDefinition, seed: number, commands: readonly Command[], difficulty: Difficulty = 'decouverte'): IncidentState {
  let state = initIncident(def, seed, difficulty);
  for (const c of commands) {
    const r = dispatch(def, state, c);
    if (r.ok) state = r.state;
  }
  return state;
}

export const stateAt = (def: IncidentDefinition, seed: number, commands: readonly Command[], n: number, difficulty: Difficulty = 'decouverte') =>
  replay(def, seed, commands.slice(0, n), difficulty);
