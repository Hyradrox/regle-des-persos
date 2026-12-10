# Règle des persos : consignes pour Claude Code

Application familiale : tops de personnages par anime (un personnage = un seul propriétaire), tops 10, liste vu / lu, duels à la roue. Données des œuvres : API publique d'AniList. Données de la famille : Supabase. Voir `README.md` et `docs/DECISIONS.md`.

## Pile (ne pas en changer sans demander)

Vite 8, React 19, TypeScript 6 strict, React Router 7 (routage `#/…`, GitHub Pages), `@supabase/supabase-js` (chargé seulement en mode connecté), vite-plugin-pwa, Vitest + PGlite, Playwright + axe-core, ESLint 10. Node.js via scoop sur la machine de développement.

## Commandes

`npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run check` (tout). `npm run check` doit passer avant de déclarer une étape terminée.

## Règles

- **Les règles du jeu vivent dans `supabase/schema.sql`** (fonctions SQL). Toute règle ajoutée ou modifiée l'est aussi dans `src/backend/demo.ts`, avec le même code d'erreur, et dans `tests/contract.test.ts` (la même partie jouée contre les deux).
- Codes d'erreur courts (`deja_pris`…) traduits dans `src/domain/rules.ts` (`ERROR_MESSAGES`).
- Les écrans passent par l'interface `Backend` (`src/backend/types.ts`), jamais directement par Supabase.
- Toute modification de la session ou de l'authentification est vérifiée en mode connecté (`e2e/connexion.spec.ts`, Supabase simulé) : le mode démo ne reproduit pas les événements de Supabase.
- AniList : toujours `isAdult: false`, appels par `src/anilist/client.ts` (cache et file d'attente), images limitées à `https://s4.anilist.co/` (seule exception : les scènes d'épisodes fournies par AniList, hébergées sur `https://img1.ak.crunchyroll.com/`, et seulement pour la bannière du profil), résumés convertis en texte (jamais `dangerouslySetInnerHTML`).
- Aucune clé secrète dans le dépôt ; seule la clé publique Supabase est fournie au site.
- Interface en français, vouvoiement, phrases courtes. Un seul `h1` par écran (`PageHeader`). Mobile d'abord, cibles de 44 px.
- Commits en français, à l'impératif.
