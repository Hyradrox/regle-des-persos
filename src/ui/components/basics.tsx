/** Petits composants communs : en-tête de page, chargement, erreurs, avatar, onglets. */
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { RateLimitError } from '../../anilist/client';
import { errorMessage } from '../../domain/rules';
import type { Member } from '../../types';
import { DEFAULT_FRAME, frameStyle, type AvatarFrame, type Banner } from '../../domain/profile';

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Règle des persos`;
  }, [title]);
}

/** En-tête d'écran, avec le seul h1 de la page. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  useDocumentTitle(title);
  return (
    <header className="page-header">
      <h1 tabIndex={-1}>{title}</h1>
      {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      {children}
    </header>
  );
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> {label}
    </p>
  );
}

/** Erreur lisible ; pour AniList, explique la limite de débit. */
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const text = error instanceof RateLimitError ? `${error.message} (AniList limite le nombre de recherches par minute pour toute la maison.)` : error instanceof Error && error.name === 'AniListError' ? error.message : errorMessage(error);
  return (
    <div className="notice notice-ko" role="alert">
      <p>{text}</p>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ children, action, icon = '✨' }: { children: ReactNode; action?: ReactNode; icon?: string }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Cartes grises animées pendant le chargement (plus agréable qu'un simple texte). */
export function SkeletonGrid({ count = 8, label = 'Chargement…' }: { count?: number; label?: string }) {
  return (
    <div className="skeleton-grid" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="skeleton-card" aria-hidden="true">
          <span className="skeleton skeleton-img" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line short" />
        </span>
      ))}
    </div>
  );
}

/** Avatar : le personnage choisi, cadré comme le membre l'a réglé ; sinon son initiale. */
export function Avatar({ member, size = 40 }: { member: (Pick<Member, 'displayName' | 'avatarUrl' | 'color'> & { avatarFrame?: AvatarFrame }) | undefined; size?: number }) {
  const name = member?.displayName ?? '?';
  const style = { width: size, height: size, '--member': member?.color ?? '#888' } as React.CSSProperties;
  return member?.avatarUrl ? (
    <span className="avatar avatar-photo" style={style}>
      <img src={member.avatarUrl} alt="" width={size} height={size} loading="lazy" style={frameStyle(member.avatarFrame ?? DEFAULT_FRAME)} />
    </span>
  ) : (
    <span className="avatar avatar-initials" style={style} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Bannière d'un membre (image AniList placée comme il l'a réglée). */
export function ProfileBanner({ banner }: { banner: Banner | null }) {
  if (!banner) return null;
  return (
    <div className="profile-banner">
      <img src={banner.url} alt="" style={{ objectPosition: `50% ${banner.y}%` }} />
    </div>
  );
}

/** Nom d'un membre, avec sa couleur. */
export function MemberName({ member, fallback = 'Quelqu’un' }: { member: Member | undefined; fallback?: string }) {
  return (
    <span className="member-name" style={{ '--member': member?.color ?? '#888' } as React.CSSProperties}>
      {member?.displayName ?? fallback}
    </span>
  );
}

export function Tabs({ items, label }: { items: { to: string; label: string; current: boolean; count?: number }[]; label: string }) {
  return (
    <nav className="tabs" aria-label={label}>
      {items.map((t) => (
        <Link key={t.to} to={t.to} replace className={`tab${t.current ? ' tab-on' : ''}`} aria-current={t.current ? 'page' : undefined}>
          {t.label}
          {t.count !== undefined ? <span className="tab-count">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}
