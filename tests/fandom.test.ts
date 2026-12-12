/** Portraits des wikis de fans (Fandom) : choix du wiki d'un jeu et images des personnages (réponses simulées). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedImage } from '../src/domain/rules';
import { candidates, clearFandomChoices, fandomImages, samePage, wikiGuesses, wikiOf } from '../src/jeux/fandom';

const IMG = (file: string) => `https://static.wikia.nocookie.net/wiki_en/images/a/ab/${file}.png/revision/latest/scale-to-width-down/400?cb=20240101`;

/** Wikis simulés : zelda (vrai wiki du jeu), red (wiki sans rapport), les autres n'existent pas. */
function fakeFetch(url: string): Response {
  const u = new URL(url);
  const p = u.searchParams;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  expect(p.get('origin')).toBe('*');
  const titles = String(p.get('titles')).split('|');
  if (u.hostname === 'zelda.fandom.com') {
    return json({
      query: {
        normalized: titles.includes('zelda') ? [{ from: 'zelda', to: 'Zelda' }] : [],
        redirects: [
          { from: 'Zelda', to: 'Princess Zelda' },
          { from: 'Protagonist', to: 'List of Protagonists' },
          { from: 'Blaidd', to: 'Blaidd the Half-Wolf' },
        ],
        pages: {
          '1': { title: 'Link', thumbnail: { source: IMG('Link') } },
          '2': { title: 'Princess Zelda', thumbnail: { source: IMG('Zelda') } },
          '3': { title: 'Joker', thumbnail: { source: IMG('Joker') }, pageprops: { disambiguation: '' } },
          '4': { title: 'List of Protagonists', thumbnail: { source: IMG('Autre') } },
          '5': { title: 'Blaidd the Half-Wolf', thumbnail: { source: IMG('Blaidd') } },
          '6': { title: 'Ganon', thumbnail: { source: 'https://pirate.example/Ganon.png' } },
          '-1': { title: 'Inconnu', missing: '' },
        },
      },
    });
  }
  if (u.hostname === 'red.fandom.com') return json({ query: { pages: { '1': { title: 'Link', thumbnail: { source: IMG('Autre_Link') } } } } });
  throw new TypeError('Failed to fetch'); // wiki inexistant : refusé par le navigateur (pas de CORS sur la 404)
}

describe('wikis de fans', () => {
  let calls: string[];
  beforeEach(() => {
    calls = [];
    clearFandomChoices();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(new URL(url).hostname);
        return fakeFetch(url);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('wiki d’un identifiant Fandom de Wikidata : anglais, consacré à un univers', () => {
    expect(wikiOf('witcher:Geralt_of_Rivia')).toBe('witcher');
    expect(wikiOf('genshin-impact:Venti')).toBe('genshin-impact');
    expect(wikiOf('fr.witcher:Geralt')).toBeNull();
    expect(wikiOf('gamicus:The_Witcher_3')).toBeNull();
    expect(wikiOf('video-game-databank:X')).toBeNull();
  });

  it('wikis devinés d’après un titre', () => {
    expect(wikiGuesses('The Witcher 3: Wild Hunt')).toEqual(['witcher3', 'witcher']);
    expect(wikiGuesses('Red Dead Redemption 2')).toEqual(['reddeadredemption2', 'reddeadredemption', 'red']);
    expect(wikiGuesses('Pokémon Legends: Z-A')).toEqual(['pokemonlegends', 'pokemon']);
    expect(candidates(['zelda:BotW', 'gamicus:BotW', 'zelda:Autre'], ['The Legend of Zelda'])).toEqual([
      { wiki: 'zelda', sure: true },
      { wiki: 'legendofzelda', sure: false },
      { wiki: 'legend', sure: false },
    ]);
  });

  it('même personnage : mots du nom le plus court dans l’autre ; jamais une liste', () => {
    expect(samePage('Blaidd', 'Blaidd the Half-Wolf')).toBe(true);
    expect(samePage('The Knight', 'Knight')).toBe(true);
    expect(samePage('Zelda', 'Princess Zelda')).toBe(true);
    expect(samePage('Protagonist', 'List of Protagonists')).toBe(false);
    expect(samePage('Ciri', 'Geralt of Rivia')).toBe(false);
  });

  it('images : redirections suivies ; homonymies, listes, autres sites et pages absentes écartées', async () => {
    const images = await fandomImages('jeu:1', [{ wiki: 'zelda', sure: true }], ['Link', 'zelda', 'Joker', 'Protagonist', 'Blaidd', 'Ganon', 'Inconnu']);
    expect(Object.fromEntries(images)).toEqual({ Link: IMG('Link'), zelda: IMG('Zelda'), Blaidd: IMG('Blaidd') });
    for (const src of images.values()) expect(isAllowedImage(src)).toBe(true);
  });

  it('premier wiki qui connaît les personnages ; un wiki deviné doit en connaître au moins 2 et le quart', async () => {
    // witcher3 n'existe pas ; red ne connaît qu'un nom sur 4 (deviné : refusé) ; zelda en connaît 2.
    const list = [
      { wiki: 'witcher3', sure: false },
      { wiki: 'red', sure: false },
      { wiki: 'zelda', sure: false },
    ];
    const names = ['Link', 'Zelda', 'Bokoblin', 'Hestu'];
    expect([...(await fandomImages('jeu:2', list, names)).keys()]).toEqual(['Link', 'Zelda']);
    expect(calls).toEqual(['witcher3.fandom.com', 'red.fandom.com', 'zelda.fandom.com']);
    // Le choix est gardé : la fois suivante, seulement le bon wiki (et ses réponses déjà en cache).
    calls = [];
    expect((await fandomImages('jeu:2', list, names)).size).toBe(2);
    expect(calls).toEqual([]);
  });

  it('aucun wiki : gardé aussi (pas de nouvel essai à chaque visite)', async () => {
    const list = [{ wiki: 'red', sure: false }];
    expect((await fandomImages('jeu:3', list, ['Link', 'Mario', 'Peach', 'Luigi'])).size).toBe(0);
    calls = [];
    expect((await fandomImages('jeu:3', list, ['Link', 'Mario', 'Peach', 'Luigi'])).size).toBe(0);
    expect(calls).toEqual([]);
  });
});
