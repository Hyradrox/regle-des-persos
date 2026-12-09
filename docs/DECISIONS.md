# Décisions techniques

## API des œuvres : AniList

| Option | Pour | Contre | Choix |
| --- | --- | --- | --- |
| **AniList** (GraphQL) | gratuite, sans clé, appelable depuis le navigateur (CORS `*`), une requête donne une œuvre et ses personnages avec images, filtre `isAdult` | limite 90 requêtes/min (30 en mode dégradé, constaté en décembre 2026), partagée par toute la maison | **retenue** |
| Jikan (MyAnimeList non officiel) | gratuite, sans clé | API REST : plus de requêtes pour la même page ; ~3 requêtes/s, 60/min | non |

Parade à la limite : cache (mémoire + navigateur, 6 h à 7 jours selon la requête), une seule requête à la fois, respect des en-têtes `X-RateLimit-*`, nouvel essai automatique si l'attente demandée est courte, sinon message clair. Les tops, listes et duels gardent un **instantané** (titre, image) : les afficher ne demande aucun appel à AniList.

Identifiants : ceux d'AniList (œuvres et personnages). Un même personnage a le même identifiant dans toutes ses œuvres : la règle « un seul propriétaire » est donc globale (Goku pris dans *Dragon Ball Z* l'est aussi dans *Dragon Ball Super*).

## Français

AniList n'a ni titres ni résumés en français. Sources gratuites, sans clé, appelables depuis le navigateur :

- **Wikidata** (service SPARQL) : les œuvres y portent leur identifiant AniList (propriétés P8729 anime, P8731 manga), d'où le titre français et l'article Wikipédia, en **une requête par page de résultats** ;
- **Wikipédia en français** (API REST « summary ») : début de l'article de l'œuvre, ou de l'œuvre d'origine (manga, série, franchise : P144, P179, P8345). Texte sous licence CC BY-SA, source citée.

Les titres français s'affichent après ceux d'AniList (pas d'attente) et sont mis en cache une semaine, même quand rien n'est trouvé. Si Wikidata ne répond pas (erreurs 502 observées), l'anglais reste affiché, sans message d'erreur. Écarté : la traduction automatique des résumés par une API (DeepL, Google Cloud, Azure) : gratuite seulement avec un compte et une clé à cacher côté serveur. À la place, un lien « Traduire avec Google Traduction » n'envoie le texte que si l'utilisateur clique.

## Défilé et tournoi

- **Défilé** : une seule requête AniList donne 10 anime et leurs 12 personnages principaux (au lieu de 11 requêtes). Une « saison suivante » est un anime dont la préquelle est une série TV (relation `PREQUEL` vers un anime `TV` ou `TV_SHORT`) : cachée par défaut, car ses personnages sont souvent ceux de la saison 1. Le top est enregistré automatiquement 0,9 s après le dernier choix (le temps de corriger).
- **Tournoi** : tri par tournoi. Un tableau à élimination directe donne le n°1 ; on retire le champion de sa case et on ne rejoue que les matchs de son parcours pour le n°2, etc. Environ (n − 1) + 9 × log₂(n) duels pour un Top 10 parmi n personnages (≈ 74 pour 30), au lieu de n(n − 1)/2 comparaisons. L'état ne garde que l'ordre de départ et les réponses : le duel suivant se recalcule, ce qui rend l'annulation et la reprise simples et vérifiables (`tests/tournament.test.ts` contrôle le classement exact de 1 à 40 personnages).
- Le Top 10 est enregistré par `set_top_characters`, qui vérifie dans la base que chaque personnage appartient bien à la personne ; c'est un instantané (il reste même si un personnage est perdu en duel ensuite).

## Base : Supabase, règles dans la base

- Une base partagée est nécessaire : les choix des uns limitent ceux des autres.
- **Les règles sont appliquées par PostgreSQL** (fonctions `SECURITY DEFINER` qui vérifient `auth.uid()`), pas seulement par le site : clé primaire sur `character_id`, top 1/3/5, personnages bloqués pendant un duel (`for update` contre les doubles clics simultanés), jeu tiré par `random()` dans la base, transfert seulement après confirmation de l'autre joueur.
- Lecture : toute la famille lit tout (transparence du jeu). Écriture : chacun ses données ; tops, personnages, listes Top 10 et duels uniquement par les fonctions. Aucun droit pour `anon`.
- Images : seules les adresses `https://s4.anilist.co/` sont acceptées (contrainte SQL et site), ce qui interdit d'afficher une image de pistage.
- Échange de deux places : contrainte d'unicité **différable** (`set constraints … deferred`).

## Duels

Choisi avec l'utilisateur : les deux misent, le gagnant prend. États : `propose` → `en_cours` (jeu tiré) → `a_confirmer` → `termine` ; ou `refuse` / `annule`. Contester remet en `en_cours`. Le personnage gagné va à la première place libre du top du gagnant pour cet anime, sinon en **réserve** (seuls les gains de duel peuvent y être ; réduire son top libère les personnages choisis en trop mais garde les gains en réserve : impossible d'accumuler des personnages choisis).

## Mode démo et test « contrat »

`DemoBackend` reproduit les règles en TypeScript (mêmes codes d'erreur). `tests/contract.test.ts` joue **la même partie** contre la base (PGlite) et contre le mode démo : les deux doivent donner les mêmes résultats. Les tests de bout en bout tournent en mode démo avec AniList simulé.

## Sécurité du site

- Politique de sécurité du contenu (balise `<meta>`, GitHub Pages ne permettant pas d'en-têtes) : scripts et styles du site seulement, images d'AniList, connexions vers AniList et le projet Supabase.
- Aucun HTML d'AniList interprété : les résumés sont convertis en texte.
- Comptes créés par l'administrateur, inscriptions fermées ; seule la clé publique est dans le site.

## Comptes

Choisi avec l'utilisateur : l'administrateur crée les comptes dans Supabase. L'envoi d'e-mails gratuit de Supabase ne sert qu'à l'équipe du projet : pas de « mot de passe oublié » par e-mail, l'administrateur le change en SQL (voir le guide).
