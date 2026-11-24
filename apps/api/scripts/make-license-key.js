#!/usr/bin/env node
/**
 * Gera uma chave de licença assinada, no mesmo formato que o sistema principal valida
 * (LicenseService.verifyKey). Útil para testar a ativação e como referência para o
 * serviço paralelo de licenciamento, que deve assinar com o MESMO LICENSE_SIGNING_SECRET.
 *
 * Formato: <base64url(payload)>.<base64url(HMAC-SHA256(payload, SECRET))>
 * Payload: { plan, maxUnits, maxDevicesPerUnit, expiresAt|null, licensedTo|null, issuedAt }
 *
 * Uso:
 *   LICENSE_SIGNING_SECRET=... node scripts/make-license-key.js \
 *     --plan standard --units 2 --devices 5 --days 365 --to "Cliente X"
 *   (--days 0 ou omitido = sem expiração)
 */
const { createHmac } = require('crypto');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const secret = (process.env.LICENSE_SIGNING_SECRET || 'dev-license-signing-secret').trim();
const plan = String(arg('plan', 'standard'));
const maxUnits = parseInt(arg('units', '2'), 10);
const maxDevicesPerUnit = parseInt(arg('devices', '5'), 10);
const days = parseInt(arg('days', '0'), 10);
const licensedTo = arg('to', null);

if (!Number.isInteger(maxUnits) || maxUnits < 1 || !Number.isInteger(maxDevicesPerUnit) || maxDevicesPerUnit < 1) {
  console.error('units e devices precisam ser inteiros >= 1');
  process.exit(1);
}

const expiresAt = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
const payload = {
  plan,
  maxUnits,
  maxDevicesPerUnit,
  expiresAt,
  licensedTo: licensedTo || null,
  issuedAt: new Date().toISOString(),
};

const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
const sig = createHmac('sha256', secret).update(payloadB64).digest('base64url');
const key = `${payloadB64}.${sig}`;

console.log('Payload:', JSON.stringify(payload));
console.log('Chave:', key);
if (secret === 'dev-license-signing-secret') {
  console.warn('[aviso] A usar o segredo de desenvolvimento. Em produção defina LICENSE_SIGNING_SECRET.');
}
