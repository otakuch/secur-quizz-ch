# Incident & Patient 360° : lot P0

Point de départ : `main` à `69eb92d` (v4.2, 282 tests). Branche de travail : `incident-p0`, non poussée.

## Matrice présent / partiel / absent (dépôt réel, 14.12.2026)

| Élément du prompt maître | État | Détail |
|---|---|---|
| Modes IAS 3, QCM catastrophe, révision, scope, PWA | Présent | 485 questions (30 cas, dont 26 publiés), cartes 63:88, hors ligne |
| Exercices pratiques 3D | Présent, désactivé | `src/config/features.json` → `practice: false` |
| Séance de groupe sans serveur | Présent | codes de séance et de résultat |
| Catastrophe Hub | **Livré (P0)** | 5 activités ; 3 affichées « Pas encore disponible » |
| Moteur `engine/incident` déterministe | **Livré (P0)** | commandes, journal, horloge logique, rejeu |
| Scénario de démonstration MCI-001 | **Livré (P0), brouillon** | 3 victimes, non relu |
| Pré-triage jouable hors ligne | **Livré (P0)** | examens, classement, événements, débriefing, rejeu |
| Pack `SECUR_QUIZ_Incident_Patient360.zip` | **Absent** | non joint : ni GLB, ni plans SVG, ni catalogues intégrés |
| Patient 360° (mannequin, picking) | Absent | P1, dépend du pack |
| Plan du site, ressources, METHANE, évacuation | Absent | P1 (maquette validée le 14.12) |
| IndexedDB, reprise d'un exercice | Absent | P1 : un exercice quitté est perdu |
| Comptes, EXCON, collectif | Absent | P2, exige un serveur |

Défauts de l'ancienne archive de démonstration cités par le prompt (scores en dur, scope fixe, changement de patient, rejeu) : non reproduits sur le dépôt réel, déjà couverts par des tests existants.

## Architecture

```
content/incidents/MCI-001.json      définition (brouillon)
src/engine/incident/
  schema.ts       Zod : incident, victimes par étapes, événements programmés
  triage.ts       référentiel START (version du corpus, non relue)
  reducer.ts      dispatch(def, state, command) → état + journal, ou rejet motivé
  projection.ts   learnerView : ce que l'écran a le droit de connaître
  scoring.ts      débriefing calculé, erreurs critiques à part
  replay.ts       reconstruction de l'état depuis les commandes
src/content/incidents.ts            chargement paresseux + validation
src/routes/Incident.tsx             CatastropheHub, IncidentExercise, débriefing
```

Règles tenues par des tests (`tests/incident.test.ts`, 15 tests) :

- **Déterminisme** : même définition, même graine, mêmes commandes → même état, sérialisation identique. Ni `Date.now()` ni `Math.random()` dans le moteur.
- **Horloge logique** : le temps n'avance que par `ADVANCE_TIME` ; la pause gèle temps et événements ; un événement part à la milliseconde exacte, une seule fois, dans un ordre stable.
- **Commandes** : identifiant unique (rejouée, elle n'agit qu'une fois), `expectedRevision` facultatif, rejet avec motif, état d'entrée jamais muté.
- **État caché** : la vue apprenant ne contient ni faits de triage, ni étape réelle, ni changement d'état. La catégorie attendue n'est écrite nulle part : elle est calculée par START sur l'état réel.
- **Brouillon** : `reviewed: true` est refusé sans le statut `reviewed`. MCI-001 reste étiqueté « Démonstration » à chaque écran.

En solo hors ligne, le contenu reste lisible dans le navigateur : c'est une règle d'affichage, pas un secret technique.

## Schéma d'un incident

Une victime a des **étapes** datées (`fromMs`). Chaque étape porte : l'apparence (visible sans examen), le résultat de chacun des six examens, et les faits du référentiel (`walks`, `breathes`, `respiratoryRate`, `radialPulse`, `obeysCommands`). Un changement d'étape est un événement programmé `patient_stage`, avec un objectif pédagogique et, au besoin, un indice perceptible (`cue`). Aucun modèle physiologique : rien n'évolue qui ne soit écrit.

## Débriefing

Numérateurs et dénominateurs uniquement : victimes classées conformément à START en fin d'exercice, victimes réévaluées après un changement d'état, classements posés sans examen. Les sous-triages d'une victime ROUGE ou NOIRE et les ROUGE non classées sont listés comme erreurs critiques. Ni note globale, ni score de survie, ni classement par vitesse.

## Limites et validations restantes

- MCI-001 et l'algorithme START du corpus sont à relire par un instructeur (libellés des examens, seuils, évolution de V-01).
- Les examens ne coûtent pas de temps simulé ; à arbitrer avec un instructeur.
- Pas de persistance : recharger la page abandonne l'exercice.
- Testé sous Chromium (390×844 et 1440×900). Aucun appareil réel.

## Refonte UI, premier lot (14.12.2026, après réception du kit graphique)

- **Kit fusionné** : 94 fichiers ajoutés sous `public/assets/secur-quiz/` et `public/models/secur-quiz/`, 64 identiques, manifeste SHA-256 vérifié (160 entrées, aucun écart). Deux fichiers du dépôt conservés (`icons/intervention.svg`, `icons/sprite.svg`) : la version du kit remet une croix sur l'ambulance, interdite par le test des emblèmes. Documents du kit dans `docs/design/kit/`.
- **Palette** : encre `#182B34`, texte secondaire `#556269`, navigation pétrole `--sq-nav` / `--sq-nav-deep`. Tests de contraste inchangés et verts.
- **Espace catastrophe** : barre latérale pétrole avec filigrane alpin à partir de 1180 px ; barre compacte en dessous.
- **Fiche victime avec corps en 3D** : mannequin BodyParts3D (dépôt GitHub ashemag/human-atlas, CC BY 4.0), déjà présent pour les ateliers, chargé à la demande. Un clic sélectionne une région (`src/features/anatomy3d/regions.ts`, fonction pure, côté du patient indépendant de la caméra) ; les examens proposés dépendent de la région et passent par le moteur, qui rejette un examen hors région. Liste de régions toujours disponible au clavier ; repli texte sans WebGL.
- Les six GLB procéduraux du kit ne sont pas utilisés (non précachés, contrôlé) : le modèle BodyParts3D les remplace, à la demande.

Non fait dans ce lot : navigation haute à sept entrées, plan du site, PMA, lésions et équipements sur le corps, constantes dans la fiche, débriefing selon la référence 03, comptes et formateur. Le découpage en régions est mesuré sur ce seul modèle et n'est pas relu.

## Mise à jour : fiche victime sans mannequin

Le mannequin 3D est retiré de la fiche de pré-triage et de l'aperçu HTML. Le rappel XABCDE est visible, distinct du référentiel START ; la sélection textuelle des régions, les examens, les catégories et le débriefing restent inchangés. Le GLB de pratique et le code des ateliers désactivés restent en réserve dans le dépôt, sans précache ni chargement dans la fiche victime. Aucun changement de règle clinique.

## Refonte suivant la référence graphique du 14.12.2026

La fiche de production et l'aperçu adoptent la structure de la maquette : navigation pétrole, capsules, trois colonnes, cartes identité/contexte, XABCDE et examens, constantes/observations/catégorie. La 3D reste retirée. Les onglets conduisent aux panneaux existants. METHANE/PMA/ressources/évacuation non implémentés restent désactivés dans le pré-triage. Aucune constante chiffrée, donnée d'identité ou action médicale n'est inventée dans la fiche de production. L'aperçu reste fictif. La fidélité visuelle doit être vérifiée dans un navigateur.


## Pré-triage simplifié (mise à jour du 17.12.2026)

- Cinq exercices fictifs pour victimes adultes : MCI-001, 002, 004, 005 et 006, soit 20 victimes initiales. L'illustration locale est un repère de contexte, non un support clinique.
- Choix d'un scénario ou tirage aléatoire sans répéter le dernier. Par défaut, la simulation ne fait pas avancer le temps ; le mode chronométré facultatif conserve les événements et la fin à échéance.
- Une fiche, six examens accessibles directement (résultats uniquement après action), rappel XABCDE repliable, choix provisoire, validation par victime, puis validation finale si chaque catégorie est confirmée. Aucune correction avant le débriefing. Pas de nouveau geste médical, matériel ou règle de triage.
- Les scénarios introduits sont des brouillons, à faire relire par un instructeur suisse avant tout usage évaluatif. Le moteur START du corpus est inchangé ; ses paramètres généraux ont été comparés à la description START adulte de CHEMM/HHS : https://chemm.hhs.gov/incident-primer/triage/start-triage. Cette référence américaine n'est pas une validation du référentiel suisse. L'avalanche du kit graphique reste hors sélection (contexte nécessitant des règles spécifiques).

### Difficulté et effectifs

Le nombre de victimes n'est plus indiqué dans le sélecteur, le briefing ou la simulation : seules les fiches et leur statut restent visibles. Les résultats chiffrés restent réservés au débriefing. Le même réglage de difficulté que dans l'accueil est disponible dans le hub.

- Découverte : 3 à 5 victimes initiales selon le scénario.
- Confirmé : 6 à 8 victimes ; Expert : 9 à 12, tirées à partir de la graine de session.
- Les profils adultes supplémentaires sont fictifs, stables et non relus cliniquement. Les victimes de base, leurs événements, le référentiel START et les durées optionnelles sont inchangés. Le débriefing et le rejeu sont calculés sur l'effectif réellement simulé.
