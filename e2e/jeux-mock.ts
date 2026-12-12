/** Relais IGDB simulé (VITE_JEUX_API dans .env.e2e) et images IGDB / PokéAPI remplacées par un pixel. */
import type { Page, Route } from '@playwright/test';

export const JEUX_API = 'http://127.0.0.1:54399/jeux';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Jeux IGDB : Zelda (avec personnages), Mario (avec personnages), Tetris (sans personnage). */
export const GAMES = [
  { id: 7346, name: 'The Legend of Zelda: Breath of the Wild', cover: { image_id: 'cozelda' }, first_release_date: 1488499200, genres: [{ name: 'Adventure' }], total_rating: 95.2, total_rating_count: 2000 },
  { id: 1074, name: 'Super Mario 64', cover: { image_id: 'comario' }, first_release_date: 835574400, genres: [{ name: 'Platform' }], total_rating: 91, total_rating_count: 1500 },
  { id: 1693, name: 'Tetris', cover: { image_id: 'cotetris' }, first_release_date: 454204800, genres: [{ name: 'Puzzle' }], total_rating: 85, total_rating_count: 900 },
];
const CHARACTERS: Record<number, { id: number; name: string; mug_shot?: { image_id: string } }[]> = {
  7346: [
    { id: 101, name: 'Link', mug_shot: { image_id: 'mslink' } },
    { id: 102, name: 'Princess Zelda', mug_shot: { image_id: 'mszelda' } },
    { id: 103, name: 'Ganon' },
  ],
  1074: [
    { id: 201, name: 'Mario', mug_shot: { image_id: 'msmario' } },
    { id: 202, name: 'Bowser', mug_shot: { image_id: 'msbowser' } },
  ],
};

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(body) });

export async function mockJeux(page: Page): Promise<void> {
  await page.route('https://images.igdb.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  await page.route('https://raw.githubusercontent.com/PokeAPI/sprites/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  await page.route(`${JEUX_API}**`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
    const r = route.request().postDataJSON() as { op: string; page?: number; q?: string; id?: number; jeu?: number; ids?: number[] };
    switch (r.op) {
      case 'populaires':
        return json(route, r.page === 1 ? GAMES : []);
      case 'recherche':
        return json(route, GAMES.filter((g) => g.name.toLowerCase().includes(String(r.q).toLowerCase())));
      case 'jeu': {
        const g = GAMES.find((x) => x.id === r.id);
        return json(route, g ? [{ ...g, summary: 'Link wakes up.', platforms: [{ name: 'Nintendo Switch' }], involved_companies: [{ company: { name: 'Nintendo' }, developer: true }] }] : []);
      }
      case 'persos':
        return json(route, r.page === 1 ? (CHARACTERS[r.jeu ?? 0] ?? []) : []);
      case 'avec_persos':
        return json(route, Object.entries(CHARACTERS).flatMap(([game, list]) => list.map((c) => ({ id: c.id, games: [Number(game)] }))).filter((c) => r.ids?.includes(c.games[0])));
      default:
        return route.fulfill({ status: 400, body: '{}' });
    }
  });
}
