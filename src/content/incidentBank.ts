import { z } from 'zod';
import raw from '../../content/variants/incident-v1.json';
import { IncidentDefinitionSchema, type IncidentDefinition, type PatientDefinition } from '../engine/incident';
import { supplementalProfiles } from './incidentProfiles';
import { createRng } from '../engine/rng';

const ProfileId = z.string().regex(/^P-\d{2}$/);
const bank = z.object({
  version: z.literal(1),
  profileAliases: z.array(z.object({ id: ProfileId, base: ProfileId, label: z.string().min(1), appearance: z.string().min(1) })),
  scenarios: z.array(z.object({
    id: z.string().regex(/^MCI-\d{3}$/), title: z.string().min(1), setting: z.string().min(1),
    briefing: z.string().min(1), durationMs: z.number().int().positive(),
    slots: z.array(z.object({ location: z.string().min(1), profileIds: z.array(ProfileId).min(2) })).min(3).max(5),
  })),
}).parse(raw);

type Profile = Omit<PatientDefinition, 'id' | 'location'>;
const profiles = new Map<string, Profile>(
  supplementalProfiles.map((p, i) => ['P-' + String(i + 1).padStart(2, '0'), p])
);
for (const alias of bank.profileAliases) {
  const base = profiles.get(alias.base);
  if (!base || profiles.has(alias.id)) throw new Error('Profil de pré-triage invalide : ' + alias.id);
  // Les faits, examens et catégories ne sont pas inventés au tirage.
  profiles.set(alias.id, { ...base, label: alias.label, stages: base.stages.map((s, i) => i === 0 ? { ...s, appearance: alias.appearance } : s) });
}
export const newIncidentCatalog = bank.scenarios.map(s => ({ id: s.id, title: s.title, patientCount: s.slots.length }));
export const expandedProfiles = [...profiles.values()];
export const isBankIncident = (id: string) => bank.scenarios.some(s => s.id === id);

export function materializeIncident(id: string, seed: number): IncidentDefinition | null {
  const scenario = bank.scenarios.find(s => s.id === id);
  if (!scenario) return null;
  const rng = createRng(seed ^ 0x7d7a9401);
  const used = new Set<string>();
  const patients = scenario.slots.map((slot, i) => {
    const pool = slot.profileIds.filter(p => !used.has(p));
    if (!pool.length || pool.some(p => !profiles.has(p))) throw new Error('Pool de profils invalide : ' + id);
    const chosen = pool[Math.floor(rng() * pool.length)];
    used.add(chosen);
    return { ...profiles.get(chosen)!, id: 'V-' + String(i + 1).padStart(2, '0'), location: slot.location };
  });
  return IncidentDefinitionSchema.parse({
    id, version: '1.0.0', status: 'draft', reviewed: false, reviewer: null,
    title: scenario.title, setting: scenario.setting, briefing: scenario.briefing,
    doctrineRef: { id: 'START', version: 'corpus-v4', reviewed: false },
    durationMs: scenario.durationMs, roles: ['secouriste'],
    objectives: [
      { id: 'triage', text: 'Classer chaque victime à partir des observations acquises.' },
      { id: 'methode', text: 'Examiner avant de valider la catégorie.' },
    ],
    patients,
    events: [{ id: 'E-01', type: 'message', atMs: 120000, from: 'Centrale 144',
      text: 'Les renforts sont en route. Poursuivez votre bilan.', objective: 'Maintenir une démarche structurée.' }],
  });
}
