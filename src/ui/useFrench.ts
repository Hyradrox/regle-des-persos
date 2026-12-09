/** Titres français (Wikidata), chargés après les résultats d'AniList pour ne pas ralentir l'affichage. */
import { frenchInfos } from '../anilist/french';
import type { MediaType } from '../types';
import { useData } from './useData';

const keyOf = (m: { id: number; type: MediaType }) => `${m.type}:${m.id}`;

export function useFrenchTitles(items: { id: number; type: MediaType }[]): (m: { id: number; type: MediaType; title: string }) => string {
  const key = items.map(keyOf).join(',');
  const res = useData(
    async () => {
      const ids = (t: MediaType) => items.filter((i) => i.type === t).map((i) => i.id);
      const [anime, manga] = await Promise.all([ids('ANIME').length ? frenchInfos('ANIME', ids('ANIME')) : new Map(), ids('MANGA').length ? frenchInfos('MANGA', ids('MANGA')) : new Map()]);
      const out = new Map<string, string>();
      for (const [id, info] of anime) if (info.title) out.set(`ANIME:${id}`, info.title);
      for (const [id, info] of manga) if (info.title) out.set(`MANGA:${id}`, info.title);
      return out;
    },
    [key],
    { live: false },
  );
  return (m) => res.data?.get(keyOf(m)) ?? m.title;
}
