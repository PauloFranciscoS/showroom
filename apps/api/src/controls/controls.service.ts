import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { generateToken } from '../common/crypto.util';
import { claimKey, verifyClaimKey } from './claim-key';
import { MatchesService } from '../matches/matches.service';
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { WsEvents } from '@arenasport/shared';

const RESET_WINDOW_MS = 10_000;
const PENDING_CLAIM_MS = 60_000;
const HANDOFF_MS = 90_000;

const ALLOWED_COLORS = new Set([
  '#2f9e6b',
  '#c4890a',
  '#3b82f6',
  '#dc2626',
  '#7c3aed',
  '#0f766e',
  '#ea580c',
  '#e11d48',
]);

@Injectable()
export class ControlsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matches: MatchesService,
    private readonly courtState: CourtStateService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  async resolveToken(token: string) {
    const row = await this.prisma.controlToken.findUnique({
      where: { token },
      include: {
        slot: { include: { court: true } },
      },
    });
    if (!row || !row.active) {
      throw new HttpException(
        'Token inválido ou sessão encerrada. Escaneie o QR da TV novamente.',
        HttpStatus.GONE,
      );
    }
    return {
      token: row.token,
      side: row.slot.side as 'A' | 'B',
      courtId: row.slot.courtId,
      courtName: row.slot.court.name,
      slotId: row.slot.id,
      displayName: row.slot.displayName,
      color: row.slot.color,
      claimEpoch: row.slot.claimEpoch,
      claimed: Boolean(row.slot.displayName),
      pendingClaimId: row.slot.pendingClaimId,
      pendingClaimName: row.slot.pendingClaimName,
      pendingClaimColor: row.slot.pendingClaimColor,
      pendingClaimExpiresAt: row.slot.pendingClaimExpiresAt,
      handoffClaimId: row.slot.handoffClaimId,
      handoffEpoch: row.slot.handoffEpoch,
      handoffExpiresAt: row.slot.handoffExpiresAt,
    };
  }

  /** `id` só é devolvido a quem fez o pedido (prova: conhece o pendingClaimId). */
  private pendingPayload(
    info: {
      pendingClaimId: string | null;
      pendingClaimName: string | null;
      pendingClaimColor: string | null;
      pendingClaimExpiresAt: Date | null;
    },
    requesterClaimId?: string,
  ) {
    if (
      !info.pendingClaimId ||
      !info.pendingClaimName ||
      !info.pendingClaimExpiresAt ||
      info.pendingClaimExpiresAt.getTime() < Date.now()
    ) {
      return null;
    }
    return {
      id: requesterClaimId && requesterClaimId === info.pendingClaimId ? info.pendingClaimId : null,
      name: info.pendingClaimName,
      color: info.pendingClaimColor,
      expiresAt: info.pendingClaimExpiresAt.toISOString(),
    };
  }

  /** Handoff (com a chave de posse) só para o aparelho cujo pedido foi aprovado. */
  private handoffPayload(
    info: {
      slotId: string;
      handoffClaimId: string | null;
      handoffEpoch: number | null;
      handoffExpiresAt: Date | null;
      displayName: string | null;
      color: string | null;
    },
    requesterClaimId?: string,
  ) {
    if (
      !requesterClaimId ||
      requesterClaimId !== info.handoffClaimId ||
      !info.handoffClaimId ||
      info.handoffEpoch == null ||
      !info.handoffExpiresAt ||
      info.handoffExpiresAt.getTime() < Date.now()
    ) {
      return null;
    }
    return {
      id: info.handoffClaimId,
      claimEpoch: info.handoffEpoch,
      claimKey: claimKey(info.slotId, info.handoffEpoch),
      name: info.displayName,
      color: info.color,
      expiresAt: info.handoffExpiresAt.toISOString(),
    };
  }

  async getControlView(token: string, requesterClaimId?: string) {
    let info = await this.resolveToken(token);
    const now = Date.now();
    const clearPending =
      info.pendingClaimExpiresAt && info.pendingClaimExpiresAt.getTime() < now;
    const clearHandoff =
      info.handoffExpiresAt && info.handoffExpiresAt.getTime() < now;
    if (clearPending || clearHandoff) {
      await this.prisma.controlSlot.update({
        where: { id: info.slotId },
        data: {
          ...(clearPending
            ? {
                pendingClaimId: null,
                pendingClaimName: null,
                pendingClaimColor: null,
                pendingClaimExpiresAt: null,
              }
            : {}),
          ...(clearHandoff
            ? {
                handoffClaimId: null,
                handoffEpoch: null,
                handoffExpiresAt: null,
              }
            : {}),
        },
      });
      info = await this.resolveToken(token);
    }
    const snapshot = await this.courtState.buildSnapshot(info.courtId);
    return {
      side: info.side,
      courtId: info.courtId,
      courtName: info.courtName,
      displayName: info.displayName,
      color: info.color,
      claimEpoch: info.claimEpoch,
      claimed: info.claimed,
      pendingClaim: this.pendingPayload(info, requesterClaimId),
      handoff: this.handoffPayload(info, requesterClaimId),
      snapshot,
    };
  }

  private pickColor(color: string) {
    return ALLOWED_COLORS.has(color) ? color : '#2f9e6b';
  }

  async claimIdentity(token: string, name: string, color: string) {
    const info = await this.resolveToken(token);
    const cleanName = name.trim().slice(0, 40);
    if (cleanName.length < 2) {
      throw new BadRequestException('Informe um nome com pelo menos 2 caracteres');
    }
    const pick = this.pickColor(color);

    if (info.claimed) {
      const pendingClaimId = generateToken(12);
      const expiresAt = new Date(Date.now() + PENDING_CLAIM_MS);
      await this.prisma.controlSlot.update({
        where: { id: info.slotId },
        data: {
          pendingClaimId,
          pendingClaimName: cleanName,
          pendingClaimColor: pick,
          pendingClaimExpiresAt: expiresAt,
        },
      });
      // Sem `id`: quem conhece o pendingClaimId recebe o handoff (e a claimKey) — só o solicitante.
      const pending = {
        side: info.side,
        name: cleanName,
        color: pick,
        expiresAt: expiresAt.toISOString(),
        currentName: info.displayName,
      };
      this.realtime.emitToCourt(info.courtId, WsEvents.CONTROLS_CLAIM_REQUEST, pending);
      return {
        ok: false,
        pendingApproval: true,
        pendingClaimId,
        message: `Pedido enviado. Aguarde ${info.displayName || 'o aparelho ligado'} liberar o controlo ${info.side}.`,
        pendingClaim: {
          id: pendingClaimId,
          name: cleanName,
          color: pick,
          expiresAt: expiresAt.toISOString(),
        },
        side: info.side,
        courtName: info.courtName,
      };
    }

    return this.applyClaim(info.slotId, info.side, info.courtId, cleanName, pick, {
      replacedPrevious: false,
      previousName: null,
      handoffClaimId: null,
      expectedEpoch: info.claimEpoch,
      requireFree: true,
    });
  }

  async approveTransfer(token: string, claimEpoch?: number, key?: string) {
    const info = await this.assertClaimEpoch(token, claimEpoch, key);
    if (
      !info.pendingClaimId ||
      !info.pendingClaimName ||
      !info.pendingClaimExpiresAt ||
      info.pendingClaimExpiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException('Não há pedido de ligação pendente');
    }
    const pendingId = info.pendingClaimId;
    const name = info.pendingClaimName;
    const color = this.pickColor(info.pendingClaimColor || '#2f9e6b');
    const previousName = info.displayName;
    return this.applyClaim(info.slotId, info.side, info.courtId, name, color, {
      replacedPrevious: true,
      previousName,
      handoffClaimId: pendingId,
      expectedEpoch: info.claimEpoch,
      expectedPendingId: pendingId,
    });
  }

  /** Jogador sai voluntariamente; o lado fica livre para outro scanear o QR. */
  async disconnect(token: string, claimEpoch?: number, key?: string) {
    const info = await this.assertClaimEpoch(token, claimEpoch, key);
    if (!info.displayName) {
      throw new BadRequestException('Nenhum jogador ligado neste lado');
    }
    const res = await this.prisma.controlSlot.updateMany({
      where: { id: info.slotId, claimEpoch: info.claimEpoch },
      data: {
        displayName: null,
        color: null,
        claimEpoch: { increment: 1 },
        pendingClaimId: null,
        pendingClaimName: null,
        pendingClaimColor: null,
        pendingClaimExpiresAt: null,
        handoffClaimId: null,
        handoffEpoch: null,
        handoffExpiresAt: null,
      },
    });
    if (res.count !== 1) throw this.takenOver(info.side);
    const snapshot = await this.courtState.buildSnapshot(info.courtId);
    this.realtime.emitToCourt(info.courtId, WsEvents.STATE_UPDATE, snapshot);
    return { ok: true, snapshot };
  }

  async denyTransfer(token: string, claimEpoch?: number, key?: string) {
    const info = await this.assertClaimEpoch(token, claimEpoch, key);
    const res = await this.prisma.controlSlot.updateMany({
      where: { id: info.slotId, claimEpoch: info.claimEpoch },
      data: {
        pendingClaimId: null,
        pendingClaimName: null,
        pendingClaimColor: null,
        pendingClaimExpiresAt: null,
      },
    });
    if (res.count !== 1) throw this.takenOver(info.side);
    this.realtime.emitToCourt(info.courtId, WsEvents.CONTROLS_CLAIM_REQUEST, {
      side: info.side,
      denied: true,
    });
    return { ok: true, denied: true };
  }

  private async applyClaim(
    slotId: string,
    side: 'A' | 'B',
    courtId: string,
    cleanName: string,
    pick: string,
    opts: {
      replacedPrevious: boolean;
      previousName: string | null;
      handoffClaimId: string | null;
      /** O update só acontece se o slot ainda estiver neste epoch (sem TOCTOU). */
      expectedEpoch: number;
      expectedPendingId?: string;
      /** Claim direto: o lado tem de continuar livre. */
      requireFree?: boolean;
    },
  ) {
    const handoffExpiresAt = opts.handoffClaimId
      ? new Date(Date.now() + HANDOFF_MS)
      : null;
    const expectedPendingId = opts.expectedPendingId ?? null;
    const requireFree = opts.requireFree ?? false;

    // Um único UPDATE condicional: incrementa o epoch e grava o handoff com o epoch novo.
    const rows = await this.prisma.$queryRaw<Array<{ id: string; claimEpoch: number }>>`
      UPDATE "ControlSlot" SET
        "displayName" = ${cleanName},
        "color" = ${pick},
        "claimEpoch" = "claimEpoch" + 1,
        "pendingClaimId" = NULL,
        "pendingClaimName" = NULL,
        "pendingClaimColor" = NULL,
        "pendingClaimExpiresAt" = NULL,
        "handoffClaimId" = ${opts.handoffClaimId},
        "handoffEpoch" = CASE WHEN ${opts.handoffClaimId}::text IS NULL THEN NULL ELSE "claimEpoch" + 1 END,
        "handoffExpiresAt" = (${handoffExpiresAt}::timestamptz AT TIME ZONE 'UTC'),
        "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE id = ${slotId}
        AND "claimEpoch" = ${opts.expectedEpoch}
        AND (${expectedPendingId}::text IS NULL OR "pendingClaimId" = ${expectedPendingId})
        AND (${requireFree} = false OR "displayName" IS NULL)
      RETURNING id, "claimEpoch"`;
    if (!rows.length) {
      throw new ConflictException(
        requireFree
          ? `O controlo ${side} acabou de ser assumido por outra pessoa. Tente de novo para pedir a liberação.`
          : `O controlo ${side} mudou entretanto. Atualize a página.`,
      );
    }
    const slot = rows[0];

    const match = await this.prisma.match.findFirst({
      where: { courtId, status: { in: ['pending', 'active'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (match) {
      await this.prisma.match.update({
        where: { id: match.id },
        data: side === 'A' ? { sideALabel: cleanName } : { sideBLabel: cleanName },
      });
    }

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    if (opts.replacedPrevious) {
      this.realtime.emitToCourt(courtId, WsEvents.CONTROLS_REPLACED, {
        side,
        displayName: cleanName,
        previousName: opts.previousName,
      });
    }
    return {
      ok: true,
      pendingApproval: false,
      side,
      displayName: cleanName,
      color: pick,
      claimed: true,
      claimEpoch: slot.claimEpoch,
      // Entregue só a quem assumiu o lado; exigida nas ações seguintes.
      claimKey: opts.handoffClaimId ? undefined : claimKey(slot.id, slot.claimEpoch),
      replacedPrevious: opts.replacedPrevious,
      previousName: opts.previousName,
      snapshot,
    };
  }

  private takenOver(side: string) {
    return new ConflictException(
      `O controlo ${side} foi assumido por outro dispositivo. Este aparelho foi desligado. Escaneie o QR novamente.`,
    );
  }

  async assertClaimEpoch(token: string, claimEpoch?: number, key?: string) {
    const info = await this.resolveToken(token);
    if (
      claimEpoch === undefined ||
      claimEpoch === null ||
      claimEpoch !== info.claimEpoch ||
      !verifyClaimKey(info.slotId, info.claimEpoch, key)
    ) {
      throw new ConflictException(
        `O controlo ${info.side} foi assumido por outro dispositivo. Este aparelho foi desligado. Escaneie o QR novamente.`,
      );
    }
    return info;
  }

  async score(
    token: string,
    action: 'plus' | 'minus',
    idempotencyKey?: string,
    claimEpoch?: number,
    key?: string,
  ) {
    const info = await this.assertClaimEpoch(token, claimEpoch, key);
    const snapshot = await this.matches.applyScore(info.courtId, info.side, action, idempotencyKey, {
      slotId: info.slotId,
      claimEpoch: info.claimEpoch,
    });
    // Qualquer ponto cancela o reset dual pendente (só depois de o ponto entrar).
    const cleared = await this.prisma.resetIntent.deleteMany({
      where: { courtId: info.courtId },
    });
    if (cleared.count > 0) {
      this.realtime.emitToCourt(info.courtId, WsEvents.RESET_PENDING, {
        sideA: false,
        sideB: false,
        expiresAt: null,
      });
    }
    return snapshot;
  }

  async resetIntent(token: string, claimEpoch?: number, key?: string) {
    const info = await this.assertClaimEpoch(token, claimEpoch, key);
    const expiresAt = new Date(Date.now() + RESET_WINDOW_MS);

    let intent = await this.prisma.resetIntent.findUnique({ where: { courtId: info.courtId } });
    if (!intent || intent.expiresAt < new Date()) {
      intent = await this.prisma.resetIntent.upsert({
        where: { courtId: info.courtId },
        create: {
          courtId: info.courtId,
          sideA: info.side === 'A',
          sideB: info.side === 'B',
          expiresAt,
        },
        update: {
          sideA: info.side === 'A',
          sideB: info.side === 'B',
          expiresAt,
        },
      });
    } else {
      intent = await this.prisma.resetIntent.update({
        where: { courtId: info.courtId },
        data: {
          sideA: info.side === 'A' ? true : intent.sideA,
          sideB: info.side === 'B' ? true : intent.sideB,
          expiresAt: intent.expiresAt,
        },
      });
    }

    if (intent.sideA && intent.sideB && intent.expiresAt >= new Date()) {
      await this.matches.resetMatch(info.courtId);
      await this.prisma.resetIntent.delete({ where: { courtId: info.courtId } });
      const snapshot = await this.courtState.buildSnapshot(info.courtId);
      this.realtime.emitToCourt(info.courtId, WsEvents.STATE_UPDATE, snapshot);
      return { reset: true, snapshot };
    }

    const snapshot = await this.courtState.buildSnapshot(info.courtId);
    this.realtime.emitToCourt(info.courtId, WsEvents.RESET_PENDING, snapshot.resetPending);
    this.realtime.emitToCourt(info.courtId, WsEvents.STATE_UPDATE, snapshot);
    return { reset: false, waitingFor: intent.sideA ? (intent.sideB ? null : 'B') : 'A', snapshot };
  }

  async rotateTokens(courtId: string, sessionId?: string) {
    const slots = await this.prisma.controlSlot.findMany({ where: { courtId } });
    if (slots.length === 0) {
      throw new BadRequestException('Quadra sem control slots');
    }

    await this.prisma.controlToken.updateMany({
      where: { slotId: { in: slots.map((s) => s.id) }, active: true },
      data: { active: false, revokedAt: new Date() },
    });

    await this.prisma.controlSlot.updateMany({
      where: { courtId },
      data: {
        displayName: null,
        color: null,
        claimEpoch: 0,
        pendingClaimId: null,
        pendingClaimName: null,
        pendingClaimColor: null,
        pendingClaimExpiresAt: null,
        handoffClaimId: null,
        handoffEpoch: null,
        handoffExpiresAt: null,
      },
    });

    const created: Record<string, string> = {};
    for (const slot of slots) {
      const token = generateToken(16);
      await this.prisma.controlToken.create({
        data: {
          slotId: slot.id,
          token,
          active: true,
          sessionId: sessionId ?? null,
        },
      });
      created[slot.side] = token;
    }

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.CONTROLS_ROTATED, snapshot.controls);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);

    return created;
  }
}
