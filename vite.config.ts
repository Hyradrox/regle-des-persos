import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Domaines autorisés : AniList, Wikidata et Wikipédia, IGDB, PokéAPI, le projet Supabase. Rien d'autre. */
export const ANILIST_API = 'https://graphql.anilist.co';
export const ANILIST_IMAGES = 'https://s4.anilist.co';
/** Scènes d'épisodes (miniatures fournies à AniList, hébergées par Crunchyroll) : bannières seulement. */
export const SCENE_IMAGES = 'https://img1.ak.crunchyroll.com';
/** Titres et présentations en français (src/anilist/french.ts). */
export const FRENCH_SOURCES = 'https://query.wikidata.org https://fr.wikipedia.org';
/** Jeux vidéo : images d'IGDB (les données passent par la fonction Supabase « jeux »). */
export const IGDB_IMAGES = 'https://images.igdb.com';
/** Jeux vidéo sans compte : Wikidata (jeux, personnages), Wikipédia en anglais et Wikimedia Commons (images). */
export const GAME_SOURCES = 'https://www.wikidata.org https://en.wikipedia.org https://commons.wikimedia.org';
export const WIKIPEDIA_IMAGES = 'https://upload.wikimedia.org https://thumb.wikimedia.org';
/** Wikis de fans (Fandom) : API de chaque wiki, et leurs images (portraits des personnages de jeux). */
export const FANDOM_API = 'https://*.fandom.com';
export const FANDOM_IMAGES = 'https://static.wikia.nocookie.net';
/** Pokémon : sprites et illustrations de PokéAPI (seulement ce dépôt). */
export const POKEMON_IMAGES = 'https://raw.githubusercontent.com/PokeAPI/sprites/';

function originOf(url: string): string {
  if (!url) return '';
  try {
    return new URL(url).origin;
  } catch {
    throw new Error(`VITE_SUPABASE_URL invalide : « ${url} »`);
  }
}

/**
 * Politique de sécurité du contenu (CSP), ajoutée seulement à la construction (le serveur de
 * développement a besoin de scripts en ligne). GitHub Pages ne permet pas d'en-têtes : balise <meta>.
 */
function contentSecurityPolicy(supabaseUrl: string, jeuxApi: string): Plugin {
  const supabaseOrigin = originOf(supabaseUrl);
  // Relais des jeux simulé pour les tests (en ligne : la fonction Supabase, déjà autorisée).
  const jeuxOrigin = jeuxApi ? originOf(jeuxApi) : '';
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: ${ANILIST_IMAGES} ${SCENE_IMAGES} ${IGDB_IMAGES} ${WIKIPEDIA_IMAGES} ${FANDOM_IMAGES} ${POKEMON_IMAGES}`,
    // Images AniList, IGDB, Wikipédia et PokéAPI aussi lues par le thème (couleurs du personnage).
    `connect-src 'self' ${ANILIST_API} ${ANILIST_IMAGES} ${IGDB_IMAGES} ${WIKIPEDIA_IMAGES} ${FANDOM_IMAGES} ${POKEMON_IMAGES} ${FRENCH_SOURCES} ${GAME_SOURCES} ${FANDOM_API}${supabaseOrigin ? ` ${supabaseOrigin}` : ''}${jeuxOrigin ? ` ${jeuxOrigin}` : ''}`,
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  return {
    // Chemins relatifs : fonctionne à la racine d'un domaine comme dans un sous-dossier (GitHub Pages).
    base: './',
    plugins: [
      react(),
      contentSecurityPolicy(String(env.VITE_SUPABASE_URL ?? '').trim(), String(env.VITE_JEUX_API ?? '').trim()),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icons/icon.svg'],
        manifest: {
          name: 'Règle des persos',
          short_name: 'Règle des persos',
          description: 'Tops de personnages, tops 10, liste des anime vus et duels à la roue, en famille.',
          lang: 'fr',
          dir: 'ltr',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#120f1f',
          theme_color: '#7c3aed',
          categories: ['entertainment'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Affiches et portraits AniList : gardés en cache pour économiser la bande passante.
              urlPattern: ({ url }) => url.origin === ANILIST_IMAGES,
              handler: 'CacheFirst',
              options: {
                cacheName: 'anilist-images',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 3600 },
              },
            },
          ],
        },
      }),
    ],
    build: {
      target: 'es2022',
    },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
      testTimeout: 60_000,
      hookTimeout: 60_000,
    },
  };
});
