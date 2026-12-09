/**
 * ILLUSTRATIONS DE CAS — lot démo (images générées par IA)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import data from '../content/illustrations.json';
import { caseIllustration, illustratedCases } from '../src/content/illustrations';

const index: { id: string; mode: string; status: string }[] = JSON.parse(
  fs.readFileSync('content/index.json', 'utf8')
);
const manifest = JSON.parse(fs.readFileSync('docs/design/cases-manifest.json', 'utf8'));

describe('illustrations des cas', () => {
  it('chaque fichier du lot est présent, intègre et décliné en 400/800 px', () => {
    for (const img of manifest.images) {
      for (const v of img.variants) {
        const file = `public/${v.path}`;
        expect(fs.existsSync(file), file).toBe(true);
        expect(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')).toBe(v.sha256);
      }
      expect(img.variants.map((v: { width: number }) => v.width)).toEqual([400, 800]);
    }
  });

  it('n’est affectée qu’à des cas publiés existants', () => {
    for (const id of illustratedCases()) {
      const entry = index.find((e) => e.id === id);
      expect(entry, `${id} inconnu`).toBeDefined();
      expect(entry!.status).toBe('published');
    }
  });

  it('une illustration de bascule PMA n’est posée que sur un cas qui a une phase PMA', () => {
    for (const [id, moments] of Object.entries(data.cases)) {
      if (!('pma' in moments)) continue;
      const entry = index.find((e) => e.id === id)!;
      const kase = JSON.parse(fs.readFileSync(`content/${entry.mode}/${id}.json`, 'utf8'));
      expect(kase.questions.some((q: { phase?: string }) => q.phase === 'pma'), id).toBe(true);
    }
  });

  it('chaque image affectée a un texte alternatif et existe dans le lot', () => {
    for (const id of illustratedCases()) {
      for (const moment of ['briefing', 'pma'] as const) {
        const img = caseIllustration(id, moment);
        if (!img) continue;
        expect(img.alt.length).toBeGreaterThan(10);
        expect(fs.existsSync(`public/assets/secur-quiz/cases/${img.id}-800.webp`)).toBe(true);
      }
    }
  });

  it('une image écartée est justifiée, pas oubliée', () => {
    const assigned = new Set(Object.values(data.cases).flatMap((m) => Object.values(m)));
    for (const img of manifest.images) {
      if (!assigned.has(img.id)) expect(data.unassigned, img.id).toHaveProperty(img.id);
    }
  });
});
