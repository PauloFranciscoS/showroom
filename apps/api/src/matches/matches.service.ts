import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import {
  applyMinus,
  applyPlus,
  createInitialScore,
  resetScore,
  type ControlSide,
  type GameTypeRules,
  type MatchScoreState,
  WsEvents,
} from '@arenasport/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { asJson } from '../common/json.util';

@Injectable()
export class MatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtState: CourtStateService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  async startMatch(
    establishmentId: string,
    courtId: string,
    data: { gameTypeId?: string; sideALabel?: string; sideBLabel?: string; sessionId?: string },
  ) {
    const court = await this.prisma.court.findFirst({
      where: { id: courtId, establishmentId, archivedAt: null },
    });
    if (!court) throw new NotFoundException('Quadra não encontrada');

    const gameTypeId = data.gameTypeId || court.defaultGameTypeId;
    if (!gameTypeId) throw new BadRequestException('Informe um tipo de jogo');

    const gameType = await this.prisma.gameType.findFirst({
      where: { id: gameTypeId, establishmentId, archivedAt: null },
    });
    if (!gameType) throw new NotFoundException('Tipo de jogo não encontrado');

    await this.prisma.match.updateMany({
      where: { courtId, status: { in: ['pending', 'active'] } },
      data: { status: 'finished' },
    });

    const rules = asJson<GameTypeRules>(gameType.rules);
    const score = createInitialScore(rules);

    const match = await this.prisma.match.create({
      data: {
        courtId,
        sessionId: data.sessionId,
        gameTypeId,
        status: 'active',
        sideALabel: data.sideALabel || 'Lado A',
        sideBLabel: data.sideBLabel || 'Lado B',
        score: score as object,
      },
      include: { gameType: true },
    });

    await this.prisma.court.update({
      where: { id: courtId },
      data: { status: 'active' },
    });

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return match;
  }

  /**
   * Aplica +/− com o Match bloqueado (SELECT … FOR UPDATE): cliques simultâneos
   * de A e B são serializados e nenhum ponto se perde. O ScoreEvent (chave de
   * idempotência única) é gravado ANTES do placar — um retry com a mesma chave
   * não volta a pontuar nem deixa a transação abortada.
   */
  async applyScore(
    courtId: string,
    side: ControlSide,
    action: 'plus' | 'minus',
    idempotencyKey?: string,
    /** Controlo que pontua: o epoch é revalidado dentro da transação (take-over concorrente). */
    guard?: { slotId: string; claimEpoch: number },
  ) {
    let applied = false;
    try {
      applied = await this.prisma.$transaction(async (tx) => {
        const match = await lockActiveMatch(tx, courtId);
        if (!match) throw new BadRequestException('Nenhuma partida ativa nesta quadra');

        if (guard) {
          const slot = await tx.$queryRaw<Array<{ claimEpoch: number }>>`
            SELECT "claimEpoch" FROM "ControlSlot" WHERE id = ${guard.slotId} FOR SHARE`;
          if (slot[0]?.claimEpoch !== guard.claimEpoch) {
            throw new ConflictException(
              'O controlo foi assumido por outro dispositivo. Este aparelho foi desligado. Escaneie o QR novamente.',
            );
          }
        }

        if (idempotencyKey) {
          const existing = await tx.scoreEvent.findUnique({ where: { idempotencyKey } });
          if (existing) return false;
        }

        const rules = asJson<GameTypeRules>(match.gameType.rules);
        const current = asJson<MatchScoreState>(match.score);
        const score = action === 'plus' ? applyPlus(current, side, rules) : applyMinus(current, side, rules);

        await tx.scoreEvent.create({
          data: {
            matchId: match.id,
            side,
            action,
            idempotencyKey: idempotencyKey || null,
            payload: score as object,
          },
        });
        await tx.match.update({
          where: { id: match.id },
          data: {
            score: score as object,
            status: score.finished ? 'finished' : 'active',
          },
        });
        return true;
      });
    } catch (e) {
      // Mesma chave noutra transação concorrente: o ponto já foi contado uma vez.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }

    const snapshot = await this.courtState.buildSnapshot(courtId);
    if (applied) {
      this.realtime.emitToCourt(courtId, WsEvents.SCORE_CHANGED, snapshot.match);
      this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    }
    return snapshot;
  }

  async resetMatch(courtId: string) {
    await this.prisma.$transaction(async (tx) => {
      const match = await lockActiveMatch(tx, courtId, ['pending', 'active']);
      if (!match) throw new BadRequestException('Nenhuma partida para resetar');
      const rules = asJson<GameTypeRules>(match.gameType.rules);
      const score = resetScore(rules);
      await tx.scoreEvent.create({
        data: { matchId: match.id, side: 'A', action: 'reset', payload: score as object },
      });
      await tx.match.update({
        where: { id: match.id },
        data: { score: score as object, status: 'active' },
      });
    });

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.SCORE_CHANGED, snapshot.match);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }

  async finishMatch(establishmentId: string, courtId: string) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId } });
    if (!court) throw new NotFoundException('Quadra não encontrada');
    await this.prisma.match.updateMany({
      where: { courtId, status: { in: ['pending', 'active'] } },
      data: { status: 'finished' },
    });
    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }
}

type LockedMatch = Prisma.MatchGetPayload<{ include: { gameType: true } }>;

/** Bloqueia a partida corrente da quadra até ao fim da transação. */
async function lockActiveMatch(
  tx: Prisma.TransactionClient,
  courtId: string,
  statuses: Array<'pending' | 'active'> = ['active'],
): Promise<LockedMatch | null> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Match"
    WHERE "courtId" = ${courtId} AND status::text = ANY(${statuses})
    ORDER BY "createdAt" DESC
    LIMIT 1
    FOR UPDATE`;
  if (!rows.length) return null;
  return tx.match.findUnique({ where: { id: rows[0].id }, include: { gameType: true } });
}
