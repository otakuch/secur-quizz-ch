import { z } from 'zod';
import raw from '../../content/variants/quiz-v1.json';
import type { Case, CaseIndexEntry, Mode } from './schema';

/** Banque éditoriale v1 : les slots sont append-only pour conserver les anciens codes. */
const VariantSchema = z.object({
  id: z.string().regex(/^(IAS3|CAT)-\d{2}$/),
  sourceId: z.string().min(1),
  mode: z.enum(['ias3', 'catastrophe']),
  title: z.string().min(1),
  reviewed: z.literal(false),
  description: z.string().min(1).optional(),
  prompts: z.record(z.string().min(1)),
});
const BankSchema = z.object({
  version: z.literal(1),
  slots: z.object({ ias3: z.array(z.string()).max(256), catastrophe: z.array(z.string()).max(256) }),
  variants: z.array(VariantSchema),
});
export const quizBank = BankSchema.parse(raw);
export const quizVariant = (id: string) => quizBank.variants.find(v => v.id === id);
export const quizSlots = (mode: Mode): readonly string[] => quizBank.slots[mode];

export function expandedQuizIndex(base: readonly CaseIndexEntry[]): CaseIndexEntry[] {
  return [
    ...base,
    ...quizBank.variants.map(v => {
      const row = base.find(c => c.id === v.sourceId && c.mode === v.mode && c.status === 'published');
      if (!row) throw new Error('Source de variante absente ou non publiée : ' + v.id);
      return { ...row, id: v.id, title: v.title };
    }),
  ];
}

/** Conserve la chronologie, les constantes, les choix et la correction du cas source. */
export function materializeQuizVariant(source: Case, id: string): Case {
  const v = quizVariant(id);
  if (!v || v.sourceId !== source.id || v.mode !== source.mode || source.status !== 'published')
    throw new Error('Variante incompatible : ' + id);
  const rename = (key: string) => key.startsWith(source.id + '-') ? id + key.slice(source.id.length) : id + '-' + key;
  for (const qid of Object.keys(v.prompts)) {
    if (!source.questions.some(q => q.id === qid)) throw new Error('Question source inconnue : ' + qid);
  }
  return {
    ...source, id, title: v.title,
    briefing: v.description ? { ...source.briefing, description: v.description } : source.briefing,
    questions: source.questions.map(q => ({
      ...q, id: rename(q.id), text: v.prompts[q.id] ?? q.text, reviewed: false,
      choices: q.choices.map(c => ({ ...c, id: rename(c.id) })),
    })),
  };
}
