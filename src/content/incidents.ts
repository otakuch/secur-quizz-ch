/**
 * Scénarios fictifs de pré-triage. Embarqués avec l'application : une
 * ancienne page n'a pas à télécharger un fichier de scénario supplémentaire.
 * Le corpus est validé par le schéma à l'ouverture et en CI.
 */
import { IncidentDefinitionSchema, type IncidentDefinition } from '../engine/incident';
import type { Difficulty } from '../engine/difficulty';
import { createRng, shuffle } from '../engine/rng';
import { supplementalProfiles } from './incidentProfiles';

const modules = import.meta.glob<IncidentDefinition>('../../content/incidents/*.json', {
  eager: true,
  import: 'default',
});

export const incidentIds = Object.values(modules).map((d) => d.id).sort();

export const incidentCatalog = Object.values(modules)
  .filter((d) => d.status !== 'archived')
  .map((d) => ({ id: d.id, title: d.title, patientCount: d.patients.length }))
  .sort((a, b) => a.id.localeCompare(b.id));

/**
 * Découverte : situation de base (3 à 5 victimes selon le scénario).
 * Confirmé : 6 à 8, Expert : 9 à 12. Le tirage dépend de la graine
 * de l'exercice et ne modifie ni les événements ni les victimes initiales.
 */
export function scaleIncident(def: IncidentDefinition, difficulty: Difficulty, seed: number): IncidentDefinition {
  if (difficulty === 'decouverte') return def;
  const rng = createRng(seed ^ 0x3f31c4b9);
  const target = difficulty === 'confirme' ? 6 + Math.floor(rng() * 3) : 9 + Math.floor(rng() * 4);
  const count = Math.max(0, target - def.patients.length);
  const lastId = Math.max(0, ...def.patients.map((p) => Number(p.id.slice(2))));
  const extra = shuffle(supplementalProfiles, rng).slice(0, count).map((p, index) => ({
    ...p,
    id: `V-${String(lastId + index + 1).padStart(2, '0')}`,
    location: 'Zone de regroupement sécurisée',
  }));
  return IncidentDefinitionSchema.parse({
    ...def,
    // Ce sont des profils de démonstration ; aucun statut validé hérité.
    status: 'draft',
    reviewed: false,
    reviewer: null,
    patients: [...def.patients, ...extra],
  });
}

export async function loadIncident(id: string, difficulty: Difficulty = 'decouverte', seed = 0): Promise<IncidentDefinition> {
  const raw = modules[`../../content/incidents/${id}.json`];
  if (!raw) throw new Error(`Incident introuvable : ${id}`);
  const def = IncidentDefinitionSchema.parse(raw);
  if (def.id !== id) throw new Error(`Identité d'incident incohérente : ${id}`);
  return scaleIncident(def, difficulty, seed);
}
