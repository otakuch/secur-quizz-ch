# Comptes en ligne SECUR-QUIZ

## Configuration (Supabase)

Le site reste utilisable en invité tant que le projet n'est pas connecté. La connexion utilise le SDK officiel Supabase, par adresse e-mail et mot de passe ; aucun mot de passe n'est enregistré par SECUR-QUIZ.

1. Créer ou sélectionner un projet Supabase (région et coûts à confirmer par le propriétaire).
2. Appliquer la migration `supabase/migrations/202612200001_training_sessions.sql` dans le SQL Editor ou via les migrations Supabase. Vérifier les politiques RLS, y compris qu'un deuxième compte ne peut ni lire ni modifier les données du premier.
3. Authentication → URL Configuration : définir Site URL sur `https://otakuch.github.io/secur-quizz-ch/`, et autoriser cette même URL de redirection. Activer les confirmations d'e-mail et configurer le SMTP de production si nécessaire. Pour PKCE, ouvrir les liens de confirmation et récupération dans le même navigateur et appareil.
4. Récupérer l'URL HTTPS du projet et sa **publishable key** (`sb_publishable_…`). Ne jamais copier de clé secrète ou service_role dans le dépôt, ni dans le frontend.
5. GitHub → Settings → Secrets and variables → Actions → Variables : définir `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` ; redéployer. Pour une configuration locale, placer ces variables dans `.env.local` ou renseigner les champs publics du fichier `src/config/supabase.json`.
6. Tester deux comptes de test distincts : inscription avec confirmation, connexion, réinitialisation de mot de passe, déconnexion, synchronisation sur deux navigateurs et isolation par RLS. Vérifier l'accès invité et le retour hors ligne.

## Périmètre et limites

- Le compte Supabase gère l'authentification, les jetons et la récupération du mot de passe. Le nom affiché peut être modifié dans le profil.
- La synchronisation concerne l'historique des sessions enregistrées (quiz IAS 3 ou catastrophe, y compris celles jouées avec un code de groupe). Les exercices de pré-triage ne sont pas encore persistés dans cet historique, et le tableau du formateur, les préférences et la révision restent locaux.
- Les données invitées restent séparées : pas de transfert automatique dans un compte. Une session enregistrée peut être utilisée hors ligne ; une nouvelle authentification ou récupération nécessite Internet. Le cache local n'est pas un coffre-fort chiffré.
- Les modifications d'un même enregistrement sont fusionnées par date, avec suppression prioritaire en cas d'égalité ; jouer la même session simultanément sur plusieurs appareils n'est pas recommandé. Les marqueurs de suppression sont conservés sans contenu.
- Pas de rôle administrateur ni de droit médical accordé par un compte. Les utilisateurs ne saisissent pas d'informations sur de vrais patients.
- La création du projet, le test réel des e-mails et les tests RLS intercomptes sont obligatoires avant ouverture à des tiers.
