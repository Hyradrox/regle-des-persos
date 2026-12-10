/** Personnalisation du profil : cadrage, menu, lecture prudente des colonnes. */
import { describe, expect, it } from 'vitest';
import { autoMenu, clampFrame, DEFAULT_FRAME, dragFrame, frameStyle, readProfileExtras, validFrame, validMenuImages } from '../src/domain/profile';

const IMG = (n: number) => `https://s4.anilist.co/file/anilistcdn/character/large/b${n}.png`;

describe('cadrage de l’avatar', () => {
  it('reste dans les limites de la base (0–100 %, zoom 100–300 %), en entiers', () => {
    expect(clampFrame({ x: -5, y: 120.4, zoom: 999 })).toEqual({ x: 0, y: 100, zoom: 300 });
    expect(clampFrame({ x: 33.6, y: Number.NaN, zoom: 50 })).toEqual({ x: 34, y: 0, zoom: 100 });
    expect(validFrame({ x: 30, y: 40, zoom: 180 })).toBe(true);
    expect(validFrame({ x: 30.5, y: 40, zoom: 180 })).toBe(false);
  });

  it('glisser déplace le point visé dans l’autre sens, plus finement quand on zoome', () => {
    expect(dragFrame({ x: 50, y: 50, zoom: 100 }, 20, -40, 200)).toEqual({ x: 40, y: 70, zoom: 100 });
    expect(dragFrame({ x: 50, y: 50, zoom: 200 }, 20, 0, 200)).toEqual({ x: 45, y: 50, zoom: 200 });
  });

  it('style : point visé, et zoom centré sur lui', () => {
    expect(frameStyle(DEFAULT_FRAME)).toEqual({ objectPosition: '50% 0%' });
    expect(frameStyle({ x: 20, y: 30, zoom: 150 })).toEqual({ objectPosition: '20% 30%', transform: 'scale(1.5)', transformOrigin: '20% 30%' });
  });
});

describe('menu', () => {
  it('seules les sections connues et les images AniList sont acceptées', () => {
    expect(validMenuImages({ defile: IMG(1), duels: IMG(2) })).toBe(true);
    expect(validMenuImages({ defile: 'https://pistage.example/x.png' })).toBe(false);
    expect(validMenuImages({ inconnue: IMG(1) } as never)).toBe(false);
  });

  it('remplissage automatique : dans l’ordre, sans doublon, en recommençant s’il manque des persos', () => {
    const m = autoMenu([IMG(1), IMG(2), IMG(1)]);
    expect(m.accueil).toBe(IMG(1));
    expect(m.defile).toBe(IMG(2));
    expect(m.tournoi).toBe(IMG(1));
    expect(Object.keys(m)).toHaveLength(9);
    expect(autoMenu([])).toEqual({});
  });
});

describe('lecture des colonnes', () => {
  it('ancienne base (colonnes absentes) : valeurs par défaut', () => {
    expect(readProfileExtras({})).toEqual({ avatarFrame: DEFAULT_FRAME, banner: null, menuImages: {}, theme: null, themeBackground: null, themeLevel: 1 });
  });

  it('valeurs de la base, images hors AniList ignorées', () => {
    const r = readProfileExtras({ avatar_x: 20, avatar_y: 35, avatar_zoom: 150, banner_url: IMG(3), banner_y: 80, menu_images: { defile: IMG(1), duels: 'https://pistage.example/x.png', inconnue: IMG(2) }, theme_url: IMG(4) });
    expect(r).toEqual({ avatarFrame: { x: 20, y: 35, zoom: 150 }, banner: { url: IMG(3), y: 80 }, menuImages: { defile: IMG(1) }, theme: IMG(4), themeBackground: null, themeLevel: 1 });
    expect(readProfileExtras({ theme_bg_url: IMG(5), theme_level: 2 })).toMatchObject({ themeBackground: IMG(5), themeLevel: 2 });
    expect(readProfileExtras({ theme_level: 7 }).themeLevel).toBe(1);
    expect(readProfileExtras({ theme_url: 'https://img1.ak.crunchyroll.com/i/a.jpg' }).theme).toBeNull();
    expect(readProfileExtras({ banner_url: 'javascript:alert(1)' }).banner).toBeNull();
  });
});
