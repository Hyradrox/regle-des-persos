/**
 * Outils de personnalisation du profil : recadrer l'avatar, choisir et placer une bannière, décorer
 * le menu avec ses personnages. Glisser l'aperçu (doigt ou souris) ou utiliser les curseurs
 * (clavier) ; rien n'est enregistré avant le bouton « Enregistrer ». Le parent remonte chaque
 * outil (`key`) quand la valeur enregistrée change : le brouillon repart de cette valeur.
 */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getMedia } from '../../anilist/client';
import { autoMenu, clampFrame, DEFAULT_BANNER_Y, DEFAULT_FRAME, dragFrame, frameStyle, MENU_SECTIONS, ZOOM_MAX, type AvatarFrame, type Banner, type MenuImages, type MenuSection } from '../../domain/profile';
import { errorMessage } from '../../domain/rules';
import type { Member } from '../../types';
import { Avatar } from './basics';
import { Icon, type IconName } from './Layout';
import { MediaPicker } from './media';

/** Un personnage proposé (avatar, bannière, menu). */
export interface CharacterChoice {
  id: number;
  name: string;
  image: string;
}

function Slider({ id, label, value, min, max, onChange, unit = '%' }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div className="field slider">
      <label htmlFor={id}>
        {label} <span className="muted">({value} {unit})</span>
      </label>
      <input id={id} type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

/** Glisser une zone avec le doigt ou la souris : renvoie le déplacement depuis le début du geste. */
function useDrag<T>(start: () => T, move: (from: T, dx: number, dy: number) => void) {
  const drag = useRef<{ x: number; y: number; from: T } | null>(null);
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY, from: start() };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (d) move(d.from, e.clientX - d.x, e.clientY - d.y);
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
  };
}

const STAGE = 176;

/** Recadrer l'avatar : point visé et zoom, avec aperçu aux tailles réelles. */
export function AvatarFramer({ member, busy, onSave }: { member: Member; busy: boolean; onSave: (f: AvatarFrame) => void }) {
  const saved = member.avatarFrame;
  const [f, setF] = useState(saved);
  const drag = useDrag(
    () => f,
    (from, dx, dy) => setF(dragFrame(from, dx, dy, STAGE)),
  );
  if (!member.avatarUrl) return null;
  const changed = f.x !== saved.x || f.y !== saved.y || f.zoom !== saved.zoom;
  const preview = { ...member, avatarFrame: f };
  return (
    <div className="framer">
      <div className="framer-row">
        <div className="framer-stage avatar-photo" style={{ width: STAGE, height: STAGE }} {...drag}>
          <img src={member.avatarUrl} alt="" draggable={false} style={frameStyle(f)} />
        </div>
        <div className="framer-previews" aria-hidden="true">
          <Avatar member={preview} size={72} />
          <Avatar member={preview} size={44} />
          <Avatar member={preview} size={28} />
        </div>
      </div>
      <p className="small muted">Faites glisser l’image, ou utilisez les curseurs.</p>
      <Slider id="frame-x" label="Gauche ↔ droite" value={f.x} min={0} max={100} onChange={(x) => setF(clampFrame({ ...f, x }))} />
      <Slider id="frame-y" label="Haut ↕ bas" value={f.y} min={0} max={100} onChange={(y) => setF(clampFrame({ ...f, y }))} />
      <Slider id="frame-zoom" label="Zoom" value={f.zoom} min={100} max={ZOOM_MAX} onChange={(zoom) => setF(clampFrame({ ...f, zoom }))} />
      <div className="button-row">
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => onSave(clampFrame(f))}>
          Enregistrer le cadrage
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setF(DEFAULT_FRAME)}>
          Cadrage d’origine
        </button>
      </div>
    </div>
  );
}

/** Choisir une bannière (un personnage ou la bannière d'un anime) et la placer. */
export function BannerEditor({ banner, characters, busy, onSave }: { banner: Banner | null; characters: CharacterChoice[]; busy: boolean; onSave: (b: Banner | null) => void }) {
  const [draft, setDraft] = useState<Banner | null>(banner);
  const [loading, setLoading] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const drag = useDrag(
    () => draft?.y ?? DEFAULT_BANNER_Y,
    (from, _dx, dy) => setDraft((d) => (d ? { ...d, y: Math.min(100, Math.max(0, Math.round(from - dy / 1.6))) } : d)),
  );
  const changed = (draft?.url ?? null) !== (banner?.url ?? null) || (draft?.y ?? null) !== (banner?.y ?? null);

  const fromAnime = async (id: number, title: string) => {
    setLoading(title);
    setPickError(null);
    try {
      const media = await getMedia(id);
      if (media) setDraft({ url: media.banner ?? media.image, y: DEFAULT_BANNER_Y });
    } catch (e) {
      setPickError(errorMessage(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="stack">
      {draft ? (
        <div className="profile-banner banner-stage" {...drag}>
          <img src={draft.url} alt="" draggable={false} style={{ objectPosition: `50% ${draft.y}%` }} />
        </div>
      ) : (
        <p className="banner-empty muted">Pas de bannière.</p>
      )}
      {draft ? (
        <>
          <p className="small muted">Faites glisser l’image de haut en bas, ou utilisez le curseur.</p>
          <Slider id="banner-y" label="Haut ↕ bas" value={draft.y} min={0} max={100} onChange={(y) => setDraft({ ...draft, y })} />
        </>
      ) : null}
      <div className="button-row">
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => onSave(draft)}>
          {draft ? 'Enregistrer la bannière' : 'Enregistrer sans bannière'}
        </button>
        {draft ? (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setDraft(null)}>
            Retirer la bannière
          </button>
        ) : null}
      </div>

      <details className="banner-source" open={!banner}>
        <summary>Choisir une image</summary>
        <h3 className="small-title">La bannière d’un anime (plus nette)</h3>
        <MediaPicker types={['ANIME']} label="Chercher un anime" exclude={new Set()} onPick={(m) => void fromAnime(m.id, m.title)} />
        {loading ? <p className="small muted" role="status">Chargement de la bannière de {loading}…</p> : null}
        {pickError ? <p className="notice notice-ko">{pickError}</p> : null}
        {characters.length ? (
          <>
            <h3 className="small-title">Un de mes personnages</h3>
            <div className="avatar-choices">
              {characters.map((c) => (
                <button key={c.id} type="button" className={`avatar-choice${draft?.url === c.image ? ' on' : ''}`} aria-pressed={draft?.url === c.image} onClick={() => setDraft({ url: c.image, y: 20 })}>
                  <img src={c.image} alt="" width={56} height={56} loading="lazy" />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </>
        ) : null}
      </details>
    </div>
  );
}

const SECTION_ICONS: Record<MenuSection, IconName> = {
  accueil: 'home',
  defile: 'defile',
  tournoi: 'tournoi',
  explorer: 'explore',
  tops: 'tops',
  liste: 'list',
  duels: 'duels',
  famille: 'family',
  menu: 'menu',
};

/** Décorer le menu : un personnage à la place de l'icône de chaque section. */
export function MenuEditor({ images, characters, ordered, busy, onSave }: { images: MenuImages; characters: CharacterChoice[]; ordered: string[]; busy: boolean; onSave: (m: MenuImages) => void }) {
  const [draft, setDraft] = useState<MenuImages>(images);
  const changed = JSON.stringify(draft) !== JSON.stringify(images);
  const known = new Set(characters.map((c) => c.image));

  return (
    <div className="stack">
      <ul className="menu-edit">
        {MENU_SECTIONS.map((s) => {
          const img = draft[s.key];
          return (
            <li key={s.key}>
              <span className="menu-edit-pic">{img ? <img className="section-pic" src={img} alt="" width={36} height={36} /> : <Icon name={SECTION_ICONS[s.key]} />}</span>
              <div className="field">
                <label htmlFor={`menu-${s.key}`}>{s.label}</label>
                <select
                  id={`menu-${s.key}`}
                  value={img ?? ''}
                  onChange={(e) => {
                    const next = { ...draft };
                    if (e.target.value) next[s.key] = e.target.value;
                    else delete next[s.key];
                    setDraft(next);
                  }}
                >
                  <option value="">Icône</option>
                  {img && !known.has(img) ? <option value={img}>Image actuelle</option> : null}
                  {characters.map((c) => (
                    <option key={c.id} value={c.image}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="button-row">
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => onSave(draft)}>
          Enregistrer mon menu
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy || !ordered.length} onClick={() => setDraft(autoMenu(ordered))}>
          Remplir avec mes personnages
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy || !Object.keys(draft).length} onClick={() => setDraft({})}>
          Tout en icônes
        </button>
      </div>
    </div>
  );
}
