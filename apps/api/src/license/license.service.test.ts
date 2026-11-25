import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'crypto';
import {
  licenseWebhookCanonical,
  LicenseService,
  type LicenseWebhookBody,
} from './license.service';

describe('LicenseService - Webhook & Assinatura', () => {
  const secret = 'test-signing-secret-for-license-verification-12345';
  process.env.LICENSE_SIGNING_SECRET = secret;
  process.env.LICENSE_WEBHOOK_SECRET = secret;

  it('formata texto canônico de forma determinística', () => {
    const body: LicenseWebhookBody = {
      event: 'license.blocked',
      licenseKey: '  ABC-123-KEY  ',
      status: 'blocked',
      plan: 'pro',
      maxUnits: 5,
      maxDevicesPerUnit: 10,
      expiresAt: '2026-12-31T23:59:59.000Z',
      licensedTo: 'Cliente Teste',
    };
    const canonical = licenseWebhookCanonical(body);
    assert.equal(
      canonical,
      'license.blocked\nABC-123-KEY\nblocked\npro\n5\n10\n2026-12-31T23:59:59.000Z\nCliente Teste',
    );
  });

  it('valida webhook legítimo e rejeita replay ou assinatura incorreta', async () => {
    let updatedData: Record<string, unknown> | null = null;
    const fakePrisma = {
      establishment: {
        findFirst: async () => ({ id: 'est-123' }),
        update: async ({ data }: { data: Record<string, unknown> }) => {
          updatedData = data;
          return { id: 'est-123', ...data };
        },
      },
    } as any;

    const service = new LicenseService(fakePrisma);

    const body: LicenseWebhookBody = {
      event: 'license.blocked',
      licenseKey: 'TEST-KEY-8888',
      status: 'blocked',
      plan: 'enterprise',
      maxUnits: 10,
      maxDevicesPerUnit: 20,
    };

    const timestamp = String(Date.now());
    const canonical = `${timestamp}\n${licenseWebhookCanonical(body)}`;
    const validSignature = createHmac('sha256', secret).update(canonical).digest('hex');

    // 1. Assinatura inválida
    await assert.rejects(
      () => service.applyWebhook(body, timestamp, 'invalid-signature-hex'),
      /Assinatura do webhook não confere/,
    );

    // 2. Timestamp antigo (fora da janela de 5m)
    const oldTimestamp = String(Date.now() - 10 * 60 * 1000);
    const oldSig = createHmac('sha256', secret)
      .update(`${oldTimestamp}\n${licenseWebhookCanonical(body)}`)
      .digest('hex');
    await assert.rejects(
      () => service.applyWebhook(body, oldTimestamp, oldSig),
      /Carimbo do webhook fora da janela/,
    );

    // 3. Webhook válido
    const result = await service.applyWebhook(body, timestamp, validSignature);
    assert.deepEqual(result, { ok: true });
    assert.equal(updatedData?.['licenseStatus'], 'blocked');
    assert.equal(updatedData?.['licensePlan'], 'enterprise');
    assert.equal(updatedData?.['maxUnits'], 10);
    assert.equal(updatedData?.['maxDevicesPerUnit'], 20);

    // 4. Replay imediato (mesma assinatura)
    await assert.rejects(
      () => service.applyWebhook(body, timestamp, validSignature),
      /Webhook repetido/,
    );
  });
});
