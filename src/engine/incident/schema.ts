/**
 * SCHÉMA D'UN INCIDENT SIMULÉ (content/incidents/*.json)
 *
 * Un incident décrit des victimes dont l'état RÉEL évolue par étapes
 * scénarisées. L'apprenant n'en voit jamais rien directement : il acquiert
 * des observations par des examens, et la catégorie attendue est CALCULÉE
 * par le référentiel de triage à partir des faits, jamais écrite en dur.
 *
 * Aucun modèle physiologique : une évolution n'existe que si le scénario
 * l'écrit (étape datée), avec son objectif pédagogique.
 */
import { z } from 'zod';

export const EXAMS = ['marche', 'respiration', 'voies', 'pouls', 'ordres', 'saignement'] as const;
export const ExamSchema = z.enum(EXAMS);
export type Exam = z.infer<typeof ExamSchema>;

/**
 * Régions du corps sur lesquelles porte un examen. Choisir une région ne
 * révèle rien : seul l'examen, exécuté par le moteur, produit une observation.
 */
export const REGIONS = [
  'tete_cou',
  'thorax',
  'abdomen',
  'bassin',
  'membre_sup_droit',
  'membre_sup_gauche',
  'membre_inf_droit',
  'membre_inf_gauche',
] as const;
export type Region = (typeof REGIONS)[number];

/** Régions où chaque examen se pratique. La recherche de saignement vaut partout. */
export const EXAM_REGIONS: Record<Exam, readonly Region[]> = {
  marche: ['membre_inf_droit', 'membre_inf_gauche'],
  respiration: ['thorax'],
  voies: ['tete_cou'],
  pouls: ['membre_sup_droit', 'membre_sup_gauche'],
  ordres: ['tete_cou'],
  saignement: REGIONS,
};

export const examsFor = (region: Region): Exam[] => EXAMS.filter((e) => EXAM_REGIONS[e].includes(region));

export const CATEGORIES = ['rouge', 'jaune', 'vert', 'noir'] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

/** Faits utilisés par le référentiel de triage. Jamais envoyés à la vue apprenant. */
export const TriageFactsSchema = z.object({
  walks: z.boolean(),
  breathes: z.boolean(),
  /** Respire après libération des voies aériennes (utile si `breathes` est faux). */
  breathesAfterAirway: z.boolean().default(false),
  respiratoryRate: z.number().int().min(0).max(80),
  radialPulse: z.boolean(),
  obeysCommands: z.boolean(),
});
export type TriageFacts = z.infer<typeof TriageFactsSchema>;

const PatientStageSchema = z.object({
  /** Début de l'étape, en temps simulé. La première commence à 0. */
  fromMs: z.number().int().min(0),
  facts: TriageFactsSchema,
  /** Ce que chaque examen révèle pendant cette étape. */
  findings: z.record(ExamSchema, z.string().min(1)),
  /** Ce qui se voit sans examen pendant cette étape. */
  appearance: z.string().min(1),
});

export const PatientDefinitionSchema = z.object({
  id: z.string().regex(/^V-\d{2}$/),
  /** Identité fictive, visible d'emblée. */
  label: z.string().min(1),
  location: z.string().min(1),
  stages: z.array(PatientStageSchema).min(1),
});
export type PatientDefinition = z.infer<typeof PatientDefinitionSchema>;

const ScheduledEventSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1),
    type: z.literal('message'),
    atMs: z.number().int().min(0),
    from: z.string().min(1),
    text: z.string().min(1),
    objective: z.string().min(1),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('patient_stage'),
    atMs: z.number().int().min(0),
    patientId: z.string(),
    stage: z.number().int().min(1),
    /** Indice perceptible par l'apprenant (un témoin, un bruit). Sans indice, l'évolution reste à découvrir. */
    cue: z.object({ from: z.string().min(1), text: z.string().min(1) }).optional(),
    objective: z.string().min(1),
  }),
]);
export type ScheduledEvent = z.infer<typeof ScheduledEventSchema>;

export const IncidentDefinitionSchema = z
  .object({
    id: z.string().regex(/^MCI-\d{3}$/),
    version: z.string().min(1),
    status: z.enum(['draft', 'in_review', 'reviewed', 'archived']),
    reviewed: z.boolean(),
    reviewer: z.string().nullable().default(null),
    title: z.string().min(1),
    /** Lieu FICTIF : aucun plan ni géolocalisation réels. */
    setting: z.string().min(1),
    briefing: z.string().min(1),
    doctrineRef: z.object({ id: z.literal('START'), version: z.string().min(1), reviewed: z.boolean() }),
    durationMs: z.number().int().positive(),
    roles: z.array(z.string().min(1)).min(1),
    objectives: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })).min(1),
    patients: z.array(PatientDefinitionSchema).min(1),
    events: z.array(ScheduledEventSchema),
  })
  .superRefine((def, ctx) => {
    const ids = new Set<string>();
    for (const p of def.patients) {
      if (ids.has(p.id)) ctx.addIssue({ code: 'custom', message: `patient en double : ${p.id}` });
      ids.add(p.id);
      if (p.stages[0].fromMs !== 0) ctx.addIssue({ code: 'custom', message: `${p.id} : la première étape commence à 0` });
      for (const s of p.stages)
        for (const e of EXAMS)
          if (!s.findings[e]) ctx.addIssue({ code: 'custom', message: `${p.id} : résultat manquant pour « ${e} »` });
    }
    const ev = new Set<string>();
    for (const e of def.events) {
      if (ev.has(e.id)) ctx.addIssue({ code: 'custom', message: `événement en double : ${e.id}` });
      ev.add(e.id);
      if (e.type === 'patient_stage') {
        const p = def.patients.find((x) => x.id === e.patientId);
        if (!p) ctx.addIssue({ code: 'custom', message: `${e.id} : patient inconnu ${e.patientId}` });
        else if (!p.stages[e.stage] || p.stages[e.stage].fromMs !== e.atMs)
          ctx.addIssue({ code: 'custom', message: `${e.id} : étape ${e.stage} absente ou non alignée sur atMs` });
      }
    }
    if (def.reviewed && def.status !== 'reviewed')
      ctx.addIssue({ code: 'custom', message: 'reviewed: true exige le statut « reviewed »' });
  });
export type IncidentDefinition = z.infer<typeof IncidentDefinitionSchema>;
