/**
 * Fase 4 — testes das proteções de segurança (unitários, sem banco).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertEnv, corsOrigins, requireSecret } from './config/env';
import { LoginAttempts, LOGIN_MAX_FAILURES } from './auth/login-attempts';
import {
  assertMediaLibraryFile,
  assertSafeSvg,
  detectFileType,
  safeExtension,
  uploadedFileSecurityHeaders,
} from './media/file-type.util';
import { assertPublicHttpUrl, isBlockedAddress, safeFetch } from './common/safe-fetch';
import { pairingSecret, verifyPairingSecret } from './tv/pairing-secret';
import { claimKey, verifyClaimKey } from './controls/claim-key';
import {
  apiKeyLookupPrefix,
  apiKeyPreview,
  decryptSecret,
  encryptSecret,
  hasPlainSecrets,
  hashApiKey,
  isEncrypted,
  isHashedApiKey,
  openConfig,
  sealConfig,
} from './common/secret-box';
import { assertAllowedStoragePath } from './media/storage-path.util';
import { resolveOpenWaBase } from './whatsapp/openwa.client';
import { redactSecrets } from './audit/redact.util';
import { extractToken } from './auth/session-cookie';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { UpdateEstablishmentDto } from './establishments/dto/update-establishment.dto';
import { redactUrl } from './observability/instrument';

const STRONG = 'x'.repeat(40);
const prodEnv = (extra: Record<string, string> = {}) =>
  ({
    NODE_ENV: 'production',
    JWT_SECRET: STRONG,
    CORS_ORIGIN: 'https://a.example',
    DATA_ENCRYPTION_KEY: 'k'.repeat(40),
    ...extra,
  }) as NodeJS.ProcessEnv;

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests-only-123456';

describe('env', () => {
  it('falha sem JWT_SECRET', () => {
    assert.throws(() => requireSecret('JWT_SECRET', {} as NodeJS.ProcessEnv), /não definido/);
  });
  it('rejeita segredo curto ou de exemplo em produção', () => {
    assert.throws(() => assertEnv(prodEnv({ JWT_SECRET: 'curto' })), /32/);
    assert.throws(
      () => assertEnv(prodEnv({ JWT_SECRET: 'change-me-in-production-arenasport-jwt' })),
      /exemplo/,
    );
  });
  it('exige DATA_ENCRYPTION_KEY e CORS_ORIGIN em produção', () => {
    assert.throws(() => assertEnv(prodEnv({ DATA_ENCRYPTION_KEY: '' })), /DATA_ENCRYPTION_KEY/);
    assert.throws(() => assertEnv(prodEnv({ CORS_ORIGIN: '' })), /CORS_ORIGIN/);
    assert.doesNotThrow(() => assertEnv(prodEnv()));
  });
  it('não aceita CORS "*"', () => {
    assert.throws(() => corsOrigins({ CORS_ORIGIN: 'https://a,*' } as NodeJS.ProcessEnv), /\*/);
  });
});

describe('login: bloqueio progressivo', () => {
  it('bloqueia após N falhas e liberta após o tempo', () => {
    let now = 0;
    const a = new LoginAttempts(() => now);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) a.recordFailure('u@x');
    assert.ok(a.lockedFor('u@x') > 0);
    now += 61_000;
    assert.equal(a.lockedFor('u@x'), 0);
    // segundo bloqueio dura o dobro
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) a.recordFailure('u@x');
    assert.ok(a.lockedFor('u@x') > 60_000);
  });
  it('sucesso limpa o contador', () => {
    const a = new LoginAttempts();
    a.recordFailure('u@x');
    a.recordSuccess('u@x');
    assert.equal(a.lockedFor('u@x'), 0);
  });
});

describe('upload: tipo por magic bytes', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(8)]);
  const html = Buffer.from('<html><script>alert(1)</script></html>');
  it('deteta PNG e MP4', () => {
    assert.deepEqual(detectFileType(png), { mime: 'image/png', ext: 'png' });
    assert.deepEqual(detectFileType(mp4), { mime: 'video/mp4', ext: 'mp4' });
  });
  it('rejeita HTML e SVG na biblioteca', () => {
    assert.throws(() => assertMediaLibraryFile(html));
    assert.throws(() => assertMediaLibraryFile(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')));
  });
  it('SVG de logo com script/evento/href externo é rejeitado', () => {
    assert.throws(() => assertSafeSvg(Buffer.from('<svg><script>x</script></svg>')));
    assert.throws(() => assertSafeSvg(Buffer.from('<svg onload="x()"></svg>')));
    assert.throws(() => assertSafeSvg(Buffer.from('<svg><a href="https://evil"/></svg>')));
    assert.throws(() => assertSafeSvg(Buffer.from('<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>x</s:script></svg>')));
    assert.throws(() => assertSafeSvg(Buffer.from('<svg><script/></svg>')));
    assert.throws(() => assertSafeSvg(Buffer.from('<svg><set attributeName="href" to="java&#115;cript:x"/></svg>')));
    assert.doesNotThrow(() => assertSafeSvg(Buffer.from('<svg><use href="#a"/><path d="M0 0"/></svg>')));
  });
  it('extensão segura e headers', () => {
    assert.equal(safeExtension('../../x'), 'bin');
    assert.equal(safeExtension('MP4'), 'mp4');
    assert.match(uploadedFileSecurityHeaders('image/svg+xml')['Content-Security-Policy'], /sandbox/);
    assert.equal(uploadedFileSecurityHeaders('video/mp4')['X-Content-Type-Options'], 'nosniff');
  });
});

describe('anti-SSRF', () => {
  it('bloqueia IPs internos', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '100.64.0.1']) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
    assert.equal(isBlockedAddress('8.8.8.8'), false);
    assert.equal(isBlockedAddress('2606:4700::1111'), false);
  });
  it('bloqueia IPv4 embutido em IPv6 (mapeado em hex, NAT64, 6to4)', () => {
    for (const ip of ['::ffff:7f00:1', '::ffff:a9fe:a9fe', '::127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', 'fec0::1']) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
    assert.throws(() => assertPublicHttpUrl('http://[::ffff:127.0.0.1]/'));
    assert.throws(() => assertPublicHttpUrl('http://[::ffff:169.254.169.254]/'));
  });
  it('rejeita esquemas, credenciais, portas e hosts internos', () => {
    assert.throws(() => assertPublicHttpUrl('file:///etc/passwd'));
    assert.throws(() => assertPublicHttpUrl('http://user:pw@example.com/'));
    assert.throws(() => assertPublicHttpUrl('http://example.com:5432/'));
    assert.throws(() => assertPublicHttpUrl('http://localhost/'));
    assert.throws(() => assertPublicHttpUrl('http://[::1]/'));
    assert.throws(() => assertPublicHttpUrl('http://169.254.169.254/latest/meta-data'));
    assert.doesNotThrow(() => assertPublicHttpUrl('https://cdn.example.com/video.mp4'));
  });
  it('safeFetch recusa nome que resolve para loopback', async () => {
    // localtest.me / *.localhost resolvem para 127.0.0.1; usamos um IP literal para não depender de DNS.
    await assert.rejects(() => safeFetch('http://127.0.0.1/', { maxBytes: 10 }), /interno/);
  });
});

describe('pareamento da TV e chave do controlo', () => {
  it('segredo de pareamento só confere com o código/expiração certos', () => {
    const exp = new Date('2026-01-01T00:00:00Z');
    const s = pairingSecret('ABC123', exp);
    assert.equal(verifyPairingSecret('ABC123', exp, s), true);
    assert.equal(verifyPairingSecret('ABC124', exp, s), false);
    assert.equal(verifyPairingSecret('ABC123', exp, ''), false);
  });
  it('chave de posse muda a cada claimEpoch', () => {
    const k1 = claimKey('slot1', 1);
    assert.equal(verifyClaimKey('slot1', 1, k1), true);
    assert.equal(verifyClaimKey('slot1', 2, k1), false);
    assert.equal(verifyClaimKey('slot2', 1, k1), false);
    assert.equal(verifyClaimKey('slot1', 1, undefined), false);
  });
});

describe('segredos no banco', () => {
  it('cifra/decifra e é idempotente', () => {
    const enc = encryptSecret('smtp-pass');
    assert.ok(isEncrypted(enc));
    assert.notEqual(enc, 'smtp-pass');
    assert.equal(encryptSecret(enc), enc);
    assert.equal(decryptSecret(enc), 'smtp-pass');
    assert.equal(decryptSecret('legado'), 'legado');
  });
  it('sealConfig/openConfig só tocam nos campos secretos', () => {
    const cfg = { provider: 's3', s3: { bucket: 'b', secretAccessKey: 'S3SECRET' }, gdrive: { refreshToken: 'RT' } };
    const sealed = sealConfig('mediaConfig', cfg);
    assert.equal(sealed.s3.bucket, 'b');
    assert.ok(isEncrypted(sealed.s3.secretAccessKey));
    assert.ok(isEncrypted(sealed.gdrive.refreshToken));
    assert.equal(hasPlainSecrets('mediaConfig', sealed), false);
    assert.equal(hasPlainSecrets('mediaConfig', cfg), true);
    assert.deepEqual(openConfig('mediaConfig', sealed), cfg);
  });
  it('segredo cifrado com outra chave vira vazio em vez de quebrar', () => {
    const foreign = encryptSecret('x', Buffer.alloc(32, 7));
    assert.equal(openConfig('emailConfig', { password: foreign }).password, '');
  });
  it('valor em hash não é aceite como apiKey', () => {
    assert.equal(isHashedApiKey(hashApiKey('abc12345678')), true);
  });
  it('apiKey guardada como hash com pré-visualização', () => {
    const stored = hashApiKey('abcdef0123456789');
    assert.ok(stored.startsWith(apiKeyLookupPrefix('abcdef0123456789')));
    assert.ok(!stored.includes('abcdef01234'));
    assert.equal(apiKeyPreview(stored), '…23456789');
  });
});

describe('configuração editável no admin', () => {
  it('pasta de mídia só dentro das raízes autorizadas', () => {
    const env = { MEDIA_DIR: '/srv/uploads' } as NodeJS.ProcessEnv;
    if (process.platform !== 'win32') {
      assert.throws(() => assertAllowedStoragePath('/etc', env));
      assert.throws(() => assertAllowedStoragePath('/srv/uploads/../../etc', env));
      assert.doesNotThrow(() => assertAllowedStoragePath('/srv/uploads/est1', env));
      assert.doesNotThrow(() => assertAllowedStoragePath('/mnt/videos', env));
    } else {
      assert.throws(() => assertAllowedStoragePath('C:\\Windows', env));
    }
  });
  it('baseUrl do OpenWA só em hosts autorizados', () => {
    const env = { OPENWA_BASE_URL: 'http://openwa:2785' } as NodeJS.ProcessEnv;
    assert.equal(resolveOpenWaBase('', env), 'http://openwa:2785');
    assert.equal(resolveOpenWaBase('http://openwa:2785/', env), 'http://openwa:2785');
    assert.throws(() => resolveOpenWaBase('http://169.254.169.254', env), /não autorizado/);
    assert.equal(
      resolveOpenWaBase('https://wa.example.com', { ...env, OPENWA_ALLOWED_HOSTS: 'wa.example.com' }),
      'https://wa.example.com',
    );
  });
});

describe('observabilidade: sem segredos em logs/auditoria', () => {
  it('auditoria remove senhas e chaves em qualquer nível', () => {
    const out = redactSecrets({
      name: 'Arena',
      emailConfig: { host: 'smtp', password: 'p@ss', user: 'u' },
      mediaConfig: { s3: { secretAccessKey: 'S', bucket: 'b' }, gdrive: { refreshToken: 'R' } },
      apiKey: 'k',
      list: [{ accessToken: 't', ok: 1 }],
    }) as {
      emailConfig: { password: string; host: string };
      mediaConfig: { s3: { secretAccessKey: string; bucket: string }; gdrive: { refreshToken: string } };
      apiKey: string;
      list: Array<{ accessToken: string; ok: number }>;
    };
    assert.equal(out.emailConfig.password, '[redacted]');
    assert.equal(out.emailConfig.host, 'smtp');
    assert.equal(out.mediaConfig.s3.secretAccessKey, '[redacted]');
    assert.equal(out.mediaConfig.s3.bucket, 'b');
    assert.equal(out.mediaConfig.gdrive.refreshToken, '[redacted]');
    assert.equal(out.apiKey, '[redacted]');
    assert.equal(out.list[0].accessToken, '[redacted]');
    assert.equal(out.list[0].ok, 1);
  });
  it('URLs sem query string nem tokens no caminho', () => {
    assert.equal(redactUrl('/api/controls/abc123/score'), '/api/controls/:token/score');
    assert.equal(redactUrl('/api/media/gdrive/callback?code=SEGREDO&state=x'), '/api/media/gdrive/callback');
    assert.equal(redactUrl('/feedback/tok?x=1'), '/feedback/:token');
  });
});

describe('sessão por cookie HttpOnly + anti-CSRF', () => {
  const req = (method: string, headers: Record<string, string>) =>
    ({ method, headers }) as unknown as Parameters<typeof extractToken>[0];
  it('aceita Bearer e ignora Bearer "null"', () => {
    assert.equal(extractToken(req('POST', { authorization: 'Bearer abc' })), 'abc');
    assert.equal(extractToken(req('GET', { authorization: 'Bearer null' })), null);
  });
  it('cookie vale em GET; em escrita só com o cabeçalho anti-CSRF', () => {
    const cookie = 'x=1; as_session=tok123';
    assert.equal(extractToken(req('GET', { cookie })), 'tok123');
    assert.equal(extractToken(req('POST', { cookie })), null);
    assert.equal(extractToken(req('DELETE', { cookie, 'x-arenasport-csrf': '1' })), 'tok123');
  });
  it('cookie malformado é ignorado (nunca 500)', () => {
    assert.equal(extractToken(req('GET', { cookie: 'as_session=%E0%A4%A' })), null);
  });
});

describe('DTO do estabelecimento', () => {
  const errors = (body: object) =>
    validateSync(plainToInstance(UpdateEstablishmentDto, body), { whitelist: true }).map((e) => e.property);
  it('horário comercial e fuso validados', () => {
    assert.deepEqual(
      errors({ businessHours: { '1': { open: '08:00', close: '22:00' } }, timezone: 'America/Sao_Paulo' }),
      [],
    );
    assert.ok(errors({ businessHours: { '9': { open: '08:00', close: '22:00' } } }).includes('businessHours'));
    assert.ok(errors({ businessHours: { '1': { open: '8h', close: '22:00' } } }).includes('businessHours'));
    assert.ok(errors({ timezone: 'Marte/Base' }).includes('timezone'));
  });
  it('configs só com valores simples e tamanho limitado', () => {
    assert.deepEqual(errors({ whatsappConfig: { provider: 'openwa', apiKey: 'x', reminderEnabled: true } }), []);
    assert.ok(errors({ whatsappConfig: { nested: { deep: { deeper: 1 } } } }).includes('whatsappConfig'));
    assert.ok(errors({ mediaConfig: { provider: 'local', blob: 'x'.repeat(20_000) } }).includes('mediaConfig'));
  });
  it('emailConfig validado campo a campo', () => {
    assert.ok(errors({ emailConfig: { port: 'abc' } }).includes('emailConfig'));
    assert.deepEqual(errors({ emailConfig: { host: 'smtp.x', port: 587, secure: false } }), []);
  });
});
