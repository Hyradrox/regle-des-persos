/** Structure : barre du haut et onglets en bas (téléphone), barre latérale (ordinateur). */
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { onAniListWait } from '../../anilist/client';
import { useSession } from '../../backend/context';
import { isWideImage, type MenuSection } from '../../domain/profile';
import { useCharacterTheme } from '../useCharacterTheme';
import { useData } from '../useData';
import { UniverseSwitch } from '../universe';
import { Avatar, Loading } from './basics';

const icons = {
  admin: <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.3 7.5 9.5 4.4-1.2 7.5-4.9 7.5-9.5V6zM9 12l2.2 2.2L15.5 10" />,
  home: <path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  explore: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  tops: <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" />,
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17" />
    </>
  ),
  duels: (
    <>
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />
      <path d="M9.5 6.5 6 10M14.5 6.5 21 3v3l-3.5 3.5" />
    </>
  ),
  family: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <circle cx="17.5" cy="9" r="2.5" />
      <path d="M16 14.2c2.8-.4 5 1.8 5 4.8" />
    </>
  ),
  defile: (
    <>
      <rect x="7" y="4" width="10" height="16" rx="2" />
      <path d="M3 7v10M21 7v10M10 10l4 2-4 2z" />
    </>
  ),
  tournoi: <path d="M3 5h4v4H3zM3 15h4v4H3zM7 7h3v10H7M10 12h4M17 10h4v4h-4zM14 12h3" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
};

export type IconName = keyof typeof icons;

/** where : 'both' (barre du bas et barre latérale), 'desktop' (barre latérale), 'mobile' (barre du bas). */
const NAV: { to: string; label: string; icon: IconName; section: MenuSection; match: RegExp; where: 'both' | 'desktop' | 'mobile' }[] = [
  { to: '/', label: 'Accueil', icon: 'home', section: 'accueil', match: /^\/$/, where: 'both' },
  { to: '/defile', label: 'Défilé', icon: 'defile', section: 'defile', match: /^\/defile/, where: 'both' },
  { to: '/explorer', label: 'Explorer', icon: 'explore', section: 'explorer', match: /^\/(explorer|anime|manga)/, where: 'desktop' },
  { to: '/tops', label: 'Mes tops', icon: 'tops', section: 'tops', match: /^\/tops/, where: 'both' },
  { to: '/tournoi', label: 'Tournoi', icon: 'tournoi', section: 'tournoi', match: /^\/tournoi/, where: 'desktop' },
  { to: '/liste', label: 'Ma liste', icon: 'list', section: 'liste', match: /^\/liste/, where: 'desktop' },
  { to: '/duels', label: 'Duels', icon: 'duels', section: 'duels', match: /^\/duels/, where: 'both' },
  { to: '/famille', label: 'Famille', icon: 'family', section: 'famille', match: /^\/(famille|membre)/, where: 'desktop' },
  { to: '/menu', label: 'Menu', icon: 'menu', section: 'menu', match: /^\/(menu|explorer|anime|manga|tournoi|liste|famille|membre|profil|admin)/, where: 'mobile' },
];

/** Icône d'une section, ou le personnage que le membre y a mis (Profil › Mon menu). */
export function SectionIcon({ section, icon }: { section: MenuSection; icon: IconName }) {
  const { self } = useSession();
  const image = self?.menuImages[section];
  return image ? <img className="section-pic" src={image} alt="" width={26} height={26} /> : <Icon name={icon} />;
}

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

/** AniList (ou Wikidata) fait patienter : temps restant, puis tout reprend sans rien toucher. */
function AniListWait() {
  const [until, setUntil] = useState<number | null>(null);
  const [source, setSource] = useState('AniList');
  const [now, setNow] = useState(0);
  useEffect(
    () =>
      onAniListWait((u, s) => {
        setUntil(u);
        setSource(s);
        setNow(Date.now());
      }),
    [],
  );
  useEffect(() => {
    if (!until) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);
  if (!until) return null;
  const left = Math.max(1, Math.ceil((until - now) / 1000));
  return (
    <div className="update-banner wait-banner" role="status">
      <span>
        {source === 'AniList' ? 'AniList fait patienter (30 recherches par minute au plus)' : `${source} fait patienter`} : reprise toute seule dans <strong>{left} s</strong>.
      </span>
    </div>
  );
}

/** La base en ligne n'a pas reçu la dernière version de supabase/schema.sql : on le dit clairement. */
function SchemaBanner() {
  const { backend } = useSession();
  const outdated = useData(() => backend.schemaOutdated(), [backend], { live: false });
  if (!outdated.data) return null;
  return (
    <p className="demo-banner" role="status">
      <strong>Base de données pas à jour</strong> : les jeux vidéo, les Pokémon et le Top 10 par sujet ne peuvent pas être enregistrés. L’administrateur doit relancer
      le fichier <code>supabase/schema.sql</code> dans Supabase (SQL Editor, bouton Run) : rien n’est effacé.
    </p>
  );
}

function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>Une nouvelle version est disponible.</span>
      <button className="btn btn-primary btn-sm" type="button" onClick={() => updateServiceWorker(true)}>
        Mettre à jour
      </button>
    </div>
  );
}

export function Layout() {
  const { self, backend, memberById } = useSession();
  const location = useLocation();
  const first = useRef(true);
  // Thème : sur la page d'un membre, le sien (la famille voit sa page comme il l'a faite) ;
  // partout ailleurs, celui qu'on a choisi dans son profil. Couleurs, personnage en fond et
  // dans le menu de gauche.
  const visited = /^\/membre\/([^/]+)/.exec(location.pathname);
  const owner = visited ? memberById.get(decodeURIComponent(visited[1])) : self;
  const look = owner?.theme ? { image: owner.theme, background: owner.themeBackground ?? owner.theme, level: owner.themeLevel } : null;
  useCharacterTheme(look?.image ?? null);

  // Après une navigation : haut de page et focus sur le titre (clavier, lecteurs d'écran).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    window.scrollTo(0, 0);
    const id = window.setTimeout(() => document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(id);
  }, [location.pathname]);

  const skip = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById('main')?.focus();
  };

  return (
    <div className="app">
      {look ? (
        <div className={`theme-backdrop level-${look.level}${isWideImage(look.background) ? ' is-wide' : ''}`} aria-hidden="true">
          <img src={look.background} alt="" />
        </div>
      ) : null}
      <a className="skip-link" href="#main" onClick={skip}>
        Aller au contenu
      </a>
      <header className="topbar">
        <Link className="brand" to="/">
          <img src="./icons/icon.svg" alt="" width={30} height={30} />
          <span>Règle des persos</span>
        </Link>
        <div className="topbar-actions">
          <Link className="icon-link" to="/famille" aria-label="Famille" aria-current={/^\/(famille|membre)/.test(location.pathname) ? 'page' : undefined}>
            <Icon name="family" />
          </Link>
          <Link className="icon-link" to="/profil" aria-label="Mon profil" aria-current={location.pathname === '/profil' ? 'page' : undefined}>
            <Avatar member={self} size={32} />
          </Link>
        </div>
      </header>
      <nav className={`tabbar${look ? ' tabbar-themed' : ''}`} aria-label="Navigation principale">
        {look ? (
          <div className="side-character" aria-hidden="true">
            <img src={look.image} alt="" />
          </div>
        ) : null}
        <Link className="brand brand-side" to="/">
          <img src="./icons/icon.svg" alt="" width={34} height={34} />
          <span>
            Règle des persos{backend.mode === 'demo' ? <small>Mode démo</small> : null}
          </span>
        </Link>
        <div className="nav-desktop side-universe">
          <UniverseSwitch label="Sujet de l’application" compact />
        </div>
        {NAV.map((item) => (
          <Link key={item.to} to={item.to} className={item.where === 'both' ? undefined : `nav-${item.where}`} aria-current={item.match.test(location.pathname) ? 'page' : undefined}>
            <SectionIcon section={item.section} icon={item.icon} />
            <span>{item.label}</span>
          </Link>
        ))}
        {self?.isAdmin ? (
          <Link to="/admin" className="nav-desktop" aria-current={location.pathname === '/admin' ? 'page' : undefined}>
            <Icon name="admin" />
            <span>Administration</span>
          </Link>
        ) : null}
        <Link to="/profil" className="nav-desktop nav-profile" aria-current={location.pathname === '/profil' ? 'page' : undefined}>
          <Avatar member={self} size={28} />
          <span>{self?.displayName ?? 'Mon profil'}</span>
        </Link>
      </nav>
      <main id="main" tabIndex={-1}>
        {backend.mode === 'demo' ? (
          <p className="demo-banner">
            <strong>Mode démo</strong> : famille fictive, données gardées dans ce navigateur. Configurez Supabase pour jouer en vrai (voir le guide).
          </p>
        ) : (
          <SchemaBanner />
        )}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      <UpdateBanner />
      <AniListWait />
    </div>
  );
}
