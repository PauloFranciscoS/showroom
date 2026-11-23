/**
 * Fase 5 — testes de integração de concorrência contra Postgres real.
 *
 * Só correm com TEST_DATABASE_URL apontando para um banco DESCARTÁVEL já migrado
 * (`prisma migrate deploy`). O banco é limpo no início de cada suite.
 *
 *   TEST_DATABASE_URL=postgresql://arena:arena_test@localhost:55432/arena_test npm run test:int -w @arenasport/api
 */
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialScore, type GameTypeRules, type MatchScoreState } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MatchesService } from '../matches/matches.service';
import { ControlsService } from '../controls/controls.service';
import { BookingsService } from '../bookings/bookings.service';
import { SessionsService } from '../sessions/sessions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { claimKey } from '../controls/claim-key';
import { WorkerLock } from '../common/worker-lock';
import { IntegrityCheckService } from '../integrity-check.service';
import { RetentionService } from '../retention/retention.service';
import { CourtsService } from '../courts/courts.service';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-jwt-secret-0123456789';
const URL = process.env.TEST_DATABASE_URL;
const skip = !URL ? 'TEST_DATABASE_URL não definido' : false;

// Dependências que não interessam aqui (WebSocket, snapshot da TV, auditoria).
const realtime = { emitToCourt() {}, emitPaired() {}, revokeDeviceToken: async () => {} };
const courtState = { buildSnapshot: async () => ({ match: null }) };
const audit = { log: async () => {} };

const RULES: GameTypeRules = { kind: 'simple', pointsToWin: 1000, winBy: 1 } as GameTypeRules;

describe('concorrência com Postgres', { skip }, () => {
  let prisma: PrismaService;
  let establishmentId: string;
  let courtId: string;
  let gameTypeId: string;

  before(async () => {
    prisma = new PrismaService({ datasourceUrl: URL });
    await prisma.$connect();
  });

  after(async () => {
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE "Establishment" RESTART IDENTITY CASCADE');
    const est = await prisma.establishment.create({ data: { name: 'Teste', slug: `t-${Date.now()}` } });
    establishmentId = est.id;
    const gt = await prisma.gameType.create({
      data: { establishmentId, name: 'Simples', slug: 'simples', rules: RULES as object },
    });
    gameTypeId = gt.id;
    const court = await prisma.court.create({ data: { name: 'Quadra 1', establishmentId } });
    courtId = court.id;
  });

  const newMatch = () =>
    prisma.match.create({
      data: { courtId, gameTypeId, status: 'active', score: createInitialScore(RULES) as object },
    });

  const matches = () => new MatchesService(prisma, courtState as never, realtime as never);

  it('20 pontos simultâneos somam 20 (sem lost update)', async () => {
    const m = await newMatch();
    const svc = matches();
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => svc.applyScore(courtId, i % 2 ? 'A' : 'B', 'plus', `k-${i}`)),
    );
    const row = await prisma.match.findUniqueOrThrow({ where: { id: m.id } });
    const score = row.score as unknown as MatchScoreState;
    assert.equal(score.sideA.points + score.sideB.points, 20);
    assert.equal(await prisma.scoreEvent.count({ where: { matchId: m.id } }), 20);
  });

  it('mesma Idempotency-Key em paralelo conta um ponto e não dá erro', async () => {
    const m = await newMatch();
    const svc = matches();
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => svc.applyScore(courtId, 'A', 'plus', 'mesma-chave')),
    );
    assert.deepEqual(results.map((r) => r.status), Array(8).fill('fulfilled'));
    const row = await prisma.match.findUniqueOrThrow({ where: { id: m.id } });
    assert.equal((row.score as unknown as MatchScoreState).sideA.points, 1);
  });

  it('take-over: dois claims simultâneos num lado livre → só um assume', async () => {
    await newMatch();
    const slot = await prisma.controlSlot.create({ data: { courtId, side: 'A' } });
    await prisma.controlToken.create({ data: { slotId: slot.id, token: 'tok-a', active: true } });
    const svc = new ControlsService(prisma, matches(), courtState as never, realtime as never);
    const results = await Promise.allSettled([
      svc.claimIdentity('tok-a', 'Ana', '#2f9e6b'),
      svc.claimIdentity('tok-a', 'Bia', '#3b82f6'),
    ]);
    const direct = results.filter(
      (r) => r.status === 'fulfilled' && (r.value as { pendingApproval?: boolean }).pendingApproval === false,
    );
    assert.equal(direct.length, 1, JSON.stringify(results.map((r) => r.status)));
    const fresh = await prisma.controlSlot.findUniqueOrThrow({ where: { id: slot.id } });
    assert.equal(fresh.claimEpoch, 1);
  });

  it('ponto de um aparelho já substituído é recusado', async () => {
    await newMatch();
    const slot = await prisma.controlSlot.create({ data: { courtId, side: 'A' } });
    await prisma.controlToken.create({ data: { slotId: slot.id, token: 'tok-b', active: true } });
    const svc = new ControlsService(prisma, matches(), courtState as never, realtime as never);
    const first = (await svc.claimIdentity('tok-b', 'Ana', '#2f9e6b')) as { claimEpoch: number; claimKey: string };
    // Outro aparelho assume (epoch avança) antes de o primeiro pontuar.
    await prisma.controlSlot.update({ where: { id: slot.id }, data: { claimEpoch: { increment: 1 } } });
    await assert.rejects(() => svc.score('tok-b', 'plus', 'x1', first.claimEpoch, first.claimKey), /assumido/);
    // A chave certa do epoch novo continua a funcionar.
    await svc.score('tok-b', 'plus', 'x2', first.claimEpoch + 1, claimKey(slot.id, first.claimEpoch + 1));
  });

  it('reservas sobrepostas em paralelo → uma entra, a outra 409', async () => {
    const bookings = new BookingsService(
      prisma,
      {} as never,
      { scheduleBookingReminder: async () => {} } as never,
      audit as never,
    );
    const start = new Date(Date.now() + 86_400_000);
    const end = new Date(start.getTime() + 3_600_000);
    const mk = (name: string, offsetMin: number) =>
      bookings.create(establishmentId, {
        courtId,
        startsAt: new Date(start.getTime() + offsetMin * 60_000).toISOString(),
        endsAt: new Date(end.getTime() + offsetMin * 60_000).toISOString(),
        customerName: name,
        customerPhone: '11999990000',
      } as never);
    const results = await Promise.allSettled([mk('A', 0), mk('B', 15), mk('C', 30)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    for (const r of results) {
      if (r.status === 'rejected') assert.match(String(r.reason?.message), /Conflito/);
    }
  });

  it('a constraint do banco barra sobreposição mesmo sem a aplicação', async () => {
    const start = new Date(Date.now() + 2 * 86_400_000);
    const base = { establishmentId, courtId, customerName: 'X', customerPhone: '1' };
    await prisma.booking.create({
      data: { ...base, startsAt: start, endsAt: new Date(start.getTime() + 3_600_000) },
    });
    await assert.rejects(
      () =>
        prisma.booking.create({
          data: {
            ...base,
            startsAt: new Date(start.getTime() + 1_800_000),
            endsAt: new Date(start.getTime() + 5_400_000),
          },
        }),
      /booking_no_overlap|23P01|exclusion/i,
    );
  });

  it('dois inícios de sessão simultâneos → uma sessão ativa', async () => {
    const sessions = new SessionsService(
      prisma,
      courtState as never,
      audit as never,
      realtime as never,
      { rotateTokens: async () => {} } as never,
      { startMatch: async () => {} } as never,
      {} as never,
    );
    const results = await Promise.allSettled([
      sessions.start(establishmentId, courtId, 60),
      sessions.start(establishmentId, courtId, 60),
      sessions.start(establishmentId, courtId, 60),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await prisma.courtSession.count({ where: { courtId, status: 'active' } }), 1);
  });

  it('outbox com dois workers em paralelo envia cada mensagem uma vez', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      establishmentId,
      channel: 'email' as const,
      templateKey: 'booking.reminder_24h',
      to: `c${i}@example.com`,
      payload: { customerName: 'C', courtName: 'Q', startsAt: new Date().toISOString(), establishmentName: 'T' },
      scheduledFor: new Date(Date.now() - 1000),
      idempotencyKey: `outbox-${i}`,
    }));
    await prisma.notificationOutbox.createMany({ data: rows });
    const w1 = new NotificationsService(prisma);
    const w2 = new NotificationsService(prisma);
    const [a, b] = await Promise.all([w1.dispatchDue(), w2.dispatchDue()]);
    assert.equal(a + b, 12, `reclamadas: ${a} + ${b}`);
    const all = await prisma.notificationOutbox.findMany({ select: { status: true, attempts: true } });
    assert.ok(all.every((r) => r.attempts === 1), JSON.stringify(all));
    assert.ok(all.every((r) => r.status !== 'processing'));
  });

  it('garantias do banco presentes após a migração', async () => {
    assert.deepEqual(await new IntegrityCheckService(prisma).check(), []);
  });

  it('lease de worker: duas réplicas no mesmo tick → só uma executa', async () => {
    let runs = 0;
    const slow = async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 200));
    };
    const [a, b] = await Promise.all([
      new WorkerLock(prisma, 'test-lease').run(slow),
      new WorkerLock(prisma, 'test-lease').run(slow),
    ]);
    assert.equal(runs, 1);
    assert.equal(Number(a) + Number(b), 1);
    // Depois de libertada, a próxima execução entra.
    assert.equal(await new WorkerLock(prisma, 'test-lease').run(slow), true);
  });

  it('mensagem cancelada depois de reclamada não é enviada nem marcada sent', async () => {
    await prisma.notificationOutbox.create({
      data: {
        establishmentId,
        channel: 'email',
        templateKey: 'booking.reminder_24h',
        to: 'x@example.com',
        payload: { customerName: 'C', courtName: 'Q', startsAt: new Date().toISOString(), establishmentName: 'T' },
        scheduledFor: new Date(Date.now() - 1000),
        idempotencyKey: 'cancel-race',
        status: 'processing',
        claimId: 'outro-worker',
        lockedAt: new Date(),
      },
    });
    await prisma.notificationOutbox.update({ where: { idempotencyKey: 'cancel-race' }, data: { status: 'cancelled' } });
    await new NotificationsService(prisma).dispatchDue();
    const row = await prisma.notificationOutbox.findUniqueOrThrow({ where: { idempotencyKey: 'cancel-race' } });
    assert.equal(row.status, 'cancelled');
    assert.equal(row.attempts, 0);
  });

  it('retenção apaga só o que está fora do prazo', async () => {
    const old = new Date(Date.now() - 400 * 86_400_000);
    const m = await prisma.match.create({
      data: { courtId, gameTypeId, status: 'finished', score: createInitialScore(RULES) as object },
    });
    const live = await newMatch();
    await prisma.scoreEvent.createMany({
      data: [
        { matchId: m.id, side: 'A', action: 'plus', createdAt: old },
        { matchId: live.id, side: 'A', action: 'plus', createdAt: old },
        { matchId: m.id, side: 'A', action: 'plus' },
      ],
    });
    await prisma.auditLog.createMany({
      data: [
        { establishmentId, action: 'x', entityType: 'T', summary: 'velho', createdAt: old },
        { establishmentId, action: 'x', entityType: 'T', summary: 'novo' },
      ],
    });
    const base = {
      establishmentId, channel: 'email' as const, templateKey: 't', to: 'a@b.c',
      payload: {}, scheduledFor: old,
    };
    await prisma.notificationOutbox.createMany({
      data: [
        { ...base, idempotencyKey: 'r1', status: 'sent', updatedAt: old },
        { ...base, idempotencyKey: 'r2', status: 'pending', updatedAt: old },
        { ...base, idempotencyKey: 'r3', status: 'sent' },
      ],
    });
    const r = await new RetentionService(prisma).purge();
    assert.equal(r.scoreEvents, 1, 'só o evento antigo da partida terminada');
    assert.equal(r.audit, 1);
    assert.equal(r.outbox, 1, 'pendente nunca é apagada');
    assert.equal(await prisma.scoreEvent.count(), 2);
    assert.equal(await prisma.notificationOutbox.count(), 2);
  });

  it('quadra com histórico é arquivada; sem histórico é apagada; FK protege o histórico', async () => {
    const courts = new CourtsService(prisma, audit as never, realtime as never);
    const past = new Date(Date.now() - 2 * 86_400_000);
    await prisma.booking.create({
      data: {
        establishmentId,
        courtId,
        customerName: 'X',
        customerPhone: '1',
        startsAt: past,
        endsAt: new Date(past.getTime() + 3_600_000),
        status: 'completed',
      },
    });
    const r1 = await courts.remove(establishmentId, courtId);
    assert.equal(r1.archived, true);
    assert.ok((await prisma.court.findUniqueOrThrow({ where: { id: courtId } })).archivedAt);
    assert.equal(await prisma.booking.count({ where: { courtId } }), 1, 'histórico preservado');
    assert.equal((await courts.list(establishmentId)).some((c) => c.id === courtId), false, 'some da lista');
    await assert.rejects(() => prisma.court.delete({ where: { id: courtId } }), /foreign key|Foreign key|P2003/);

    const empty = await prisma.court.create({ data: { name: 'Vazia', establishmentId } });
    const r2 = await courts.remove(establishmentId, empty.id);
    assert.equal(r2.archived, false);
    assert.equal(await prisma.court.count({ where: { id: empty.id } }), 0);
  });

  it('quadra arquivada não inicia horário', async () => {
    await prisma.court.update({ where: { id: courtId }, data: { archivedAt: new Date() } });
    const sessions = new SessionsService(
      prisma,
      courtState as never,
      audit as never,
      realtime as never,
      { rotateTokens: async () => {} } as never,
      { startMatch: async () => {} } as never,
      {} as never,
    );
    await assert.rejects(() => sessions.start(establishmentId, courtId, 60), /não encontrada/);
  });
});
