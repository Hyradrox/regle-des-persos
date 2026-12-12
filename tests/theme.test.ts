/** Thème d'après un personnage : teintes dominantes et couleurs lisibles. */
import { describe, expect, it } from 'vitest';
import { toGallery } from '../src/anilist/gallery';
import { validBannerUrl } from '../src/domain/profile';
import { contrast, dominantHues, hslToRgb, themeVars, type Rgb } from '../src/domain/theme';

/** Image de synthèse : `n` pixels de chaque couleur. */
const pixels = (...groups: [Rgb, number][]) => groups.flatMap(([[r, g, b], n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat());

/** Couleurs « hsl(h s% l%) » → RGB. */
const parse = (css: string): Rgb[] => [...css.matchAll(/hsl\((\d+) (\d+)% (\d+)%\)/g)].map((m) => hslToRgb(Number(m[1]), Number(m[2]), Number(m[3])));

describe('teintes dominantes', () => {
  it('les couleurs vives (cheveux, yeux) l’emportent sur la peau, le blanc et le gris', () => {
    const emilia = pixels(
      [[235, 205, 185], 900], // peau
      [[245, 245, 250], 1200], // blanc, cheveux argentés
      [[120, 120, 120], 400], // gris
      [[150, 60, 210], 300], // violet (yeux, tenue)
      [[60, 120, 220], 150], // bleu
    );
    const [h1, h2] = dominantHues(emilia) ?? [0, 0];
    expect(h1).toBeGreaterThan(260);
    expect(h1).toBeLessThan(290);
    expect(h2).toBeGreaterThan(200);
    expect(h2).toBeLessThan(230);
  });

  it('une seule couleur : la seconde teinte est voisine ; image grise : pas de thème', () => {
    const [h1, h2] = dominantHues(pixels([[220, 40, 40], 500])) ?? [0, 0];
    expect(h1).toBeLessThan(10);
    expect(h2).toBe((h1 + 40) % 360);
    expect(dominantHues(pixels([[128, 128, 128], 500], [[250, 250, 250], 500]))).toBeNull();
  });
});

describe('couleurs du thème lisibles (contraste WCAG ≥ 4,5:1)', () => {
  const hues = Array.from({ length: 24 }, (_, i) => i * 15);
  it.each(['dark', 'light'] as const)('mode %s : texte blanc sur les boutons, texte coloré sur le fond', (scheme) => {
    const bg: Rgb = scheme === 'dark' ? [11, 10, 22] : [246, 243, 255];
    for (const h1 of hues) {
      const h2 = (h1 + 140) % 360;
      const v = themeVars(h1, h2, scheme);
      for (const stop of parse(v['--grad'])) expect(contrast(stop, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parse(v['--accent'])[0], bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parse(v['--primary-strong'])[0], bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parse(v['--primary'])[0], bg)).toBeGreaterThanOrEqual(3);
      if (scheme === 'light') for (const stop of parse(v['--grad-text'])) expect(contrast(stop, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('images liées à un personnage', () => {
  it('bannière : AniList ou scène d’épisode (Crunchyroll), rien d’autre', () => {
    expect(validBannerUrl('https://s4.anilist.co/file/anilistcdn/media/anime/banner/21355.jpg')).toBe(true);
    expect(validBannerUrl('https://img1.ak.crunchyroll.com/i/spire1-tmb/abc_full.jpg')).toBe(true);
    expect(validBannerUrl('https://img1.ak.crunchyroll.com.pirate.example/x.jpg')).toBe(false);
    expect(validBannerUrl('https://pistage.example/x.jpg')).toBe(false);
  });

  it('galerie : œuvres pour adultes exclues, images vérifiées', () => {
    const g = toGallery({
      name: { full: 'Emilia', alternative: ['Emiria', '', null, 'Emilia'] },
      image: { large: 'https://s4.anilist.co/c.png' },
      media: {
        nodes: [
          { id: 1, type: 'ANIME', isAdult: false, title: { romaji: 'Re:Zero' }, coverImage: { extraLarge: 'https://s4.anilist.co/1.jpg' }, bannerImage: 'https://s4.anilist.co/b1.jpg', streamingEpisodes: [{ title: 'Episode 1', thumbnail: 'https://img1.ak.crunchyroll.com/i/a_full.jpg' }, { title: 'x', thumbnail: 'https://ailleurs.example/x.jpg' }] },
          { id: 2, type: 'ANIME', isAdult: true, title: { romaji: 'Adulte' }, coverImage: { extraLarge: 'https://s4.anilist.co/2.jpg' } },
          { id: 3, type: 'MANGA', isAdult: false, title: { romaji: 'Sans image' }, coverImage: { extraLarge: 'https://pistage.example/3.jpg' } },
        ],
      },
    });
    expect(g.image).toBe('https://s4.anilist.co/c.png');
    // Pour le wiki de fans : ses noms (sans vide ni doublon) et les titres de l'œuvre.
    expect(g.names).toEqual(['Emilia', 'Emiria']);
    expect(g.works[0].titles).toEqual(['Re:Zero']);
    expect(g.works.map((w) => w.id)).toEqual([1]);
    expect(g.works[0].scenes).toEqual([{ title: 'Episode 1', image: 'https://img1.ak.crunchyroll.com/i/a_full.jpg' }]);
  });

  it('galerie : une scène rattachée à deux saisons n’apparaît qu’une fois', () => {
    const scene = { title: 'Episode 1', thumbnail: 'https://img1.ak.crunchyroll.com/i/a_full.jpg' };
    const work = (id: number) => ({ id, type: 'ANIME' as const, isAdult: false, title: { romaji: `S${id}` }, bannerImage: 'https://s4.anilist.co/b.jpg', streamingEpisodes: [scene] });
    const g = toGallery({ media: { nodes: [work(1), work(2)] } });
    expect(g.works.map((w) => w.scenes.length)).toEqual([1, 0]);
  });
});
