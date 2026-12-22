/**
 * Profils ADULTES fictifs supplémentaires, stables dans le temps.
 * Les observations sont les données du simulateur, pas une doctrine ni
 * un diagnostic. Le moteur START existant calcule les catégories.
 * En attente de relecture par un instructeur suisse.
 */
import type { Exam, PatientDefinition, TriageFacts } from '../engine/incident';

type Profile = Omit<PatientDefinition, 'id' | 'location'>;

function profile(
  label: string,
  appearance: string,
  facts: Partial<TriageFacts>,
  findings: Partial<Record<Exam, string>>,
): Profile {
  const full: TriageFacts = {
    walks: false, breathes: true, breathesAfterAirway: false,
    respiratoryRate: 22, radialPulse: true, obeysCommands: true,
    ...facts,
  };
  return {
    label,
    stages: [{
      fromMs: 0,
      appearance,
      facts: full,
      findings: {
        marche: full.walks ? 'La personne marche sans aide.' : 'La personne ne parvient pas à marcher.',
        respiration: full.breathes ? `Respiration présente : ${full.respiratoryRate} par minute.` : "Aucune respiration spontanée au début de l'examen.",
        voies: full.breathes ? 'Voies aériennes libres.' : full.breathesAfterAirway
          ? 'La respiration reprend lors de la libération simulée des voies aériennes.'
          : 'Aucune respiration après la libération simulée des voies aériennes.',
        pouls: full.radialPulse ? 'Pouls radial présent.' : 'Pouls radial non perçu.',
        ordres: full.obeysCommands ? 'La personne exécute un ordre simple.' : 'La personne ne répond pas aux ordres simples.',
        saignement: 'Pas de saignement abondant visible.',
        ...findings,
      },
    }],
  };
}

export const supplementalProfiles: readonly Profile[] = [
  profile('Femme, environ 23 ans', 'Debout, avec une éraflure à la main.', { walks: true, respiratoryRate: 18 },
    { saignement: 'Éraflure superficielle de la main.' }),
  profile('Homme, environ 32 ans', "Debout, inquiet, il se tient l'épaule.", { walks: true, respiratoryRate: 20 },
    { marche: 'Il marche sans aide et répond à la demande.' }),
  profile('Femme, environ 54 ans', 'Debout, elle parle avec les témoins.', { walks: true, respiratoryRate: 21 },
    { voies: 'Elle parle normalement.', saignement: 'Pas de plaie visible.' }),
  profile('Homme, environ 41 ans', 'Assis au sol, il se tient le genou.', { respiratoryRate: 22 },
    { marche: 'Il ne parvient pas à marcher à cause de sa douleur au genou.' }),
  profile('Femme, environ 67 ans', 'Assise, elle se plaint de douleurs à la cheville.', { respiratoryRate: 24 },
    { marche: 'Elle ne peut pas prendre appui sur son pied.' }),
  profile('Homme, environ 26 ans', 'Allongé, conscient, il se plaint de douleurs à la jambe.', { respiratoryRate: 26 },
    { marche: 'Il ne peut pas se déplacer seul.', saignement: 'Petite plaie superficielle, sans saignement abondant.' }),
  profile('Femme, environ 36 ans', 'Assise au sol, elle respire rapidement.', { respiratoryRate: 35 },
    { marche: 'Elle ne parvient pas à se déplacer.' }),
  profile('Homme, environ 59 ans', 'Allongé, pâle, il paraît très faible.', { respiratoryRate: 27, radialPulse: false },
    { marche: 'Il ne peut pas se relever.' }),
  profile('Femme, environ 45 ans', 'Allongée, elle semble désorientée.', { respiratoryRate: 23, obeysCommands: false },
    { ordres: 'Elle ne parvient pas à exécuter un ordre simple.' }),
  profile('Homme, environ 48 ans', 'Allongé et sans réaction à la voix.', { breathes: false, breathesAfterAirway: true, respiratoryRate: 0, obeysCommands: false },
    { ordres: 'Aucune réponse à la demande.' }),
  profile('Femme, environ 72 ans', 'Allongée, sans réaction apparente.', { breathes: false, breathesAfterAirway: false, respiratoryRate: 0, radialPulse: false, obeysCommands: false },
    { ordres: 'Aucune réaction à la voix.' }),
];
