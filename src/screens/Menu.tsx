/** Menu (téléphone) : toutes les sections de l'application. */
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import type { MenuSection } from '../domain/profile';
import { Avatar, PageHeader } from '../ui/components/basics';
import { Icon, SectionIcon, type IconName } from '../ui/components/Layout';
import { UniverseSwitch } from '../ui/universe';

const ITEMS: { to: string; label: string; text: string; icon: IconName; section: MenuSection }[] = [
  { to: '/defile', label: 'Défilé', text: 'Les anime passent un par un : choisissez vos persos.', icon: 'defile', section: 'defile' },
  { to: '/tournoi', label: 'Tournoi', text: 'Vos persos s’affrontent : votre Top 10 de tous les temps.', icon: 'tournoi', section: 'tournoi' },
  { to: '/explorer', label: 'Explorer', text: 'Chercher un anime ou un manga.', icon: 'explore', section: 'explorer' },
  { to: '/tops', label: 'Mes tops', text: 'Mes personnages et mes tops 10.', icon: 'tops', section: 'tops' },
  { to: '/liste', label: 'Ma liste', text: 'Tout ce que j’ai vu ou lu.', icon: 'list', section: 'liste' },
  { to: '/duels', label: 'Duels', text: 'Défier la famille à la roue.', icon: 'duels', section: 'duels' },
  { to: '/famille', label: 'Famille', text: 'Les tops et les listes de chacun.', icon: 'family', section: 'famille' },
];

export default function Menu() {
  const { self } = useSession();
  return (
    <>
      {/* Thème : le personnage en haut du menu (comme en bas du menu de gauche sur ordinateur). */}
      <div className={self?.theme ? 'menu-head menu-head-themed' : 'menu-head'}>
        {self?.theme ? (
          <div className="menu-hero" aria-hidden="true">
            <img src={self.theme} alt="" />
          </div>
        ) : null}
        <PageHeader title="Menu" />
      </div>
      <UniverseSwitch label="Sujet de l’application" />
      <ul className="menu-grid">
        {ITEMS.map((it) => (
          <li key={it.to}>
            <Link to={it.to} className="menu-card">
              <SectionIcon section={it.section} icon={it.icon} />
              <span>
                <strong>{it.label}</strong>
                <span className="small muted">{it.text}</span>
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link to="/profil" className="menu-card">
            <Avatar member={self} size={32} />
            <span>
              <strong>Mon profil</strong>
              <span className="small muted">Pseudo, avatar, bannière, menu, mot de passe.</span>
            </span>
          </Link>
        </li>
        {self?.isAdmin ? (
          <li>
            <Link to="/admin" className="menu-card">
              <Icon name="admin" />
              <span>
                <strong>Administration</strong>
                <span className="small muted">Droit de trier, duels bloqués, jeux vidéo, sauvegarde.</span>
              </span>
            </Link>
          </li>
        ) : null}
      </ul>
    </>
  );
}
