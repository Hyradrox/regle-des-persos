# Mettre l'application en ligne pour la famille (gratuit)

| Rôle | Service gratuit | Ce qu'il fait |
| --- | --- | --- |
| Site web | **GitHub Pages** : <https://hyradrox.github.io/regle-des-persos/> | sert l'application |
| Anime, manga, personnages, images | **AniList** (API publique, sans clé) | interrogée directement par le navigateur |
| Comptes et données de la famille | **Supabase** (offre Free) | base PostgreSQL : tops, listes, duels ; connexion |

**Oui, il faut une base Supabase** : les choix de chacun doivent être partagés (un personnage pris par l'un n'est plus disponible pour les autres) et protégés par une connexion. Sans Supabase, le site tourne en **mode démo** (famille fictive, données dans le navigateur).

Coût : **0 €**, sans carte bancaire. Durée : 15 à 20 minutes, une seule fois.

> Utilisez un **nouveau projet** Supabase, distinct de celui de l'application CAPES : les comptes de la famille n'auront ainsi aucun accès à vos révisions. L'offre gratuite permet 2 projets actifs.

Les libellés de Supabase peuvent changer un peu : cherchez le mot le plus proche.

---

## Étape 1 : créer le projet

1. <https://supabase.com/dashboard> › **New project**.
2. *Name* : `regle-des-persos` ; *Database Password* : **Generate a password** (gardez-le, l'application n'en a pas besoin) ; *Region* : **Paris** (« West EU (Paris) ») ; *Plan* : **Free**.
3. **Create new project**, puis patientez 1 à 2 minutes.

## Étape 2 : créer les tables et les règles du jeu

1. **SQL Editor** › **New query**.
2. Collez **tout** le fichier [`supabase/schema.sql`](../supabase/schema.sql).
3. Cliquez sur le bouton vert **Run** (ou **Ctrl+Entrée**). Attention : **Ctrl+S** ne fait qu'enregistrer le texte, sans rien créer.
4. Résultat attendu : *Success. No rows returned*. Dans **Table Editor**, vous devez voir 6 tables marquées **RLS enabled** : `profiles`, `anime_tops`, `claims`, `rankings`, `library`, `duels`.

Ce script contient aussi les règles du jeu : un personnage, un seul propriétaire ; top 1, 3 ou 5 ; personnages bloqués pendant un duel ; jeu tiré au sort par la base ; gagnant confirmé par les deux joueurs. Il peut être relancé sans risque.

## Étape 3 : fermer les inscriptions

**Authentication** › **Sign In / Providers** › désactivez **Allow new users to sign up** › **Save**. Laissez le fournisseur **Email** activé.

## Étape 4 : créer un compte par membre de la famille

Pour chaque personne : **Authentication** › **Users** › **Add user** › **Create new user**.

- *Email* : son adresse. Aucun e-mail ne lui sera envoyé : pour un enfant sans adresse, une adresse inventée sous un nom de domaine qui vous appartient, ou une sous-adresse de la vôtre (`vous+lea@gmail.com`), convient.
- *Password* : au moins 10 caractères. Donnez-le à la personne : elle pourra le changer dans **Mon profil**.
- Cochez **Auto Confirm User**, puis **Create user**.

Chaque compte reçoit automatiquement un profil, avec pour pseudo le début de l'adresse e-mail. Chacun le change dans **Mon profil**, et peut y choisir un de ses personnages comme avatar.

## Étape 5 : relier le site à la base

1. **Project Settings** › **API Keys** (ou le bouton **Connect**) : notez la **Project URL** (`https://….supabase.co`) et la clé **publishable** (`sb_publishable_…`).
2. Ne copiez **jamais** la clé secrète (`sb_secret_…` ou `service_role`).
3. Dans le dépôt GitHub `Hyradrox/regle-des-persos` › **Settings** › **Secrets and variables** › **Actions** › **Variables** : créez `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`.
   Ou en terminal :

   ```bash
   gh variable set SUPABASE_URL --body "https://xxxx.supabase.co" -R Hyradrox/regle-des-persos
   gh variable set SUPABASE_PUBLISHABLE_KEY --body "sb_publishable_xxxx" -R Hyradrox/regle-des-persos
   ```

4. Relancez la publication : **Actions** › **Vérifier et déployer** › **Run workflow** (ou `gh workflow run deploy.yml -R Hyradrox/regle-des-persos`). Comptez environ 5 minutes.

## Étape 6 : jouer

Ouvrez <https://hyradrox.github.io/regle-des-persos/>. La page **Connexion** demande l'adresse et le mot de passe : le mode démo a disparu. Sur téléphone, le navigateur propose d'**installer** l'application sur l'écran d'accueil.

## Étape 7 (facultative) : passer les jeux vidéo sur IGDB

Les trois sujets marchent tout de suite. Les **jeux vidéo** viennent par défaut de **Wikidata et Wikipédia** : gratuits, sans compte ni clé. Limites : seulement les jeux et personnages assez connus pour y figurer, et une image seulement quand le personnage a un article sur Wikipédia (en anglais).

Pour plus de jeux et de portraits, vous pouvez passer sur **IGDB** (la base de jeux de Twitch), gratuite pour un usage non commercial, mais qui demande une clé et refuse les appels directs d'un navigateur. Un petit relais sur Supabase (une « Edge Function », gratuite) garde la clé et fait les appels. Comptez 15 minutes.

1. **Compte Twitch** : créez un compte sur [twitch.tv](https://www.twitch.tv) (gratuit) et activez la **double authentification** (Paramètres › Sécurité et confidentialité) : Twitch l'exige pour les développeurs.
2. **Application Twitch** : sur [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps), **Enregistrer votre application** :
   - Nom : `Regle des persos` (un nom libre) ;
   - URL de redirection OAuth : `http://localhost` (IGDB ne s'en sert pas) ;
   - Catégorie : **Website Integration** ; Type de client : **Confidentiel** ;
   - **Créer**, puis **Gérer** : notez l'**ID client**, cliquez sur **Nouveau secret** et notez le **secret client**. Ne le collez jamais dans le site ni dans le dépôt.
3. **Fonction Supabase** : dans votre projet Supabase, menu **Edge Functions** › **Deploy a new function** › **Via Editor**. Nom : `jeux` (exactement). Remplacez le contenu par celui du fichier [`supabase/functions/jeux/index.ts`](../supabase/functions/jeux/index.ts), puis **Deploy**. Laissez l'option de vérification du jeton (*Verify JWT*) activée : seuls les membres connectés peuvent s'en servir.
4. **Secrets** : **Edge Functions** › **Secrets** (ou *Project Settings › Edge Functions*), ajoutez :
   - `IGDB_CLIENT_ID` = l'ID client ;
   - `IGDB_CLIENT_SECRET` = le secret client.
5. **Basculer le site** : sur GitHub, dépôt › **Settings** › **Secrets and variables** › **Actions** › onglet **Variables** › **New repository variable** : nom `JEUX_SOURCE`, valeur `igdb`. Puis **Actions** › dernier « Déploiement » › **Re-run all jobs** (ou attendez la prochaine publication).

Les personnages déjà réservés dans un jeu Wikidata restent à leur propriétaire : l'adresse d'un jeu garde sa source (`/jeu/Q…` pour Wikidata, `/jeu/<nombre>` pour IGDB), seuls l'Explorer, la recherche et le Défilé changent de source. Pour revenir à Wikidata : supprimez la variable `JEUX_SOURCE` et relancez le déploiement. Si un jour le secret change (Twitch › Gérer › Nouveau secret), mettez à jour `IGDB_CLIENT_SECRET`.

**Liste des jeux connus (Wikidata)** : l'Explorer et le Défilé partent des 900 jeux les plus connus, gardés dans `src/jeux/wikidata-jeux.json`. Pour la mettre à jour (nouveaux jeux) : `node scripts/jeux-wikidata.mjs` (une quinzaine de minutes), puis publier. La recherche, elle, trouve tous les jeux de Wikidata, sans attendre.

---

## Après une mise à jour de l'application

Quand une nouvelle version ajoute des tables ou des règles (par exemple le **Top 10 personnages** du tournoi, le **droit de choisir l'ordre des anime**, la **personnalisation du profil**, ou les **jeux vidéo et Pokémon**), relancez le script : **SQL Editor** › **New query** › collez **tout** `supabase/schema.sql` › **Run**. Il ne supprime aucune donnée (c'est vérifié par un test qui part de l'ancienne version avec des données : `tests/upgrade.test.ts`).

- Si Supabase affiche **« Potential issue detected »** ou **« destructive operations »** : c'est normal (le script remplace des règles et d'anciennes versions de fonctions, pas vos données) : cliquez sur **Run this query**.
- Résultat attendu : *Success. No rows returned*. Si un message d'erreur rouge apparaît, rien n'a été changé : copiez le message pour le corriger.
- Tant que ce n'est pas fait, l'application affiche en haut de chaque page **« Base de données pas à jour »** (elle compare la version de la base, `schema_version()`, à la sienne) ; les anime et les duels continuent de marcher.

## Au quotidien

- **Mot de passe oublié** : les e-mails de réinitialisation ne partent pas (l'envoi gratuit de Supabase est réservé à l'équipe du projet). L'administrateur change le mot de passe dans **SQL Editor** :

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('NouveauMotDePasse123', extensions.gen_salt('bf'))
  where email = 'adresse@du.membre';
  ```

- **Laisser un membre choisir l'ordre des anime** (sinon : les plus populaires d'abord, pour tout le monde). Dans **SQL Editor**, avec l'adresse de son compte :

  ```sql
  update public.profiles set can_sort = true
  where id = (select id from auth.users where email = 'adresse@du.membre')
  returning display_name, can_sort;
  ```

  Le résultat doit afficher une ligne avec `can_sort` à `true`. S'il est vide (« Success. No rows returned »), l'adresse ne correspond à aucun compte : vérifiez-la avec la liste des membres et de leur droit :

  ```sql
  select u.email, p.display_name, p.can_sort
  from public.profiles p join auth.users u on u.id = p.id
  order by u.email;
  ```

  Dans l'application, la page **Mon profil** indique sous le bouton d'aperçu si le membre peut choisir l'ordre.

  Ou dans **Table Editor** › `profiles` : cochez `can_sort` sur sa ligne. Pour retirer le droit : `false`. Le membre recharge la page pour voir le choix « Classement » (Explorer) et « Ordre » (Défilé › Réglages). Personne ne peut se l'accorder depuis le site.

  Si Supabase répond `column "can_sort" does not exist`, le script n'a pas encore été relancé : faites d'abord « Après une mise à jour » ci-dessus.
- **Ajouter un membre** : étape 4.
- **Retirer un membre** : *Authentication › Users › … › Delete user*. Ses personnages redeviennent libres, ses listes et ses duels sont supprimés.
- **Voir les données** : *Table Editor*.

## Limites des services gratuits

| Limite | Ce que cela signifie ici |
| --- | --- |
| Supabase : 500 Mo de base | largement assez pour une famille |
| Supabase : **pause après 7 jours sans activité** | le site n'arrive plus à se connecter. Ouvrez le projet sur supabase.com et cliquez sur **Restore project** : rien n'est perdu. |
| AniList : 30 à 90 requêtes par minute, **pour toute la connexion Internet de la maison** | l'application garde les réponses en cache et n'envoie qu'une requête à la fois. En cas de dépassement, un message demande d'attendre quelques secondes. |
| AniList : usage non commercial | c'est le cas d'une application familiale |
| Wikidata et Wikipédia (jeux vidéo) : pas de clé, des requêtes raisonnables | réponses gardées en cache une semaine ; si Wikidata fait patienter, un bandeau affiche le temps restant et tout reprend seul |
| IGDB (jeux vidéo, en option) : 4 requêtes par seconde, usage non commercial | largement assez ; réponses gardées en cache un jour à une semaine |
| Supabase Edge Functions : 500 000 appels par mois | largement assez (une page de jeux = un appel, puis cache) |
| PokéAPI : aucune limite pour les images ; données gardées dans l'application | rien à faire ; pour un nouveau jeu Pokémon : `node scripts/pokeapi.mjs`, puis publier |

## En cas de problème

| Symptôme | Solution |
| --- | --- |
| Toujours en mode démo après la publication | vérifier les noms des variables (étape 5), puis relancer la publication |
| « Adresse e-mail ou mot de passe incorrect » | *Authentication › Users* : le compte existe-t-il, est-il confirmé (**Auto Confirm User**) ? |
| « Connexion impossible » | Internet, ou projet Supabase en pause : **Restore project** |
| « Une erreur est survenue » sur une action | relancer `supabase/schema.sql` (étape 2), puis recharger la page |
| « Trop de recherches d’un coup » | attendre le délai indiqué (limite d'AniList) |
| « Base de données pas à jour », ou « Données invalides » / « Place invalide dans le top » en jeux vidéo ou Pokémon | relancez tout `supabase/schema.sql` (voir « Après une mise à jour de l'application ») |
| « Les jeux vidéo ne sont pas encore activés » | seulement avec IGDB (variable `JEUX_SOURCE=igdb`, ou un ancien lien `/jeu/<nombre>`) : étape 7, fonction `jeux` déployée sous ce nom exact, secrets `IGDB_CLIENT_ID` et `IGDB_CLIENT_SECRET` renseignés |
| « Wikidata ne répond pas » | rare et passager : réessayez un peu plus tard |
| « IGDB ne répond pas » | secret Twitch périmé ou erroné : *Edge Functions › jeux › Logs*, puis un nouveau secret (étape 7, point 2) |
