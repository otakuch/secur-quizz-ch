import { describe, expect, it } from 'vitest';
import { caseIndex, loadCase, quizCaseIndex } from '../src/content/loader';
import { quizBank, quizSlots, quizVariant } from '../src/content/quizBank';
import { drawCase, freshQuizSeed } from '../src/content/draw';
import { codeToSeed, createRng, QUIZ_BANK_V1, seedToCode } from '../src/engine/rng';
import { applyLevel, pickNextCase } from '../src/engine/session';
import { incidentCatalog, isBankIncident, loadIncident, incidentImage } from '../src/content/incidents';
import { startTriage } from '../src/engine/incident';
import { existsSync } from 'node:fs';

describe('banque de quiz hors ligne', () => {
  it('conserve les slots stables et les ids uniques', () => {
    expect(caseIndex.filter(c => c.status === 'published')).toHaveLength(26);
    expect(quizBank.variants).toHaveLength(14);
    expect(new Set(quizCaseIndex.map(c=>c.id)).size).toBe(quizCaseIndex.length);
    for (const mode of ['ias3','catastrophe'] as const) {
      const slots = quizSlots(mode);
      expect(slots).toHaveLength(20);
      expect(new Set(slots).size).toBe(slots.length);
      expect(slots.slice(0, caseIndex.filter(c=>c.mode===mode && c.status==='published').length))
        .toEqual(caseIndex.filter(c=>c.mode===mode && c.status==='published').map(c=>c.id));
    }
  });

  it('ne change pas les données cliniques, champs de compétence, réponses et justifications', async () => {
    let rewritten = 0;
    for (const variant of quizBank.variants) {
      const base = await loadCase(variant.mode, variant.sourceId);
      const alt = await loadCase(variant.mode, variant.id);
      expect(alt.title).not.toEqual(base.title);
      expect(alt.briefing.kind).toEqual(base.briefing.kind);
      expect(alt.questions).toHaveLength(base.questions.length);
      alt.questions.forEach((q,i) => {
        const original = base.questions[i];
        expect(q.id).not.toBe(original.id);
        expect(q.reviewed).toBe(false);
        expect(q.choices.map(c=>[c.text,c.correct])).toEqual(original.choices.map(c=>[c.text,c.correct]));
        expect(q.feedback).toEqual(original.feedback);
        expect(q.vitals).toEqual(original.vitals);
        expect(q.levels).toEqual(original.levels);
        expect(q.domains).toEqual(original.domains);
        expect(q.patientRef).toEqual(original.patientRef);
        expect(q.phase).toEqual(original.phase);
        expect(q.multiSelect).toEqual(original.multiSelect);
        if (q.text !== original.text) rewritten++;
      });
      for (const level of ['secouriste','sante'] as const) {
        expect(applyLevel(alt,level).questions).toHaveLength(applyLevel(base,level).questions.length);
      }
    }
    expect(rewritten).toBe(50);
  });

  it('épuisement du catalogue, puis répétition ; le nouveau code rejoue le cas sans historique', async () => {
    for (const mode of ['ias3','catastrophe'] as const) {
      const history: string[] = [];
      for(let i=0;i<quizSlots(mode).length;i++) {
        const seed = freshQuizSeed(mode,history,'secouriste',i+42);
        expect(seed).toBeGreaterThanOrEqual(QUIZ_BANK_V1);
        expect(codeToSeed(seedToCode(seed))).toEqual(seed);
        const first = await drawCase(mode,seed,history,'secouriste');
        const replay = await drawCase(mode,codeToSeed(seedToCode(seed)),[],'secouriste');
        expect(first).not.toBeNull();
        expect(first).toEqual(replay);
        expect(history).not.toContain(first!.id);
        history.push(first!.id);
      }
      expect(history.filter(id=>quizVariant(id))).toHaveLength(mode==='ias3'?8:6);
      const next = await drawCase(mode,freshQuizSeed(mode,history,'secouriste',123),[],'secouriste');
      expect(next?.id).not.toEqual(history.at(-1));
    }
  });

  it('les anciens codes continuent de tirer le corpus source', async () => {
    for (const mode of ['ias3','catastrophe'] as const) {
      for (const seed of [0,1,42,0xdeadbeef,0xffffffff]) {
        const old = pickNextCase(caseIndex,mode,[],createRng(seed));
        expect((await drawCase(mode,seed,[],'secouriste'))?.id).toBe(old.id);
        expect(codeToSeed(seedToCode(seed))).toBe(seed);
      }
    }
  });
});

describe('banque de scénarios fictifs', () => {
  it('fait varier les victimes dès Découverte et conserve le rejeu par graine', async () => {
    const rows = incidentCatalog.filter(c=>isBankIncident(c.id));
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      const combinations = new Set<string>();
      for(let seed=1;seed<=24;seed++) {
        const base = await loadIncident(row.id,'decouverte',seed);
        combinations.add(base.patients.map(p=>p.label).join('|'));
        expect(base.reviewed).toBe(false);
        expect(base.doctrineRef.reviewed).toBe(false);
        expect(base.patients).toHaveLength(row.patientCount);
        expect(await loadIncident(row.id,'decouverte',seed)).toEqual(base);
        const expert = await loadIncident(row.id,'expert',seed);
        expect(expert.patients.slice(0,base.patients.length)).toEqual(base.patients);
        expect(new Set(expert.patients.map(p=>p.label)).size).toBe(expert.patients.length);
        expect(expert.patients.length).toBeGreaterThanOrEqual(9);
        expect(expert.patients.length).toBeLessThanOrEqual(12);
        // Le moteur existant détermine les catégories ; le catalogue ne les stocke pas.
        expert.patients.forEach(p=>expect(['vert','jaune','rouge','noir']).toContain(startTriage(p.stages[0].facts).category));
      }
      expect(combinations.size).toBeGreaterThan(1);
      expect(existsSync('public/assets/secur-quiz/'+incidentImage(row.id,800))).toBe(true);
    }
  });
  it('les plans de situation ne sont plus distribués', () => {
    expect(existsSync('public/assets/secur-quiz/incident/maps')).toBe(false);
  });
});
