# Règle des persos

Application web pour la famille, sur téléphone et ordinateur :

- **Top personnages par anime** : chacun choisit son top 1, 3 ou 5 des personnages d'un anime. **Un personnage n'appartient qu'à une seule personne** : une fois choisi, personne d'autre ne peut le prendre.
- **Anime complet** : les saisons, films et suites d'un même anime sont réunis (L'Attaque des Titans = 6 saisons), avec **tous** leurs personnages fusionnés, sans doublon, du plus important au moins connu. La page d'une saison 2 renvoie à l'anime complet.
- **Manga inclus** : les personnages du manga d'origine (ou du light novel) s'ajoutent à ceux de l'anime, pour choisir aussi ceux qu'on ne voit que dans les scans. La page d'un manga renvoie à son anime.
- **JoJo, partie par partie** : exception pour JoJo's Bizarre Adventure. Chaque partie (1 et 2, 3 Stardust Crusaders, 4, 5, 6 Stone Ocean, 7 Steel Ball Run) est un anime complet à elle seule, avec son top ; dans les profils, tous les personnages JoJo sont réunis dans une seule carte, rangés par partie.
- **Défilé** : les anime complets passent un par un, des plus populaires aux moins populaires (un genre au choix), sans fin tant qu'AniList en a ; on touche ses personnages préférés dans l'ordre, et dès que le top est complet il est enregistré et l'anime suivant arrive tout seul.
- **Tournoi** : vos personnages s'affrontent deux par deux, vous choisissez votre préféré à chaque fois ; le tableau désigne votre **Top 10 personnages de tous les temps**, visible par la famille. On peut annuler un choix, s'arrêter et reprendre.
- **Ordre des anime** : partout (Explorer, Défilé), les plus populaires d'abord. Seul le membre à qui l'administrateur l'accorde peut choisir un autre ordre (tendances, mieux notés).
- **Tops 10** : anime, manga, tout confondu, et un top 10 par genre.
- **Ma liste** : tout ce qu'on a vu ou lu (et ce qu'on veut voir), avec statut, note et avancement.
- **Duels** : on mise un de ses personnages contre celui d'un autre membre. La roue tire un jeu au hasard (Smash Bros., FIFA / EA FC, jeu de combat anime type Dragon Ball FighterZ, Mario Kart, Wii Sports). On joue pour de vrai, l'un déclare le gagnant, l'autre confirme, et **le gagnant prend le personnage du perdant**.
- **Famille** : les tops, listes et victoires de chacun ; activité récente sur l'accueil.
- **Profil personnalisé** :
  - **thème** : l'application prend les couleurs d'un de ses personnages, qui apparaît en fond (discret, normal ou marqué ; le personnage ou une couverture ou bannière liée à lui), en bas du menu de gauche sur ordinateur et en haut de la page Menu sur téléphone. La famille voit ce thème sur la page du membre ;
  - **aperçu** : « Voir mon profil comme la famille » montre sa page telle que les autres la voient ;
  - **avatar** : un de ses personnages, avec d'autres images au choix (couvertures et bannières des œuvres où il apparaît), recadré au doigt ou aux curseurs ;
  - **bannière**, visible par la famille : bannière officielle ou scène d'épisode d'un anime de ses personnages, bannière d'un anime cherché, ou image d'un personnage ;
  - **icônes du menu** remplacées par ses personnages.

Les anime, manga, personnages et images viennent de l'[API publique d'AniList](https://docs.anilist.co/) (gratuite, sans clé, usage non commercial). Les contenus réservés aux adultes sont exclus.

**En français** : l'interface est entièrement en français. AniList ne donne que l'anglais et le japonais ; l'application ajoute le **titre français** quand il existe (Wikidata : *Le Voyage de Chihiro*, *L'Attaque des Titans*…) et une **présentation en français** tirée de Wikipédia pour les œuvres connues. Sinon, le résumé anglais d'AniList reste disponible, avec un bouton « Traduire avec Google Traduction ». Les noms des personnages restent ceux d'AniList (noms propres).

## Deux modes

| Mode | Quand | Données |
| --- | --- | --- |
| **Connecté** | variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` définies | base Supabase gratuite de la famille, avec connexion |
| **Démo** | sans ces variables | famille fictive (Alex, Sam, Charlie, Robin), données dans le navigateur |

Mise en ligne pas à pas : [`docs/HEBERGEMENT.md`](docs/HEBERGEMENT.md).

## Développer

Prérequis : Node.js 22 ou plus.

```bash
npm install
npm run dev          # http://localhost:5173/ (mode démo sans .env.local)
```

| Commande | Ce qu'elle fait |
| --- | --- |
| `npm run lint` / `npm run typecheck` | ESLint, TypeScript strict |
| `npm test` | règles du jeu, client AniList (cache, limite de débit), **schéma SQL et sécurité dans un vrai PostgreSQL (PGlite)**, et la même partie jouée contre la base et contre le mode démo |
| `npm run build` | site dans `dist/` |
| `npm run test:e2e` | navigateur (format téléphone et ordinateur), AniList simulé : parcours complets dont un duel, accessibilité (axe-core), aucune requête vers un site tiers ; et le mode connecté avec Supabase simulé (connexion, pas de boucle de rechargement, déconnexion) |
| `npm run check` | tout, dans l'ordre |

## Structure

```text
supabase/schema.sql   tables, règles du jeu (fonctions), sécurité RLS
src/anilist/          client AniList (GraphQL, cache, file d'attente) et conversion des données
src/backend/          Backend (interface), SupabaseBackend, DemoBackend, session
src/domain/           règles partagées, roue des jeux, genres
src/screens/          un fichier par écran
src/ui/               composants, chargement des données
tests/                Vitest (dont PGlite)
e2e/                  Playwright
```

## Apparence

Thème sombre « nuit violette » par défaut, clair si l'appareil est en mode clair ; cartes de personnages façon collection, dégradé violet → rose, squelettes de chargement. Polices servies par le site (aucun service tiers) : [Unbounded](https://github.com/googlefonts/unbounded) et [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), licence SIL Open Font License 1.1, via les paquets Fontsource.

## Données personnelles

Pas de publicité, pas de pistage, pas de statistiques. Les données de la famille (pseudos, tops, listes, duels) sont dans votre projet Supabase, lisibles par les membres connectés seulement ; chacun ne modifie que les siennes. Le site n'accepte que deux origines réseau en plus de lui-même : AniList et votre projet Supabase (politique de sécurité du contenu).
