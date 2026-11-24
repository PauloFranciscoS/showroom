'use client';

import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { IS_SIGNAGE } from '@/lib/brand';

const ARENA_CARDS = [
  {
    href: '/cadastros/courts',
    title: 'Quadras',
    desc: 'Nome, edição e exclusão das quadras da arena.',
  },
  {
    href: '/cadastros/game-types',
    title: 'Modalidades',
    desc: 'Regras e placar. Dá para pedir uma sugestão e ajustar depois.',
  },
  {
    href: '/cadastros/media',
    title: 'Vídeos',
    desc: 'Biblioteca de ficheiros e playlists (vídeo, link ou YouTube) para as TVs.',
  },
  {
    href: '/cadastros/displays',
    title: 'TVs de divulgação',
    desc: 'A TV da recepção. O código de 4 letras liga o ecrã à playlist.',
  },
  {
    href: '/users',
    title: 'Usuários',
    desc: 'Quem entra como administrador ou como operador.',
  },
] as const;

const SIGNAGE_CARDS = [
  {
    href: '/cadastros/units',
    title: 'Unidades',
    desc: 'Lojas/filiais onde ficam as TVs. Cada dispositivo pertence a uma unidade.',
  },
  {
    href: '/cadastros/media',
    title: 'Mídia e playlists',
    desc: 'Biblioteca de ficheiros e playlists (vídeo, link ou YouTube) para as TVs.',
  },
  {
    href: '/cadastros/displays',
    title: 'TVs de divulgação',
    desc: 'Os dispositivos. O código de 4 letras liga o ecrã à playlist e à unidade.',
  },
  {
    href: '/users',
    title: 'Usuários',
    desc: 'Quem entra como administrador ou como operador.',
  },
] as const;

export default function CadastrosHubPage() {
  const cards = IS_SIGNAGE ? SIGNAGE_CARDS : ARENA_CARDS;
  return (
    <AppShell subtitle="Cadastros">
      <p className="muted" style={{ margin: '0 0 8px' }}>
        {IS_SIGNAGE
          ? 'Dados que mudam pouco: unidades, mídia, TVs e usuários.'
          : 'O dia a dia está em Operação e Agenda. Aqui ficam os dados que mudam pouco.'}
      </p>
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {cards.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="kpi"
            style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}
          >
            <p className="kpi-label">{c.title}</p>
            <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.9rem' }}>
              {c.desc}
            </p>
          </Link>
        ))}
      </div>
    </AppShell>
  );
}
