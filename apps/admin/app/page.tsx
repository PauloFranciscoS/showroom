'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    // Sessão em cookie HttpOnly: pergunta à API se há sessão válida.
    api('/auth/me', { auth: false })
      .then(() => router.replace('/dashboard'))
      .catch(() => router.replace('/login'));
  }, [router]);
  return <div className="container muted">Carregando…</div>;
}
