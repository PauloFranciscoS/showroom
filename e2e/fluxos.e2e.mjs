// Fluxos críticos ponta a ponta: admin, pareamento da TV, horário, controlo QR, take-over e fim do horário.
import { expect, test } from '@playwright/test';
import { ADMIN, URLS } from './env.mjs';

const api = async (request, method, path, token, data) => {
  const res = await request.fetch(`${URLS.api}/api${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data,
  });
  expect(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return res.status() === 204 ? null : res.json();
};

test('admin entra no painel com a senha do bootstrap', async ({ page }) => {
  await page.goto(`${URLS.admin}/login`);
  await page.locator('input:not([type=password])').first().fill(ADMIN.email);
  await page.locator('input[type=password]').fill(ADMIN.password);
  await page.getByRole('button').first().click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });

  // Sessão em cookie HttpOnly — nada de token no localStorage.
  const session = (await page.context().cookies()).find((c) => c.name === 'as_session');
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe('Strict');
  expect(await page.evaluate(() => localStorage.getItem('arenasport_token'))).toBeNull();
});

async function loginUi(page) {
  await page.goto(`${URLS.admin}/login`);
  await page.locator('input:not([type=password])').first().fill(ADMIN.email);
  await page.locator('input[type=password]').fill(ADMIN.password);
  await page.getByRole('button').first().click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
}

test('painel atualiza em tempo real quando um horário começa', async ({ page, request }) => {
  await loginUi(page);
  await page.goto(`${URLS.admin}/dashboard`);
  const { accessToken } = await api(request, 'POST', '/auth/login', null, ADMIN);
  const courts = await api(request, 'GET', '/courts', accessToken);
  const court = (Array.isArray(courts) ? courts : courts.items).find((c) => c.status === 'idle');
  // Encerra sempre no fim, mesmo se a verificação falhar (não contamina os testes seguintes).
  test.info().annotations.push({ type: 'court', description: court.id });
  const end = () => request.post(`${URLS.api}/api/sessions/${court.id}/end`, { headers: { Authorization: `Bearer ${accessToken}` } });
  await expect(page.getByText(court.name).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.badge.active')).toHaveCount(0);
  await api(request, 'POST', `/sessions/${court.id}/start`, accessToken, { durationMin: 30 });
  // Sem recarregar e muito antes do polling de reserva (120 s): chega pelo socket.
  try {
    await expect(page.locator('.badge.active').first()).toBeVisible({ timeout: 8_000 });
  } finally {
    await end();
  }
});

test('logout apaga a sessão e invalida o token', async ({ page, request }) => {
  await loginUi(page);
  const stolen = (await page.context().cookies()).find((c) => c.name === 'as_session')?.value;
  expect(stolen).toBeTruthy();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await page.context().cookies()).some((c) => c.name === 'as_session')).toBe(false);
  // Mesmo copiado antes do logout, o token deixa de valer (tokenVersion).
  const res = await request.get(`${URLS.api}/api/auth/me`, { headers: { Authorization: `Bearer ${stolen}` } });
  expect(res.status()).toBe(401);
});

test('senha errada não entra', async ({ request }) => {
  const res = await request.post(`${URLS.api}/api/auth/login`, {
    data: { email: ADMIN.email, password: 'senha-errada-123' },
  });
  expect(res.status()).toBe(401);
});

test('TV pareia, jogadores marcam pontos, take-over com liberação e fim do horário', async ({
  browser,
  page: tv,
  request,
}) => {
  const { accessToken } = await api(request, 'POST', '/auth/login', null, ADMIN);
  const courts = await api(request, 'GET', '/courts', accessToken);
  const court = Array.isArray(courts) ? courts[0] : courts.items[0];

  // 1) TV mostra o código de 6 caracteres e o admin vincula
  await tv.goto(URLS.tv);
  const codeEl = tv.locator('#pairing-code');
  await expect(codeEl).toHaveText(/^[A-Z0-9]{6}$/, { timeout: 15_000 });
  await api(request, 'POST', `/tv/pair/${court.id}`, accessToken, { code: await codeEl.textContent() });
  await expect(tv.locator('#display')).toBeVisible({ timeout: 15_000 });

  // 2) Horário iniciado → QRs novos
  await api(request, 'POST', `/sessions/${court.id}/start`, accessToken, { durationMin: 60 });
  const deviceToken = await tv.evaluate(() => localStorage.getItem('arenasport_tv_device_token'));
  expect(deviceToken).toBeTruthy();
  const { snapshot } = await api(request, 'POST', '/tv/auth', null, { deviceToken });
  const urlA = snapshot.controls.A.url;
  expect(urlA).toContain('/c/');

  // 3) Jogadora A liga-se e marca um ponto → TV atualiza
  const ctxA = await browser.newContext();
  const phoneA = await ctxA.newPage();
  await phoneA.goto(urlA);
  await phoneA.fill('#player-name', 'Ana');
  await phoneA.click('#btn-claim');
  await expect(phoneA.locator('#pad')).toBeVisible();
  const before = await tv.locator('#points-a').textContent();
  await phoneA.click('#btn-plus');
  await expect(tv.locator('#points-a')).not.toHaveText(before ?? '', { timeout: 10_000 });
  await expect(tv.locator('#label-a')).toHaveText(/Ana/);

  // 4) Outra pessoa escaneia o mesmo QR → pede liberação; Ana libera
  const ctxC = await browser.newContext();
  const phoneC = await ctxC.newPage();
  await phoneC.goto(urlA);
  await phoneC.fill('#player-name', 'Carla');
  await phoneC.click('#btn-claim');
  await expect(phoneC.locator('#waiting')).toBeVisible();
  await expect(phoneA.locator('#transfer-banner')).toBeVisible({ timeout: 10_000 });
  await phoneA.click('#btn-approve-transfer');
  await expect(phoneA.locator('#setup')).toBeVisible();
  await expect(phoneC.locator('#pad')).toBeVisible({ timeout: 10_000 });
  const mid = await tv.locator('#points-a').textContent();
  await phoneC.click('#btn-plus');
  await expect(tv.locator('#points-a')).not.toHaveText(mid ?? '', { timeout: 10_000 });

  // 5) Quem só tem o QR (sem chave de posse) não consegue pontuar pela API
  const tokenA = urlA.split('/c/')[1];
  const forged = await request.post(`${URLS.api}/api/controls/${tokenA}/score`, {
    data: { action: 'plus', claimEpoch: 2, claimKey: 'x'.repeat(32) },
  });
  expect(forged.status()).toBe(409);

  // 6) Fim do horário → o controlo antigo deixa de funcionar e a TV mostra QRs novos
  await api(request, 'POST', `/sessions/${court.id}/end`, accessToken);
  await phoneC.click('#btn-plus');
  await expect(phoneC.locator('#setup')).toBeVisible({ timeout: 10_000 });
  const after = await api(request, 'POST', '/tv/auth', null, { deviceToken });
  expect(after.snapshot.controls.A.url).not.toBe(urlA);

  await ctxA.close();
  await ctxC.close();
});
