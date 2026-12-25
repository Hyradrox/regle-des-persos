/**
 * Administration de la famille (réservée à l'administrateur, is_admin dans la base) : comptes,
 * droit de choisir l'ordre, duels bloqués, source des jeux vidéo, sauvegarde, suppression de données.
 * Chaque action est vérifiée une deuxième fois par la base (fonctions admin_*) ou par la fonction
 * Supabase « comptes » (qui demande à la base).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { duelStatusLabel, errorMessage, isActive } from '../domain/rules';
import { gameSource, SOURCE_NAME } from '../jeux/source';
import type { Duel, FamilySettings, JeuxDiagnostic } from '../types';
import { Avatar, EmptyState, ErrorBox, Loading, MemberName, PageHeader, plural, useDocumentTitle } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { useData } from '../ui/useData';
import AccountsSection from './admin/Accounts';
import DeleteDataSection from './admin/DeleteData';

/** Sections de la page, pour y aller directement (page longue sur téléphone). */
const SECTIONS: [string, string][] = [
  ['admin-comptes', 'Comptes'],
  ['admin-tri', 'Ordre des anime'],
  ['admin-duels', 'Duels'],
  ['admin-jeux', 'Jeux vidéo'],
  ['admin-sauvegarde', 'Sauvegarde'],
  ['admin-suppression', 'Suppression'],
];

/** Un duel est « bloqué » s'il n'a pas bougé depuis 3 jours. */
const STUCK_MS = 3 * 24 * 3600 * 1000;

const DIAGNOSTIC: Record<Exclude<JeuxDiagnostic, { ok: true }>['code'], string> = {
  absente: 'Supabase ne trouve pas de fonction nommée « jeux ». Vérifiez son nom exact (étape 4 du guide), puis qu’elle est bien déployée.',
  secrets: 'La fonction répond, mais les secrets IGDB_CLIENT_ID et IGDB_CLIENT_SECRET manquent (étape 5 du guide). Vérifiez aussi leur orthographe.',
  refus_supabase: 'Supabase refuse l’appel avant la fonction : désactivez « Verify JWT » dans les réglages de la fonction (étape 4 du guide), puis retestez.',
  session: 'La fonction ne reconnaît pas votre connexion. Déconnectez-vous, reconnectez-vous, puis retestez.',
  twitch: 'Twitch refuse l’ID client ou le secret. Recopiez-les depuis la console Twitch (étape 3 du guide), sans espace. Un nouveau secret remplace l’ancien.',
  igdb: 'Twitch accepte la clé, mais IGDB ne répond pas correctement. Réessayez dans quelques minutes.',
  injoignable: 'Impossible de joindre la fonction (connexion internet ?). Réessayez.',
  demo: 'En mode démo, il n’y a pas de relais IGDB à tester.',
};

function day(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function Admin() {
  useDocumentTitle('Administration');
  const { backend, me, members, self, settings } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [diagnostic, setDiagnostic] = useState<JeuxDiagnostic | null>(null);
  // L'heure est prise au chargement (pas pendant l'affichage) pour dater les duels.
  const duels = useData(async () => ({ list: await backend.listDuels(), at: Date.now() }), [backend], { poll: 30_000 });

  if (!self?.isAdmin) {
    return (
      <>
        <PageHeader title="Administration" />
        <EmptyState icon="🔒" action={<Link className="btn btn-secondary" to="/profil">Retour au profil</Link>}>
          Réservé à l’administrateur de la famille.
        </EmptyState>
      </>
    );
  }

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast(done);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const source = settings?.gamesSource ?? gameSource();
  const changeSource = async (next: FamilySettings['gamesSource']) => {
    if (next === source) return;
    if (next === 'igdb' && !(diagnostic && diagnostic.ok)) {
      const go = await confirm({
        title: 'Passer à IGDB sans test réussi ?',
        message: 'Si le relais n’est pas prêt, la famille verra « jeux vidéo pas encore activés ». Vous pourrez revenir à Wikidata ici.',
        confirmLabel: 'Passer à IGDB',
      });
      if (!go) return;
    }
    await run(() => backend.setGamesSource(next), `Jeux vidéo : ${SOURCE_NAME[next]} pour toute la famille.`);
  };

  const test = async () => {
    setBusy(true);
    setDiagnostic(null);
    try {
      setDiagnostic(await backend.testJeux());
    } finally {
      setBusy(false);
    }
  };

  const backup = async () => {
    await run(async () => {
      const data = await backend.exportAll();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `regle-des-persos-sauvegarde-${day()}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, 'Sauvegarde téléchargée.');
  };

  const active = (duels.data?.list ?? []).filter(isActive);
  const now = duels.data?.at ?? 0;
  const cancel = async (d: Duel) => {
    const who = `${members.find((m) => m.id === d.challengerId)?.displayName ?? 'Quelqu’un'} contre ${members.find((m) => m.id === d.opponentId)?.displayName ?? 'quelqu’un'}`;
    const ok = await confirm({
      title: 'Annuler ce duel ?',
      message: `${who} (${d.challengerCharacter.name} contre ${d.opponentCharacter.name}). Aucun personnage ne change de main.`,
      confirmLabel: 'Annuler le duel',
      danger: true,
    });
    if (ok) await run(() => backend.adminCancelDuel(d.id), 'Duel annulé.');
  };

  return (
    <>
      <PageHeader title="Administration" subtitle="Réglages de toute la famille. Vous seul voyez cette page." />
      <nav className="admin-nav" aria-label="Sections de l’administration">
        {SECTIONS.map(([id, label]) => (
          <button key={id} type="button" className="chip-btn" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            {label}
          </button>
        ))}
      </nav>

      <AccountsSection />

      <section className="card stack" aria-labelledby="admin-tri">
        <h2 id="admin-tri" className="card-title">
          Choisir l’ordre des anime
        </h2>
        <p className="small muted">Sans ce droit, un membre voit toujours les plus populaires d’abord (Explorer, Défilé).</p>
        <ul className="admin-list">
          {members.map((m) => (
            <li key={m.id} className="check-row">
              <input id={`tri-${m.id}`} type="checkbox" checked={m.canSort} disabled={busy} onChange={(e) => void run(() => backend.adminSetCanSort(m.id, e.target.checked), e.target.checked ? `${m.displayName} peut choisir l’ordre.` : `${m.displayName} voit les plus populaires d’abord.`)} />
              <Avatar member={m} size={28} />
              <label htmlFor={`tri-${m.id}`}>
                {m.displayName}
                {m.id === me.id ? ' (vous)' : ''}
                {m.isAdmin ? <span className="small muted"> · administrateur</span> : null}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack" aria-labelledby="admin-duels">
        <h2 id="admin-duels" className="card-title">
          Duels en cours
        </h2>
        <p className="small muted">Un duel oublié garde les personnages en jeu. Annulez-le : chacun garde le sien.</p>
        {duels.error ? (
          <ErrorBox error={duels.error} onRetry={duels.reload} />
        ) : !duels.data ? (
          <Loading />
        ) : active.length === 0 ? (
          <p className="muted">Aucun duel en cours.</p>
        ) : (
          <ul className="admin-list">
            {active.map((d) => {
              const stuck = now - new Date(d.updatedAt).getTime() > STUCK_MS;
              const days = Math.floor((now - new Date(d.updatedAt).getTime()) / (24 * 3600 * 1000));
              return (
                <li key={d.id} className="admin-duel">
                  <span>
                    <Link to={`/duels/${d.id}`}>
                      <MemberName member={members.find((m) => m.id === d.challengerId)} /> ({d.challengerCharacter.name}) contre <MemberName member={members.find((m) => m.id === d.opponentId)} /> ({d.opponentCharacter.name})
                    </Link>
                    <span className="small muted">
                      {' '}
                      · {duelStatusLabel(d.status)} · {days > 0 ? `sans nouvelle depuis ${plural(days, 'jour', 'jours')}` : 'actif aujourd’hui'}
                      {stuck ? ' · semble bloqué' : ''}
                    </span>
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void cancel(d)}>
                    Annuler ce duel
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card stack" aria-labelledby="admin-jeux">
        <h2 id="admin-jeux" className="card-title">
          Source des jeux vidéo
        </h2>
        {settings ? null : <p className="notice notice-ko">La base en ligne doit être mise à jour pour changer la source (relancez supabase/schema.sql).</p>}
        <fieldset className="segmented">
          <legend>Pour toute la famille</legend>
          {(['wikidata', 'igdb'] as const).map((s) => (
            <span key={s} className="segment">
              <input type="radio" name="games-source" id={`source-${s}`} checked={source === s} disabled={busy || !settings} onChange={() => void changeSource(s)} />
              <label htmlFor={`source-${s}`}>{s === 'wikidata' ? 'Wikidata (sans compte)' : 'IGDB (Twitch)'}</label>
            </span>
          ))}
        </fieldset>
        <p className="small muted">
          Wikidata marche sans rien configurer. IGDB connaît beaucoup plus de jeux et de portraits, mais demande l’étape Twitch du guide (docs/HEBERGEMENT.md, étape 7). Les personnages déjà réservés restent à leur propriétaire, quelle que soit la source.
        </p>
        <div className="button-row">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void test()}>
            Tester IGDB
          </button>
        </div>
        {diagnostic ? (
          <p className={diagnostic.ok ? 'notice notice-ok' : 'notice notice-ko'} role="status" data-testid="diagnostic-igdb">
            {diagnostic.ok ? `IGDB fonctionne : ${plural(diagnostic.games, 'jeu reçu', 'jeux reçus')}. Vous pouvez passer à IGDB.` : DIAGNOSTIC[diagnostic.code]}
          </p>
        ) : null}
      </section>

      <section className="card stack" aria-labelledby="admin-sauvegarde">
        <h2 id="admin-sauvegarde" className="card-title">
          Sauvegarde
        </h2>
        <p className="small muted">
          Un fichier avec toutes les données de la famille : profils, tops, listes, Tops 10, duels. Gardez-le en lieu sûr : il contient les pseudos de chacun, mais aucune adresse e-mail ni aucun mot de passe.
        </p>
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void backup()}>
            Télécharger la sauvegarde
          </button>
        </div>
      </section>

      <DeleteDataSection />
    </>
  );
}
