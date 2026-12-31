/**
 * Tirets longs dans les textes de l'interface (chaînes et texte JSX).
 * Les commentaires ne sont pas concernés : ils ne s'affichent jamais.
 *
 * Usage : node scripts/ui-dashes.mjs [--apply]
 * Sans --apply, liste les occurrences et sort en erreur s'il en reste.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { untangle } from './typography.mjs';

const APPLY = process.argv.includes('--apply');
const TEXT = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
]);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(tsx?|mts)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [p] : [];
  });
}

/** Segments de texte affichable d'un fichier : [début, fin) dans la source. */
export function textRanges(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const visit = (node) => {
    if (TEXT.has(node.kind)) out.push([node.getStart(sf), node.getEnd()]);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

let found = 0;
for (const file of walk('src')) {
  const src = fs.readFileSync(file, 'utf8');
  const ranges = textRanges(src, file).filter(([a, b]) => /[—–]/.test(src.slice(a, b)));
  if (!ranges.length) continue;
  let next = src;
  for (const [a, b] of ranges.reverse()) {
    const before = src.slice(a, b);
    found++;
    console.log(`${file} : ${before.replace(/\s+/g, ' ').slice(0, 110)}`);
    next = next.slice(0, a) + untangle(before) + next.slice(b);
  }
  if (APPLY && next !== src) fs.writeFileSync(file, next);
}
if (!APPLY && found) {
  console.error(`❌ ${found} texte(s) d'interface avec un tiret long`);
  process.exit(1);
}
console.log(APPLY ? `✓ ${found} texte(s) corrigé(s)` : '✅ aucun tiret long dans les textes de l’interface');
