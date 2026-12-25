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

## Anime complet (saisons réunies)

AniList enregistre chaque saison comme une œuvre. `src/anilist/franchise.ts` reconstitue l'anime complet :

- **Remonter** vers la première saison par les « préquelles » de format série TV ; un film ou une ONA n'est traversé que s'il est lui-même précédé d'une série TV (Demon Slayer : saison 1 → film du train de l'infini → arc TV). Ainsi un film annexe (Jujutsu Kaisen 0) ou une OVA ne devient jamais la « première saison ».
- **Descendre** par les « suites » TV, TV courte, ONA ou film.
- Une requête suit les liens sur 3 niveaux. Constat sur l'API réelle : au-delà de 2 niveaux, AniList renvoie une liste de liens **vide** au lieu de la vraie ; ces listes vides comptent donc comme « inconnu » (une nouvelle requête est faite si besoin). Test de non-régression dans `tests/franchise.test.ts`.
- Personnages : une requête groupée (alias GraphQL `s0`, `s1`…) donne la page N de chaque saison ; fusion par identifiant, rôle le plus important gardé, tri principaux puis popularité (`favourites`). Pour L'Attaque des Titans : 38 personnages distincts dès la première page, la suite à la demande.
- Le top d'un anime complet est rattaché à sa **première saison** ; la page d'une saison suivante renvoie vers elle.

## Manga inclus dans les tops

Demandé par l'utilisateur, pour les personnages qu'on ne voit que dans les scans. Chaque saison d'un anime pointe vers son œuvre d'origine (lien AniList « SOURCE ») ; ses personnages s'ajoutent à la requête groupée des saisons (`characterMediaIds`, au plus 12 œuvres : les saisons d'abord, puis 3 manga au plus).

- Choix du manga (`pickSources`) : les liens « SOURCE » de type MANGA au titre proche (mêmes 5 premières lettres, en romaji ou en anglais) ; à défaut, le seul manga lié ; sinon, de la même façon, le light novel. One Piece pointe aussi vers un light novel annexe, un recueil d'histoires courtes d'Oda et un one shot : seul le manga principal est gardé (vérifié sur l'API réelle, comme L'Attaque des Titans, Demon Slayer, Re:Zero et chaque partie de JoJo).
- Le top reste rattaché à l'anime complet ; la page d'un manga renvoie à l'anime qui l'adapte (`animeOfManga` : la première série TV, sinon la plus ancienne adaptation). Un manga sans anime n'a pas de top de personnages.

## Manga ouverts : Gantz, JoJolion, The JOJOLands

Demandé par l'utilisateur (décembre 2026) : les manga restent bloqués, sauf Gantz et JoJo parties 8 et 9. Liste fixe dans `src/domain/manga.ts` (identifiants AniList vérifiés sur l'API réelle : Gantz 30564, JoJolion 55515, The JOJOLands 138072, aucun réservé aux adultes). Pour ces trois manga :

- le top se fait **sur la page du manga** (`/manga/…`, `workType` les range en MANGA), avec ses personnages et ceux des anime qui l'adaptent (`getMangaWork` : liens « ADAPTATION » de format TV, ONA ou film, du plus ancien au plus récent) ;
- **Gantz** : l'anime (2004) n'adapte que le début ; sa page, et le défilé, renvoient au manga (`openMangaAmong` sur les œuvres d'origine), pour un seul top Gantz ;
- **JoJolion** et **The JOJOLands** prennent leur place dans « JoJo, partie par partie », après Steel Ball Run, tant qu'AniList ne leur connaît pas d'anime ; le top est enregistré sous le titre de la partie (« JoJo’s Bizarre Adventure – Partie 8 : JoJolion »), pour la carte JoJo des profils.

La base n'a rien à changer : un manga a déjà un identifiant AniList (sous 1 000 000 000), donc les mêmes règles qu'un anime.

## JoJo, partie par partie

Demandé par l'utilisateur. Sur AniList, tout JoJo forme une seule chaîne de suites (10 œuvres, de la série de 2012 à Steel Ball Run). La réunir mélangerait des héros qui n'ont rien à voir ; JoJo est donc découpé par **partie** (`src/domain/jojo.ts`, `jojoPart` dans `franchise.ts`) :

- La partie se lit dans le titre AniList (mots-clés anglais ou japonais romanisés : Stardust, Diamond/Kudakenai, Golden Wind/Ougon no Kaze, Stone Ocean, Steel Ball Run, JoJolion, JoJoLands) ; la série de 2012 forme les parties 1 et 2 (une seule œuvre sur AniList, impossible à couper) ; une saison sans mot-clé rejoint la partie précédente.
- Chaque partie est un anime complet : top rattaché à sa première saison, enregistré sous le titre « JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders ».
- Depuis Steel Ball Run, la remontée s'arrête (ses préquelles sont des ONA) : pour JoJo, la chaîne est toujours reprise depuis la série de 2012 (AniList 14719).
- Défilé : la première œuvre JoJo de la liste est remplacée par toutes les parties, dans l'ordre (parties 8 et 9 comprises, en manga) ; les autres saisons JoJo de la liste sont retirées.
- Profils : les tops dont le titre contient « JoJo » (ou Steel Ball Run) sont réunis dans une seule carte, une section par partie. Un top JoJo enregistré avant ce découpage (titre d'une saison) garde son titre et passe après les parties.
- Un personnage présent dans plusieurs parties (Joseph, Jotaro…) reste unique : la règle « un personnage n'appartient qu'à une seule personne » s'applique à tout JoJo.

## Limite d'AniList (30 requêtes par minute)

Constat (décembre 2026, mesuré sur l'API réelle) : AniList compte **chaque œuvre** d'une requête groupée comme une requête, et la limite vaut sans doute pour toute la connexion (toute la maison sur le même Wi-Fi). Avec les personnages de toutes les saisons d'un coup, L'Attaque des Titans coûtait 11 requêtes : le défilé bloquait au 2e ou 3e anime. Désormais :

- personnages par étapes (`characterPlan`, `useFranchiseCharacters`) : la première saison et le manga d'abord (2 requêtes), les autres saisons puis les pages suivantes avec « Plus de personnages » (4 œuvres au plus par requête) ;
- défilé économe : la chaîne des saisons ne suit que les liens déjà reçus (`getFranchise(id, { lazy: true })`, une requête le plus souvent) ; les saisons lointaines ne sont cherchées qu'à la demande ; JoJo (dix saisons) n'est chargé qu'à l'approche ;
- quand AniList fait patienter, l'application attend (jusqu'à 70 s) et reprend seule ; un bandeau affiche le temps restant (`onAniListWait`), au lieu d'une erreur.

Mesure après correction : 8 anime du défilé en 18 s, 19 requêtes, aucun refus (cache vide).

## Défilé et tournoi

- **Défilé** : une requête AniList donne 50 anime ; la page suivante se charge toute seule dès qu'il reste moins de 3 anime à voir (même si une page entière est déjà faite ou passée), jusqu'à la fin de la liste d'AniList ; les « saisons suivantes » (préquelle de format série TV) ne sont pas listées, puisqu'elles font partie de l'anime complet de leur saison 1 ; une saison listée dont l'anime complet est déjà traité est passée automatiquement.
- **Choix sans taille** (version 7, demande de l'utilisateur : « on n'est pas là à toujours modifier le top 1, 2, 3, 4 ou 5 manuellement ») : plus de taille à choisir avant. On touche ses préférés dans l'ordre (n°1, n°2…, 5 au plus ; toucher un choisi l'enlève et les suivants remontent ; « Tout enlever »), puis « Valider le top N » : `set_top_size(N)`, puis les personnages aux places 1 à N, et l'œuvre suivante arrive. Plus d'enregistrement automatique : la taille n'est connue qu'à la validation. Si un personnage a été pris entre-temps, les autres remontent et le top garde la taille de ceux enregistrés. Sur la page d'une œuvre, « Prendre » crée un top 1 s'il n'y en a pas, et l'agrandit d'une place quand il est complet (jusqu'à 5) ; les boutons Top 1 à Top 5 restent pour régler la taille à la main.
- **Déjà fait, pas repassé** (demande de l'utilisateur : « si on a déjà des persos dans cet anime, il ne faut pas le repasser ») : un anime passe sans s'afficher si l'on a un top ou des personnages (choisis ou gagnés en duel) sur lui, l'une de ses saisons, son manga d'origine (ou, pour Gantz, le manga et ses anime). L'état est relu à l'arrivée de chaque œuvre (« Déjà dans vos tops : œuvre suivante… ») ; ce qu'on choisit ensuite dans la même œuvre ne la fait pas sauter. Un personnage qu'on a **ailleurs** ne suffit pas (Jotaro, pris dans la partie 3 de JoJo, est aussi dans la partie 4 ; Naruto dans Boruto) : il y est seulement marqué « Déjà à vous ». Même règle pour les jeux vidéo et les jeux Pokémon.
- **Tournoi** : tri par tournoi. Un tableau à élimination directe donne le n°1 ; on retire le champion de sa case et on ne rejoue que les matchs de son parcours pour le n°2, etc. Environ (n − 1) + 9 × log₂(n) duels pour un Top 10 parmi n personnages (≈ 74 pour 30), au lieu de n(n − 1)/2 comparaisons. L'état ne garde que l'ordre de départ et les réponses : le duel suivant se recalcule, ce qui rend l'annulation et la reprise simples et vérifiables (`tests/tournament.test.ts` contrôle le classement exact de 1 à 40 personnages).
- Le Top 10 est enregistré par `set_top_characters`, qui vérifie dans la base que chaque personnage appartient bien à la personne ; c'est un instantané (il reste même si un personnage est perdu en duel ensuite).

## Trois sujets : anime et manga, jeux vidéo, Pokémon

Demandé par l'utilisateur : « changer de sujet change tout ». Le sujet est choisi sur l'accueil, dans le menu (téléphone) ou la barre de côté (ordinateur), et gardé dans le navigateur (`src/ui/universe.tsx`) ; Explorer, Défilé, Mes tops, Tournoi, Ma liste, Duels et Famille l'appliquent. La page d'un membre a son propre choix de sujet.

**Base inchangée dans sa forme** : les identifiants sont rangés par plages (`universe_of` dans `supabase/schema.sql`, `src/domain/universe.ts`) : AniList sous 1 000 000 000 ; jeux vidéo 1 000 000 000 + identifiant IGDB, ou 1 500 000 000 + numéro Wikidata (Q…) ; Pokémon 2 000 000 000 + jeu pour un jeu, et 2 000 000 000 + jeu × 10 000 + espèce pour un Pokémon réservé. Ainsi les données existantes ne bougent pas, les règles (un personnage, un propriétaire ; duels ; réserve) valent pour tous les sujets, et un Pokémon n'est pris qu'une fois **par jeu**. Contraintes ajoutées : un personnage et son œuvre sont du même sujet ; un duel oppose deux personnages du même sujet (`univers_different`) ; un Top 10 de tous les temps par sujet (`top_characters.universe`, colonne calculée).

**Pokémon** (version 6, demande de l'utilisateur, décembre 2026) : par jeu, **une équipe de 6**, légendaires et fabuleux compris, autant qu'on veut (taille fixe, `set_top_size` n'accepte que 6 ; places 1 à 6, `rank_allowed` et contrainte de la table). Avant : 6, plus une place 7 pour un légendaire et une place 8 pour un fabuleux ; la mise à jour range ces Pokémon dans la première place libre, sinon en réserve (gagnés en duel) ou les rend (choisis), comme quand on réduit un top (`tests/upgrade-v6.test.ts`).

**Jeux Pokémon proposés** (demande de l'utilisateur : « supprime les anciens jeux ») : Rouge Feu et Vert Feuille, Or HeartGold et Argent SoulSilver, Noir et Blanc, Noir 2 et Blanc 2, X et Y, Soleil et Lune, Ultra-Soleil et Ultra-Lune, tous les jeux Switch sauf Let's Go (Épée et Bouclier, Diamant Étincelant et Perle Scintillante, Écarlate et Violet), et les Légendes (Arceus, Z-A). Rubis Oméga et Saphir Alpha (remake 3DS de la même époque, entre X-Y et Soleil-Lune) est ajouté aussi, pour ne pas laisser de trou dans la liste des remakes : à retirer de `scripts/pokeapi.mjs` si la famille n'en veut pas. Liste dans `scripts/pokeapi.mjs` (`GAMES`), qui génère `pokemon_game_allowed` dans la base (entre les marqueurs `POKEMON:DEBUT` et `POKEMON:FIN`) et `JEUX_POKEMON` dans le site. Un ancien jeu est refusé partout (`jeu_retire` : équipe, Pokémon, duel) ; ses données restent dans la base, affichées « Jeu retiré », jusqu'à ce que l'administrateur les supprime.

Choix proposés : l'équipe parmi le Pokédex du jeu (DLC compris), avec ses légendaires et fabuleux, plus, à défaut, ceux connus à sa génération (onglets « Légendaires » et « Fabuleux » pour les trouver vite). Un Pokémon gagné en duel arrive dans l'équipe du gagnant pour le même jeu (créée au besoin), sinon en réserve.

**Sources** (cherchées pour ce sujet, décembre 2026) :
- **PokéAPI** (gratuite, sans clé, CORS) : espèces, noms français, légendaire et fabuleux, Pokédex de chaque jeu, par son API GraphQL (`graphql.pokeapi.co/v1beta2`). PokéAPI demande de garder ses données en cache : elles sont copiées dans `src/pokemon/data.json` (47 Ko, chargé à la demande) ; les images viennent de son dépôt de sprites (`raw.githubusercontent.com/PokeAPI/sprites/`, seul chemin autorisé).
- **Wikidata et Wikipédia** (par défaut, gratuits, sans compte ni clé, CORS avec `origin=*`) : jeux (« instance de : jeu vidéo », Q7889), personnages (propriété « personnages » P674 pour les principaux, puis « présent dans l'œuvre » P1441), noms en français quand ils existent (sinon anglais, sinon le nom commun « mul »), images des articles de Wikipédia en anglais (couvertures et portraits, y compris non libres), sinon image ou logo de la fiche (Commons). Seulement les API rapides (`wbgetentities`, recherche avec `haswbstatement`) : le SPARQL de Wikidata est trop lent en direct (13 à 24 s) ; il sert seulement au script `scripts/jeux-wikidata.mjs`, qui garde les 900 jeux les plus connus (nombre de Wikipédias) dans `src/jeux/wikidata-jeux.json` (100 Ko, chargé à la demande) pour l'Explorer et le Défilé. Mesuré en décembre 2026 : environ 410 de ces jeux ont au moins 3 personnages (Smash Bros. Ultimate 74, Zelda Breath of the Wild 57, Final Fantasy VII 18) ; rien pour certains jeux récents (Elden Ring, Hollow Knight). Choisi pour marcher tout de suite, sans l'étape Twitch.
- **IGDB** (Twitch, gratuit en usage non commercial, en option : choisi par l'administrateur dans la page Administration, réglage `settings.games_source` ; à défaut `VITE_JEUX_SOURCE=igdb`) : la base la plus complète des personnages par jeu avec portraits. Elle exige une clé Twitch et **refuse les appels d'un navigateur** (pas de CORS) : relais `supabase/functions/jeux` (Edge Function Supabase), qui garde la clé en secret, n'accepte que cinq demandes prévues (pas de requête libre, recherche nettoyée des guillemets), et n'est ouvert qu'aux membres connectés : il vérifie lui-même le jeton auprès de Supabase (`/auth/v1/user`), car la vérification automatique de Supabase (*Verify JWT*) peut refuser les nouvelles clés de connexion ; on la désactive donc pour cette fonction. Un jeu garde sa source dans son adresse (`/jeu/Q…` ou `/jeu/<nombre>`) : changer de source ne casse aucune réservation. **Portraits** : IGDB n'en a pas pour beaucoup de personnages (demande de l'utilisateur : « pas tant d'images »). Le site retrouve alors la fiche Wikidata du même jeu par son numéro IGDB exact (propriété P5794, qualificatif P9043 ; pas une ressemblance de titre), puis l'image Wikipédia du personnage du même nom ou alias (à un titre près, « Princess Zelda » ↔ « Zelda ») : d'abord parmi les personnages du jeu, puis de sa série (P179) ; rien en cas de doute entre deux images. Les principaux (P674) passent en premier. Mesuré en décembre 2026 sur des noms tels qu'IGDB les écrit : Final Fantasy VII 9 sur 10, Zelda Breath of the Wild 7 sur 12, Elden Ring 3 sur 4, Super Mario Odyssey 4 sur 6, The Witcher 3 1 sur 10 (articles sans image). Sans Wikidata (panne), seulement les portraits d'IGDB.
- **Wikis de fans (Fandom)** (demande de l'utilisateur : « il y a des wikis de fans avec beaucoup d'images de persos ») : bien plus de portraits que Wikipédia, personnages secondaires compris. Gratuits, sans clé ; l'API MediaWiki de chaque wiki (`https://<wiki>.fandom.com/api.php`) répond aux navigateurs (`origin=*`), et les images (`static.wikia.nocookie.net`, adresse avec `?cb=…` obligatoire) s'affichent sur d'autres sites. Il n'existe plus d'API pour trouver le wiki d'un jeu : il vient de Wikidata (« Fandom article ID », P6262, du jeu ou de sa série ; wikis anglais consacrés à un univers, pas `gamicus` ni `video-game-databank`), sinon il est deviné d'après le titre (« Red Dead Redemption 2 » → `reddeadredemption`). Un wiki deviné n'est retenu que s'il connaît au moins 2 personnages du jeu et le quart d'entre eux ; le choix est gardé une semaine dans le navigateur (`src/wikis/fandom.ts`). Une page n'est prise que si son titre reprend le nom demandé (« Blaidd » → « Blaidd the Half-Wolf ») ; pages d'homonymie et listes écartées (« Protagonist » → « List of Protagonists »). Ordre : portrait d'IGDB, puis wiki de fans, puis Wikipédia ; vaut aussi pour les jeux de la source Wikidata. Mesuré en décembre 2026 sur 9 jeux et 78 personnages nommés comme sur IGDB : 76 avec image (The Witcher 3 11 sur 12, Zelda 14 sur 14, Red Dead 2 8 sur 8, Persona 5 9 sur 10…) ; trouvé automatiquement le wiki de 23 jeux sur 24 (pas Baldur's Gate 3). Les images restent à leurs auteurs (souvent les éditeurs des jeux) : crédit « Fandom » sur la page du jeu. Les navigateurs de la famille contactent alors Fandom (adresse IP), comme Wikipédia. **La liste d'abord, les images ensuite** (retour de l'utilisateur : « dans beaucoup de jeux ça enlève les persos ») : les personnages s'affichent dès que la source répond ; Wikidata et Fandom ne font que compléter les images après coup, sans changer la liste ni son ordre, et chaque appel aux wikis est abandonné au bout de 10 s. Chaque page de personnages garde la clé de son jeu : en passant d'un jeu à l'autre, ceux du précédent ne s'affichent plus et ne servent plus à choisir le wiki du nouveau (ce qui pouvait écarter le bon wiki pendant un jour). Un wiki deviné qui n'existe pas (refus du navigateur en ligne, ou 404) n'est plus essayé pendant un jour, pour aucun jeu ; une simple lenteur ou une coupure de connexion ne l'écarte pas. Écartées : Giant Bomb (clé, et bloqué par un anti-robot), MyAnimeList/Jikan (injoignable), RAWG et MobyGames (pas de personnages), API d'un seul jeu.
- Images autorisées (site et base, `valid_image`) : AniList, `images.igdb.com/igdb/image/upload/`, `upload.wikimedia.org/wikipedia/` et `thumb.wikimedia.org/wikipedia/` (Wikipédia et Commons), `static.wikia.nocookie.net/` (wikis de fans), `raw.githubusercontent.com/PokeAPI/sprites/` (sans `..`).

## Base : Supabase, règles dans la base

- Une base partagée est nécessaire : les choix des uns limitent ceux des autres.
- **Les règles sont appliquées par PostgreSQL** (fonctions `SECURITY DEFINER` qui vérifient `auth.uid()`), pas seulement par le site : clé primaire sur `character_id`, top de 1 à 5 (version 7 ; avant : 1, 3 ou 5), personnages bloqués pendant un duel (`for update` contre les doubles clics simultanés), jeu tiré par `random()` dans la base, transfert seulement après confirmation de l'autre joueur.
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

## Personnalisation du profil

Demandé par l'utilisateur. Colonnes de `profiles`, modifiables par chacun pour lui-même seulement (droits par colonne), avec des contraintes vérifiées par la base et reproduites en mode démo (`src/domain/profile.ts`) :

- avatar : `avatar_url`, toute image autorisée (`valid_image` : AniList, Pokémon, jeux vidéo, wikis de fans ; les premières versions de la base n'acceptaient qu'AniList, ce qui refusait un Pokémon ou un personnage de jeu en avatar : contrainte remplacée en version 5), point visé `avatar_x`, `avatar_y` (0 à 100 %) et `avatar_zoom` (100 à 300 %) ; affiché avec `object-position` et un `scale` centré sur ce point. Choisir un autre avatar remet le cadrage d'origine ;
- bannière : `banner_url` (`valid_banner` : une image autorisée ou une scène d'épisode) et `banner_y` ; un personnage ou la bannière d'un anime (plus nette, cherchée via AniList) ;
- menu : `menu_images`, un objet `{ section: image }` vérifié par `valid_menu_images` (sections en minuscules, au plus 12, images AniList). Chacun ne voit que son propre menu ; la famille voit l'avatar recadré et la bannière.

- thème : `theme_url` (image AniList d'un personnage). Le site lit les pixels de l'image (AniList l'autorise : en-tête CORS), garde deux teintes vives (cheveux, yeux, tenue ; la peau et les couleurs ternes comptent peu) et en tire les variables CSS de couleur. Chaque couleur est ajustée pour un contraste d'au moins 4,5:1 (texte blanc sur les boutons, texte coloré sur le fond, modes sombre et clair) : `tests/theme.test.ts` le vérifie pour 24 teintes. Le personnage est aussi affiché en fond, fondu (`theme_level` : discret, normal, marqué ; `theme_bg_url` : une couverture ou bannière liée au personnage, une bannière s'affichant en haut de la page sur toute la largeur), en bas du menu de gauche (ordinateur) et en haut de la page Menu (téléphone). Le thème d'un membre s'applique partout pour lui, et sur **sa page** pour les autres : la page d'un membre est son espace ; ainsi « Voir mon profil comme la famille » (`/membre/<id>?apercu=1`) montre exactement ce que voit la famille.

Autres images d'un personnage : AniList n'en a qu'une. On propose les couvertures et bannières des œuvres où il apparaît (`Character.media`), à recadrer sur lui, et pour la bannière, les **scènes d'épisodes** que la plateforme de streaming fournit à AniList (`streamingEpisodes`). Ces scènes sont hébergées par Crunchyroll (`img1.ak.crunchyroll.com`) : seule adresse d'images ajoutée hors d'AniList (politique de contenu, contrainte `valid_banner`), et seulement pour la bannière. Les galeries de MyAnimeList (API Jikan) ont été écartées : le service ne répondait pas lors des essais (décembre 2026).

**Wiki de fans** (demande de l'utilisateur : plus d'images pour l'avatar, le fond et la bannière, anime et manga compris) : sous ces images, celles de la page du personnage dans le wiki de fans de son œuvre (Fandom, `src/wikis/galerie.ts`), chargées à part (jamais bloquantes ; rien en cas d'échec). Le wiki vient de Wikidata : fiche de l'œuvre retrouvée par son identifiant AniList (P8729, P8731) ou IGDB, puis « Fandom article ID » (P6262) de la fiche, de sa série, de son œuvre d'origine (P144) ou de sa franchise (P8345) ; pour un jeu, le wiki déjà retenu pour ses portraits. À défaut, il est deviné d'après les titres (au plus 30 caractères, « × » lu « x ») et n'est retenu que si son nom reprend celui de l'œuvre (« Re:Zero Wiki »), pour écarter un wiki homonyme qui aurait une page au même nom. La page est cherchée sous plusieurs formes du nom (« Satoru Gojou » → « Satoru Gojo », ordre inversé, autres noms ; noms anglais de Wikidata pour un personnage de jeu). Images : le portrait de la page d'abord, puis dans l'ordre de la page et de sa galerie (`action=parse` ; l'ordre alphabétique de l'API mettait des icônes en tête), sans icônes, logos, animations ni images de moins de 250 px ; 50 au plus, 12 montrées d'abord. Avatar : 600 px ; fond et bannière : jusqu'à 1 200 px, les images larges d'abord pour la bannière. Mesuré en décembre 2026 sur 10 personnages (Emilia, Gojo, Luffy, Tanjiro, Frieren, Anya, Livaï, Goku, Mob, Geralt) : 10 wikis trouvés, 41 à 50 images chacun, en 2 s environ. Crédit et lien vers la page sous les images.

Les outils (`src/ui/components/personnalisation.tsx`) se règlent au doigt ou à la souris (glisser l'aperçu) et au clavier (curseurs) ; rien n'est enregistré avant « Enregistrer ».

## Ordre des anime

Demandé par l'utilisateur : tout le monde voit les anime des plus populaires aux moins populaires (`POPULARITY_DESC`), sauf un membre désigné qui choisit l'ordre (tendances, mieux notés) dans l'Explorer et le Défilé. Ce droit est une colonne `profiles.can_sort` (non par défaut) que seul l'administrateur modifie (page Administration, fonction `admin_set_can_sort`) : les membres n'ont le droit de modifier que leur pseudo et leur avatar (test dans `tests/schema.test.ts`). Un ordre passé dans l'adresse (`?tri=`) est ignoré sans ce droit. En démo, Alex a le droit. Le filtre par genre reste ouvert à tous.

## Administrateur de la famille

Demandé par l'utilisateur : un membre (Abdel) est l'administrateur, en plus de son droit de trier. Colonne `profiles.is_admin`, posée une seule fois en SQL (guide, étape 6) : aucun membre ne peut se la donner (les membres ne modifient que les colonnes de leur profil prévues pour ça). La page **Administration** (`/admin`, `src/screens/Admin.tsx`) n'apparaît que pour lui, et chaque action passe par une fonction de la base qui revérifie le rôle (`require_admin()`, code `reserve_admin`) : affichage et droits ne dépendent donc pas l'un de l'autre.

- **Droit de trier** : `admin_set_can_sort(membre, oui/non)`.
- **Duels bloqués** : `admin_cancel_duel(duel)` annule un duel proposé, en cours ou à confirmer, comme le ferait son lanceur ; aucun personnage ne bouge. La page signale ceux sans nouvelle depuis 3 jours.
- **Source des jeux vidéo** : table `settings` à une seule ligne (`games_source` : `wikidata` ou `igdb`), lue par tous les membres au chargement de la session, modifiée par `set_games_source`. Remplace la variable de publication `JEUX_SOURCE` (gardée en secours pour une base ancienne). Un bouton **Tester IGDB** appelle le relais et traduit sa réponse (fonction absente, secrets manquants, refus de Supabase, refus de Twitch, IGDB indisponible) : on vérifie l'étape Twitch avant de basculer la famille.
- **Sauvegarde** : un fichier JSON avec les tables de la famille (lues avec les droits de l'administrateur, qui sont ceux de tout membre : chacun voit déjà les données de la famille) ; les adresses e-mail et mots de passe (schéma `auth`) n'y sont pas.

- **Pseudo d'un membre** : `admin_set_display_name(membre, pseudo)` (1 à 30 caractères).
- **Suppression de données** (demande de l'utilisateur, décembre 2026) : `admin_delete_data(portée, sujet, œuvre, membre)`, pour un membre ou toute la famille. Portées : `oeuvre` (le top d'un anime, manga, jeu ou jeu Pokémon, et ses personnages, rendus) ; `sujet` (tout un sujet : tops, personnages, Top 10 de tous les temps, listes Top 10, liste vu / lu ; pour toute la famille, aussi l'historique des duels du sujet) ; `jeux_retires` (les équipes des anciens jeux Pokémon). Un duel en cours sur un personnage supprimé est annulé (sans gagnant) ; les personnages supprimés sortent des Top 10 de tous les temps et les suivants remontent. Renvoie le nombre de lignes par sorte, affiché à l'administrateur. Les grosses suppressions demandent de taper SUPPRIMER. Les comptes ne changent pas.

Même règles dans le mode démo (Alex est administrateur) ; vérifié par le test « contrat » (dont les mêmes comptes rendus de suppression dans la base et la démo), `tests/schema.test.ts` et `tests/admin.test.ts`.

## Comptes

D'abord créés par l'administrateur dans Supabase (étape 4 du guide). Depuis décembre 2026 (demande de l'utilisateur : « un CRUD des comptes dans l'administration »), aussi depuis **Administration** › **Comptes de la famille** : créer (pseudo, e-mail, mot de passe ; adresse confirmée d'office), changer l'adresse ou le mot de passe, supprimer.

- Ces actions demandent la clé secrète du projet (API d'administration du service de connexion, `/auth/v1/admin/users`) : elles passent par la fonction Supabase `supabase/functions/comptes`, autonome comme celle des jeux. Elle lit la clé là où Supabase la range lui-même pour ses fonctions (`SUPABASE_SECRET_KEYS`, sinon l'ancienne `SUPABASE_SERVICE_ROLE_KEY` ; à défaut seulement, un secret `COMPTES_SECRET_KEY` posé à la main) : jamais dans le site ni dans le dépôt. Une nouvelle clé (`sb_secret_…`) n'est pas un jeton : elle ne va que dans l'en-tête `apikey`.
- **Qui a le droit** : la fonction appelle `admin_check()` dans la base avec le jeton de l'appelant ; `admin_check` appelle `require_admin()`. La règle reste donc dans la base, comme les autres actions d'administration. *Verify JWT* est désactivé pour cette fonction (comme pour `jeux`), puisqu'elle vérifie elle-même, plus strictement.
- Garde-fous : demandes vérifiées (e-mail, mot de passe de 10 caractères au moins, identifiant de compte), jamais son propre compte supprimé, jamais le compte d'un autre administrateur modifié ou supprimé (`compte_soi_meme`, `compte_admin`). Supprimer un compte supprime son profil et toutes ses données (cascade de la base).
- Le pseudo choisi à la création passe par les métadonnées du compte : `handle_new_user` en fait celui du profil (sinon, le début de l'adresse e-mail).
- Les mots de passe ne sont jamais lisibles : l'administrateur en donne un nouveau, affiché une seule fois pour être transmis.

L'envoi d'e-mails gratuit de Supabase ne sert qu'à l'équipe du projet : pas de « mot de passe oublié » par e-mail ; l'administrateur donne un nouveau mot de passe depuis l'Administration (ou en SQL, voir le guide).
