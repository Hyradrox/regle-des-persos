# Mettre l'application en ligne pour la famille (gratuit)

| Rôle | Service gratuit | Ce qu'il fait |
| --- | --- | --- |
| Site web | **GitHub Pages** : <https://hyradrox.github.io/regle-des-persos/> | sert l'application |
| Anime, manga, personnages, images | **AniList** (API publique, sans clé) | interrogée directement par le navigateur |
| Comptes et données de la famille | **Supabase** (offre Free) | base PostgreSQL : tops, listes, duels ; connexion |
| Jeux vidéo | **Wikidata et Wikipédia** (sans clé) ; ou **IGDB** (Twitch, étape 7 facultative) | jeux et personnages |
| Portraits des personnages de jeux | **Wikis de fans Fandom** (sans clé), puis Wikipédia | images des personnages qu'IGDB ou Wikipédia n'ont pas |
| Pokémon | **PokéAPI** (sans clé) | Pokémon et jeux Pokémon |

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

Ce script contient aussi les règles du jeu : un personnage, un seul propriétaire ; top de 1 à 5 personnages ; une équipe de 6 Pokémon par jeu ; personnages bloqués pendant un duel ; jeu tiré au sort par la base ; gagnant confirmé par les deux joueurs. Il peut être relancé sans risque.

## Étape 3 : fermer les inscriptions

**Authentication** › **Sign In / Providers** › désactivez **Allow new users to sign up** › **Save**. Laissez le fournisseur **Email** activé.

## Étape 4 : créer un compte par membre de la famille

Pour chaque personne : **Authentication** › **Users** › **Add user** › **Create new user**.

- *Email* : son adresse. Aucun e-mail ne lui sera envoyé : pour un enfant sans adresse, une adresse inventée sous un nom de domaine qui vous appartient, ou une sous-adresse de la vôtre (`vous+lea@gmail.com`), convient.
- *Password* : au moins 10 caractères. Donnez-le à la personne : elle pourra le changer dans **Mon profil**.
- Cochez **Auto Confirm User**, puis **Create user**.

Chaque compte reçoit automatiquement un profil, avec pour pseudo le début de l'adresse e-mail. Chacun le change dans **Mon profil**, et peut y choisir un de ses personnages comme avatar.

Une fois l'étape 8 faite, l'administrateur crée les comptes suivants directement dans l'application (**Administration** › **Comptes de la famille**), avec le pseudo de son choix.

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

## Étape 6 : nommer l'administrateur, puis jouer

Un membre de la famille est **l'administrateur** : il a une page **Administration** dans l'application (lien dans **Mon profil**, dans le menu de gauche sur ordinateur et dans **Menu** sur téléphone). Il y gère les comptes de la famille (étape 8), donne ou retire le droit de choisir l'ordre des anime, annule les duels bloqués, choisit la source des jeux vidéo, télécharge une sauvegarde et supprime des données. Personne ne peut se nommer administrateur depuis le site : c'est fait une seule fois ici.

1. **SQL Editor** › **New query**, collez en remplaçant l'adresse par celle du compte de l'administrateur (étape 4) :

   ```sql
   update public.profiles set is_admin = true, can_sort = true
   where id = (select id from auth.users where email = 'adresse@de.ladministrateur')
   returning display_name, is_admin, can_sort;
   ```

2. **Run**. Le résultat doit afficher **une ligne** avec `is_admin` et `can_sort` à `true`. S'il est vide (*Success. No rows returned*), l'adresse ne correspond à aucun compte : lancez la requête ci-dessous pour voir les adresses exactes, puis recommencez.

   ```sql
   select u.email, p.display_name, p.is_admin, p.can_sort
   from public.profiles p join auth.users u on u.id = p.id
   order by u.email;
   ```

3. L'administrateur recharge la page : **Mon profil** affiche « Vous êtes l'administrateur ».

Si Supabase répond `column "is_admin" does not exist`, le script de l'étape 2 n'est pas à jour : relancez-le (« Après une mise à jour » plus bas), puis recommencez.

Ouvrez ensuite <https://hyradrox.github.io/regle-des-persos/>. La page **Connexion** demande l'adresse et le mot de passe : le mode démo a disparu. Sur téléphone, le navigateur propose d'**installer** l'application sur l'écran d'accueil.

## Étape 7 (facultative) : passer les jeux vidéo sur IGDB

Les trois sujets marchent tout de suite. Les **jeux vidéo** viennent par défaut de **Wikidata et Wikipédia** : gratuits, sans compte ni clé. Limites : seulement les jeux et personnages assez connus pour y figurer, et une image seulement quand le personnage a un article sur Wikipédia (en anglais).

Pour plus de jeux et de portraits, vous pouvez passer sur **IGDB** (la base de jeux de Twitch), gratuite pour un usage non commercial. Elle demande une clé et refuse les appels directs d'un navigateur : un petit relais sur Supabase (une « Edge Function », gratuite) garde la clé et fait les appels à la place du site. Comptez 15 minutes, sur ordinateur de préférence.

**Ce qui reste secret** : le **secret client** Twitch. Il ne va que dans les secrets de Supabase (sous-étape 5) : jamais dans le site, ni dans GitHub, ni dans un message.

1. **Compte Twitch avec double authentification**
   - Créez un compte sur [twitch.tv](https://www.twitch.tv) (gratuit), ou connectez-vous.
   - Activez la **double authentification** : avatar en haut à droite › **Paramètres** › **Sécurité et confidentialité** › **Activer l'authentification à deux facteurs** (numéro de téléphone, puis une application comme Google Authenticator ou Authy). Twitch la demande pour créer une application.

2. **Enregistrer une application Twitch**
   - Ouvrez [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps) et connectez-vous avec le même compte (acceptez les conditions de la console si Twitch les demande).
   - Cliquez sur **Enregistrer votre application** (*Register Your Application*) et remplissez :
     - **Nom** : un nom libre et unique sur Twitch, par exemple `regle-des-persos-famille` (s'il est déjà pris, ajoutez quelques chiffres) ;
     - **URL de redirection OAuth** : `http://localhost`, puis **Ajouter** (IGDB ne s'en sert pas, mais le champ est obligatoire) ;
     - **Catégorie** : **Website Integration** ;
     - **Type de client** : **Confidentiel** (*Confidential*). C'est important : seul ce type donne un secret.
   - Cochez la case anti-robot, puis **Créer**.

3. **Noter l'ID client et créer le secret**
   - Dans la liste des applications, cliquez sur **Gérer** (*Manage*) à côté de la vôtre.
   - Copiez l'**ID client** (*Client ID*) dans un bloc-notes.
   - Cliquez sur **Nouveau secret** (*New Secret*), confirmez, et copiez aussitôt le **secret client** : Twitch ne l'affiche qu'une fois. Si vous le perdez, recliquez sur **Nouveau secret** : l'ancien cesse alors de marcher, et il faudra mettre le nouveau à la sous-étape 5.

4. **Créer le relais dans Supabase**
   - Dans votre projet Supabase, menu de gauche **Edge Functions** › **Deploy a new function** › **Via Editor**.
   - Effacez l'exemple affiché et collez **tout** le contenu du fichier [`supabase/functions/jeux/index.ts`](../supabase/functions/jeux/index.ts) (sur GitHub : bouton **Copy raw file**).
   - Nom de la fonction, en bas : `jeux`, exactement (en minuscules, sans accent).
   - **Deploy function**. Attendez la fin (quelques secondes).
   - Ouvrez la fonction `jeux` › onglet **Details** (ou **Settings**) : **désactivez** l'option de vérification du jeton (*Verify JWT*, parfois *Enforce JWT verification* ou *Verify JWT with legacy secret*), puis **Save**. Le relais vérifie lui-même que l'appel vient d'un membre connecté de la famille : sinon il répond « non membre » sans appeler IGDB. Avec la vérification de Supabase activée, les nouvelles clés de connexion peuvent être refusées avant d'atteindre le relais.

5. **Ranger l'ID et le secret dans Supabase**
   - **Edge Functions** › **Secrets** (ou **Project Settings** › **Edge Functions** › **Secrets**).
   - Ajoutez deux secrets, en recopiant les noms exactement :
     - nom `IGDB_CLIENT_ID`, valeur : l'ID client ;
     - nom `IGDB_CLIENT_SECRET`, valeur : le secret client.
   - **Save**. Les espaces copiés par erreur au début ou à la fin sont ignorés.

6. **Tester depuis l'application** : l'administrateur ouvre **Administration** › **Source des jeux vidéo** › **Tester IGDB**.
   - « IGDB fonctionne : 50 jeux reçus » : tout est prêt.
   - Sinon, le message dit quoi corriger : fonction introuvable (sous-étape 4, vérifiez le nom `jeux`), secrets manquants (sous-étape 5), refus de Supabase (désactivez *Verify JWT*, sous-étape 4), ID ou secret refusé par Twitch (sous-étape 3), ou connexion non reconnue (déconnectez-vous et reconnectez-vous). Corrigez, puis retestez : pas besoin de redéployer le site.

7. **Basculer la famille sur IGDB** : toujours dans **Administration**, choisissez **IGDB (Twitch)**. C'est immédiat pour toute la famille (chacun voit le changement en rechargeant la page). Pour revenir en arrière : **Wikidata (sans compte)**, au même endroit.

Les personnages déjà réservés dans un jeu Wikidata restent à leur propriétaire : l'adresse d'un jeu garde sa source (`/jeu/Q…` pour Wikidata, `/jeu/<nombre>` pour IGDB) ; seuls l'Explorer, la recherche et le Défilé changent de source. Si un jour le secret change (Twitch › **Gérer** › **Nouveau secret**), mettez à jour `IGDB_CLIENT_SECRET` (sous-étape 5), puis retestez.

Sans base à jour (ancienne version du script), le choix de la source se fait encore à la publication : variable GitHub `JEUX_SOURCE` = `igdb` (**Settings** › **Secrets and variables** › **Actions** › **Variables**), puis relancer le déploiement. Le réglage de la page Administration a priorité sur cette variable.

**Liste des jeux connus (Wikidata)** : l'Explorer et le Défilé partent des 900 jeux les plus connus, gardés dans `src/jeux/wikidata-jeux.json`. Pour la mettre à jour (nouveaux jeux) : `node scripts/jeux-wikidata.mjs` (une quinzaine de minutes), puis publier. La recherche, elle, trouve tous les jeux de Wikidata, sans attendre.

## Étape 8 (recommandée) : gérer les comptes depuis l'application

Pour que l'administrateur crée les comptes, change un mot de passe oublié, une adresse e-mail ou un pseudo, et supprime un compte depuis **Administration** › **Comptes de la famille**, sans passer par Supabase. Comptez 5 minutes, sur ordinateur de préférence.

Créer ou modifier un compte demande la **clé secrète** du projet. Elle ne quitte jamais Supabase : une petite fonction (« Edge Function », gratuite) la lit là où Supabase la range lui-même, et vérifie auprès de la base que l'appel vient bien de l'administrateur. **Vous n'avez aucune clé à copier.**

1. **Créer la fonction**
   - Dans votre projet Supabase, menu de gauche **Edge Functions** › **Deploy a new function** › **Via Editor**.
   - Effacez l'exemple affiché et collez **tout** le contenu du fichier [`supabase/functions/comptes/index.ts`](../supabase/functions/comptes/index.ts) (sur GitHub : bouton **Copy raw file**).
   - Nom de la fonction, en bas : `comptes`, exactement (en minuscules, sans accent).
   - **Deploy function**, puis attendez la fin.
2. **Désactiver la vérification du jeton de Supabase** : ouvrez la fonction `comptes` › onglet **Details** (ou **Settings**) › désactivez *Verify JWT* (parfois *Enforce JWT verification*) › **Save**. La fonction fait elle-même une vérification plus stricte : seul l'administrateur passe.
3. **Vérifier que la base est à jour** : la fonction s'appuie sur `admin_check()`, ajoutée au script en version 6 (le script actuel est en version 7). Si ce n'est pas fait, relancez tout `supabase/schema.sql` (« Après une mise à jour » plus bas).
4. **Tester** : l'administrateur recharge l'application et ouvre **Administration** › **Comptes de la famille**. Les adresses e-mail des membres et leur dernière connexion s'affichent : c'est prêt.
   - « La gestion des comptes n'est pas encore installée » : la fonction n'existe pas ou n'a pas le nom `comptes` (sous-étape 1).
   - « Supabase refuse l'appel avant la fonction » : *Verify JWT* est encore activé (sous-étape 2).
   - « La fonction ne trouve pas la clé secrète » (rare) : **Project Settings** › **API Keys** › **Secret keys** › **Add new secret key**, copiez-la, puis **Edge Functions** › **Secrets** › ajoutez le secret nommé `COMPTES_SECRET_KEY` avec cette clé. Elle reste chez Supabase : jamais dans le site, ni dans GitHub.

Ce que l'administrateur peut faire ensuite, dans **Comptes de la famille** :

- **Créer un compte** : pseudo, adresse e-mail, mot de passe (bouton **Générer** pour en tirer un au hasard). Le compte sert tout de suite (adresse confirmée d'office, aucun e-mail envoyé). Le mot de passe s'affiche une fois, avec un bouton **Copier**, pour le transmettre.
- **Modifier** un membre : son pseudo, son adresse e-mail, ou un nouveau mot de passe (le membre pourra le changer ensuite dans **Mon profil**).
- **Supprimer le compte** d'un membre : son profil et toutes ses données partent avec lui (ses personnages redeviennent libres). Il faut taper SUPPRIMER pour confirmer. Ni son propre compte, ni celui d'un autre administrateur.

Le pseudo se change même sans cette étape (il passe par la base). Les mots de passe ne sont jamais lisibles, ni par l'administrateur, ni dans la sauvegarde.

---

## Après une mise à jour de l'application

Quand une nouvelle version ajoute des tables ou des règles (par exemple le **Top 10 personnages** du tournoi, le **droit de choisir l'ordre des anime**, la **personnalisation du profil**, les **jeux vidéo et Pokémon**, la page **Administration**, les **portraits des wikis de fans**, les **avatars venant de Pokémon, des jeux et des wikis de fans**, ou les **versions 6 et 7** : équipe Pokémon de 6 légendaires compris, comptes et suppression de données dans l'Administration, tops de 1 à 5 personnages), relancez le script : **SQL Editor** › **New query** › collez **tout** `supabase/schema.sql` › **Run**. Il ne supprime aucune donnée (c'est vérifié par des tests qui partent des anciennes versions avec des données : `tests/upgrade.test.ts`, `tests/upgrade-v6.test.ts`).

**Version 6 (Pokémon)** : l'équipe n'a plus de place 7 (légendaire) ni 8 (fabuleux). En relançant le script, un Pokémon de ces anciennes places prend la première place libre de l'équipe (1 à 6). Si l'équipe était déjà complète : gagné en duel, il passe en réserve ; choisi, il est rendu (et un duel en cours sur lui est annulé, sans gagnant). Les équipes des anciens jeux (Rouge et Bleu, Jaune, Or et Argent…) restent dans la base mais ne s'affichent plus que comme « Jeu retiré » ; l'administrateur peut les effacer dans **Administration** › **Supprimer des données** (sujet Pokémon › **Supprimer les jeux retirés**).

**Version 7 (tops de 1 à 5)** : un top peut maintenant compter 2 ou 4 personnages (avant : 1, 3 ou 5). Les tops existants gardent leur taille et leurs personnages. Tant que le script n'est pas relancé, choisir 2 ou 4 personnages affiche « Place invalide dans le top ».

- Si Supabase affiche **« Potential issue detected »** ou **« destructive operations »** : c'est normal (le script remplace des règles et d'anciennes versions de fonctions, pas vos données) : cliquez sur **Run this query**.
- Résultat attendu : *Success. No rows returned*. Si un message d'erreur rouge apparaît, rien n'a été changé : copiez le message pour le corriger.
- Tant que ce n'est pas fait, l'application affiche en haut de chaque page **« Base de données pas à jour »** (elle compare la version de la base, `schema_version()`, à la sienne) ; les anime et les duels continuent de marcher.

## Au quotidien

- **Mot de passe oublié** : les e-mails de réinitialisation ne partent pas (l'envoi gratuit de Supabase est réservé à l'équipe du projet). L'administrateur donne un nouveau mot de passe dans **Administration** › **Comptes de la famille** › **Modifier** (étape 8). Sans l'étape 8, dans **SQL Editor** :

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('NouveauMotDePasse123', extensions.gen_salt('bf'))
  where email = 'adresse@du.membre';
  ```

- **Laisser un membre choisir l'ordre des anime** (sinon : les plus populaires d'abord, pour tout le monde) : l'administrateur coche la case du membre dans **Administration** › **Choisir l'ordre des anime**. Le membre recharge la page pour voir « Classement » (Explorer) et « Ordre » (Défilé › Réglages) ; **Mon profil** lui indique s'il a le droit. Personne ne peut se l'accorder soi-même.
- **Un duel bloqué** (un joueur ne répond plus) : l'administrateur l'annule dans **Administration** › **Duels en cours**. Aucun personnage ne change de main. La page signale les duels sans nouvelle depuis plus de 3 jours.
- **Sauvegarde** : **Administration** › **Télécharger la sauvegarde** donne un fichier JSON avec toutes les données de la famille (profils, tops, listes, Tops 10, duels, réglages), sans adresse e-mail ni mot de passe. Faites-en une de temps en temps et gardez-la en lieu sûr. Le Supabase gratuit se met en pause après 7 jours sans visite : il ne perd rien (*Restore project* dans le tableau de bord), mais une copie rassure.
- **Changer d'administrateur** : dans **SQL Editor**, `update public.profiles set is_admin = (id = (select id from auth.users where email = 'adresse@du.nouveau')) returning display_name, is_admin;` (le nouveau devient administrateur, les autres ne le sont plus).
- **Ajouter un membre** : **Administration** › **Comptes de la famille** › **Créer un compte** (étape 8), ou étape 4.
- **Retirer un membre** : **Administration** › **Comptes de la famille** › **Modifier** › **Supprimer le compte** (ou *Authentication › Users › … › Delete user*). Ses personnages redeviennent libres, ses listes et ses duels sont supprimés.
- **Supprimer des données** sans supprimer de compte : **Administration** › **Supprimer des données**. Choisissez un membre (ou toute la famille) et un sujet : la liste montre chaque anime, jeu ou jeu Pokémon avec son nombre de personnages ; **Supprimer** efface ce top et rend ses personnages. Plus bas, **Tout supprimer** efface tout le sujet (tops, personnages, Top 10, listes, liste vu / lu ; pour toute la famille, aussi l'historique des duels de ce sujet) : il faut taper SUPPRIMER. C'est définitif : téléchargez d'abord une sauvegarde.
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
| « Les jeux vidéo ne sont pas encore activés » | seulement avec IGDB : l'administrateur lance **Administration › Tester IGDB**, qui dit quoi corriger (étape 7) ; en attendant, il remet **Wikidata (sans compte)** au même endroit |
| « Le relais des jeux vidéo refuse l'appel » | se déconnecter puis se reconnecter ; si ça continue : *Verify JWT* désactivé sur la fonction `jeux` (étape 7, sous-étape 4) |
| « Réservé à l'administrateur de la famille » | normal pour les autres membres ; pour l'administrateur : étape 6 pas encore faite |
| « La gestion des comptes n'est pas encore installée » ou « Supabase refuse l'appel avant la fonction « comptes » » | étape 8 : fonction `comptes` déployée sous ce nom, *Verify JWT* désactivé |
| « Ce jeu Pokémon n'est plus proposé » | les anciens jeux sont retirés : choisissez un jeu de la liste Pokémon |
| « Wikidata ne répond pas » | rare et passager : réessayez un peu plus tard |
| « IGDB ne répond pas » | secret Twitch périmé ou erroné : *Edge Functions › jeux › Logs*, puis un nouveau secret (étape 7, sous-étapes 3 et 5) |
