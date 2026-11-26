import type { ReactNode } from 'react';

type IconKey =
  | 'dashboard'
  | 'agenda'
  | 'avaliacoes'
  | 'cadastros'
  | 'courts'
  | 'game-types'
  | 'media'
  | 'playlists'
  | 'displays'
  | 'users'
  | 'settings';

const paths: Record<IconKey, ReactNode> = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  agenda: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M4 11h16" />
    </>
  ),
  avaliacoes: (
    <path d="M12 3l2.4 5.8L21 9.8l-4.5 3.9 1.4 5.7L12 16.8 6.1 19.4 7.5 13.7 3 9.8l6.6-1z" />
  ),
  cadastros: (
    <>
      <path d="M4 7h16M4 12h16M4 17h10" />
      <circle cx="18" cy="17" r="2" />
    </>
  ),
  courts: (
    <>
      <path d="M4 20V8l8-4 8 4v12" />
      <path d="M9 20v-6h6v6" />
    </>
  ),
  'game-types': (
    <>
      <path d="M7 7h.01M17 7h.01" />
      <path d="M5 12h14a2 2 0 0 1 2 2v2a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-2a2 2 0 0 1 2-2z" />
    </>
  ),
  media: (
    <>
      <rect x="3" y="6" width="14" height="12" rx="2" />
      <path d="M17 10l4-2v8l-4-2" />
    </>
  ),
  playlists: (
    <>
      <path d="M4 7h10M4 12h10M4 17h6" />
      <path d="M17 11l4 2.5-4 2.5z" />
    </>
  ),
  displays: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <path d="M16 8a3 3 0 0 1 0 6M19 20c0-2.2-1.5-4-3.5-5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
};

const hrefToIcon: Record<string, IconKey> = {
  '/dashboard': 'dashboard',
  '/agenda': 'agenda',
  '/avaliacoes': 'avaliacoes',
  '/cadastros': 'cadastros',
  '/cadastros/courts': 'courts',
  '/cadastros/game-types': 'game-types',
  '/cadastros/media': 'media',
  '/cadastros/playlists': 'playlists',
  '/cadastros/displays': 'displays',
  '/users': 'users',
  '/settings': 'settings',
};

export function NavIcon({ href }: { href: string }) {
  const key = hrefToIcon[href];
  if (!key) return null;
  return (
    <svg className="erp-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      {paths[key]}
    </svg>
  );
}

export function IconSidebarToggle({ collapsed }: { collapsed: boolean }) {
  return (
    <svg className="erp-toolbar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      {collapsed ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16M15 10l3 2-3 2" />
        </>
      ) : (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16M6 12H3" />
        </>
      )}
    </svg>
  );
}

export function IconMenu() {
  return (
    <svg className="erp-toolbar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}
