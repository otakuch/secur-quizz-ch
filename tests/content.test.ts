import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CaseSchema, CaseIndexEntrySchema } from '../src/content/schema';

const DIR = 'content';
const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));

describe('contenu migré', () => {
  it('index conforme', () => {
    for (const e of index) expect(() => CaseIndexEntrySchema.parse(e)).not.toThrow();
  });
  it('tous les cas conformes au schéma', () => {
    const errs: string[] = [];
    for (const e of index) {
      const raw = JSON.parse(fs.readFileSync(path.join(DIR, e.mode, `${e.id}.json`), 'utf8'));
      const r = CaseSchema.safeParse(raw);
      if (!r.success) errs.push(`${e.id}: ${r.error.issues.map(i=>i.path.join('.')+' '+i.message).slice(0,3).join(' | ')}`);
    }
    if (errs.length) console.log(errs.slice(0,15).join('\n'));
    expect(errs).toEqual([]);
  });
});
