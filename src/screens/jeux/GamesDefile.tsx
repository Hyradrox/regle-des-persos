/**
 * Défilé, sujet jeux vidéo : les jeux les plus connus passent un par un (seulement ceux qui ont des
 * personnages), on touche ses préférés dans l'ordre, le top est enregistré tout seul.
 */
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { MediaCardInfo } from '../../anilist/client';
import { useSession } from '../../backend/context';
import { gameKey, workPath } from '../../domain/universe';
import { gameRef } from '../../jeux/client';
import { GameCredit } from '../../jeux/Credit';
import { defileGames, GAME_SORTS, gameSource, SOURCE_NAME } from '../../jeux/source';
import type { Member, TopSize } from '../../types';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid } from '../../ui/components/basics';
import { useData } from '../../ui/useData';
import { useGameCharacters } from '../../ui/useGameCharacters';
import { PickStage, readJson, SizePicker, writeJson } from '../defile/common';


function GameStage({ game, size, memberById, meId, onDone, onSkip }: { game: MediaCardInfo; size: TopSize; memberById: Map<string, Member>; meId: string; onDone: () => void; onSkip: () => void }) {
  const chars = useGameCharacters(gameKey(game.id));
  return (
    <PickStage
      work={gameRef(game)}
      href={workPath(game.id)}
      eyebrow={['Jeu vidéo', game.year].filter(Boolean).join(' · ')}
      meta={game.genres.slice(0, 3).join(' · ')}
      backdrop={game.image}
      chars={chars}
      size={size}
      memberById={memberById}
      meId={meId}
      thisWork="ce jeu"
      source={SOURCE_NAME[gameSource()]}
      onDone={onDone}
      onSkip={onSkip}
    />
  );
}

export function GamesDefile() {
  const { backend, me, memberById, self } = useSession();
  const canSort = Boolean(self?.canSort);
  const [chosen, setChosen] = useState<string>(() => readJson<string>('tri-jeux', GAME_SORTS[gameSource()][0].id));
  const tri = canSort && GAME_SORTS[gameSource()].some((t) => t.id === chosen) ? chosen : GAME_SORTS[gameSource()][0].id;
  const [size, setSize] = useState<TopSize>(() => readJson<TopSize>('taille', 3));
  const [pageCount, setPageCount] = useState(1);
  const [skipped, setSkipped] = useState<number[]>(() => readJson<number[]>(`passes:jeux:${me.id}`, []));
  const [done, setDone] = useState<number[]>([]);
  const announce = useRef<HTMLParagraphElement>(null);

  // Pages de 50 jeux, sans ceux qui n'ont pas de personnages connus.
  const pages = useData(() => Promise.all(Array.from({ length: pageCount }, (_, i) => defileGames(backend, i + 1, tri))), [pageCount, tri], { live: false });
  const tops = useData(async () => new Set((await backend.topsOf(me.id)).map((t) => t.animeId)), [backend, me.id]);
  const games = (pages.data ?? []).flatMap((p) => p.items);
  const hasNext = pages.data?.[pages.data.length - 1]?.hasNext ?? false;
  const handled = (id: number) => skipped.includes(id) || done.includes(id) || Boolean(tops.data?.has(id));
  const todo = games.filter((g) => !handled(g.id));
  const current = tops.data ? todo[0] : undefined;

  // Défilé sans fin : la page suivante se charge toute seule quand il en reste moins de 3.
  const needMore = Boolean(tops.data) && (pages.data?.length ?? 0) === pageCount && hasNext && todo.length < 3;
  if (needMore) setPageCount(pageCount + 1);

  const advance = () => window.setTimeout(() => announce.current?.focus(), 50);

  const header = (
    <PageHeader title="Défilé" subtitle="Les jeux vidéo passent un par un : choisissez vos personnages préférés.">
      <div className="defile-toolbar">
        <SizePicker
          size={size}
          what="jeu"
          onChange={(v) => {
            setSize(v);
            writeJson('taille', v);
          }}
        />
        <details className="defile-settings">
          <summary>Réglages</summary>
          <div className="defile-settings-panel">
            {canSort ? (
              <div className="field">
                <label htmlFor="defile-sort">Ordre</label>
                <select
                  id="defile-sort"
                  value={tri}
                  onChange={(e) => {
                    setChosen(e.target.value);
                    writeJson('tri-jeux', e.target.value);
                    setPageCount(1);
                  }}
                >
                  {GAME_SORTS[gameSource()].map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="small muted">Les jeux passent du plus connu au moins connu.</p>
            )}
            {skipped.length ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSkipped([]);
                  writeJson(`passes:jeux:${me.id}`, []);
                }}
              >
                Revoir les {skipped.length} jeux passés
              </button>
            ) : null}
          </div>
        </details>
      </div>
    </PageHeader>
  );

  if (pages.error || tops.error) {
    return (
      <>
        {header}
        <ErrorBox error={pages.error ?? tops.error} onRetry={pages.error ? pages.reload : tops.reload} />
      </>
    );
  }
  if (!pages.data || !tops.data) {
    return (
      <>
        {header}
        <SkeletonGrid count={8} label={`Chargement depuis ${SOURCE_NAME[gameSource()]}…`} />
      </>
    );
  }
  return (
    <>
      {header}
      <p className="sr-only" tabIndex={-1} ref={announce} aria-live="polite">
        {current ? `Jeu suivant : ${current.title}` : ''}
      </p>
      {current ? (
        <>
          <p className="defile-count">
            {done.length ? <span className="tag tag-ok">{done.length} fait{done.length > 1 ? 's' : ''}</span> : null}
            <span className="muted">
              encore {todo.length}
              {hasNext ? '+' : ''} à venir
            </span>
          </p>
          <GameStage
            key={current.id}
            game={current}
            size={size}
            memberById={memberById}
            meId={me.id}
            onDone={() => {
              setDone((d) => [...d, current.id]);
              advance();
            }}
            onSkip={() => {
              const next = [...skipped, current.id].slice(-500);
              setSkipped(next);
              writeJson(`passes:jeux:${me.id}`, next);
              advance();
            }}
          />
        </>
      ) : hasNext ? (
        <SkeletonGrid count={8} label="Recherche des jeux suivants…" />
      ) : (
        <EmptyState icon="🏁" action={<Link className="btn btn-primary" to="/tournoi">Lancer le tournoi</Link>}>
          Plus aucun jeu dans cette liste. Passez au tournoi, ou revoyez les jeux passés dans les réglages.
        </EmptyState>
      )}
      {done.length ? (
        <p className="center">
          <Link to="/tournoi">Fini de choisir ? Lancez le tournoi pour votre Top 10 de tous les temps →</Link>
        </p>
      ) : null}
      <GameCredit source={gameSource()} />
    </>
  );
}
