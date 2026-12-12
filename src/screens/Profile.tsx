/**
 * Mon profil : pseudo, avatar (un de mes personnages) et son cadrage, bannière, menu décoré avec
 * mes personnages (triés par sujet), mot de passe, déconnexion.
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useSession } from '../backend/context';
import type { DemoBackend } from '../backend/demo';
import { DEFAULT_FRAME, THEME_LEVELS } from '../domain/profile';
import { UNIVERSES, universeOf } from '../domain/universe';
import { errorMessage, validName } from '../domain/rules';
import type { ProfilePatch } from '../types';
import { Avatar, ErrorBox, Loading, PageHeader, ProfileBanner } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { AvatarFramer, BannerEditor, CharacterGalleryPicker, MenuEditor, type CharacterChoice } from '../ui/components/personnalisation';
import { useData } from '../ui/useData';
import { SubjectFilter, useUniverse, type SubjectChoice } from '../ui/universe';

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
  /** Personnage dont on montre les autres images (avatar). */
  const [galleryFor, setGalleryFor] = useState<CharacterChoice | null>(null);
  const claims = useData(() => backend.claimsOf(me.id), [backend, me.id]);
  // Top 10 de tous les temps : facultatif (sert à remplir le menu dans l'ordre de préférence).
  const topChars = useData(() => backend.topCharactersOf(me.id).catch(() => []), [backend, me.id]);
  // Tri par sujet des personnages proposés (avatar, thème, bannière, menu). Au départ : le sujet de
  // l'application s'il a des personnages, sinon tous.
  const { universe } = useUniverse();
  const [picked, setPicked] = useState<SubjectChoice | null>(null);
  const counts = Object.fromEntries(UNIVERSES.map((u) => [u.id, (claims.data ?? []).filter((c) => universeOf(c.characterId) === u.id).length]));
  const subject: SubjectChoice = picked ?? (claims.data && !counts[universe] ? 'tous' : universe);
  const inSubject = (characterId: number) => subject === 'tous' || universeOf(characterId) === subject;
  // Un même Pokémon pris dans plusieurs jeux : proposé une seule fois.
  const seen = new Set<string>();
  const characters = (claims.data ?? [])
    .filter((c) => inSubject(c.characterId) && !seen.has(c.characterImage) && Boolean(seen.add(c.characterImage)))
    .map((c) => ({ id: c.characterId, name: c.characterName, image: c.characterImage, works: (claims.data ?? []).filter((w) => w.characterId === c.characterId).map((w) => ({ id: w.animeId, title: w.animeTitle, image: w.animeImage })) }));
  // Personnage du thème (pour proposer ses autres images en fond), quel que soit le tri.
  const themeClaim = (claims.data ?? []).find((c) => c.characterImage === self?.theme);
  const themeCharacter = themeClaim ? { id: themeClaim.characterId, name: themeClaim.characterName, image: themeClaim.characterImage, works: [{ id: themeClaim.animeId, title: themeClaim.animeTitle, image: themeClaim.animeImage }] } : null;
  const ordered = [
    ...[...(topChars.data ?? [])]
      .filter((t) => inSubject(t.characterId))
      .sort((a, b) => a.rank - b.rank)
      .map((t) => t.characterImage),
    ...characters.map((c) => c.image),
  ];

  const saveProfile = async (patch: ProfilePatch, ok: string) => {
    setBusy(true);
    try {
      await backend.updateProfile(patch);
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
      <ProfileBanner banner={self?.banner ?? null} />
      <div className="member-head">
        <Avatar member={self} size={72} />
        <PageHeader title="Mon profil" subtitle={me.email} />
      </div>
      <p>
        <Link className="btn btn-secondary" to={`/membre/${me.id}?apercu=1`}>
          Voir mon profil comme la famille
        </Link>
      </p>
      <p className="small muted" data-testid="droit-tri">
        Ordre des anime :{' '}
        {self?.canSort ? 'vous pouvez le choisir (Explorer › Classement, Défilé › Réglages).' : 'les plus populaires d’abord (le choix de l’ordre est accordé par l’administrateur).'}
      </p>
      {self?.isAdmin ? (
        <section className="card card-accent stack" aria-labelledby="admin-title">
          <h2 id="admin-title" className="card-title">
            Vous êtes l’administrateur
          </h2>
          <p className="small muted">Droit de choisir l’ordre, duels bloqués, source des jeux vidéo, sauvegarde de la famille.</p>
          <p>
            <Link className="btn btn-primary" to="/admin">
              Ouvrir l’administration
            </Link>
          </p>
        </section>
      ) : null}

      <section className="card stack" aria-labelledby="pseudo-title">
        <h2 id="pseudo-title" className="card-title">
          Pseudo
        </h2>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validName(name)) return toast('Le pseudo doit faire entre 1 et 30 caractères.');
            void saveProfile({ displayName: name.trim() }, 'Pseudo enregistré.');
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

      {claims.data?.length ? (
        <section className="card stack subject-card" aria-labelledby="mes-persos-title">
          <h2 id="mes-persos-title" className="card-title">
            Mes personnages
          </h2>
          <p className="small">Ceux proposés ci-dessous pour l’avatar, le thème, la bannière et les icônes du menu.</p>
          <SubjectFilter label="Sujet :" value={subject} counts={counts} withAll onChange={setPicked} />
        </section>
      ) : null}

      <section className="card stack" aria-labelledby="avatar-title">
        <h2 id="avatar-title" className="card-title">
          Avatar
        </h2>
        {claims.error ? (
          <ErrorBox error={claims.error} onRetry={claims.reload} />
        ) : !claims.data ? (
          <Loading />
        ) : !characters.length && claims.data.length ? (
          <p className="muted">Aucun personnage dans ce sujet : choisissez-en un autre au-dessus.</p>
        ) : claims.data.length ? (
          <>
            <p className="small">Choisissez un de vos personnages comme avatar.</p>
            <div className="avatar-choices">
              <button type="button" className={`avatar-choice${!self?.avatarUrl ? ' on' : ''}`} aria-pressed={!self?.avatarUrl} disabled={busy} onClick={() => void saveProfile({ avatarUrl: null }, 'Avatar retiré.')}>
                <Avatar member={self ? { ...self, avatarUrl: null } : undefined} size={56} />
                <span>Initiale</span>
              </button>
              {characters.map((c) => (
                <button key={c.id} type="button" className={`avatar-choice${self?.avatarUrl === c.image ? ' on' : ''}`} aria-pressed={self?.avatarUrl === c.image} disabled={busy}
                  onClick={() => {
                    setGalleryFor(c);
                    void saveProfile({ avatarUrl: c.image, avatarFrame: DEFAULT_FRAME }, `${c.name} est votre avatar.`);
                  }}
                >
                  <img src={c.image} alt="" width={56} height={56} loading="lazy" />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
            {galleryFor ? (
              <section className="stack" aria-labelledby="gallery-title">
                <h3 id="gallery-title" className="small-title">
                  Autres images de {galleryFor.name}
                </h3>
                <CharacterGalleryPicker
                  key={galleryFor.id}
                  character={galleryFor}
                  mode="avatar"
                  selected={self?.avatarUrl ?? null}
                  onPick={(avatarUrl) => void saveProfile({ avatarUrl, avatarFrame: DEFAULT_FRAME }, 'Image choisie : recadrez-la ci-dessous.')}
                />
              </section>
            ) : (
              <p className="small muted">Touchez un personnage pour en faire votre avatar et voir ses autres images.</p>
            )}
          </>
        ) : (
          <p className="muted">Prenez d’abord des personnages : vous pourrez en faire votre avatar.</p>
        )}
      </section>

      {self?.avatarUrl ? (
        <section className="card stack" aria-labelledby="frame-title">
          <h2 id="frame-title" className="card-title">
            Recadrer mon avatar
          </h2>
          <AvatarFramer key={`${self.avatarUrl}|${self.avatarFrame.x}|${self.avatarFrame.y}|${self.avatarFrame.zoom}`} member={self} busy={busy} onSave={(avatarFrame) => void saveProfile({ avatarFrame }, 'Cadrage enregistré.')} />
        </section>
      ) : null}

      <section className="card stack" aria-labelledby="theme-title">
        <h2 id="theme-title" className="card-title">
          Mon thème
        </h2>
        {characters.length ? (
          <>
            <p className="small">L’application prend les couleurs du personnage choisi ; il apparaît en fond et dans le menu de gauche (sur ordinateur). La famille voit votre thème sur votre page.</p>
            <div className="avatar-choices">
              <button type="button" className={`avatar-choice${!self?.theme ? ' on' : ''}`} aria-pressed={!self?.theme} disabled={busy} onClick={() => void saveProfile({ theme: null }, 'Couleurs d’origine.')}>
                <span className="theme-swatch" aria-hidden="true" />
                <span>D’origine</span>
              </button>
              {characters.map((c) => (
                <button key={c.id} type="button" className={`avatar-choice${self?.theme === c.image ? ' on' : ''}`} aria-pressed={self?.theme === c.image} disabled={busy} onClick={() => void saveProfile({ theme: c.image, themeBackground: null }, `${c.name} donne ses couleurs à l’application.`)}>
                  <img src={c.image} alt="" width={56} height={56} loading="lazy" />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
            {self?.theme ? (
              <>
                <fieldset className="segmented">
                  <legend>Présence du fond</legend>
                  {THEME_LEVELS.map((l) => (
                    <span key={l.value} className="segment">
                      <input type="radio" name="theme-level" id={`fond-${l.value}`} checked={self.themeLevel === l.value} disabled={busy} onChange={() => void saveProfile({ themeLevel: l.value }, `Fond ${l.label.toLowerCase()}.`)} />
                      <label htmlFor={`fond-${l.value}`}>{l.label}</label>
                    </span>
                  ))}
                </fieldset>
                <div className="stack">
                  <h3 className="small-title">Image du fond</h3>
                  <p>
                    <button type="button" className="btn btn-secondary btn-sm" aria-pressed={!self.themeBackground} disabled={busy || !self.themeBackground} onClick={() => void saveProfile({ themeBackground: null }, 'Le personnage est en fond.')}>
                      Le personnage lui-même
                    </button>
                  </p>
                  {themeCharacter ? (
                    <details className="gallery-group">
                      <summary>Une image liée à {themeCharacter.name}</summary>
                      <CharacterGalleryPicker character={themeCharacter} mode="background" selected={self.themeBackground} onPick={(themeBackground) => void saveProfile({ themeBackground }, 'Image du fond enregistrée.')} />
                    </details>
                  ) : null}
                </div>
              </>
            ) : null}
          </>
        ) : (
          <p className="muted">{claims.data?.length ? 'Aucun personnage dans ce sujet : choisissez-en un autre dans « Mes personnages ».' : 'Prenez d’abord des personnages : l’application pourra prendre leurs couleurs.'}</p>
        )}
      </section>

      <section className="card stack" aria-labelledby="banner-title">
        <h2 id="banner-title" className="card-title">
          Bannière
        </h2>
        <p className="small">En haut de votre page (vue par la famille) et de votre accueil.</p>
        <BannerEditor key={`${self?.banner?.url ?? ''}|${self?.banner?.y ?? ''}`} banner={self?.banner ?? null} characters={characters} busy={busy} onSave={(banner) => void saveProfile({ banner }, banner ? 'Bannière enregistrée.' : 'Bannière retirée.')} />
      </section>

      <section className="card stack" aria-labelledby="menu-title">
        <h2 id="menu-title" className="card-title">
          Icônes du menu
        </h2>
        {characters.length ? (
          <>
            <p className="small">En plus du thème : vos personnages à la place des icônes (barre du bas, barre de côté, page Menu).</p>
            <MenuEditor key={JSON.stringify(self?.menuImages ?? {})} images={self?.menuImages ?? {}} characters={characters} ordered={ordered} busy={busy} onSave={(menuImages) => void saveProfile({ menuImages }, 'Menu enregistré.')} />
          </>
        ) : (
          <p className="muted">{claims.data?.length ? 'Aucun personnage dans ce sujet : choisissez-en un autre dans « Mes personnages ».' : 'Prenez d’abord des personnages : vous pourrez en décorer votre menu.'}</p>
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
