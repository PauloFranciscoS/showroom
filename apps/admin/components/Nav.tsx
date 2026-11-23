'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { logout } from '@/lib/api';

export function Nav({ title }: { title?: string }) {
  const router = useRouter();
  return (
    <div className="nav">
      <div className="row">
        <Link href="/dashboard" className="brand">
          ArenaSport
        </Link>
        {title ? <span className="muted">{title}</span> : null}
      </div>
      <div className="nav-links">
        <Link href="/dashboard">Quadras</Link>
        <Link href="/game-types">Tipos de jogo</Link>
        <Link href="/media">Mídia</Link>
        <button
          className="btn secondary"
          type="button"
          onClick={async () => {
            await logout();
            router.push('/login');
          }}
        >
          Sair
        </button>
      </div>
    </div>
  );
}
