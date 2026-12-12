/**
 * Défilé, partie commune aux anime et aux jeux vidéo : la grille des personnages d'une œuvre, choisis
 * dans l'ordre ; dès que le top est complet, il est enregistré et l'œuvre suivante arrive toute seule.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { errorMessage, TOP_SIZES } from '../../domain/rules';
import type { MediaRef, Member, TopSize } from '../../types';
import { ErrorBox, MemberName, SkeletonGrid } from '../../ui/components/basics';
import { useToast } from '../../ui/components/feedback';
import type { CharacterSource } from '../../ui/components/workControls';
import { useData } from '../../ui/useData';

const PREFIX = 'regle-des-persos:defile:';
export const AUTO_DELAY_MS = 900;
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

/** Taille du top (1, 3 ou 5) pour chaque œuvre du défilé. */
export function SizePicker({ size, onChange, what }: { size: TopSize; onChange: (s: TopSize) => void; what: string }) {
  return (
    <fieldset className="segmented segmented-compact">
      <legend className="sr-only">Taille de mon top pour chaque {what}</legend>
      {TOP_SIZES.map((s) => (
        <span key={s} className="segment">
          <input type="radio" name="defile-size" id={`defile-${s}`} checked={size === s} onChange={() => onChange(s)} />
          <label htmlFor={`defile-${s}`}>Top {s}</label>
        </span>
      ))}
    </fieldset>
  );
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
  size: TopSize;
  memberById: Map<string, Member>;
  meId: string;
  /** « cet anime », « ce jeu ». */
  thisWork: string;
  source: string;
  onDone: () => void;
  onSkip: () => void;
}

export function PickStage({ work, href, eyebrow, meta, backdrop, details, chars, extraMore, error, onRetry, size, memberById, meId, thisWork, source, onDone, onSkip }: PickStageProps) {
  const { backend } = useSession();
  const toast = useToast();
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const characters = chars.characters;
  const ids = characters.map((c) => c.id);
  const claims = useData(async () => new Map((await backend.claimsForCharacters(ids)).map((c) => [c.characterId, c])), [ids.join(',')]);
  const shown = filter.trim() ? characters.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())) : characters;
  const free = characters.filter((c) => !claims.data?.has(c.id));

  const save = async (selection: number[]) => {
    window.clearTimeout(timer.current);
    if (busy) return;
    setBusy(true);
    try {
      await backend.setTopSize(work, size);
      let saved = 0;
      for (const [i, id] of selection.entries()) {
        const c = characters.find((x) => x.id === id);
        if (!c) continue;
        try {
          await backend.claimCharacter(work, { id: c.id, name: c.name, image: c.image }, i + 1);
          saved += 1;
        } catch (e) {
          toast(`${c.name} : ${errorMessage(e)}`);
        }
      }
      toast(saved ? `Top ${size} enregistré pour ${work.title} (${saved} perso${saved > 1 ? 's' : ''}).` : `Aucun personnage enregistré pour ${work.title}.`);
      onDone();
    } catch (e) {
      toast(errorMessage(e));
      setBusy(false);
    }
  };

  const toggle = (id: number) => {
    if (busy) return;
    window.clearTimeout(timer.current);
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < size ? [...picked, id] : picked;
    setPicked(next);
    // Top complet : enregistrement automatique, puis œuvre suivante.
    if (next.length === size && !picked.includes(id)) timer.current = window.setTimeout(() => void save(next), AUTO_DELAY_MS);
  };

  const full = picked.length === size;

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

      <div className="pick-progress" aria-live="polite">
        <span className="pick-dots" aria-hidden="true">
          {Array.from({ length: size }, (_, i) => (
            <span key={i} className={i < picked.length ? 'dot-on' : undefined} />
          ))}
        </span>
        <span>{full ? (busy ? 'Enregistrement…' : 'Top complet : enregistrement…') : size === 1 ? 'Touchez votre préféré.' : `Touchez vos ${size} préférés, dans l’ordre (${picked.length}/${size}).`}</span>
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
        <button type="button" className="btn btn-primary" disabled={busy || !picked.length} onClick={() => void save(picked)}>
          {full ? 'Enregistrer maintenant' : `Valider${picked.length ? ` (${picked.length})` : ''}`}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onSkip}>
          Passer {thisWork}
        </button>
      </div>
    </section>
  );
}
