/** Menu (téléphone) : toutes les sections de l'application. */
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { Avatar, PageHeader } from '../ui/components/basics';
import { Icon, type IconName } from '../ui/components/Layout';

const ITEMS: { to: string; label: string; text: string; icon: IconName }[] = [
  { to: '/defile', label: 'Défilé', text: 'Les anime passent un par un : choisissez vos persos.', icon: 'defile' },
  { to: '/tournoi', label: 'Tournoi', text: 'Vos persos s’affrontent : votre Top 10 de tous les temps.', icon: 'tournoi' },
  { to: '/explorer', label: 'Explorer', text: 'Chercher un anime ou un manga.', icon: 'explore' },
  { to: '/tops', label: 'Mes tops', text: 'Mes personnages et mes tops 10.', icon: 'tops' },
  { to: '/liste', label: 'Ma liste', text: 'Tout ce que j’ai vu ou lu.', icon: 'list' },
  { to: '/duels', label: 'Duels', text: 'Défier la famille à la roue.', icon: 'duels' },
  { to: '/famille', label: 'Famille', text: 'Les tops et les listes de chacun.', icon: 'family' },
];

export default function Menu() {
  const { self } = useSession();
  return (
    <>
      <PageHeader title="Menu" />
      <ul className="menu-grid">
        {ITEMS.map((it) => (
          <li key={it.to}>
            <Link to={it.to} className="menu-card">
              <Icon name={it.icon} />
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
              <span className="small muted">Pseudo, avatar, mot de passe.</span>
            </span>
          </Link>
        </li>
      </ul>
    </>
  );
}
