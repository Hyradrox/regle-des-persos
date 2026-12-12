/** Source des jeux vidéo : réglage de la famille, avec la source de publication en secours. */
import { afterEach, describe, expect, it } from 'vitest';
import { BUILD_GAME_SOURCE, gameSource, setGameSource, sourceOfKey } from '../src/jeux/source';

describe('source des jeux vidéo', () => {
  afterEach(() => setGameSource(null));

  it('suit le réglage de la famille, sinon la source de publication', () => {
    expect(gameSource()).toBe(BUILD_GAME_SOURCE);
    setGameSource('igdb');
    expect(gameSource()).toBe('igdb');
    setGameSource('wikidata');
    expect(gameSource()).toBe('wikidata');
    setGameSource(undefined);
    expect(gameSource()).toBe(BUILD_GAME_SOURCE);
  });

  it('un jeu garde sa source dans son adresse, quel que soit le réglage', () => {
    setGameSource('igdb');
    expect(sourceOfKey('Q17185964')).toBe('wikidata');
    setGameSource('wikidata');
    expect(sourceOfKey('7346')).toBe('igdb');
  });
});
