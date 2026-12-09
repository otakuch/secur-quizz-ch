# Pack graphique SECUR-QUIZ v4 — intégration

Source : `SECUR_QUIZ_v4_Graphic_Assets.zip` (58 fichiers, intégrité SHA-256 vérifiée à l'import).
Emplacement : `public/assets/secur-quiz/`. Manifeste d'intégrité : `docs/design/assets-manifest.json`, vérifié par `tests/assets.test.ts`.

## Provenance et droits

| Ressource | Origine | Statut |
|---|---|---|
| SVG (logo, mark, pictogrammes, sprite, mannequin, cadres, grille, topographie) | Créations originales du pack | Sans dépendance d'asset tiers |
| Photos WebP (4 × 400/800 px) | **Générées par IA** pour SECUR-QUIZ | Illustratives, non documentaires |
| Icônes PWA PNG, favicon | Dérivées du mark | — |
| Tokens CSS | Pack (`secur-quiz-assets.css`), fusionnés dans `src/styles/tokens.css` | — |

Les photos portent un badge « Illustration » à l'écran : elles peuvent contenir des détails de matériel ou d'uniforme inexacts et ne doivent pas être lues comme une doctrine. L'hélicoptère de `secours-alpin` arbore une livrée rouge et blanche générique — ne pas en déduire une affiliation à un service de sauvetage existant.

## Modifications apportées au pack

| Fichier | Modification | Raison |
|---|---|---|
| `icons/intervention.svg` | Croix tracée sur l'ambulance (`M6 12h5m-2.5-2.5v5`) remplacée par une bande horizontale (`M5 12.5h7`) | Croix sur véhicule de secours = association protégée par la loi RS 232.22 et les Conventions de Genève |
| `icons/sprite.svg` | Même correction dans le symbole `sq-intervention` | Idem |

Le `+` de la loupe `zoom-in` est conservé : signe fonctionnel inscrit dans un cercle, sans rapport avec l'emblème. `tests/emblem.test.ts` détecte désormais toute croix construite en SVG dans `public/`, avec cette seule exception documentée.

## Exclusions

- **`docs/maquette-reference.webp` n'est pas versionnée.** Elle contient des croix rouges (logo, badges) et des croix suisses : référence d'ambiance générée, non contractuelle, incompatible avec un dépôt public. `tests/assets.test.ts` vérifie qu'elle n'est pas publiée.
- `flashcards/frame-back.svg` est présent mais non utilisé : sa réglure (y 505–640) traversait le texte de la justification au verso. Le verso reprend le cadre recto avec une teinte clinique.

## Palette : écarts assumés avec le pack

Mesurés, pas supposés (`tests/contrast.test.ts`) :

| Couleur du pack | Problème | Usage retenu |
|---|---|---|
| Corail `#EB7057` | Blanc dessus : 3,0:1 | Fond de l'onglet actif **avec texte graphite** (4,7:1) ; boutons en `#B9402D` (5,5:1 avec blanc) |
| Bleu `#5E9FAB` | 2,9:1 en texte | Décoratif ; texte et boutons en `#276A75` (6,0:1) |
| Bordure `#D8D6D1` | 1,4:1 | Séparateurs seulement ; contours de champs en `#85837F` (≥ 3:1, WCAG 1.4.11) |
| Ambre `#F4CD75` | 1,5:1 avec du blanc | Aplat sous texte graphite (9,2:1) |

Correction d'un défaut existant au passage : l'étiquette `PMA` du quiz affichait du texte jaune sur fond clair (2,1:1). Elle passe en aplat jaune, texte graphite.

## Mannequin de l'accueil

`anatomy/mannequin-front.svg` est un **schéma de navigation non calibré**. Les zones interactives sont des régions étiquetées, jamais des points : un point au centre du thorax se lirait comme un emplacement d'électrode, alors que c'est le sternum — zone que l'exercice scope exclut (palettes de défibrillation). Seule la calibration de l'atelier 3D fait foi. Une région n'existe que si l'exercice correspondant existe (2 aujourd'hui).

L'atelier 3D utilise désormais le mannequin BodyParts3D (section suivante).

## Mannequin 3D — BodyParts3D

| | |
|---|---|
| Fichier | `public/models/practice/mannequin.glb` (≈ 390 Ko, précaché) |
| Source | BodyParts3D 4.0, mesh « Skin » (FJ2810), via [human-atlas](https://github.com/ashemag/human-atlas) (code MIT) |
| Droits | © The Database Center for Life Science (DBCLS), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Référence | Mitsuhashi N. et al., Nucleic Acids Res. 2009, doi:10.1093/nar/gkn613 |
| Généré par | `scripts/build-anatomy.mjs` (reproductible, sans dépendance) |

**Modifications** (exigence CC BY : les signaler) :

1. **Couche externe seule.** Le mesh source est une coque à deux couches (externe ≈ +70 L, interne 2 mm en retrait, normales inversées) plus des débris. Seule la composante de plus grand volume signé positif est gardée : 44 744 → 22 379 triangles, sans simplification.
2. **Quantification** `KHR_mesh_quantization` (positions int16, normales int8), lue nativement par three.js. Les bornes d'accesseur sont en entiers quantifiés : en valeurs normalisées, three.js déduisait une sphère englobante ponctuelle, et le mannequin aurait été ignoré par le frustum culling **et par le lancer de rayon** — aucun clic n'aurait abouti. `tests/anatomy.test.ts` le verrouille.
3. **Pudeur.** Le modèle est un adulte masculin anatomiquement complet. Dans un rectangle pubien, les sommets antérieurs sont reposés sur une nappe de Coons tendue entre l'aine et le pubis, puis couverts par un **short de mannequin d'entraînement** généré (coque décalée de 5 mm, découpée par plans : ourlet net). L'ourlet (0,755 m) reste au-dessus de la fenêtre de pose du garrot.
4. **Couleurs neutres** : ivoire mat, sans teinte de carnation ; short pétrole sombre.

L'attribution est portée par `asset.copyright` du GLB, affichée sur chaque exercice (lien vers le texte de licence — seule URL externe tolérée par `tests/assets.test.ts`, car c'est un lien, pas une ressource chargée), et reprise dans le README.

**Calibration** : les centres des zones sont dérivés des os du même modèle (clavicules, sternum, cartilages costaux, fémur, rotule) et écrits dans `src/features/practice3d/anatomy.generated.json`. Les tolérances restent dans `calibration.ts`. À relire par un instructeur.

## Chemins et hors-ligne

- Tous les chemins passent par `asset()` (`src/ui/assets.ts`), fondé sur `import.meta.env.BASE_URL`. Les `url()` CSS absolus sont réécrits en relatif par Vite. Vérifié au build.
- Le chemin du modèle 3D était absolu (`/models/practice/mannequin.glb`) : il aurait échoué sous GitHub Pages. Corrigé.
- Précache : 98 entrées, dont les 58 fichiers du pack et le mannequin GLB (vérifié présent par `check-precache.mjs`). `scripts/check-precache.mjs` s'exécute après chaque build et échoue sur tout doublon, fichier absent ou révision manquante.

## Polices

Inter (sous-ensemble latin, variable) et IBM Plex Mono, empaquetées. Aucun de ces sous-ensembles ne contient `₂ ≤ ≥ →` : ces quatre glyphes sont rendus par la police système, comme avec les polices précédentes.

## Illustrations de cas — lot démo

Source : `SECUR_QUIZ_Illustrations_Cas_Demo.zip` (4 images × 400/800 px, WebP, **générées par IA**). Emplacement : `public/assets/secur-quiz/cases/`. Manifeste et SHA-256 : `docs/design/cases-manifest.json`, vérifiés par `tests/illustrations.test.ts`. Aucune croix ni emblème protégé relevé à l'agrandissement des insignes et du véhicule.

L'affectation aux cas vit dans `content/illustrations.json`. Critère : une image peut différer dans les détails, **jamais sur un élément qui pèse sur la décision** (sécurité de la scène, mécanisme, nombre et état des victimes).

| Image | Affectation | Motif |
|---|---|---|
| Douleur thoracique | IAS3-01, briefing | Tableau clinique concordant. ⚠️ Décor différent : salon, alors que le cas décrit un passant sur un banc, rue de Berne |
| Accueil au PMA | CAT-01, première question en phase PMA | Tente PMA en montagne, cohérente avec le Grand-Saint-Bernard |
| Collision multiple | **Non affectée** | Car debout, route sèche, aucun camion — le briefing de CAT-01 décrit un car couché sur le flanc, de la neige, du verglas, une falaise |
| Hémorragie de jambe | **Non affectée** | Aucun cas publié ne décrit une plaie de jambe chez un randonneur |

Les références du lot (`IAS3-DEMO-01`, `CAT-02`, `CAT-03`…) désignaient le prototype HTML, pas le corpus : elles n'ont pas été reprises telles quelles.
