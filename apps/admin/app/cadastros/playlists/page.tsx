'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { PlaylistManager } from '@/components/cadastros/PlaylistManager';
import { IS_SIGNAGE } from '@/lib/brand';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';

/**
 * Playlists como página própria.
 *
 * Em signage, "Playlists" é item de menu (ver o NAV do AppShell), então precisa de
 * URL própria para a navegação marcar o item ativo. Em arena a mesma tela continua
 * acessível pela aba em `/cadastros/media?tab=playlists`.
 */
export default function PlaylistsPage() {
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    fetchMe()
      .then((me) => setAdmin(isAdminRole(me.role)))
      .catch(() => setAdmin(false));
  }, []);

  return (
    <AppShell subtitle="Playlists">
      <p className="muted" style={{ margin: 0 }}>
        Sequências de mídia exibidas nas telas. Os arquivos ficam em{' '}
        <Link href={IS_SIGNAGE ? '/cadastros/media?tab=library' : '/cadastros/media'}>
          {IS_SIGNAGE ? 'Mídias' : 'Cadastros → Mídia'}
        </Link>
        .
      </p>
      <PlaylistManager active admin={admin} />
    </AppShell>
  );
}
