/**
 * Ma liste, pour le sujet choisi : anime et manga vus ou lus, jeux vidéo ou jeux Pokémon joués (et ce
 * qu'on veut voir ou jouer), avec statut, note, avancement.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSession } from '../backend/context';
import { errorMessage, LIBRARY_STATUSES, statusLabel } from '../domain/rules';
import type { LibraryEntry, LibraryStatus, MediaType } from '../types';
import { EmptyState, ErrorBox, Loading, PageHeader, plural, Tabs } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { MediaLine, MediaPicker } from '../ui/components/media';
import { universeTypes, type Universe } from '../domain/universe';
import { useData } from '../ui/useData';
import { useUniverse } from '../ui/universe';

export function librarySummary(entries: LibraryEntry[], universe: Universe = 'anime'): string {
  const done = (t: MediaType) => entries.filter((e) => e.type === t && e.status === 'termine').length;
  if (universe === 'jeux') return plural(done('JEU'), 'jeu fini', 'jeux finis');
  if (universe === 'pokemon') return plural(done('POKEJEU'), 'jeu Pokémon fini', 'jeux Pokémon finis');
  return `${plural(done('ANIME'), 'anime vu', 'anime vus')}, ${plural(done('MANGA'), 'manga lu', 'mangas lus')}`;
}

/** Entrées d'un sujet. */
export function libraryOfUniverse(entries: LibraryEntry[], universe: Universe): LibraryEntry[] {
  const types = universeTypes(universe);
  return entries.filter((e) => types.includes(e.type));
}

/** Liste filtrée (aussi utilisée en lecture seule sur la page d'un membre). */
export function LibraryList({ entries, editable }: { entries: LibraryEntry[]; editable: boolean }) {
  const { backend } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const save = async (e: LibraryEntry, changes: Partial<Pick<LibraryEntry, 'status' | 'score' | 'progress'>>) => {
    try {
      await backend.saveLibrary({ id: e.id, type: e.type, title: e.title, image: e.image, status: e.status, score: e.score, progress: e.progress, ...changes });
    } catch (err) {
      toast(errorMessage(err));
    }
  };
  if (!entries.length) return <p className="muted">Rien ici.</p>;
  return (
    <ul className="library">
      {entries.map((e) => (
        <li key={e.id}>
          <MediaLine media={e}>
            {editable ? (
              <>
                <label className="sr-only" htmlFor={`st-${e.id}`}>
                  Statut de {e.title}
                </label>
                <select id={`st-${e.id}`} value={e.status} onChange={(ev) => void save(e, { status: ev.target.value as LibraryStatus })}>
                  {LIBRARY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {statusLabel(s, e.type)}
                    </option>
                  ))}
                </select>
                <label className="sr-only" htmlFor={`sc-${e.id}`}>
                  Note de {e.title}
                </label>
                <select id={`sc-${e.id}`} value={e.score ?? ''} onChange={(ev) => void save(e, { score: ev.target.value === '' ? null : Number(ev.target.value) })}>
                  <option value="">Note</option>
                  {Array.from({ length: 11 }, (_, i) => 10 - i).map((n) => (
                    <option key={n} value={n}>
                      {n}/10
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    if (await confirm({ title: 'Retirer de la liste ?', message: e.title, confirmLabel: 'Retirer' })) {
                      try {
                        await backend.removeLibrary(e.id);
                      } catch (err) {
                        toast(errorMessage(err));
                      }
                    }
                  }}
                >
                  Retirer<span className="sr-only"> {e.title}</span>
                </button>
              </>
            ) : (
              <span className="small">
                {statusLabel(e.status, e.type)}
                {e.score !== null ? ` · ${e.score}/10` : ''}
              </span>
            )}
          </MediaLine>
        </li>
      ))}
    </ul>
  );
}

export function useLibraryFilters() {
  const [params, setParams] = useSearchParams();
  const type = (['ANIME', 'MANGA'].includes(params.get('type') ?? '') ? params.get('type') : '') as MediaType | '';
  const status = (LIBRARY_STATUSES.includes(params.get('statut') as LibraryStatus) ? params.get('statut') : '') as LibraryStatus | '';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  return { type, status, set, params };
}

export function LibraryFilters({ entries, universe = 'anime' }: { entries: LibraryEntry[]; universe?: Universe }) {
  const { type, status, set, params } = useLibraryFilters();
  const link = (v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set('type', v);
    else next.delete('type');
    return `?${next}`;
  };
  // Anime et manga : un onglet par type ; jeux : un seul type.
  const statusType: MediaType = universe === 'jeux' ? 'JEU' : universe === 'pokemon' ? 'POKEJEU' : type === 'MANGA' ? 'MANGA' : 'ANIME';
  return (
    <>
      {universe === 'anime' ? (
        <Tabs
          label="Type d’œuvre"
          items={[
            { to: link(''), label: 'Tout', current: !type, count: entries.length },
            { to: link('ANIME'), label: 'Anime', current: type === 'ANIME', count: entries.filter((e) => e.type === 'ANIME').length },
            { to: link('MANGA'), label: 'Manga', current: type === 'MANGA', count: entries.filter((e) => e.type === 'MANGA').length },
          ]}
        />
      ) : null}
      <div className="field">
        <label htmlFor="lib-filter">Statut</label>
        <select id="lib-filter" value={status} onChange={(e) => set('statut', e.target.value)}>
          <option value="">Tous</option>
          {LIBRARY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s, statusType)}
              {universe === 'anime' && type === '' && (s === 'termine' || s === 'a_voir') ? (s === 'termine' ? ' / Lu' : ' / À lire') : ''}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

export default function Library() {
  const { backend, me } = useSession();
  const { universe } = useUniverse();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const { type, status } = useLibraryFilters();
  const all = useData(() => backend.libraryOf(me.id), [backend, me.id]);
  const data = { ...all, data: all.data ? libraryOfUniverse(all.data, universe) : undefined };
  const types = universeTypes(universe);
  const what = universe === 'anime' ? 'de l’anime ou du manga' : universe === 'jeux' ? 'du jeu' : 'du jeu Pokémon';

  return (
    <>
      <PageHeader title="Ma liste" subtitle={data.data ? librarySummary(data.data, universe) : universe === 'anime' ? 'Tout ce que vous avez vu ou lu.' : 'Tout ce que vous avez joué.'} />
      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : (
        <>
          <div className="button-row">
            <button type="button" className="btn btn-primary" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
              {adding ? 'Fermer' : universe === 'anime' ? 'Ajouter une œuvre' : 'Ajouter un jeu'}
            </button>
          </div>
          {adding ? (
            <section className="card">
              <MediaPicker
                key={universe}
                types={types}
                label={`Titre ${what}`}
                exclude={new Set(data.data.map((e) => e.id))}
                onPick={async (m) => {
                  try {
                    await backend.saveLibrary({ ...m, status: 'termine', score: null, progress: null });
                    toast(`${m.title} ajouté comme ${statusLabel('termine', m.type).toLowerCase()}. Changez le statut si besoin.`);
                  } catch (e) {
                    toast(errorMessage(e));
                  }
                }}
              />
            </section>
          ) : null}
          {data.data.length ? (
            <>
              <LibraryFilters entries={data.data} universe={universe} />
              <LibraryList entries={data.data.filter((e) => (!type || e.type === type) && (!status || e.status === status))} editable />
            </>
          ) : (
            <EmptyState>Votre liste est vide. Ajoutez ce que vous avez {universe === 'anime' ? 'vu ou lu' : 'joué'}, ici ou depuis la page {universe === 'anime' ? 'd’une œuvre' : 'd’un jeu'}.</EmptyState>
          )}
        </>
      )}
    </>
  );
}
