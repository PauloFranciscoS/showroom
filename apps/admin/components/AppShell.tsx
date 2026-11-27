'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, logout } from '@/lib/api';
import type { LicenseInfo } from '@arenasport/shared';
import { IconMenu, IconSidebarToggle, NavIcon } from '@/components/NavIcon';
import { TopbarPulse } from '@/components/TopbarPulse';
import { ThemeToggle } from '@/components/ThemeToggle';
import { firstNameFrom } from '@/lib/court-alerts';
import { resolveMediaUrl } from '@/lib/media-url';
import { clearMeCache, fetchMe, type Me } from '@/lib/me';
import { BRAND_NAME, HOME_PATH, IS_SIGNAGE, PRODUCT_MODE, PRODUCT_NAME } from '@/lib/brand';
import { BrandMark, BrandWordmark } from '@/components/BrandMark';

const SIDEBAR_KEY = 'arenasport_sidebar_collapsed';

// `modes` restringe o item a certas verticais; ausente = aparece em todas.
//
// Em signage a ordem segue o protótipo do produto (Dashboard, Mídias, Playlists,
// Telas, Agendamentos) num único bloco; Unidades e Usuários continuam em Cadastros.
const NAV = [
  { href: '/dashboard', label: 'Operação', group: 'principal', modes: ['arena'] },
  { href: '/dashboard', label: 'Dashboard', group: 'principal', modes: ['signage'] },
  { href: '/cadastros/media', label: 'Mídias', group: 'principal', modes: ['signage'] },
  { href: '/cadastros/playlists', label: 'Playlists', group: 'principal', modes: ['signage'] },
  { href: '/cadastros/displays', label: 'Telas', group: 'principal', modes: ['signage'] },
  { href: '/agendamento', label: 'Agendamentos', group: 'principal', modes: ['signage'] },
  { href: '/agenda', label: 'Agenda', group: 'principal', modes: ['arena'] },
  { href: '/avaliacoes', label: 'Avaliações', group: 'principal', modes: ['arena'] },
  { href: '/cadastros', label: 'Visão geral', group: 'cadastros', modes: ['arena'] },
  { href: '/cadastros/courts', label: 'Quadras', group: 'cadastros', modes: ['arena'] },
  { href: '/cadastros/units', label: 'Unidades', group: 'cadastros', modes: ['signage'] },
  { href: '/cadastros/game-types', label: 'Modalidades', group: 'cadastros', modes: ['arena'] },
  { href: '/cadastros/media', label: 'Mídia', group: 'cadastros', modes: ['arena'] },
  { href: '/cadastros/displays', label: 'TVs divulgação', group: 'cadastros', modes: ['arena'] },
  {
    href: '/users',
    label: 'Usuários',
    group: 'cadastros',
    roles: ['owner', 'admin'] as const,
  },
  {
    href: '/settings',
    label: 'Configuração',
    group: 'config',
    roles: ['owner', 'admin'] as const,
  },
] as const;

function canSee(item: (typeof NAV)[number], role?: Me['role']): boolean {
  if ('modes' in item && item.modes && !(item.modes as readonly string[]).includes(PRODUCT_MODE)) {
    return false;
  }
  if (!('roles' in item) || !item.roles) return true;
  if (!role) return false;
  return (item.roles as readonly string[]).includes(role);
}

function isAdminRole(role?: Me['role']) {
  return role === 'owner' || role === 'admin';
}

function crumbFor(pathname: string) {
  // A trilha usa a marca do cliente quando houver; o produto assina à parte.
  const b = BRAND_NAME;
  if (pathname.startsWith('/dashboard'))
    return PRODUCT_MODE === 'signage' ? `${b} / Dashboard` : `${b} / Operação`;
  if (pathname.startsWith('/agendamento'))
    return PRODUCT_MODE === 'signage' ? `${b} / Agendamentos` : `${b} / Agendamento`;
  if (pathname.startsWith('/cadastros/units')) return `${b} / Cadastros / Unidades`;
  if (pathname.startsWith('/courts/')) return `${b} / Operação / Quadra`;
  if (pathname.startsWith('/agenda')) return `${b} / Agenda`;
  if (pathname.startsWith('/cadastros/courts')) return `${b} / Cadastros / Quadras`;
  if (pathname.startsWith('/cadastros/game-types')) return `${b} / Cadastros / Modalidades`;
  if (pathname.startsWith('/cadastros/playlists'))
    return PRODUCT_MODE === 'signage' ? `${b} / Playlists` : `${b} / Cadastros / Mídia`;
  if (pathname.startsWith('/cadastros/media'))
    return PRODUCT_MODE === 'signage' ? `${b} / Mídias` : `${b} / Cadastros / Mídia`;
  if (pathname.startsWith('/cadastros/displays'))
    return PRODUCT_MODE === 'signage' ? `${b} / Telas` : `${b} / Cadastros / TVs divulgação`;
  if (pathname.startsWith('/cadastros')) return `${b} / Cadastros`;
  if (pathname.startsWith('/avaliacoes')) return `${b} / Avaliações`;
  if (pathname.startsWith('/settings')) return `${b} / Configuração`;
  if (pathname.startsWith('/users')) return `${b} / Cadastros / Usuários`;
  return PRODUCT_MODE === 'signage' ? `${b} / Cadastros / TVs divulgação` : `${b} / Operação`;
}

export function AppShell({
  children,
  establishmentName,
  userName,
  subtitle,
}: {
  children: React.ReactNode;
  establishmentName?: string;
  userName?: string;
  subtitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [license, setLicense] = useState<LicenseInfo | null>(null);

  useEffect(() => {
    try {
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  useEffect(() => {
    fetchMe()
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    if (PRODUCT_MODE !== 'signage') return;
    api<LicenseInfo>('/license')
      .then(setLicense)
      .catch(() => setLicense(null));
  }, [pathname]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const role = me?.role;
  const displayEst = establishmentName || me?.establishment.name || 'Estabelecimento';
  const displayUser = userName || me?.name || 'Operador';
  const admin = isAdminRole(role);
  const logoUrl = resolveMediaUrl(me?.establishment.logoUrl);
  // Em signage a sidebar assina o produto; em arena segue a marca da instância.
  const brandLabel = IS_SIGNAGE ? PRODUCT_NAME : BRAND_NAME;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = `${displayEst} · ${BRAND_NAME}`;
    const href = logoUrl || '/favicon.svg';
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = href;
  }, [displayEst, logoUrl]);

  function navClass(href: string) {
    if (href === '/dashboard') {
      return pathname === '/dashboard' || pathname.startsWith('/courts/') ? 'active' : undefined;
    }
    if (href === '/cadastros') {
      return pathname === '/cadastros' ? 'active' : undefined;
    }
    return pathname === href || pathname.startsWith(`${href}/`) ? 'active' : undefined;
  }

  const principalItems = NAV.filter((i) => i.group === 'principal' && canSee(i, role));
  const cadastroItems = NAV.filter((i) => i.group === 'cadastros' && canSee(i, role));
  const configItems = admin ? NAV.filter((i) => i.group === 'config' && canSee(i, role)) : [];

  const sidebar = (
    <>
      <div className="erp-brand">
        <div className="erp-brand-row">
          {logoUrl ? (
            <Link href={HOME_PATH} aria-label={`${brandLabel} — ir para o Dashboard`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="erp-brand-logo" src={logoUrl} alt="" />
            </Link>
          ) : IS_SIGNAGE ? (
            <Link href={HOME_PATH} aria-label="GradeVivo — ir para o Dashboard">
              <BrandMark tone="inverse" />
            </Link>
          ) : null}
          <div style={{ minWidth: 0 }}>
            <Link href={HOME_PATH}>
              {IS_SIGNAGE && !logoUrl ? <BrandWordmark /> : brandLabel}
            </Link>
            <span className="erp-brand-sub" style={{ display: 'block' }}>
              {displayEst}
            </span>
          </div>
        </div>
      </div>

      <nav className="erp-nav" aria-label="Menu principal">
        {principalItems.length ? (
          <>
            <p className="erp-nav-label">Principal</p>
            {principalItems.map((item) => (
              <Link key={item.href} href={item.href} className={navClass(item.href)}>
                <NavIcon href={item.href} />
                <span>{item.label}</span>
              </Link>
            ))}
          </>
        ) : null}

        {cadastroItems.length ? (
          <>
            <p className="erp-nav-label">Cadastros</p>
            {cadastroItems.map((item) => (
              <Link key={item.href} href={item.href} className={navClass(item.href)}>
                <NavIcon href={item.href} />
                <span>{item.label}</span>
              </Link>
            ))}
          </>
        ) : null}

        {configItems.length ? (
          <>
            <p className="erp-nav-label">Configuração</p>
            {configItems.map((item) => (
              <Link key={item.href} href={item.href} className={navClass(item.href)}>
                <NavIcon href={item.href} />
                <span>{item.label}</span>
              </Link>
            ))}
          </>
        ) : null}
      </nav>

      <div className="erp-sidebar-foot">
        {IS_SIGNAGE && admin ? (
          <Link className="btn secondary btn-sm erp-license-btn" href="/settings#licenca">
            Licenciamento
          </Link>
        ) : null}
        <div className="erp-user">
          <strong>{firstNameFrom(displayUser) || displayUser}</strong>
          <span className="muted">{admin ? 'Administrador' : 'Operador'}</span>
        </div>
        <button
          className="btn secondary btn-sm"
          type="button"
          onClick={async () => {
            clearMeCache();
            await logout();
            router.push('/login');
          }}
        >
          Sair
        </button>
        {/* Quando o cabeçalho é do cliente, o produto assina aqui. */}
        {IS_SIGNAGE && logoUrl ? (
          <div className="erp-product-sign">
            <BrandMark tone="inverse" />
            <span>
              por <strong>{PRODUCT_NAME}</strong>
            </span>
          </div>
        ) : null}
      </div>
    </>
  );

  const shellClass = [
    'erp-shell',
    menuOpen ? 'menu-open' : '',
    sidebarCollapsed ? 'sidebar-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClass}>
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <aside className="erp-sidebar" id="erp-sidebar">
        {sidebar}
      </aside>

      {menuOpen ? (
        <button
          type="button"
          className="erp-backdrop"
          aria-label="Fechar menu"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <div className="erp-drawer" aria-hidden={!menuOpen}>
        {sidebar}
      </div>

      <div className="erp-main">
        <header className="erp-topbar">
          <div className="erp-topbar-start">
            <div className="erp-topbar-tools" aria-label="Controles do layout">
              <button
                type="button"
                className="erp-toolbar-btn erp-menu-btn-mobile"
                aria-expanded={menuOpen}
                aria-controls="erp-sidebar"
                aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <IconMenu />
              </button>
              <button
                type="button"
                className="erp-toolbar-btn erp-sidebar-collapse-btn"
                aria-pressed={sidebarCollapsed}
                aria-label={sidebarCollapsed ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}
                title={sidebarCollapsed ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}
                onClick={toggleSidebarCollapsed}
              >
                <IconSidebarToggle collapsed={sidebarCollapsed} />
              </button>
              <ThemeToggle />
            </div>
            <div className="erp-topbar-brand">
              {logoUrl ? (
                <Link href={HOME_PATH} aria-label={`${brandLabel} — ir para o Dashboard`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="erp-topbar-logo" src={logoUrl} alt="" />
                </Link>
              ) : null}
              <div>
                <p className="erp-crumb muted">{crumbFor(pathname)}</p>
                {subtitle ? <h1 className="erp-title">{subtitle}</h1> : null}
              </div>
            </div>
          </div>
          <TopbarPulse
            userLabel={displayUser}
            userRoleLabel={admin ? 'Administrador' : 'Operador'}
          />
        </header>
        <main id="conteudo" className="erp-content">
          {PRODUCT_MODE === 'signage' && license && license.status !== 'active' && license.status !== 'trial' ? (
            <p className="license-banner" role="status">
              Licença {license.status === 'expired' ? 'expirada' : license.status === 'blocked' ? 'bloqueada' : 'inativa'}.
              As telas ficam em atualização até a regularização.{' '}
              <Link href="/settings">Abrir Configuração</Link>
            </p>
          ) : null}
          {children}
          {IS_SIGNAGE ? (
            <footer className="erp-footer">
              <div className="erp-footer-brand">
                <BrandMark />
                <span>
                  {PRODUCT_NAME} © {new Date().getFullYear()}
                </span>
              </div>
              <div className="erp-footer-links">
                <Link href="/settings#licenca">Licenciamento</Link>
                <Link href="/settings">Configuração</Link>
              </div>
            </footer>
          ) : null}
        </main>
      </div>
    </div>
  );
}
