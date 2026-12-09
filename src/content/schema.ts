import { z } from 'zod';

/**
 * Contrat du contenu pédagogique.
 *
 * Ce fichier est la source de vérité : le contenu est validé en CI, donc une
 * question mal formée ne peut plus atteindre un stagiaire. Dans le legacy, une
 * faute de frappe sur `correct:` transformait silencieusement une question en
 * piège insoluble.
 */

export const ECG_RHYTHMS = [
  'sinusal',
  'sinusal_tachy',
  'sinusal_brady',
  'fv',
  'tv',
  'asystolie',
  'fa',
  'bav3',
  'supra_st', // sus-décalage ST (STEMI) — tracé, pas rythme, mais rendu par le scope
] as const;

/**
 * Une constante peut être légitimement non mesurable sur le terrain :
 * SpO₂ illisible en vasoconstriction périphérique ou en apnée, pouls
 * imprenable en état de choc profond. `null` signifie « non mesurable »,
 * ce que le scope doit afficher comme « --- » et non comme zéro.
 */
export const VitalsSchema = z.object({
  hr: z.number().int().min(0).max(300).nullable().optional(),
  spo2: z.number().int().min(0).max(100).nullable().optional(),
  bp: z
    .object({
      systolic: z.number().int().min(0).max(300),
      diastolic: z.number().int().min(0).max(200),
    })
    .optional(),
  rr: z.number().int().min(0).max(80).nullable().optional(),
  /**
   * Glasgow : jamais < 3 chez un patient cotable. `null` = non applicable —
   * cas légitime en néonatologie, où l'échelle adulte n'a pas de sens
   * (on utiliserait un score pédiatrique adapté).
   */
  gcs: z.number().int().min(3).max(15).nullable().optional(),
  ecg: z.enum(ECG_RHYTHMS),
  state: z.string().optional(),
});

export const ChoiceSchema = z.object({
  id: z.string(),
  text: z.string().min(1),
  correct: z.boolean(),
});

export const FeedbackSchema = z.object({
  correct: z.string().min(1),
  incorrect: z.string().min(1),
  /**
   * Score NACA. Le grade est normalisé (`NACA V`, `NACA V-VI`), suivi
   * éventuellement d'un libellé clinique libre : « NACA V – Choc cardiogénique ».
   * `null` sur les questions de gestion de scène, sans patient à coter.
   */
  naca: z
    .string()
    .regex(
      /^NACA (0|I{1,3}|IV|VI{0,2})(-(0|I{1,3}|IV|VI{0,2}))?([ ,–-]+.+)?$/,
      'grade NACA attendu, ex. « NACA V » ou « NACA V – Choc cardiogénique »'
    )
    .nullable(),
});

/**
 * Niveaux de pratique.
 *
 * `secouriste` (IAS 3) exerce SANS actes médicaux professionnels : ceux-ci
 * ne s'effectuent que sur délégation et supervision médicale. Interroger un
 * secouriste sur une intubation ou une posologie n'est pas seulement inutile,
 * c'est trompeur sur son cadre légal d'intervention.
 *
 * Le niveau `sante` est un sur-ensemble : un professionnel voit tout le
 * corpus, y compris les questions de premiers secours.
 */
export const LEVELS = ['secouriste', 'sante'] as const;
export type Level = (typeof LEVELS)[number];

export const QuestionSchema = z
  .object({
    id: z.string(),
    text: z.string().min(1),
    /** Contexte catastrophe uniquement : premier arrivé vs poste médical avancé. */
    phase: z.enum(['ambulance', 'pma']).optional(),
    multiSelect: z.boolean().default(false),
    /** Absent = question de doctrine/organisation, sans patient au scope. */
    vitals: VitalsSchema.optional(),
    choices: z.array(ChoiceSchema).min(2).max(6),
    feedback: FeedbackSchema,
    domains: z.array(z.string()),
    /**
     * Identifiant du patient évalué, quand il est déterminable.
     * Permet de rapprocher deux relevés successifs du même patient au PMA
     * et d'afficher l'évolution. `null` désactive la comparaison.
     */
    patientRef: z.string().nullable().default(null),
    /** Niveaux auxquels la question est proposée. Jamais vide. */
    levels: z.array(z.enum(LEVELS)).min(1).default([...LEVELS]),
    reviewed: z.boolean().default(false),
  })
  .superRefine((q, ctx) => {
    const correct = q.choices.filter((c) => c.correct);

    if (correct.length === 0) {
      ctx.addIssue({ code: 'custom', message: `${q.id} : aucune réponse correcte` });
    }
    if (!q.multiSelect && correct.length > 1) {
      ctx.addIssue({
        code: 'custom',
        message: `${q.id} : ${correct.length} réponses correctes sans multiSelect`,
      });
    }
    if (q.multiSelect && correct.length === 1) {
      ctx.addIssue({
        code: 'custom',
        message: `${q.id} : multiSelect avec une seule bonne réponse`,
      });
    }
    if (new Set(q.choices.map((c) => c.text.trim())).size !== q.choices.length) {
      ctx.addIssue({ code: 'custom', message: `${q.id} : propositions dupliquées` });
    }
  });

export const BriefingSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('clinical'),
    description: z.string().min(1),
  }),
  z.object({
    kind: z.literal('incident'),
    time: z.string(),
    weather: z.string(),
    incident: z.string(),
    estimatedVictims: z.string(),
    description: z.string(),
  }),
]);

export const CaseSchema = z
  .object({
    // Les cas récupérés du legacy portent un suffixe -R et un identifiant
  // alphabétique (IAS3-A) : conservé tel quel pour tracer leur provenance.
  id: z.string().regex(/^(IAS3|CAT)-(\d{2}|[A-Z])(-R)?$/),
    mode: z.enum(['ias3', 'catastrophe']),
    /** `draft` = jamais servi en session : contenu récupéré en attente de relecture. */
    status: z.enum(['published', 'draft', 'archived']),
    title: z.string().min(1),
    /** Présent dans le format récupéré ; à généraliser pour le filtrage. */
    difficulty: z.enum(['easy', 'medium', 'hard', 'expert']).nullable().default(null),
    location: z.string().nullable().default(null),
    briefing: BriefingSchema,
    questions: z.array(QuestionSchema).min(1),
  })
  .superRefine((c, ctx) => {
    // Un cas catastrophe sans briefing d'incident laisserait l'écran de
    // situation vide — l'utilisateur découvrirait la scène à la question 1.
    if (c.mode === 'catastrophe' && c.briefing.kind !== 'incident') {
      ctx.addIssue({ code: 'custom', message: `${c.id} : cas catastrophe sans briefing incident` });
    }
    if (new Set(c.questions.map((q) => q.id)).size !== c.questions.length) {
      ctx.addIssue({ code: 'custom', message: `${c.id} : identifiants de questions dupliqués` });
    }
  });

export const CaseIndexEntrySchema = z.object({
  id: z.string(),
  mode: z.enum(['ias3', 'catastrophe']),
  status: z.enum(['published', 'draft', 'archived']),
  title: z.string(),
  questionCount: z.number().int().positive(),
  /** Questions servies par niveau (renseigné par scripts/adapt-levels.mjs). */
  levelCounts: z
    .object({ secouriste: z.number().int().nonnegative(), sante: z.number().int().nonnegative() })
    .optional(),
  domains: z.array(z.string()),
});

export const TaxonomySchema = z.array(z.object({ id: z.string(), label: z.string() }));

export type Vitals = z.infer<typeof VitalsSchema>;
export type Choice = z.infer<typeof ChoiceSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Case = z.infer<typeof CaseSchema>;
export type CaseIndexEntry = z.infer<typeof CaseIndexEntrySchema>;
export type Mode = Case['mode'];
