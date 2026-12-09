import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * EMBLÈMES PROTÉGÉS
 *
 * La croix rouge sur fond blanc, le croissant rouge et le cristal rouge sont
 * protégés par les Conventions de Genève et, en Suisse, par la loi fédérale
 * concernant la protection de l'emblème et du nom de la Croix-Rouge (RS 232.22).
 * Leur usage par un tiers est illicite, même à titre purement décoratif et même
 * pour une application de secours — c'est justement dans ce contexte que la
 * confusion avec un service protégé est la plus dommageable.
 *
 * Une croix rouge est apparue dans une version de l'interface. Ce test existe
 * pour qu'elle ne puisse pas revenir sans que quelqu'un s'en aperçoive.
 */

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(tsx?|css|html|svg)$/.test(entry.name) ? [full] : [];
  });
}

const files = sourceFiles('src').map((file) => ({
  file,
  text: fs.readFileSync(file, 'utf8'),
}));

/** Glyphes de croix susceptibles d'être rendus en rouge. */
const CROSS_GLYPHS = [
  '\u271A', // heavy greek cross
  '\u2719', // outlined greek cross
  '\u271B', // open centre cross
  '\u271D', // latin cross
  '\u2795', // heavy plus
  '\uFE62', // small plus
  '\uFF0B', // fullwidth plus
  '\u1F7A5', // heavy greek cross (plane 1)
];

describe('emblèmes protégés', () => {
  it('n’emploie aucun glyphe de croix dans l’interface', () => {
    const offenders = files.filter(({ text }) =>
      CROSS_GLYPHS.some((glyph) => text.includes(glyph))
    );
    expect(offenders.map((o) => o.file)).toEqual([]);
  });

  it('ne dessine pas de croix en SVG ou en pseudo-élément', () => {
    // Une croix se construit typiquement par deux rectangles croisés ou un
    // `clip-path` en polygone à 12 points.
    const offenders = files.filter(
      ({ text }) => /clip-path:\s*polygon\([^)]*(?:,[^,)]*){10,}\)/.test(text)
    );
    expect(offenders.map((o) => o.file)).toEqual([]);
  });

  it('ne nomme aucune classe ou variable évoquant l’emblème', () => {
    const offenders = files.filter(({ text }) =>
      /(?:^|[^a-z-])(?:red-?cross|croix-?rouge|redcross)/i.test(text)
    );
    expect(offenders.map((o) => o.file)).toEqual([]);
  });
});

/**
 * ASSETS GRAPHIQUES PUBLICS
 *
 * Le pack graphique v4 contenait un pictogramme d'ambulance portant une
 * croix tracée en SVG (« M6 12h5m-2.5-2.5v5 »). Croix sur véhicule de
 * secours : c'est précisément l'association que protège la loi. Elle a été
 * remplacée par une bande horizontale. Le contrôle ci-dessous détecte la
 * construction elle-même — un segment horizontal puis un segment vertical
 * de même longueur, croisés en leur milieu — quelle que soit la couleur.
 *
 * Seule exception : le « + » de la loupe de zoom, signe fonctionnel inscrit
 * dans un cercle, sans rapport avec l'emblème.
 */
const ALLOWED_PLUS: Record<string, string> = {
  'zoom-in.svg': 'signe + fonctionnel de la loupe',
  'sprite.svg#sq-zoom-in': 'même signe, dans le sprite',
};

function publicSvgs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return publicSvgs(full);
    return entry.name.endsWith('.svg') ? [full] : [];
  });
}

const NUM = String.raw`-?\d*\.?\d+`;
const PLUS = new RegExp(String.raw`h(${NUM})m(${NUM})[ ,]?(${NUM})v(${NUM})`, 'g');

function crossesIn(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(PLUS)) {
    const [h, dx, dy, v] = m.slice(1).map(Number);
    const centred = Math.abs(dx + h / 2) < 0.6 && Math.abs(dy + v / 2) < 0.6;
    if (centred && Math.abs(Math.abs(h) - Math.abs(v)) < 0.6) found.push(m[0]);
  }
  return found;
}

describe('emblèmes protégés — assets graphiques', () => {
  const svgs = publicSvgs('public');

  it('le détecteur reconnaît la croix d’origine du pack', () => {
    // Sans ce test, un détecteur cassé passerait silencieusement au vert.
    expect(crossesIn('M6 12h5m-2.5-2.5v5')).toHaveLength(1);
  });

  it('trouve bien les SVG du pack', () => {
    expect(svgs.length).toBeGreaterThan(40);
  });

  it('aucune croix construite dans les pictogrammes, hors loupe de zoom', () => {
    const offenders: string[] = [];
    for (const file of svgs) {
      const text = fs.readFileSync(file, 'utf8');
      const base = path.basename(file);
      if (base === 'sprite.svg') {
        for (const sym of text.matchAll(/<symbol id="([^"]+)"[\s\S]*?<\/symbol>/g)) {
          if (crossesIn(sym[0]).length && !ALLOWED_PLUS[`sprite.svg#${sym[1]}`]) {
            offenders.push(`sprite.svg#${sym[1]}`);
          }
        }
      } else if (crossesIn(text).length && !ALLOWED_PLUS[base]) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('le pictogramme d’intervention n’a plus de croix', () => {
    const icon = fs.readFileSync('public/assets/secur-quiz/icons/intervention.svg', 'utf8');
    expect(crossesIn(icon)).toEqual([]);
  });

  it('aucun glyphe de croix dans les SVG publics', () => {
    const offenders = svgs.filter((f) =>
      CROSS_GLYPHS.some((g) => fs.readFileSync(f, 'utf8').includes(g))
    );
    expect(offenders).toEqual([]);
  });
});
