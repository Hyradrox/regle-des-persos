/** Mon profil : pseudo, avatar (un de mes personnages), mot de passe, déconnexion. */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '../backend/context';
import type { DemoBackend } from '../backend/demo';
import { errorMessage, validName } from '../domain/rules';
import { Avatar, ErrorBox, Loading, PageHeader } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { useData } from '../ui/useData';

const MIN_PASSWORD = 10;

export default function Profile() {
  const { backend, me, self } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(self?.displayName ?? '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const claims = useData(() => backend.claimsOf(me.id), [backend, me.id]);

  const saveProfile = async (displayName: string, avatarUrl: string | null, ok: string) => {
    setBusy(true);
    try {
      await backend.updateProfile({ displayName, avatarUrl });
      toast(ok);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) return setPwError(`Au moins ${MIN_PASSWORD} caractères.`);
    if (pw !== pw2) return setPwError('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    try {
      await backend.changePassword(pw);
      setPw('');
      setPw2('');
      setPwError(null);
      toast('Mot de passe modifié.');
    } catch (err) {
      const code = (err as { code?: string }).code;
      setPwError(code === 'weak_password' ? 'Mot de passe trop faible.' : code === 'same_password' ? 'Choisissez un mot de passe différent de l’ancien.' : 'Modification impossible. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="member-head">
        <Avatar member={self} size={72} />
        <PageHeader title="Mon profil" subtitle={me.email} />
      </div>

      <section className="card stack" aria-labelledby="pseudo-title">
        <h2 id="pseudo-title" className="card-title">
          Pseudo
        </h2>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validName(name)) return toast('Le pseudo doit faire entre 1 et 30 caractères.');
            void saveProfile(name.trim(), self?.avatarUrl ?? null, 'Pseudo enregistré.');
          }}
        >
          <div className="field field-grow">
            <label htmlFor="pseudo">Nom affiché pour la famille</label>
            <input id="pseudo" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Enregistrer
          </button>
        </form>
      </section>

      <section className="card stack" aria-labelledby="avatar-title">
        <h2 id="avatar-title" className="card-title">
          Avatar
        </h2>
        {claims.error ? (
          <ErrorBox error={claims.error} onRetry={claims.reload} />
        ) : !claims.data ? (
          <Loading />
        ) : claims.data.length ? (
          <>
            <p className="small">Choisissez un de vos personnages comme avatar.</p>
            <div className="avatar-choices">
              <button type="button" className={`avatar-choice${!self?.avatarUrl ? ' on' : ''}`} aria-pressed={!self?.avatarUrl} disabled={busy} onClick={() => void saveProfile(self?.displayName ?? name, null, 'Avatar retiré.')}>
                <Avatar member={self ? { ...self, avatarUrl: null } : undefined} size={56} />
                <span>Initiale</span>
              </button>
              {claims.data.map((c) => (
                <button key={c.characterId} type="button" className={`avatar-choice${self?.avatarUrl === c.characterImage ? ' on' : ''}`} aria-pressed={self?.avatarUrl === c.characterImage} disabled={busy} onClick={() => void saveProfile(self?.displayName ?? name, c.characterImage, `${c.characterName} est votre avatar.`)}>
                  <img src={c.characterImage} alt="" width={56} height={56} loading="lazy" />
                  <span>{c.characterName}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">Prenez d’abord des personnages : vous pourrez en faire votre avatar.</p>
        )}
      </section>

      {backend.mode === 'supabase' ? (
        <section className="card stack" aria-labelledby="pw-title">
          <h2 id="pw-title" className="card-title">
            Changer de mot de passe
          </h2>
          <form className="form" onSubmit={changePassword}>
            <div className="field">
              <label htmlFor="pw-new">Nouveau mot de passe (au moins {MIN_PASSWORD} caractères)</label>
              <input id="pw-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={MIN_PASSWORD} maxLength={200} />
            </div>
            <div className="field">
              <label htmlFor="pw-confirm">Confirmer</label>
              <input id="pw-confirm" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required maxLength={200} />
            </div>
            {pwError ? (
              <p className="notice notice-ko" role="alert">
                {pwError}
              </p>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Enregistrer le mot de passe
            </button>
          </form>
        </section>
      ) : (
        <section className="card stack" aria-labelledby="demo-title">
          <h2 id="demo-title" className="card-title">
            Mode démo
          </h2>
          <p className="small">Famille fictive, données gardées dans ce navigateur. Pour jouer en vrai, configurez Supabase (docs/HEBERGEMENT.md).</p>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              if (await confirm({ title: 'Remettre la démo à zéro ?', message: 'Tous les tops, listes et duels de la famille fictive seront effacés.', confirmLabel: 'Tout effacer', danger: true })) {
                (backend as DemoBackend).reset();
                toast('Démo remise à zéro.');
              }
            }}
          >
            Remettre la démo à zéro
          </button>
        </section>
      )}

      <section className="card stack" aria-labelledby="session-title">
        <h2 id="session-title" className="card-title">
          Session
        </h2>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            // Au prochain membre connecté : retour à l'accueil, pas sur ce profil.
            navigate('/', { replace: true });
            void backend.signOut();
          }}
        >
          Se déconnecter
        </button>
        <p className="small muted">
          Données des œuvres et images : AniList (API publique, usage non commercial). Aucun pistage, aucune publicité. Vos tops, listes et duels sont dans la base de la famille.
        </p>
      </section>
    </>
  );
}
