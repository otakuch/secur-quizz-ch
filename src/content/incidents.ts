/**
 * Incidents simulés (content/incidents). Chargés à la demande, validés par
 * le schéma du moteur. Un incident non relu reste étiqueté « démonstration »
 * à l'écran ; il n'entre dans aucune rotation de contenu publié.
 */
import { IncidentDefinitionSchema, type IncidentDefinition } from '../engine/incident';

const modules = import.meta.glob<{ default: unknown }>('../../content/incidents/*.json');

export const incidentIds = Object.keys(modules)
  .map((p) => /([^/]+)\.json$/.exec(p)![1])
  .sort();

export async function loadIncident(id: string): Promise<IncidentDefinition> {
  const loader = modules[`../../content/incidents/${id}.json`];
  if (!loader) throw new Error(`Incident introuvable : ${id}`);
  return IncidentDefinitionSchema.parse((await loader()).default);
}
