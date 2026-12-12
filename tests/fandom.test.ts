/** Portraits des wikis de fans (Fandom) : choix du wiki d'un jeu et images des personnages (réponses simulées). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedImage } from '../src/domain/rules';
import { candidates, clearFandomChoices, fandomGallery, fandomImages, nameVariants, pageImages, samePage, wikiAboutWork, wikiGuesses, wikiOf } from '../src/wikis/fandom';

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
  if (u.hostname === 'lent.fandom.com') throw new DOMException('Délai dépassé', 'AbortError');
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
    // Attaché, puis avec des tirets (kimetsu-no-yaiba), sans le numéro, puis le premier mot.
    expect(wikiGuesses('The Witcher 3: Wild Hunt')).toEqual(['witcher3', 'witcher-3', 'witcher']);
    expect(wikiGuesses('Red Dead Redemption 2')).toEqual(['reddeadredemption2', 'red-dead-redemption-2', 'reddeadredemption', 'red']);
    expect(wikiGuesses('Pokémon Legends: Z-A')).toEqual(['pokemonlegends', 'pokemon-legends', 'pokemon']);
    expect(candidates(['zelda:BotW', 'gamicus:BotW', 'zelda:Autre'], ['The Legend of Zelda'])).toEqual([
      { wiki: 'zelda', sure: true },
      { wiki: 'legendofzelda', sure: false },
      { wiki: 'legend-of-zelda', sure: false },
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

  it('wiki inexistant : plus essayé pendant un jour, même pour un autre jeu (pas de refus en boucle)', async () => {
    const names = ['Link', 'Zelda'];
    await fandomImages('jeu:4', [{ wiki: 'witcher3', sure: false }, { wiki: 'zelda', sure: true }], names);
    expect(calls).toEqual(['witcher3.fandom.com', 'zelda.fandom.com']);
    calls = [];
    expect((await fandomImages('jeu:5', [{ wiki: 'witcher3', sure: false }, { wiki: 'zelda', sure: true }], names)).size).toBe(2);
    expect(calls).toEqual([]); // witcher3 sauté ; zelda déjà en cache
  });

  it('simple lenteur ou connexion coupée : le wiki n’est pas écarté', async () => {
    const list = [{ wiki: 'lent', sure: true }];
    await fandomImages('jeu:6', list, ['Link']);
    calls = [];
    await fandomImages('jeu:7', list, ['Link']);
    expect(calls).toEqual(['lent.fandom.com']); // réessayé pour un autre jeu
    vi.stubGlobal('navigator', { onLine: false });
    calls = [];
    await fandomImages('jeu:8', [{ wiki: 'autre', sure: true }], ['Link']);
    vi.stubGlobal('navigator', { onLine: true });
    calls = [];
    await fandomImages('jeu:9', [{ wiki: 'autre', sure: true }], ['Link']);
    expect(calls).toEqual(['autre.fandom.com']); // hors connexion, le refus ne prouvait rien
  });
});

/** Wiki d'anime simulé : « rezero » (Re:Zero Wiki) et « emilia » (wiki sans rapport, avec une page Emilia). */
function animeFetch(url: string): Response {
  const u = new URL(url);
  const p = u.searchParams;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const file = (f: string, w?: number) => `https://static.wikia.nocookie.net/${u.hostname.split('.')[0]}/images/a/ab/${f}/revision/latest${w ? `/scale-to-width-down/${w}` : ''}?cb=1`;
  const sizes: Record<string, [number, number]> = { 'Emilia_Anime.png': [500, 700], 'Scene_1.jpg': [1920, 1080], 'Big_Art.png': [3000, 2000], 'Petite.png': [120, 120], 'RZ_Logo.png': [800, 400], 'Anim.gif': [500, 500] };
  if (!['rezero.fandom.com', 'emilia.fandom.com'].includes(u.hostname)) throw new TypeError('Failed to fetch');
  if (p.get('action') === 'parse') {
    if (p.get('page') === 'Emilia') return json({ parse: { images: ['Scene_1.jpg', 'Petite.png', 'RZ_Logo.png', 'Anim.gif', 'Emilia_Anime.png'] } });
    if (p.get('page') === 'Emilia/Gallery') return json({ parse: { images: ['Big_Art.png', 'Scene_1.jpg'] } });
    return json({ error: { code: 'missingtitle' } });
  }
  const titles = String(p.get('titles')).split('|');
  if (p.get('prop') === 'imageinfo') {
    return json({
      query: {
        pages: Object.fromEntries(
          titles.map((t, i) => {
            const f = t.replace(/^File:/, '');
            const [width, height] = sizes[f] ?? [0, 0];
            return [String(-i - 1), { title: t.replace(/_/g, ' '), imageinfo: [{ url: file(f), thumburl: file(f, 600), width, height, mime: f.endsWith('.jpg') ? 'image/jpeg' : f.endsWith('.gif') ? 'image/gif' : 'image/png' }] }];
          }),
        ),
      },
    });
  }
  if (!p.get('prop') && !p.get('meta')) {
    // Galeries existantes : seulement « Emilia/Gallery ».
    return json({ query: { pages: Object.fromEntries(titles.map((t, i) => [String(-i - 1), t === 'Emilia/Gallery' ? { title: t } : { title: t, missing: '' }])) } });
  }
  const has = titles.includes('Emilia');
  return json({
    query: { pages: has ? { '1': { title: 'Emilia', pageimage: 'Emilia_Anime.png' } } : { '-1': { title: titles[0], missing: '' } }, general: { sitename: u.hostname.startsWith('rezero') ? 'Re:Zero Wiki' : 'Emilia Clarke Wiki' } },
  });
}

describe('images d’un personnage dans un wiki de fans (avatar, fond, bannière)', () => {
  beforeEach(() => {
    clearFandomChoices();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => animeFetch(url)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('noms à essayer : sans voyelles longues, dans l’autre ordre, puis les autres noms', () => {
    expect(nameVariants('Satoru Gojou', ['Gojo Sensei'])).toEqual(['Satoru Gojou', 'Satoru Gojo', 'Gojou Satoru', 'Gojo Satoru', 'Gojo Sensei']);
    expect(wikiGuesses('SPY×FAMILY')).toEqual(['spyxfamily']);
    expect(wikiGuesses('Spy × Family')).toEqual(['spyxfamily', 'spy-x-family', 'spy']);
    // Titres trop longs pour un nom de wiki : seulement le premier mot.
    expect(wikiGuesses('Re:Zero kara Hajimeru Isekai Seikatsu')).toEqual(['rezero']);
  });

  it('un wiki deviné doit porter le nom de l’œuvre', () => {
    expect(wikiAboutWork('Re:Zero Wiki', ['Re:Zero kara Hajimeru Isekai Seikatsu'])).toBe(true);
    expect(wikiAboutWork('SPY x FAMILY Wiki', ['SPY×FAMILY'])).toBe(true);
    expect(wikiAboutWork('Attack on Titan Wiki', ['Shingeki no Kyojin', 'Attack on Titan'])).toBe(true);
    expect(wikiAboutWork('Emilia Clarke Wiki', ['Re:Zero kara Hajimeru Isekai Seikatsu'])).toBe(false);
    expect(wikiAboutWork('Wiki', ['Re:Zero'])).toBe(false);
  });

  it('portrait d’abord, puis dans l’ordre de la page et de sa galerie ; ni logo, ni animation, ni petite image', async () => {
    const images = await pageImages('rezero', 'Emilia', 'Emilia_Anime.png');
    expect(images.map((i) => i.url)).toEqual([
      'https://static.wikia.nocookie.net/rezero/images/a/ab/Emilia_Anime.png/revision/latest?cb=1',
      'https://static.wikia.nocookie.net/rezero/images/a/ab/Scene_1.jpg/revision/latest/scale-to-width-down/600?cb=1',
      'https://static.wikia.nocookie.net/rezero/images/a/ab/Big_Art.png/revision/latest/scale-to-width-down/600?cb=1',
    ]);
    // Bannière : jusqu'à 1 200 px ; l'image large le dit.
    expect(images.map((i) => i.wide)).toEqual([false, true, true]);
    expect(images[0].large).toBe('https://static.wikia.nocookie.net/rezero/images/a/ab/Emilia_Anime.png/revision/latest?cb=1');
    expect(images[1].large).toBe('https://static.wikia.nocookie.net/rezero/images/a/ab/Scene_1.jpg/revision/latest/scale-to-width-down/1200?cb=1');
    expect(images[2].large).toBe('https://static.wikia.nocookie.net/rezero/images/a/ab/Big_Art.png/revision/latest/scale-to-width-down/1200?cb=1');
    for (const i of images) expect(isAllowedImage(i.url) && isAllowedImage(i.large)).toBe(true);
  });

  it('wiki homonyme écarté, bon wiki retenu et gardé pour ce personnage', async () => {
    const list = [
      { wiki: 'emilia', sure: false },
      { wiki: 'inexistant', sure: false },
      { wiki: 'rezero', sure: false },
    ];
    const g = await fandomGallery('perso:1', list, ['Emilia'], ['Re:Zero kara Hajimeru Isekai Seikatsu']);
    expect(g?.wiki).toBe('rezero');
    expect(g?.page).toBe('Emilia');
    // La fois suivante : directement le wiki retenu.
    const calls = vi.mocked(fetch).mock.calls.length;
    expect((await fandomGallery('perso:1', list, ['Emilia'], []))?.wiki).toBe('rezero');
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls); // réponses déjà en cache
    // Un wiki donné par Wikidata est sûr : pas besoin de porter le nom de l'œuvre.
    expect((await fandomGallery('perso:2', [{ wiki: 'emilia', sure: true }], ['Emilia'], []))?.wiki).toBe('emilia');
  });
});
