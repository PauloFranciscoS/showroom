import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const API_INTERNAL = process.env.API_INTERNAL_URL || 'http://localhost:3001';

/** Letras, números e `-_.~@:+,=` — o resto (inclui `%2F` já decodificado como `/`) é recusado. */
const SAFE_SEGMENT = /^[\w\-.~@:+,=]+$/;

/** Cabeçalhos repassados à API (cookie de sessão e anti-CSRF incluídos; nada mais). */
const FORWARD_REQUEST_HEADERS = [
  'content-type',
  'authorization',
  'cookie',
  'x-arenasport-csrf',
  'idempotency-key',
  'range',
  'x-request-id',
] as const;

async function proxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const resolved = await context.params;
  const segments = resolved.path || [];
  // Só segmentos simples: nada de `..`, `.`, barras codificadas ou caracteres de controlo
  // (o caminho não pode sair de /api/ no upstream).
  if (segments.some((s) => !SAFE_SEGMENT.test(s) || s === '.' || s === '..')) {
    return NextResponse.json({ message: 'Caminho inválido' }, { status: 400 });
  }
  const suffix = segments.map(encodeURIComponent).join('/');
  const target = `${API_INTERNAL}/api/${suffix}${req.nextUrl.search}`;

  const headers = new Headers();
  for (const key of FORWARD_REQUEST_HEADERS) {
    const v = req.headers.get(key);
    if (v) headers.set(key, v);
  }

  const init: RequestInit = {
    method: req.method,
    headers,
    redirect: 'manual',
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    // Uploads e JSON: buffer do pedido; resposta faz stream (sem segundo arrayBuffer).
    init.body = new Uint8Array(await req.arrayBuffer());
  }

  try {
    const upstream = await fetch(target, init);
    const outHeaders = new Headers();
    for (const key of ['content-type', 'content-length', 'cache-control', 'accept-ranges', 'x-request-id'] as const) {
      const v = upstream.headers.get(key);
      if (v) outHeaders.set(key, v);
    }
    // Cookie de sessão (login/logout) volta ao navegador.
    for (const cookie of upstream.headers.getSetCookie()) outHeaders.append('set-cookie', cookie);
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err) {
    console.error('[api-proxy]', target, err);
    return NextResponse.json({ message: 'API indisponível' }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
