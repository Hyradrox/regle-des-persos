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

---

## Après une mise à jour de l'application

Quand une nouvelle version ajoute des tables ou des règles (par exemple le **Top 10 personnages** du tournoi, le **droit de choisir l'ordre des anime**, ou la **personnalisation du profil** : cadrage de l'avatar, bannière, menu, thème et son fond), relancez le script : **SQL Editor** › collez tout `supabase/schema.sql` › **Run**. Il ne supprime aucune donnée. Tant que ce n'est pas fait, l'application affiche « La base en ligne doit être mise à jour » à l'endroit concerné ; le reste fonctionne.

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

## En cas de problème

| Symptôme | Solution |
| --- | --- |
| Toujours en mode démo après la publication | vérifier les noms des variables (étape 5), puis relancer la publication |
| « Adresse e-mail ou mot de passe incorrect » | *Authentication › Users* : le compte existe-t-il, est-il confirmé (**Auto Confirm User**) ? |
| « Connexion impossible » | Internet, ou projet Supabase en pause : **Restore project** |
| « Une erreur est survenue » sur une action | relancer `supabase/schema.sql` (étape 2), puis recharger la page |
| « Trop de recherches d’un coup » | attendre le délai indiqué (limite d'AniList) |
