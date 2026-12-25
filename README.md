# Règle des persos

Application web pour la famille, sur téléphone et ordinateur, en **trois sujets** au choix (un bouton sur l'accueil et dans le menu change toute l'application) :

- **Anime & manga** (AniList) : tout ce qui suit ;
- **Jeux vidéo** (Wikidata et Wikipédia, ou IGDB) : les personnages de chaque jeu se réservent comme ceux d'un anime (top de 1 à 5 personnages, un seul propriétaire par personnage), avec défilé, tournoi, Top 10 jeux et liste des jeux joués ;
- **Pokémon** (PokéAPI) : une **équipe de 6 par jeu**, légendaires et fabuleux compris (autant qu'on veut, tant que l'équipe compte 6 Pokémon) ; un Pokémon n'a qu'un dresseur par jeu. Jeux proposés : Rouge Feu et Vert Feuille, Or HeartGold et Argent SoulSilver, Noir et Blanc, Noir 2 et Blanc 2, X et Y, Rubis Oméga et Saphir Alpha, Soleil et Lune, Ultra-Soleil et Ultra-Lune, et tous les jeux Switch (Épée et Bouclier, Diamant Étincelant et Perle Scintillante, Écarlate et Violet), sauf Let's Go, avec les Légendes (Arceus, Z-A). Défilé jeu après jeu, Top 10 Pokémon (tournoi), Top 10 jeux Pokémon, liste des jeux faits.

Les profils se lisent par sujet. Les duels se jouent dans un sujet (un Pokémon contre un Pokémon, un personnage de jeu contre un personnage de jeu).

En détail :

- **Top personnages par anime** : chacun choisit son top des personnages d'un anime, de 1 à 5. **Un personnage n'appartient qu'à une seule personne** : une fois choisi, personne d'autre ne peut le prendre.
- **Anime complet** : les saisons, films et suites d'un même anime sont réunis (L'Attaque des Titans = 6 saisons), avec **tous** leurs personnages fusionnés, sans doublon, du plus important au moins connu. La page d'une saison 2 renvoie à l'anime complet.
- **Manga inclus** : les personnages du manga d'origine (ou du light novel) s'ajoutent à ceux de l'anime, pour choisir aussi ceux qu'on ne voit que dans les scans. La page d'un manga renvoie à son anime.
- **Manga ouverts** : trois manga ont leur propre top, sur la page du manga : **Gantz** (l'anime n'en adapte que le début ; ses personnages sont réunis avec ceux du manga, et la page de l'anime renvoie au manga), **JoJolion** (JoJo partie 8) et **The JOJOLands** (partie 9), sans anime. Liste dans `src/domain/manga.ts`.
- **JoJo, partie par partie** : exception pour JoJo's Bizarre Adventure. Chaque partie (1 et 2, 3 Stardust Crusaders, 4, 5, 6 Stone Ocean, 7 Steel Ball Run, puis 8 JoJolion et 9 The JOJOLands en manga) est une œuvre complète à elle seule, avec son top ; dans les profils, tous les personnages JoJo sont réunis dans une seule carte, rangés par partie.
- **Défilé** : les anime complets passent un par un, des plus populaires aux moins populaires (un genre au choix), sans fin tant qu'AniList en a ; on touche ses personnages préférés dans l'ordre (le premier est n°1, le suivant n°2…, jusqu'à 5 ; toucher un choisi l'enlève), puis **Valider** : le top a la taille de la sélection (deux personnages : top 2) et l'anime suivant arrive. Aucune taille à choisir avant. Sur la page d'une œuvre aussi, **Prendre** suffit : le top commence à 1 et grandit à chaque prise, jusqu'à 5. Un anime où l'on a déjà un top ou des personnages (sur lui, l'une de ses saisons ou son manga) ne repasse pas.
- **Tournoi** : vos personnages s'affrontent deux par deux, vous choisissez votre préféré à chaque fois ; le tableau désigne votre **Top 10 personnages de tous les temps**, visible par la famille. On peut annuler un choix, s'arrêter et reprendre.
- **Ordre des anime** : partout (Explorer, Défilé), les plus populaires d'abord. Seul le membre à qui l'administrateur l'accorde peut choisir un autre ordre (tendances, mieux notés).
- **Administration** (réservée à l'administrateur de la famille) : **comptes de la famille** (créer un compte avec son pseudo, changer un pseudo, une adresse e-mail ou un mot de passe, supprimer un compte), droit de choisir l'ordre, annulation des duels bloqués, source des jeux vidéo (Wikidata ou IGDB, avec un test), sauvegarde de toutes les données en un fichier, **suppression de données** (le top d'une œuvre d'un membre ou de toute la famille, tout un sujet, les équipes des anciens jeux Pokémon).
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

Les anime, manga, personnages et images viennent de l'[API publique d'AniList](https://docs.anilist.co/) (gratuite, sans clé, usage non commercial). Les contenus réservés aux adultes sont exclus. Les jeux vidéo viennent de [Wikidata](https://www.wikidata.org) et de Wikipédia (gratuits, sans clé ; les 900 jeux les plus connus sont gardés dans `src/jeux/wikidata-jeux.json`, régénérés par `node scripts/jeux-wikidata.mjs`), ou, en option, d'[IGDB](https://www.igdb.com) (plus complet, par un relais Supabase qui garde la clé : voir le guide ; ses portraits manquants sont complétés par les wikis de fans [Fandom](https://www.fandom.com) et Wikipédia), les Pokémon de [PokéAPI](https://pokeapi.co) (gratuit, sans clé ; données gardées dans `src/pokemon/data.json`, régénérées par `node scripts/pokeapi.mjs`). Pour personnaliser son profil (avatar, fond, bannière), les images d'un personnage sont complétées par celles de sa page dans le wiki de fans de son œuvre ([Fandom](https://www.fandom.com), droits réservés à leurs auteurs).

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
src/jeux/             jeux vidéo : Wikidata et Wikipédia (par défaut) ou IGDB (relais supabase/functions/jeux)
src/pokemon/          données PokéAPI (espèces, jeux, Pokédex) ; scripts/pokeapi.mjs les régénère
supabase/functions/   relais IGDB (fonction « jeux ») et comptes de la famille (fonction « comptes »)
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
