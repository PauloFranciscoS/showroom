'use client';

import { FormEvent, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { BRAND_NAME, HOME_PATH, IS_SIGNAGE, PRODUCT_NAME, PRODUCT_TAGLINE } from '@/lib/brand';
import { BrandMark } from '@/components/BrandMark';
import { resolveMediaUrl } from '@/lib/media-url';

type PublicInfo = {
  name: string;
  logoUrl: string | null;
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [publicInfo, setPublicInfo] = useState<PublicInfo | null>(null);

  useEffect(() => {
    // Busca informações públicas do estabelecimento para exibir na tela de login
    api<PublicInfo>('/establishments/public/info', { auth: false })
      .then(setPublicInfo)
      .catch(() => {
        // Sem API disponível, cai para a marca do build.
        setPublicInfo({ name: BRAND_NAME, logoUrl: null });
      });
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      // A API grava o cookie de sessão HttpOnly; o token não fica acessível ao JavaScript.
      await api('/auth/login', {
        method: 'POST',
        auth: false,
        body: JSON.stringify({ email, password }),
      });
      router.push(HOME_PATH);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar');
    } finally {
      setLoading(false);
    }
  }

  // Em ambiente de demonstração, não exibimos o nome do estabelecimento.
  // Apenas clientes reais com identidade própria devem ter nome destacado.
  const isGenericDemo = !publicInfo?.name || publicInfo.name === PRODUCT_NAME || publicInfo.name === 'Showroom';
  const establishmentName = isGenericDemo ? null : publicInfo?.name;
  const establishmentLogo = isGenericDemo ? null : resolveMediaUrl(publicInfo?.logoUrl);

  return (
    <div className="login-shell">
      <div className="login-panel stack">
        <div>
          {IS_SIGNAGE ? (
            <>
              {/* Marca do produto (GradeVivo) como título principal */}
              <h1 className="login-brand">{PRODUCT_NAME}</h1>
              {/* Inserção elegante do nome da empresa */}
              {establishmentName ? (
                <div className="login-establishment">
                  {establishmentLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={establishmentLogo}
                      alt=""
                      className="login-establishment-logo"
                    />
                  ) : null}
                  <span className="login-establishment-name">{establishmentName}</span>
                </div>
              ) : null}
            </>
          ) : (
            <h1 className="login-brand">{BRAND_NAME}</h1>
          )}
          <p className="muted" style={{ marginTop: 8 }}>
            {IS_SIGNAGE ? 'E-mail e senha da sua loja.' : 'E-mail e senha da arena.'}
          </p>
        </div>
        <form className="stack" onSubmit={onSubmit}>
          <div>
            <label className="label" htmlFor="email">
              E-mail
            </label>
            <input
              id="email"
              className="input"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              Senha
            </label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error ? <p className="error">{error}</p> : null}
          <button className="btn" disabled={loading} type="submit">
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        {/* O login é do cliente; o produto assina discretamente no pé. */}
        {IS_SIGNAGE ? (
          <div className="login-product">
            <BrandMark />
            <span>
              <strong>{PRODUCT_NAME}</strong> · {PRODUCT_TAGLINE}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
