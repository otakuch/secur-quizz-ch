# 🚑 SECUR-QUIZ v4.1 — Training Suite (CH)

Simulateur d'entraînement pour secouristes **IAS 3** et intervenants en **médecine de catastrophe** en Suisse.

> **Note sur la v3 :** l'ancien README annonçait une génération de scénarios par l'API Google Gemini. Cette fonctionnalité n'existait pas dans le code livré — aucun appel réseau n'était présent. La v4 assume ce qu'elle est : **une base de scénarios validés, 100 % hors-ligne**, sans clé API ni dépendance à un service tiers. C'est un choix délibéré : du contenu médical relu par des pairs vaut mieux que du contenu généré non vérifié.


## Deux espaces (v4.1)

- **Quiz / SECUR-QUIZ** : QCM IAS 3 et catastrophe, révision, codes de session et séances de groupe.
- **Simulation / SECUR-SIM** : pré-triage interactif existant, catalogue de scénarios fictifs, journal et débriefing, sans plan de situation. Le PMA dynamique, le commandement et la session collective restent à développer; leurs QCM restent accessibles dans Quiz.
- Les comptes, référentiels, historiques de quiz, thèmes et cadre de pratique restent communs. Les difficultés sont indépendantes (migration de la préférence précédente au premier démarrage).
- Passer d'un espace à l'autre conserve la simulation en mémoire et suspend son horloge tant qu'elle est masquée. La simulation ne survit pas encore à un rechargement; les sessions de quiz conservent leur sauvegarde existante. Les exercices 3D restent désactivés.
- Accès direct : `?espace=quiz` ou `?espace=simulation` après choix du cadre. Pas de nouvelle dépendance ni service réseau.
- Les pré-triages restent des démonstrations non relues, et le plan ne révèle aucune classification.

---

## ✨ Ce que fait l'application

- **Mode IAS 3** — scénarios cliniques individuels, approche ABCDE.
- **Mode Catastrophe** — gestion de scène (METHANE), triage (START), poste médical avancé (PMA), TRACER.
- **Scope multiparamétrique** — relevé simulé des constantes (FC, SpO₂, TA, FR, GCS, tracé ECG).
- **Débriefing par domaine** — analyse de la maîtrise par protocole, pas par mots-clés.
- **Référentiels** — bibliothèque recherchable par thème (IAS 3, SRC, XABCDE, 144, KATAMED, METHANE, START, PMA et TRACER), liens vers les publications officielles et accès à la révision. Fiches embarquées, documents externes accessibles en ligne. Les projets et protocoles locaux non fournis sont identifiés comme tels.
- **Sessions reproductibles** — un code à 7 caractères rejoue exactement le même tirage, pour un débriefing collectif.
- **Hors-ligne** — installable en PWA, fonctionne sans réseau (tunnels, montagne, sous-sols).

## Comptes et synchronisation

Le mode invité conserve les sessions locales existantes. La connexion à un compte Supabase ouvre un espace séparé : les sessions individuelles sont synchronisées entre appareils, tandis que le cadre de pratique, la difficulté et le tableau du formateur restent locaux et isolés par compte. Aucun compte n'est simulé si Supabase n'est pas configuré.

Voir [configuration et sécurité des comptes](docs/ACCOUNTS.md).

## 🎚 Niveaux de pratique

Au premier lancement, une page de présentation explique les modules et permet de choisir son cadre d'intervention. Les visites suivantes ouvrent le tableau de bord ; le bouton « Présentation » permet de revenir à l'introduction. Le cadre d'intervention n'est pas un réglage de difficulté :

- **Secouriste (IAS 3)** — questions ramenées au champ de compétence défini par le [règlement IAS niveau 3](https://www.144.ch/wp-content/uploads/2023/04/First-Aid-IVR-Doc.-30-Kursreglement-IVR-Stufe-3-f.pdf) : évaluation X-ABCDE, surveillance au tensiomètre, thermomètre et oxymètre, glycémie capillaire, oxygène **sur délégation médicale**, BLS-AED SRC, garrot, immobilisation des extrémités, assistance aux professionnels. Aucun médicament de son propre chef, ni voie veineuse, ni ballon de ventilation, ni lecture d'ECG.
- **Professionnel de la santé** — corpus complet, gestes délégués et thérapeutiques compris.

### Comment le corpus est adapté

Une question dont la bonne réponse sort du champ IAS 3 n'est pas simplement retirée aux secouristes : elle reçoit une **variante secouriste** (`…-S`), même patient, même moment du scénario, avec la conduite attendue d'un secouriste — alerter, positionner, surveiller, ventiler au masque de poche, transmettre. L'original est réservé au niveau santé, et la variante prend sa place dans le déroulé du cas.

| | Questions servies |
|---|---|
| Secouriste IAS 3 | 377 (dont 45 variantes) |
| Professionnel de la santé | 380 |

Les questions sur la *limite* de compétence (« ne pas donner d'aspirine sans ordre médical ») restent au niveau secouriste : c'est précisément ce qu'il doit savoir.

Les adaptations vivent dans `content/adaptations/` — `niveaux.json` (variantes, niveaux imposés, corrections, cas publiés) `catastrophe-15.json` (87 questions ajoutées pour porter chaque cas catastrophe à 15) et `catastrophe-20.json` (70 questions qui prolongent chaque cas à 20 : réévaluations au PMA, rebondissements, régulation et transport, levée du dispositif) — appliquées par `npm run content:adapt`. `npm run content:audit` — exécuté par la CI — échoue si une question servie aux secouristes attend un geste hors champ, ou si son énoncé suppose de lire un ECG. ⚠️ Les 45 variantes et les 157 questions ajoutées sont à relire par un instructeur (`reviewed: false`).

## 📊 Contenu

| | Cas | Questions |
|---|---|---|
| IAS 3 publiés | 12 | 119 (dont 19 variantes secouriste) |
| Catastrophe publiés | 14 | 306 — 20 questions par cas à chaque niveau (157 ajoutées, 26 variantes secouriste) |
| **Récupérés** (statut `draft`) | 4 | 60 |
| **Total** | **30** | **485** |

Les cas récupérés proviennent de jeux de données présents dans la v3 mais **jamais chargés par l'application**. Les quatre cas IAS 3 récupérés (A à D) sont écrits au niveau réel d'un secouriste d'entreprise — alarme 144, X-ABCDE, DAE, garrot, oxymètre, limites de compétence : ils sont **publiés**. Les quatre cas catastrophe récupérés (`CAT-0x-R`) doublonnent les cas publiés et restent hors rotation.

## 🏗 Architecture

```
content/                  Contenu pédagogique — un JSON par cas
  index.json              Index léger (14 Ko), seul fichier chargé au démarrage
  taxonomy.json           Référentiel des domaines pédagogiques
  ias3/ catastrophe/      Cas chargés à la demande

src/
  content/schema.ts       Contrat Zod — validé en CI
  engine/rng.ts           PRNG déterministe (sessions partageables)
  engine/session.ts       Moteur : rotation, correction, analyse (TS pur, sans DOM)

scripts/
  migrate.mjs             Extraction depuis le monolithe v3
  lint-content.mjs        Garde-fou pédagogique (voir ci-dessous)

tests/                    21 tests — moteur + conformité du contenu
```

Le moteur ne touche pas au DOM : il est testable en CI et survivrait à un changement d'UI.

## 🩹 Débriefing : les fragilités avant le score

Le débriefing n'ouvre pas sur « 8/10 ». Un score en tête de page devient la seule chose retenue ; ce qui fait progresser, c'est de savoir **quoi reprendre**. L'ordre est donc : fragilités cliniques, puis maîtrise par domaine, puis total en encart de bas de page. Chaque fragilité porte une passerelle « Réviser ce domaine » qui ouvre un paquet de cartes filtré. `tests/ui.test.tsx` vérifie cet ordre dans le DOM.

## ⚠️ Le garde-fou pédagogique

`npm run content:lint` mesure un défaut qu'aucun test classique n'attrape : **le biais de longueur**.

Dans le contenu hérité de la v3, la bonne réponse est la plus longue dans **258 questions sur 259 (100 %)** — le hasard donnerait 33 %. Ratio de longueur : **2,68×**. Un stagiaire obtient un sans-faute en cliquant sur le pavé le plus gros, sans lire l'énoncé.

Le linter échoue tant que ce taux dépasse 50 %. La correction consiste à **déplacer la justification détaillée dans `feedback.correct`** — où elle est pédagogiquement utile — et à réécrire des distracteurs plausibles de longueur comparable.

```bash
npm run content:lint          # rapport synthétique
npm run content:lint:strict   # tous les avertissements, question par question
npm run content:balance       # déplace les justifications vers le débriefing
```

### État actuel de la dette

| | v3 héritée | aujourd'hui |
|---|---|---|
| Bonne réponse la plus longue | 258/259 (100 %) | 165/259 (64 %) |
| Ratio de longueur | 2,68× | **1,55×** (cible ≤ 1,6) |

`content:balance` a traité 134 questions en déplaçant la justification vers `feedback.correct` — **aucun texte supprimé, seulement relocalisé**.

Les 165 restantes relèvent d'un défaut différent : la bonne réponse *énumère plusieurs actions justes* quand les distracteurs n'en proposent qu'une. Les découper supprimerait du contenu clinique. Elles demandent un arbitrage médical — conversion en réponses multiples, ou distracteurs de richesse comparable.

La CI utilise un **cliquet** (`content/.length-bias-baseline.json`) : elle échoue si la dette augmente, pas tant qu'elle existe. Après chaque lot de corrections, abaisser le chiffre de référence.

### Ordre du pipeline

⚠️ `content:migrate` régénère depuis le monolithe v3 et **écrase le contenu curé**. Ne jamais le lancer seul :

```bash
npm run content:rebuild   # migrate → balance → adapt → typo → lint → audit, dans cet ordre
```

**Typographie.** Aucun tiret long (« — ») ni demi-cadratin à l'écran : `content:typo` (`scripts/typography.mjs`) les remplace par « : », une virgule ou « à » selon la phrase ; `content:adapt` l'applique aussi en écrivant. La CI vérifie le contenu (`typography.mjs --check`) et les textes de l'interface (`scripts/ui-dashes.mjs`, commentaires exclus).

**Titres et domaines.** `niveaux.json` réécrit les titres de cas incohérents (`titles`) et corrige le tagging automatique (`domains`) : METHANE et TRACER n'existent qu'en afflux de victimes ; les questions de transmission en urgence individuelle relèvent du domaine « Alerte et transmission du bilan ».

## File d'arrivée du pré-triage

- **Découverte** : tous les dossiers sont disponibles dès le départ et restent modifiables avant validation finale.
- **Confirmé** (6 à 8 victimes) et **Expert** (9 à 12) : nouveaux dossiers à intervalle de 12 s et 7 s respectivement, sans compteur ni compte à rebours. La file démarre avec deux dossiers en Confirmé et un en Expert, ou davantage si le scénario exige des victimes évolutives dès le départ. Une file vide reçoit la fiche suivante après environ deux secondes. Les arrivées continuent même sans chronomètre clinique et s'arrêtent en pause.
- Une catégorie validée transmet la victime et la retire de la file active. Une évolution clinique scénarisée ramène le dossier pour réévaluation. Les observations et toutes les décisions restent au journal, au débriefing et dans le rejeu. La validation finale n'est ouverte qu'une fois toutes les arrivées traitées; une fin chronométrée n'évalue pas les dossiers jamais accueillis.

## 🗂 Mode révision (cartes)

Un troisième mode, distinct des scénarios : la carte demande de **restituer** la conduite avant de la découvrir, sans propositions à comparer.

- Filtrable par domaine d'exercice et par thème pédagogique
- Paquet composé selon le niveau déclaré
- Auto-évaluation « acquis / à revoir » ; une carte ratée est réinsérée quelques positions plus loin — assez pour que d'autres s'intercalent, pas assez pour ne jamais la retravailler
- Clavier : `Espace` retourne, `1` à revoir, `2` acquis

**Effet secondaire utile :** la restitution ne présente aucun distracteur, donc le biais de longueur du corpus hérité n'a aucune prise sur ce mode. En attendant la réécriture des propositions, la révision teste déjà la connaissance réelle.

L'auto-évaluation est un choix assumé : corriger automatiquement du texte libre médical produirait une précision illusoire.

## 🩺 Le scope au poste médical avancé

Le comportement du moniteur diffère selon la phase, parce que la situation clinique diffère :

| | Intervention individuelle (IAS 3) | Poste médical avancé |
|---|---|---|
| Relevé des constantes | **aide facultative** | exigé avant de répondre |
| Le scope reste branché | oui, d'une question à l'autre | non, nouveau patient à chaque fois |
| Patient | le même du début à la fin | change à chaque question |
| Comparaison | écart depuis le relevé précédent | écart en cas de réévaluation |

**En intervention individuelle, le scope est une aide, pas une étape.** Toutes les questions se répondent sans lui. Une fois branché il le reste : on ne rebranche pas un monitorage sur le même patient à chaque décision. Et comme les constantes évoluent au fil de la prise en charge — IAS3-01 passe de 98 à 104, puis 48, puis l'arrêt, puis 72 après RACS — l'écart affiché rend visible l'effet des gestes posés.

En IAS 3, l'interface le dit explicitement (« Aide facultative », bouton secondaire, mention « non requis pour répondre ») : sans cela, le stagiaire croit devoir poser le scope à chaque question et prend l'habitude d'attendre l'instrument avant de décider.

**Pourquoi l'exiger au PMA.** Au PMA, chaque patient arrive inconnu et l'évaluation *est* la décision de triage — on ne classe pas quelqu'un sur une impression. En intervention individuelle, le patient est sous les yeux depuis le début : consulter le scope reste un choix.

**Identité patient.** Le moniteur affiche en permanence de qui il s'agit. Au PMA, attribuer à un patient les constantes d'un autre est une erreur réelle, et une interface qui ne distingue pas les patients l'encourage.

**Réévaluation.** Quand un patient déjà vu revient (« Réévaluation Patient A après 15 min »), l'écart avec le relevé précédent s'affiche. La flèche donne le sens de la variation, la couleur son interprétation clinique — les deux ne coïncident pas : une FC qui descend de 144 à 88 baisse (▼) et c'est une amélioration.

Le rapprochement repose sur `patientRef`, extrait de l'énoncé à la migration. Non identifié → `null`, et la comparaison est simplement désactivée : mieux vaut aucune tendance qu'un rapprochement entre deux patients différents.

## ⏱ Difficulté

Indépendante du niveau (secouriste / santé), qui choisit les questions. La difficulté fixe les conditions, et se choisit sur l'accueil, l'écran Entraînement ou à la création d'une séance :

| | Chronomètre | Aides |
|---|---|---|
| Découverte | aucun | toutes |
| Confirmé | 15 s + lecture (≈ 12 caractères/s), de 30 à 90 s ; +10 s si l'évaluation est exigée au PMA, +15 s en réponses multiples | toutes |
| Expert | 60 % du temps Confirmé, de 20 à 60 s | sans moniteur d'aide en urgence individuelle (au PMA, l'évaluation reste exigée) |

Temps écoulé : la question est verrouillée, comptée non réussie, et la correction s'affiche. Le code de séance porte la difficulté ; un code créé avant reste valide, en Découverte. Code : `src/engine/difficulty.ts`.

**Débriefing.** Il ne conclut que sur ce que la session permet : thèmes vus au moins deux fois, puis la liste des questions manquées avec la conduite attendue et leur référence.

## 🚨 Médecine de catastrophe : hub et simulation (lot P0)

L'entrée « Afflux de victimes » ouvre un hub de cinq activités. Deux fonctionnent : **Connaissances** (les scénarios à questions) et **Pré-triage**, une simulation où l'on examine des victimes avant de les classer, en temps simulé, avec événements, débriefing calculé et rejeu. Le scénario MCI-001 est un **brouillon de démonstration non relu**. Gestion du PMA, Commandement et Exercice collectif sont affichés comme indisponibles. Détail, matrice d'audit et limites : `docs/INCIDENT_P0.md`.

## 👥 Sessions multiples et séance de groupe

**Sessions conservées.** Chaque session est enregistrée sur l'appareil : plusieurs peuvent être en cours en même temps (reprendre, abandonner), et les sessions terminées forment un historique (50 au plus) dont on peut rouvrir le débriefing. Un rechargement de page ne perd plus rien.

**Séance de groupe, sans serveur.** Le site reste 100 % statique ; la comparaison passe par deux codes :

1. **Code de séance** (9 caractères, ex. `44K-MVP-69Y`) : le formateur le crée et le projette. Il fixe le module, le niveau et la graine du tirage — tous les participants jouent exactement le même scénario, dans le même ordre.
2. **Code de résultat** (~40 caractères) : chaque participant l'obtient en fin de session (pseudo, réussite question par question, durée) et le transmet au formateur, qui le colle dans le **tableau comparatif** : classement, détail par question, questions les plus échouées pour le débriefing, export CSV.

Les deux codes portent un contrôle de saisie (une faute de frappe est détectée), **pas une signature** : un participant déterminé peut fabriquer un code. Le dispositif convient à l'entraînement entre pairs, pas à une évaluation certificative. Rien ne quitte l'appareil sans que le participant le transmette lui-même. Code : `src/engine/seance.ts`, `src/engine/store.ts`, `src/routes/Seance.tsx`.

## 🖼 Illustrations de cas

Chaque cas s'ouvre sur son contexte (lieu, heure, témoins), illustré quand une image concordante existe. Les illustrations sont générées par IA, marquées « Illustration », et affectées dans `content/illustrations.json` selon un critère explicite : jamais d'image qui contredise un élément utile à la décision. Détail et images écartées : `docs/design/ASSETS.md`.

Correction au passage : le contexte des cas IAS 3 n'était **jamais affiché** — le cas s'ouvrait directement sur « l'homme est conscient, pâle, sudorifère », sans dire où ni ce que rapportaient les témoins.

## 🖐 Exercices pratiques 3D (désactivés)

> **Module désactivé** (`src/config/features.json` → `"practice": false`) en attendant la relecture de la calibration par un instructeur. Il disparaît de la navigation, du tableau de bord et des accès rapides ; three.js et le mannequin ne sont plus ni téléchargés ni précachés. Le code reste en place et testé (`tests/practice-disabled.test.tsx`, `tests/anatomy.test.ts`) : passer la valeur à `true` le réactive.

Deux gestes du programme ne se testent pas honnêtement par QCM : **poser un garrot** et **brancher un scope 3 brins**. Ils consistent à choisir un endroit sur un corps, pas une phrase dans une liste. Ils ont donc leur propre format, sur un modèle 3D orientable.

- **Scope 3 brins** — codage **IEC** (norme suisse et européenne) : rouge = bras droit, jaune = bras gauche, vert = jambe gauche. Le codage AHA nord-américain est différent, et la confusion est réelle chez qui a été formé sur du matériel importé. Le sternum est une zone à laisser libre (palettes de défibrillation, compressions).
- **Garrot sur cuisse** — environ 5–7 cm au-dessus de la plaie, sur le membre blessé, jamais sur une articulation. Poser sur la plaie, sur le genou ou sur la cuisse saine déclenche un message dédié plutôt qu'un simple « faux ».

**L'inversion rouge/jaune est sanctionnée.** Chaque électrode est évaluée contre *sa* cible, jamais contre la plus proche : trois électrodes bien placées mais interverties donnent un tracé faux, et l'exercice le dit.

**Séparation stricte.** Toute la correction vit dans `src/engine/placement.ts`, en géométrie pure — testée sans navigateur, et valable quelle que soit l'interface de saisie. La 3D ne fait que convertir un clic en coordonnées.

**Dégradation.** Sans WebGL, l'exercice affiche les repères décrits au lieu de planter : une tablette ancienne en salle de formation ne doit pas bloquer la séance. Le mannequin (≈ 390 Ko) est précaché à l'installation : l'atelier fonctionne hors ligne. Three.js, lui, n'est chargé qu'à l'ouverture d'un exercice.

### Lisibilité des indications

Les libellés du moniteur (FC, SpO₂, PNI…) étaient à **4,18:1** de contraste, sous le seuil WCAG AA — d'autant plus pénalisant qu'ils sont en très petit corps et fortement interlettrés. Chaque libellé reprend désormais **la couleur de son canal** (7:1 à 12:1), selon la convention des moniteurs : lisible *et* identifiable d'un coup d'œil, sans légende séparée.

Rappel : toute couleur destinée au canvas doit passer par `canvasColor()`. Le contexte 2D n'interprète pas les variables CSS et ignore l'affectation **sans lever d'erreur**, laissant un tracé noir sur fond noir.

### ⚠️ Emblème protégé

**Aucune croix rouge ne doit apparaître dans cette application.** La croix rouge sur fond blanc est protégée par les Conventions de Genève et, en Suisse, par la loi fédérale sur la protection de l'emblème. Son usage par un tiers constitue une infraction — y compris à but pédagogique, non lucratif, et sans intention de tromper.

Une croix rouge a été observée sur une capture d'écran de l'application. Elle ne provenait pas de ce dépôt, mais l'association « secours → croix rouge » est spontanée et le motif peut réapparaître. `tests/emblem.test.ts` fait échouer la CI si un glyphe en croix ou un SVG rouge en forme de croix entre dans les sources.

Pour évoquer le secours sans l'emblème : bandes rétroréfléchissantes, couleurs de triage START, orange véhicule, étoile de vie (celle-ci n'est pas protégée en Suisse, mais l'est aux États-Unis — à vérifier avant tout usage).

### ⚠️ Emblèmes protégés

La croix rouge sur fond blanc, le croissant rouge et le cristal rouge sont protégés par les Conventions de Genève et, en Suisse, par la **loi fédérale concernant la protection de l'emblème et du nom de la Croix-Rouge (RS 232.22)**. Leur usage par un tiers est illicite, même décoratif — et d'autant plus problématique dans une application de secours, où la confusion avec un service protégé est la plus plausible.

Une croix rouge est apparue dans une version de l'interface. `tests/emblem.test.ts` interdit désormais tout glyphe de croix, toute croix construite en `clip-path`, et tout nommage évoquant l'emblème.

Pour signaler le domaine médical, utiliser la couleur, la typographie ou le vocabulaire du triage — jamais l'emblème.

### Dimensionnement responsive de la carte

Une capture mobile a montré une carte occupant près de 60 % de l'écran pour une question de deux lignes, l'énoncé flottant au centre d'un vide considérable. La cause était structurelle : la carte était en `flex: 1` dans une colonne à `100dvh`, donc **contrainte de remplir l'espace restant quel que soit son contenu**. Une carte physique ne s'étire pas pour occuper la table.

Elle se dimensionne désormais sur son contenu, entre deux bornes :

| | Plancher | Plafond | Largeur |
|---|---|---|---|
| Mobile (≤ 560 px) | 17 rem | 72 dvh | pleine |
| Desktop | 24 rem | 38 rem | 460 px |
| Large (≥ 900 px) | 24 rem | 38 rem | 560 px |

Sur mobile, l'énoncé cale en haut de la zone de lecture plutôt qu'au centre : sur un écran haut, un centrage optique rejette le texte loin du regard. Les raccourcis clavier (`Espace`, `1`, `2`) disparaissent sur pointeur grossier. `tests/card-layout.test.ts` verrouille l'ensemble.

### Deux faces, deux matériaux

Le recto est une fiche blanche à bande perforée (talon d'étiquette de triage) ; le verso, une fiche PMA réglée sur fond vert clinique très dilué. Le côté où l'on se trouve se lit instantanément, sans avoir à lire le contenu — un liseré de 4 px ne suffisait pas.

Chaque face porte son titre : « Question » au recto, « Conduite attendue » au verso.

**Contraste.** Les composants de ce type posent souvent du texte blanc sur un pastel — un motif courant qui tombe autour de 1,9:1, très en dessous du seuil AA. Ici le verso teinté à 8 % donne 15,8:1 pour le corps de texte et 4,8:1 pour le titre.

### Retournement de carte

Le retournement est fait en **CSS 3D, pas en WebGL**. Sur un moteur 3D, le texte devient une texture : flou au zoom, non sélectionnable, invisible aux lecteurs d'écran, et il faut embarquer ~600 Ko de moteur. En CSS 3D, la carte est du texte réel qui tourne — pour zéro kilo-octet.

**Toute la carte est cliquable.** Sur tablette, et a fortiori avec des gants, viser un bouton coûte plus cher que toucher la carte. Les boutons conservent leur action propre : les clics qui en proviennent sont filtrés, sinon « Acquis » déclencherait aussi un retournement.

Conséquence à gérer : les deux faces coexistent dans le DOM. Sans précaution, le clavier atteindrait les boutons du verso avant le retournement. La face tournée est donc `aria-hidden` et ses boutons `disabled`.

### Effets graphiques de la carte

Les effets viennent des objets du métier, pas d'un registre décoratif générique : bande perforée du talon d'étiquette de triage au recto, réglure de fiche PMA au verso, reflet rétroréfléchissant qui traverse la face au retournement, et décollement de l'ombre pendant la rotation.

**Piège CSS à connaître.** Les deux états portaient le même `animation-name` :

```css
.card-flip[data-face='front'] .card-flip__inner,
.card-flip[data-face='back']  .card-flip__inner { animation: card-turn 0.58s; }
```

Une animation CSS ne redémarre pas quand le sélecteur change mais que les propriétés d'animation calculées restent identiques. Le reflet et le décollement ne jouaient donc **qu'au montage**, jamais aux retournements. La relance est aujourd'hui pilotée par `data-turn`, absent tant qu'aucun retournement n'a eu lieu, puis alterné. `tests/ui.test.tsx` verrouille ce comportement.

L'épaisseur du paquet est portée par `data-depth` : deux plans esquissés derrière la carte, qui s'effacent sur les trois dernières. Le nombre de cartes restantes se lit ainsi sans compteur.

### Lisibilité du moniteur

Les libellés de paramètres portent la couleur de leur canal, comme sur un moniteur réel : c'est ce qui relie un chiffre à sa courbe. Ils étaient auparavant en gris à 4,2:1 en corps 9 px — sous le seuil WCAG AA. Ils sont désormais à 10,7:1, et `tests/contrast.test.ts` verrouille ce niveau.

## 🧍 Exercices de placement 3D

Deux gestes : branchement d'un scope 3 brins (IEC) et pose d'un garrot.

**Séparation stricte.** Three.js convertit un clic en coordonnée locale, rien de plus. Toutes les règles cliniques vivent dans `src/engine/placement.ts`, en géométrie pure — sans DOM, sans GPU, testable en CI. On pourrait remplacer Three.js par une photo interactive sans toucher à une seule règle médicale.

**Règle critique.** Chaque électrode est évaluée contre *sa propre* cible avant qu'on regarde si elle occupe la zone d'une autre. Trois électrodes géométriquement bien posées mais interverties restent fausses : l'axe électrique s'inverse et le rythme peut être mal lu.

**Secours en cas de défaillance :** WebGL indisponible ou modèle GLB illisible → repères textuels validés ; Three.js → chargé paresseusement, absent de l'écran d'accueil. L'ancienne silhouette procédurale a été retirée : ses proportions ne correspondaient pas à la calibration, et un clic juste y aurait été jugé faux.

### Mannequin anatomique

La peau du modèle **BodyParts3D 4.0** (© DBCLS, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr)), via le repackaging [human-atlas](https://github.com/ashemag/human-atlas). `npm run anatomy:build -- <human-atlas>/public/models` régénère deux fichiers :

- `public/models/practice/mannequin.glb` — couche externe de la peau (22 379 triangles), quantifiée (`KHR_mesh_quantization`, lue nativement par three.js, sans décodeur), relief génital aplani et short de mannequin d'entraînement ajouté.
- `src/features/practice3d/anatomy.generated.json` — les repères, **dérivés des os** du même modèle puis projetés sur la peau.

Pourquoi les os : « 2,5 cm sous le bord inférieur de la clavicule, à la jonction tiers moyen / tiers latéral » se recalcule sur n'importe quel modèle ; « x = 0,22 » ne se recalcule pas. C'est ainsi que l'ancienne calibration plaçait RA et LA au-dessus de l'épaule.

L'attribution figure dans les métadonnées du GLB, à l'écran sur chaque exercice, et dans `docs/design/ASSETS.md`.

### Calibration

| Repère | Dérivé de | Tolérance |
|---|---|---|
| RA / LA | clavicule : 2,5 cm sous le bord inférieur, jonction tiers moyen / latéral | rayon 5,5 cm |
| LL | cartilages costaux 7–10 : 4 cm sous le rebord costal, ligne médio-claviculaire gauche | rayon 6 cm |
| Sternum (à laisser libre) | manubrium + corps du sternum | rayon 6 cm |
| Plaie | face antérieure de la cuisse gauche, mi-hauteur du fémur | rayon 2,5 cm |
| Axe du membre | diaphyse fémorale (oblique, comme le fémur) | — |
| Genou | centre de la rotule, milieu du membre | demi-épaisseur + 1 cm |
| Membre blessé | section de cuisse relevée sur la peau | rayon max + 1,2 cm, sous la main |

Les centres sont générés ; les tolérances sont des choix pédagogiques, écrits en clair dans `calibration.ts`. ⚠️ **À relire par un instructeur** avant usage en formation. `?debug3d=1` journalise les coordonnées d'un clic, `?debug3d=zones` visualise les sphères.

Deux niveaux de tests :
- `tests/placement.test.ts` — **cohérence des zones entre elles** : chevauchements et bandes de statut inatteignables (c'est ainsi qu'a été détecté un rayon de plaie de 4,5 cm qui réduisait la bande « trop bas » à 0,5 cm).
- `tests/anatomy.test.ts` — **zones confrontées au GLB livré** : chaque cible à moins de 2 mm de la peau, tout le pourtour de la cuisse conforme à 6 cm, la cuisse saine refusée, la rotule en zone articulaire.

## 🎨 Charte — SECUR Clinical Design System

L'interface suit le pack graphique v4 (`public/assets/secur-quiz/`, détail et provenance dans [`docs/design/ASSETS.md`](docs/design/ASSETS.md)) : fond minéral, panneaux blancs arrondis, navigation en capsules, corail d'action, bleu clinique, graphite. L'urgence vient du scénario, jamais de la surcharge graphique.

| Usage | Jeton | Valeur |
|---|---|---|
| Fond | `--sq-bg` | `#EFEEEB` |
| Surface / alternative | `--sq-surface` / `--sq-surface-alt` | `#FCFCFA` / `#E5E3DF` |
| Texte / secondaire | `--sq-text` / `--sq-text-secondary` | `#292C30` / `#62676B` |
| Corail (onglet actif, accents) | `--sq-primary` | `#EB7057` |
| Corail d'action (boutons) | `--sq-primary-action` | `#B9402D` |
| Bleu clinique / texte bleu | `--sq-secondary` / `--sq-secondary-action` | `#5E9FAB` / `#276A75` |
| Succès / danger | `--sq-success` / `--sq-danger` | `#287A58` / `#BC3038` |
| Moniteur | `--sq-monitor-bg` | `#101719` |
| Électrodes IEC RA / LA / LL | `--sq-iec-*` | `#D1333E` / `#F4CD75` / `#287A58` |

**Tensions résolues, mesurées.** Trois couleurs du pack ne portent pas de texte : blanc sur corail clair (3,0:1), bleu clair en texte (2,9:1), bordure `#D8D6D1` pour un champ (1,4:1). Le pack fournit lui-même les variantes conformes, utilisées à leur place. `tests/contrast.test.ts` vérifie les combinaisons réellement employées et documente ces limites par des tests négatifs.

**Typographie hors ligne.** Inter (variable, sous-ensemble latin) et IBM Plex Mono, empaquetées : aucune requête réseau.

**Emblème protégé.** Le pictogramme d'ambulance du pack portait une croix tracée en SVG ; elle est remplacée par une bande horizontale. `tests/emblem.test.ts` détecte toute croix construite dans les SVG publics.

### Responsive

| Largeur | Navigation | Accueil |
|---|---|---|
| < 900 px (mobile, tablette portrait) | Barre inférieure, zones sûres iOS | 1 colonne (< 768) puis 2 colonnes |
| ≥ 900 px | Capsules en barre supérieure | 2 colonnes, puis 3 dès 1200 px |

Vérifié par captures Playwright à 360, 390, 768, 1024, 1440 et 1920 px : aucun débordement horizontal.

## 🚀 Démarrage

```bash
npm install
npm run dev          # serveur de développement
npm run ci           # typecheck + tests + lint contenu
npm run build        # build statique → dist/, puis contrôle du précache hors ligne
```

Déploiement GitHub Pages : le build produit un site statique, sans backend. Base Vite relative (`./`) : le même build fonctionne à la racine d'un domaine et sous le sous-répertoire du dépôt.

`scripts/check-precache.mjs` s'exécute après chaque build : il échoue si le précache contient un doublon, un fichier absent ou une révision manquante. Ces défauts ne cassent pas le build — ils cassent le hors-ligne, silencieusement, dans le navigateur.

## ✍️ Contribuer au contenu

Un cas = un fichier JSON. Aucune connaissance de JavaScript requise, aucun HTML à toucher — contrairement à la v3 où le contenu était noyé dans un fichier de 7 596 lignes.

1. Copier un fichier de `content/ias3/` ou `content/catastrophe/`
2. Incrémenter l'identifiant
3. Renseigner `domains` depuis `content/taxonomy.json`
4. Passer `reviewed: true` après relecture par un pair
5. `npm run content:lint` avant toute pull request

## 📚 Sources & doctrine

- **SRC** — Swiss Resuscitation Council
- **IAS** — Interassociation de sauvetage
- **Protocoles PICA / HUG** — gestion des événements majeurs, TRACER, protocole brûlures de la Brigade Sanitaire Cantonale de Genève

## ⚠️ Avertissement

Outil d'entraînement théorique. Il ne remplace **en aucun cas** une formation certifiante officielle ni le jugement clinique d'un professionnel sur le terrain. Les auteurs déclinent toute responsabilité quant à l'usage des informations lors d'interventions réelles.

## 📄 Licence

CC BY-NC-SA 4.0 — la v3 n'avait pas de licence, ce qui interdisait juridiquement toute réutilisation par un centre de formation.

Tiers : le mannequin 3D dérive de BodyParts3D, © The Database Center for Life Science, sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) — Mitsuhashi N. et al., *BodyParts3D: 3D structure database for anatomical concepts*, Nucleic Acids Res. 2009 (doi:10.1093/nar/gkn613). Modifications : peau seule, couche externe, quantification, relief génital aplani, short ajouté.


## Banque de variations hors ligne (catalogue v1)

- **Quiz** : 26 cas sources et 14 variantes (20 entrées IAS 3, 20 catastrophe). Le fichier `content/variants/quiz-v1.json` contient les titres, les formulations alternatives et, le cas échéant, le contexte de briefing. Les 50 formulations alternatives ne modifient pas les faits médicaux, constantes, propositions, corrections, niveaux ou ordre des questions. Les variantes sont signalées non relues. La révision conserve le corpus source, sans duplication des cartes.
- **Simulation** : 10 contextes (5 historiques et 5 recomposés). `content/variants/incident-v1.json` décrit les lieux fictifs, les pools de profils et les variantes d'identité/présentation. 22 profils adultes dérivent des données de démonstration existantes. Les nouveaux contextes varient dès Découverte, avec une sélection déterministe des profils. Tous restent des démonstrations non relues. Les plans de situation ont été retirés, les illustrations et XABCDE conservés.
- **Codes** : les nouveaux codes à 7 caractères utilisent un espace réservé au catalogue v1 et un slot immuable. Le choix dépend du code, du mode et du niveau; les anciens codes continuent d'utiliser le corpus historique. Les codes formateur et résultats conservent leurs formats.
- **Ajout de contenu** : ajouter une entrée de variante à la banque, avec un identifiant inédit, un cas source publié, des identifiants de question existants et des formulations relues. Ajouter son identifiant **à la fin** de la liste de slots du mode; ne jamais renuméroter les slots ou réaffecter un identifiant existant. Les nouveaux scénarios de pré-triage référencent des profils selon des emplacements cohérents. Les tests de conformité doivent évoluer avec les ajouts. Toute nouvelle connaissance clinique nécessite une validation par un instructeur suisse.
- Les banques JSON sont embarquées dans l'application et contrôlées par les schémas et tests. Aucun appel réseau, serveur de données ou clé API n'est nécessaire.
