/**
 * REJEU : l'état se reconstruit en rejouant les commandes acceptées.
 * `stateAt` s'arrête après la n-ième commande, pour naviguer pas à pas.
 */
import type { IncidentDefinition } from './schema';
import { dispatch, initIncident, type Command, type IncidentState } from './reducer';

export function replay(def: IncidentDefinition, seed: number, commands: readonly Command[]): IncidentState {
  let state = initIncident(def, seed);
  for (const c of commands) {
    const r = dispatch(def, state, c);
    if (r.ok) state = r.state;
  }
  return state;
}

export const stateAt = (def: IncidentDefinition, seed: number, commands: readonly Command[], n: number) =>
  replay(def, seed, commands.slice(0, n));
