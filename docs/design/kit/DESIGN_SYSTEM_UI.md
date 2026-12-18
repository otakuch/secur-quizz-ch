# SECUR Clinical UI — guide de référence

## Identité

La nouvelle direction visuelle reprend les trois dernières maquettes : Patient 360°, commandement, débriefing. Elle fixe le contraste pétrole/corail/ivoire. L'ancienne direction reste en documentation. La marque du pack est celle du logo ECG existant, non les emblèmes variables des maquettes. Montagne en filigrane : `public/assets/secur-quiz/ui/alpine-sidebar.svg`.

| Token | Valeur | Usage |
|---|---|---|
| `--sq-bg` | #EFEEEB | Fond |
| `--sq-surface` | #FCFCFA | Panneau |
| `--sq-nav` | #104B55 | Sidebar |
| `--sq-nav-deep` | #0B3C45 | Fond profond |
| `--sq-primary` | #EB7057 | Accent |
| `--sq-primary-action` | #B9402D | Action principale, texte blanc |
| `--sq-secondary-action` | #276A75 | Actions secondaires et sélection |
| `--sq-secondary` | #5E9FAB | Accent clinique |
| `--sq-text` | #182B34 | Encre |
| `--sq-text-secondary` | #556269 | Texte secondaire |
| `--sq-border` | #D8D6D1 | Séparateurs |
| `--sq-monitor-bg` | #101719 | Instrumentation |

Le CSS `src/styles/secur-quiz-redesign.css` est scindé sous `.sq-redesign`. Les anciens styles restent présents pour faciliter la migration. Définir `--sq-alpine-art` dans l'AppShell avec une URL Vite locale. Ne pas traiter les couleurs cliniques IEC/triage comme décoratives ; appliquer les règles validées. Le corail clair n'est pas une couleur de texte blanc accessible par défaut. Typographie Inter locale ou système, chiffres monospace. Contrôles 48 px, rayons 8–18 px, grille fluide. Pas de polices fournies.

## Matrice écran / ressources

| Écran | Référence | Ressources runtime | Composants |
|---|---|---|---|
| Accueil | 04, 06 | brand, icons, anatomy, photos | AppShell, cartes modules, reprise |
| IAS 3 | 04, 05, 06 | cases, icons, monitor | ClinicalQuestion, AnswerOption, ScopePanel |
| Scope et pratique | 05, 06 | anatomy, monitor, models, equipment | AnatomyViewer, ElectrodeSelector, feedback |
| Flashcards | 04–06 | flashcards, icons | Deck, faces 63:88, contrôle clavier |
| Catastrophe Hub | 02 | incident/cases, icons | ScenarioCard, briefing, selecteur |
| Commandement | 02 | incident/maps, incident/icons, markers | Map, queue, horloge, journal |
| Patient 360° | 01 | incident/patients, decals, models | PatientIdentity, anatomy, vitals, observations |
| PMA | 01, 02 | incident/icons, patients | PMABoard, CasualtyCard |
| Débriefing | 03 | icons, patient thumbnails | KPI, timeline, domaines, replay |
| Résultats et groupes | 04, 05 | icons | Progression, comparaison, filtres |
| Formateur | 04, 05 | icons, incident/icons | EXCON, groupes, éditeur |

Les trois images prioritaires ne sont pas des fichiers d'interface à intégrer dans le runtime. Les scores et conclusions y sont des exemples. Les nouveaux SVG `body-marker-*` montrent des états UI (sélectionné, non évalué, observé), pas un algorithme de triage.

## Prototype

`ui-preview.html` comporte neuf vues de référence, en HTML/CSS/JS sans dépendance : accueil, situation, Patient 360°, PMA, QCM, cartes, débriefing, formateur et galerie. Les interactions d'exemple sont locales et éphémères. Il n'y a pas d'authentification, de persistance, de Three.js ni de validation clinique dans cet aperçu. Les images du mannequin sont schématiques. Les modèles GLB se trouvent dans le pack et restent non calibrés. Le prototype n'est pas une release SECUR-QUIZ.

Le rapport `ui-qa.json` concerne la version autonome rendue via Playwright/Chromium, sur cinq viewports. Les captures `ui-reference/preview-desktop.png` et `preview-mobile.png` montrent le prototype HTML, tandis que les fichiers WebP 01–09 documentent la direction visuelle. Les tests ne certifient ni WCAG, ni le dépôt React, ni le moteur clinique.
