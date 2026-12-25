/**
 * Administration : supprimer des données. Le top d'une œuvre (et ses personnages) d'un membre ou
 * de toute la famille, tout un sujet, ou les équipes des jeux Pokémon retirés du site.
 * La base fait le travail (admin_delete_data) et vérifie que l'appel vient de l'administrateur.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { isRetiredPokemonWork } from '../../domain/pokemon';
import { errorMessage } from '../../domain/rules';
import { UNIVERSES, universeInfo, universeOf, workPath, type Universe } from '../../domain/universe';
import type { DeleteRequest, DeleteResult } from '../../types';
import { ErrorBox, Loading, plural } from '../../ui/components/basics';
import { useConfirm, useToast } from '../../ui/components/feedback';
import { useData } from '../../ui/useData';

interface WorkRow {
  id: number;
  title: string;
  image: string;
  retired: boolean;
  /** Par membre : a-t-il un top, combien de personnages. */
  byMember: Map<string, { top: boolean; characters: number }>;
}

/** Texte du compte rendu : « 1 top, 3 personnages et 1 place de Top 10 supprimés. » */
function deleteReport(r: DeleteResult, u: Universe): string {
  const info = universeInfo(u);
  const parts = [
    r.tops ? plural(r.tops, 'top', 'tops') : '',
    r.personnages ? plural(r.personnages, info.character, info.characters) : '',
    r.top10 ? plural(r.top10, 'place de Top 10', 'places de Top 10') : '',
    r.classements ? plural(r.classements, 'œuvre des listes Top 10', 'œuvres des listes Top 10') : '',
    r.liste ? plural(r.liste, 'œuvre de la liste vu / lu', 'œuvres de la liste vu / lu') : '',
    r.duels ? plural(r.duels, 'duel', 'duels') : '',
  ].filter(Boolean);
  if (!parts.length) return 'Rien à supprimer.';
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
  return `Supprimé : ${text}.`;
}

export default function DeleteDataSection() {
  const { backend, members } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [userId, setUserId] = useState('');
  const [universe, setUniverse] = useState<Universe>('anime');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = members.map((m) => m.id).join(',');
  const data = useData(
    async () => {
      const per = await Promise.all(members.map(async (m) => ({ tops: await backend.topsOf(m.id), claims: await backend.claimsOf(m.id) })));
      return { tops: per.flatMap((p) => p.tops), claims: per.flatMap((p) => p.claims) };
    },
    [backend, ids],
  );

  const member = members.find((m) => m.id === userId);
  const who = member ? member.displayName : 'toute la famille';
  const info = universeInfo(universe);
  const mine = (id: string) => !userId || id === userId;

  // Œuvres du sujet qui ont un top ou des personnages (pour le membre choisi, ou pour toute la famille).
  const works = new Map<number, WorkRow>();
  const row = (id: number, title: string, image: string) => {
    let w = works.get(id);
    if (!w) {
      w = { id, title, image, retired: isRetiredPokemonWork(id), byMember: new Map() };
      works.set(id, w);
    }
    return w;
  };
  for (const t of data.data?.tops ?? []) {
    if (universeOf(t.animeId) !== universe || !mine(t.userId)) continue;
    const w = row(t.animeId, t.animeTitle, t.animeImage);
    w.byMember.set(t.userId, { top: true, characters: w.byMember.get(t.userId)?.characters ?? 0 });
  }
  for (const c of data.data?.claims ?? []) {
    if (universeOf(c.animeId) !== universe || !mine(c.ownerId)) continue;
    const w = row(c.animeId, c.animeTitle, c.animeImage);
    const prev = w.byMember.get(c.ownerId);
    w.byMember.set(c.ownerId, { top: prev?.top ?? false, characters: (prev?.characters ?? 0) + 1 });
  }
  const all = [...works.values()].sort((a, b) => Number(b.retired) - Number(a.retired) || a.title.localeCompare(b.title, 'fr'));
  const q = filter.trim().toLowerCase();
  const shown = q ? all.filter((w) => w.title.toLowerCase().includes(q)) : all;
  const count = (list: WorkRow[]) => list.reduce((n, w) => n + [...w.byMember.values()].reduce((m, x) => m + x.characters, 0), 0);
  const retired = all.filter((w) => w.retired);

  const run = async (request: DeleteRequest, title: string, message: string, requireText?: string) => {
    const ok = await confirm({ title, message, confirmLabel: 'Supprimer', danger: true, requireText });
    if (!ok) return;
    setBusy(true);
    try {
      toast(deleteReport(await backend.adminDeleteData(request), request.universe));
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const user = userId || undefined;

  const removeWork = (w: WorkRow) => {
    const n = count([w]);
    const owners = [...w.byMember.keys()].map((id) => members.find((m) => m.id === id)?.displayName ?? 'un membre');
    return run(
      { scope: 'oeuvre', universe, workId: w.id, userId: user },
      `Supprimer « ${w.title} » ${member ? `pour ${member.displayName}` : 'pour toute la famille'} ?`,
      `${member ? 'Son top' : `Les tops (${owners.join(', ')})`} et ${plural(n, info.character, info.characters)} ${n > 1 ? 'redeviennent libres' : 'redevient libre'}. Les listes Top 10 et vu / lu ne changent pas.`,
    );
  };

  return (
    <section className="card stack danger-zone" aria-labelledby="admin-suppression">
      <h2 id="admin-suppression" className="card-title">
        Supprimer des données
      </h2>
      <p className="small muted">C’est définitif : téléchargez d’abord une sauvegarde si vous voulez pouvoir revenir en arrière. Les comptes ne changent pas.</p>
      <div className="field-row">
        <div className="field field-grow">
          <label htmlFor="suppr-membre">Membre</label>
          <select id="suppr-membre" value={userId} onChange={(e) => setUserId(e.target.value)} disabled={busy}>
            <option value="">Toute la famille</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </select>
        </div>
        <div className="field field-grow">
          <label htmlFor="suppr-sujet">Sujet</label>
          <select
            id="suppr-sujet"
            value={universe}
            onChange={(e) => {
              setUniverse(e.target.value as Universe);
              setFilter('');
            }}
            disabled={busy}
          >
            {UNIVERSES.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : (
        <>
          <h3 className="account-form-title">
            {info.label} de {who} : {plural(all.length, info.work, info.works)}, {plural(count(all), info.character, info.characters)}
          </h3>
          {all.length > 6 ? (
            <div className="field field-search">
              <label htmlFor="suppr-filtre">Filtrer</label>
              <input id="suppr-filtre" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Titre…" autoComplete="off" />
            </div>
          ) : null}
          {all.length === 0 ? (
            <p className="muted">Rien à supprimer ici.</p>
          ) : shown.length === 0 ? (
            <p className="muted">Aucun titre ne correspond.</p>
          ) : (
            <ul className="admin-list delete-list">
              {shown.map((w) => (
                <li key={w.id} className="delete-row">
                  <img className="delete-cover" src={w.image} alt="" width={40} height={56} loading="lazy" />
                  <span className="delete-text">
                    <Link to={workPath(w.id)}>{w.title}</Link>
                    {w.retired ? <span className="tag tag-warn">Jeu retiré</span> : null}
                    <span className="small muted delete-meta">
                      {[...w.byMember.entries()]
                        .map(([id, x]) => `${member ? '' : `${members.find((m) => m.id === id)?.displayName ?? '?'} : `}${x.characters ? plural(x.characters, info.character, info.characters) : 'top vide'}`)
                        .join(' · ')}
                    </span>
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void removeWork(w)}>
                    Supprimer<span className="sr-only"> {w.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {universe === 'pokemon' && retired.length > 0 ? (
            <div className="notice delete-block">
              <p>
                Jeux retirés du site : {plural(retired.length, 'équipe', 'équipes')} ({plural(count(retired), 'Pokémon', 'Pokémon')}) encore gardées {member ? `par ${member.displayName}` : 'dans la base'}.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() =>
                  void run({ scope: 'jeux_retires', universe: 'pokemon', userId: user }, 'Supprimer les équipes des jeux retirés ?', `Les équipes des anciens jeux Pokémon (${retired.map((w) => w.title).join(', ')}) sont supprimées, pour ${who}.`)
                }
              >
                Supprimer les jeux retirés
              </button>
            </div>
          ) : null}

          <div className="delete-block delete-all">
            <p className="small">
              Tout {info.label} de {who} : tops, {info.characters}, Top 10 de tous les temps, listes Top 10 et liste vu / lu{member ? '' : ', et l’historique des duels'}.
            </p>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() =>
                void run(
                  { scope: 'sujet', universe, userId: user },
                  `Tout supprimer : ${info.label}, ${who} ?`,
                  `Tops, ${info.characters}, Top 10 de tous les temps, listes Top 10 et liste vu / lu de ${who} pour ${info.label}${member ? '' : ', et tout l’historique des duels de ce sujet'}. Les autres sujets et les comptes ne changent pas.`,
                  'SUPPRIMER',
                )
              }
            >
              Tout supprimer ({info.label}, {who})
            </button>
          </div>
        </>
      )}
    </section>
  );
}
