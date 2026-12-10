/**
 * Applique le thème d'un personnage : ses couleurs remplacent celles de l'application (variables
 * CSS sur <html>), pour le mode sombre ou clair du téléphone. Les teintes sont lues une fois dans
 * l'image (AniList autorise cette lecture), puis gardées dans ce navigateur.
 */
import { useEffect } from 'react';
import { dominantHues, THEME_KEYS, themeVars } from '../domain/theme';

const CACHE = 'regle-des-persos:theme:v1:';
const SIZE = 48;

async function readHues(url: string): Promise<[number, number] | null> {
  try {
    const cached = localStorage.getItem(CACHE + url);
    if (cached) return JSON.parse(cached) as [number, number] | null;
  } catch {
    /* stockage indisponible */
  }
  const blob = await (await fetch(url, { mode: 'cors', credentials: 'omit' })).blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
  bitmap.close();
  const hues = dominantHues(ctx.getImageData(0, 0, SIZE, SIZE).data);
  try {
    localStorage.setItem(CACHE + url, JSON.stringify(hues));
  } catch {
    /* tant pis : recalculé la prochaine fois */
  }
  return hues;
}

export function useCharacterTheme(url: string | null) {
  useEffect(() => {
    if (!url) return undefined;
    const root = document.documentElement;
    const light = window.matchMedia('(prefers-color-scheme: light)');
    let hues: [number, number] | null = null;
    let alive = true;
    const apply = () => {
      if (!hues) return;
      for (const [k, v] of Object.entries(themeVars(hues[0], hues[1], light.matches ? 'light' : 'dark'))) root.style.setProperty(k, v);
    };
    root.dataset.theme = 'perso';
    readHues(url)
      .then((h) => {
        if (!alive) return;
        hues = h;
        apply();
      })
      .catch(() => {
        /* image illisible : on garde les couleurs d'origine, le fond reste */
      });
    light.addEventListener('change', apply);
    return () => {
      alive = false;
      light.removeEventListener('change', apply);
      for (const k of THEME_KEYS) root.style.removeProperty(k);
      delete root.dataset.theme;
    };
  }, [url]);
}
