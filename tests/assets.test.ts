import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ICONS, PHOTOS } from '../src/ui/assets';

/**
 * INTÉGRATION DU PACK GRAPHIQUE
 *
 * Trois propriétés à préserver :
 *   · tout est local — aucun CDN, aucune police distante ;
 *   · tout est résolvable sous le sous-répertoire GitHub Pages ;
 *   · chaque référence pointe vers un fichier qui existe vraiment.
 */

const PUBLIC = 'public/assets/secur-quiz';

function walk(dir: string, ext: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, ext) : ext.test(e.name) ? [full] : [];
  });
}

const sources = walk('src', /\.(tsx?|css)$/).map((f) => ({ f, text: fs.readFileSync(f, 'utf8') }));

describe('ressources locales', () => {
  it('chaque icône déclarée existe dans le sprite', () => {
    const sprite = fs.readFileSync(`${PUBLIC}/icons/sprite.svg`, 'utf8');
    const missing = ICONS.filter((name) => !sprite.includes(`id="sq-${name}"`));
    expect(missing).toEqual([]);
  });

  it('chaque icône employée dans le code est déclarée', () => {
    const used = new Set<string>();
    for (const { text } of sources) {
      for (const m of text.matchAll(/<Icon\s+name=["']([a-z-]+)["']/g)) used.add(m[1]);
      for (const m of text.matchAll(/\bicon=["']([a-z-]+)["']/g)) used.add(m[1]);
      for (const m of text.matchAll(/icon:\s*'([a-z-]+)'/g)) used.add(m[1]);
    }
    const unknown = [...used].filter((n) => !(ICONS as readonly string[]).includes(n));
    expect(unknown).toEqual([]);
  });

  it('chaque photo existe en 400 et 800 px', () => {
    const missing = Object.values(PHOTOS).flatMap(({ file }) =>
      [400, 800]
        .map((w) => `${PUBLIC}/photos/${file}-${w}.webp`)
        .filter((p) => !fs.existsSync(p))
    );
    expect(missing).toEqual([]);
  });

  it('chaque chemin asset(...) du code pointe vers un fichier présent', () => {
    const missing: string[] = [];
    for (const { f, text } of sources) {
      for (const m of text.matchAll(/asset\(\s*['`]([^'`$]+)['`]\s*\)/g)) {
        if (!fs.existsSync(`${PUBLIC}/${m[1]}`)) missing.push(`${f} → ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('chaque url() des feuilles de style pointe vers un fichier présent', () => {
    const missing: string[] = [];
    for (const { f, text } of sources.filter((s) => s.f.endsWith('.css'))) {
      for (const m of text.matchAll(/url\(['"]?(\/assets\/secur-quiz\/[^'")]+)['"]?\)/g)) {
        if (!fs.existsSync(`public${m[1]}`)) missing.push(`${f} → ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('les icônes PWA et le favicon déclarés existent', () => {
    const config = fs.readFileSync('vite.config.ts', 'utf8');
    const html = fs.readFileSync('index.html', 'utf8');
    const refs = [
      ...[...config.matchAll(/src:\s*'(assets\/secur-quiz\/[^']+)'/g)].map((m) => m[1]),
      ...[...html.matchAll(/%BASE_URL%(assets\/secur-quiz\/[^"]+)"/g)].map((m) => m[1]),
    ];
    expect(refs.length).toBeGreaterThanOrEqual(6);
    expect(refs.filter((r) => !fs.existsSync(`public/${r}`))).toEqual([]);
  });

  it('le précache hors ligne inclut les formats du pack', () => {
    const config = fs.readFileSync('vite.config.ts', 'utf8');
    for (const ext of ['svg', 'webp', 'png', 'woff2']) expect(config).toContain(ext);
  });
});

describe('compatibilité GitHub Pages et absence de CDN', () => {
  it('aucun chemin absolu /assets/ ni /models/ dans le code TypeScript', () => {
    // Un chemin absolu viserait la racine du domaine, pas le sous-répertoire
    // du dépôt. Le code passe par asset(), fondé sur import.meta.env.BASE_URL.
    const offenders = sources
      .filter((s) => /\.tsx?$/.test(s.f))
      .filter((s) => /['"`]\/(assets|models)\//.test(s.text))
      .map((s) => s.f);
    expect(offenders).toEqual([]);
  });

  it('la base Vite est relative', () => {
    expect(fs.readFileSync('vite.config.ts', 'utf8')).toMatch(/base:\s*'\.\/'/);
  });

  it('aucune ressource distante dans le code ni dans index.html', () => {
    const files = [...sources, { f: 'index.html', text: fs.readFileSync('index.html', 'utf8') }];
    // Seule exception : le lien vers le texte de licence exigé par CC BY 4.0
    // (attribution du mannequin). C'est une navigation proposée, pas une
    // ressource chargée — le hors-ligne n'en dépend pas.
    const LICENCE_LINK = /^https:\/\/creativecommons\.org\/licenses\//;
    const offenders = files.flatMap(({ f, text }) =>
      [...text.matchAll(/(?:src|href|url)\s*[=(]\s*['"]?(https?:\/\/[^'")\s]+)/g)]
        .filter((m) => !(m[0].startsWith('href') && LICENCE_LINK.test(m[1])))
        .map((m) => `${f} → ${m[1]}`)
    );
    expect(offenders).toEqual([]);
  });

  it('aucune référence à un CDN de polices', () => {
    const offenders = sources.filter((s) => /fonts\.(googleapis|gstatic)\.com/.test(s.text));
    expect(offenders.map((s) => s.f)).toEqual([]);
  });

  it('aucun SVG public ne charge de ressource externe ni de script', () => {
    const offenders = walk('public', /\.svg$/).filter((f) => {
      const t = fs.readFileSync(f, 'utf8');
      return /<script|\son[a-z]+=|javascript:|href="https?:|<foreignObject/i.test(t);
    });
    expect(offenders).toEqual([]);
  });
});

describe('traçabilité du pack', () => {
  const manifest: { path: string; sha256: string; modified?: string }[] = JSON.parse(
    fs.readFileSync('docs/design/assets-manifest.json', 'utf8')
  );

  it('chaque fichier du manifeste est présent et intègre', () => {
    const bad = manifest.filter((e) => {
      const file = `public/${e.path}`;
      if (!fs.existsSync(file)) return true;
      return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== e.sha256;
    });
    expect(bad.map((e) => e.path)).toEqual([]);
  });

  it('les seuls fichiers modifiés sont documentés', () => {
    const modified = manifest.filter((e) => e.modified).map((e) => e.path);
    expect(modified.sort()).toEqual([
  "assets/secur-quiz/brand/logo-dark.svg",
  "assets/secur-quiz/brand/logo-light.svg",
  "assets/secur-quiz/brand/mark.svg",
  "assets/secur-quiz/icons/intervention.svg",
  "assets/secur-quiz/icons/sprite.svg",
  "assets/secur-quiz/pwa/favicon.svg",
  "assets/secur-quiz/pwa/icon-192-maskable.png",
  "assets/secur-quiz/pwa/icon-192.png",
  "assets/secur-quiz/pwa/icon-512-maskable.png",
  "assets/secur-quiz/pwa/icon-512.png"
]);
  });

  it('la maquette de référence n’est pas publiée', () => {
    // Elle comporte des croix rouges et des croix suisses : référence
    // d'ambiance uniquement, hors du dépôt public.
    expect(walk('public', /maquette/i)).toEqual([]);
  });
});
