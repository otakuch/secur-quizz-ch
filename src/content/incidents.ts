/**
 * Scénarios fictifs de pré-triage. Embarqués avec l'application : une
 * ancienne page n'a pas à télécharger un fichier de scénario supplémentaire.
 * Le corpus est validé par le schéma à l'ouverture et en CI.
 */
import { IncidentDefinitionSchema, type IncidentDefinition } from '../engine/incident';

const modules = import.meta.glob<IncidentDefinition>('../../content/incidents/*.json', {
  eager: true,
  import: 'default',
});

export const incidentIds = Object.values(modules).map((d) => d.id).sort();

export const incidentCatalog = Object.values(modules)
  .filter((d) => d.status !== 'archived')
  .map((d) => ({ id: d.id, title: d.title, patientCount: d.patients.length }))
  .sort((a, b) => a.id.localeCompare(b.id));

export async function loadIncident(id: string): Promise<IncidentDefinition> {
  const raw = modules[`../../content/incidents/${id}.json`];
  if (!raw) throw new Error(`Incident introuvable : ${id}`);
  const def = IncidentDefinitionSchema.parse(raw);
  if (def.id !== id) throw new Error(`Identité d'incident incohérente : ${id}`);
  return def;
}
