/**
 * Défilé, partie commune aux anime et aux jeux vidéo : la grille des personnages d'une œuvre. On
 * touche ses préférés dans l'ordre : le premier devient n°1, le suivant n°2… (5 au plus) ; toucher
 * un personnage choisi l'enlève (les suivants remontent). « Valider » enregistre un top de la taille
 * de la sélection (deux personnages : top 2), puis l'œuvre suivante arrive. Pas de taille à choisir
 * avant.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { errorMessage, MAX_TOP_SIZE } from '../../domain/rules';
import type { MediaRef, Member, TopSize } from '../../types';
import { ErrorBox, MemberName, SkeletonGrid } from '../../ui/components/basics';
import { useToast } from '../../ui/components/feedback';
import type { CharacterSource } from '../../ui/components/workControls';
import { useData } from '../../ui/useData';

const PREFIX = 'regle-des-persos:defile:';
const ROLE: Record<string, string> = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* stockage indisponible : le réglage ne sera pas retenu */
  }
}

export interface PickStageProps {
  /** Œuvre enregistrée avec le top (anime complet, jeu). */
  work: MediaRef;
  href: string;
  eyebrow: string;
  meta: string;
  backdrop: string;
  /** Liste des saisons réunies, etc. */
  details?: ReactNode;
  chars: CharacterSource;
  /** « Plus de personnages » quand la source n'a plus de page (anime : chercher les autres saisons). */
  extraMore?: { label: string; busy: boolean; onClick: () => void } | null;
  /** Erreur avant les personnages (chaîne des saisons). */
  error?: unknown;
  onRetry?: () => void;
  memberById: Map<string, Member>;
  meId: string;
  /** « cet anime », « ce jeu ». */
  thisWork: string;
  source: string;
  /** Top enregistré, avec les personnages pris. */
  onDone: (characters: number[]) => void;
  onSkip: () => void;
}

export function PickStage({ work, href, eyebrow, meta, backdrop, details, chars, extraMore, error, onRetry, memberById, meId, thisWork, source, onDone, onSkip }: PickStageProps) {
  const { backend } = useSession();
  const toast = useToast();
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  const characters = chars.characters;
  const ids = characters.map((c) => c.id);
  const claims = useData(async () => new Map((await backend.claimsForCharacters(ids)).map((c) => [c.characterId, c])), [ids.join(',')]);
  const shown = filter.trim() ? characters.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())) : characters;
  const free = characters.filter((c) => !claims.data?.has(c.id));

  /** Top de la taille de la sélection, personnages aux places 1, 2… dans l'ordre touché. */
  const save = async (selection: number[]) => {
    if (busy || !selection.length) return;
    setBusy(true);
    try {
      await backend.setTopSize(work, selection.length as TopSize);
      const saved: number[] = [];
      for (const id of selection) {
        const c = characters.find((x) => x.id === id);
        if (!c) continue;
        try {
          await backend.claimCharacter(work, { id: c.id, name: c.name, image: c.image }, saved.length + 1);
          saved.push(c.id);
        } catch (e) {
          toast(`${c.name} : ${errorMessage(e)}`);
        }
      }
      // Un personnage pris entre-temps par quelqu'un d'autre : le top garde la taille de ceux enregistrés.
      if (saved.length && saved.length < selection.length) await backend.setTopSize(work, saved.length as TopSize);
      toast(saved.length ? `Top ${saved.length} enregistré pour ${work.title}.` : `Aucun personnage enregistré pour ${work.title}.`);
      onDone(saved);
    } catch (e) {
      toast(errorMessage(e));
      setBusy(false);
    }
  };

  const toggle = (id: number) => {
    if (busy) return;
    if (!picked.includes(id) && picked.length >= MAX_TOP_SIZE) {
      toast(`${MAX_TOP_SIZE} personnages au plus : touchez-en un choisi pour l’enlever.`);
      return;
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_TOP_SIZE ? [...p, id] : p));
  };

  const count = picked.length;

  return (
    <section className="stage" aria-labelledby="stage-title">
      <div className="stage-hero">
        <img className="stage-backdrop" src={backdrop} alt="" />
        <img className="stage-cover" src={work.image} alt="" width={96} height={136} />
        <div className="stage-info">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="stage-title" className="stage-title">
            <Link to={href}>{work.title}</Link>
          </h2>
          {meta ? <p className="stage-meta">{meta}</p> : null}
        </div>
      </div>

      {details}

      <div className="pick-progress">
        <span className="pick-dots" aria-hidden="true">
          {Array.from({ length: MAX_TOP_SIZE }, (_, i) => (
            <span key={i} className={i < count ? 'dot-on' : undefined} />
          ))}
        </span>
        <span aria-live="polite">{busy ? 'Enregistrement…' : !count ? `Touchez vos préférés dans l’ordre : de 1 à ${MAX_TOP_SIZE} persos.` : count < MAX_TOP_SIZE ? `Top ${count} · prochain : n°${count + 1}` : `Top ${MAX_TOP_SIZE} complet`}</span>
        {count && !busy ? (
          <button type="button" className="btn btn-ghost btn-sm pick-clear" onClick={() => setPicked([])}>
            Effacer<span className="sr-only"> la sélection</span>
          </button>
        ) : null}
      </div>

      {error || chars.error ? (
        <ErrorBox error={error ?? chars.error} onRetry={error ? onRetry : chars.reload} />
      ) : !chars.ready || !claims.data ? (
        <SkeletonGrid count={8} />
      ) : characters.length ? (
        <>
          {characters.length > 18 ? (
            <div className="field field-search">
              <label htmlFor="defile-filter" className="sr-only">
                Chercher un personnage
              </label>
              <input id="defile-filter" type="search" placeholder={`Chercher parmi ${characters.length} personnages…`} value={filter} onChange={(e) => setFilter(e.target.value)} maxLength={60} />
            </div>
          ) : null}
          <ul className="defile-grid">
            {shown.map((c) => {
              const claim = claims.data?.get(c.id);
              const rank = picked.indexOf(c.id) + 1;
              const owner = claim ? memberById.get(claim.ownerId) : undefined;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`pick-tile${rank ? ' on' : ''}${claim ? ' taken' : ''}`}
                    aria-pressed={claim ? undefined : rank > 0}
                    disabled={Boolean(claim) || busy}
                    style={claim ? ({ '--member': owner?.color ?? '#888' } as React.CSSProperties) : undefined}
                    onClick={() => toggle(c.id)}
                  >
                    <img src={c.image} alt="" width={150} height={200} loading="lazy" />
                    {rank ? <span className="rank-badge pick-rank">{rank}</span> : null}
                    <span className="pick-tile-text">
                      <span className="pick-tile-name">{c.name}</span>
                      <span className="pick-tile-meta">
                        {claim ? (
                          claim.ownerId === meId ? (
                            'Déjà à vous'
                          ) : (
                            <>
                              À <MemberName member={owner} />
                            </>
                          )
                        ) : c.role ? (
                          ROLE[c.role]
                        ) : (
                          ''
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {chars.moreError ? <ErrorBox error={chars.moreError} /> : null}
          {chars.hasMore || extraMore ? (
            <p className="center">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={chars.loadingMore || Boolean(!chars.hasMore && extraMore?.busy)}
                onClick={() => (chars.hasMore ? void chars.loadMore() : extraMore?.onClick())}
              >
                {chars.loadingMore ? 'Chargement…' : chars.hasMore ? 'Plus de personnages' : (extraMore?.label ?? 'Plus de personnages')}
              </button>
            </p>
          ) : null}
        </>
      ) : (
        <p className="muted">
          {source} ne liste aucun personnage pour {thisWork}.
        </p>
      )}
      {chars.ready && !free.length && characters.length ? <p className="notice">Tous ces personnages sont déjà pris : passez à la suite (ou défiez leurs propriétaires !).</p> : null}

      <div className="button-row stage-actions">
        <button type="button" className="btn btn-primary" disabled={busy || !count} onClick={() => void save(picked)}>
          {count ? `Valider le top ${count}` : 'Valider'}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onSkip}>
          Passer {thisWork}
        </button>
      </div>
    </section>
  );
}
