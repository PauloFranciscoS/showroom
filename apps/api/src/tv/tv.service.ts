import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { generatePairingCode, generateToken } from '../common/crypto.util';
import { pairingSecret, verifyPairingSecret } from './pairing-secret';

export const PAIRING_CODE_LENGTH = 6;
const PAIRING_REPLAY_MS = 5 * 60_000;
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class TvService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtState: CourtStateService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  async createPairingCode() {
    // limpa expirados
    await this.prisma.pairingRequest.deleteMany({
      where: { expiresAt: { lt: new Date() }, consumedAt: null },
    });

    let code = generatePairingCode(PAIRING_CODE_LENGTH);
    for (let i = 0; i < 5; i++) {
      const exists = await this.prisma.pairingRequest.findUnique({ where: { code } });
      if (!exists) break;
      code = generatePairingCode(PAIRING_CODE_LENGTH);
    }

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const req = await this.prisma.pairingRequest.create({
      data: { code, expiresAt },
    });
    return {
      code: req.code,
      expiresAt: req.expiresAt.toISOString(),
      // Só a TV que pediu o código recebe o segredo para entrar na sala de pareamento.
      secret: pairingSecret(req.code, req.expiresAt),
    };
  }

  /**
   * Valida código + segredo antes de deixar um socket esperar pelo deviceToken.
   * Se o admin já vinculou enquanto a TV estava sem ligação (evento `paired` perdido),
   * devolve o token de novo — só a quem tem o segredo e até PAIRING_REPLAY_MS depois.
   */
  async joinPairing(
    code: string,
    secret: string,
  ): Promise<
    | { status: 'invalid' }
    | { status: 'waiting' }
    | { status: 'replay'; kind: 'court' | 'display'; deviceToken: string }
  > {
    const pairing = await this.prisma.pairingRequest.findUnique({ where: { code: code.toUpperCase() } });
    if (!pairing || !verifyPairingSecret(pairing.code, pairing.expiresAt, secret)) {
      return { status: 'invalid' };
    }
    if (!pairing.consumedAt) {
      return pairing.expiresAt < new Date() ? { status: 'invalid' } : { status: 'waiting' };
    }
    if (Date.now() - pairing.consumedAt.getTime() > PAIRING_REPLAY_MS) return { status: 'invalid' };
    const tv = await this.prisma.tvDevice.findUnique({
      where: { pairingCode: pairing.code },
      select: { deviceToken: true },
    });
    if (tv?.deviceToken) return { status: 'replay', kind: 'court', deviceToken: tv.deviceToken };
    const display = await this.prisma.displayScreen.findFirst({
      where: { pairingCode: pairing.code },
      select: { deviceToken: true },
    });
    if (display?.deviceToken) return { status: 'replay', kind: 'display', deviceToken: display.deviceToken };
    return { status: 'invalid' };
  }

  async pairCourt(establishmentId: string, courtId: string, code: string) {
    const court = await this.prisma.court.findFirst({
      where: { id: courtId, establishmentId, archivedAt: null },
      include: { controlSlots: true },
    });
    if (!court) throw new NotFoundException('Quadra não encontrada');

    const pairing = await this.prisma.pairingRequest.findUnique({ where: { code: code.toUpperCase() } });
    if (!pairing || pairing.consumedAt || pairing.expiresAt < new Date()) {
      throw new BadRequestException('Código de pareamento inválido ou expirado');
    }

    const deviceToken = generateToken(32);

    const previous = await this.prisma.tvDevice.findUnique({ where: { courtId } });
    if (previous?.deviceToken && previous.deviceToken !== deviceToken) {
      await this.realtime.revokeDeviceToken(previous.deviceToken);
    }

    // substitui TV anterior se existir
    await this.prisma.tvDevice.upsert({
      where: { courtId },
      create: {
        courtId,
        deviceToken,
        pairingCode: code.toUpperCase(),
        connectionStatus: 'offline',
      },
      update: {
        deviceToken,
        pairingCode: code.toUpperCase(),
        connectionStatus: 'offline',
        lastSeenAt: null,
      },
    });

    if (court.controlSlots.length === 0) {
      await this.prisma.controlSlot.createMany({
        data: [
          { courtId, side: 'A' },
          { courtId, side: 'B' },
        ],
      });
    }

    // garante tokens ativos
    const slots = await this.prisma.controlSlot.findMany({ where: { courtId } });
    for (const slot of slots) {
      const active = await this.prisma.controlToken.findFirst({
        where: { slotId: slot.id, active: true },
      });
      if (!active) {
        await this.prisma.controlToken.create({
          data: { slotId: slot.id, token: generateToken(16), active: true },
        });
      }
    }

    await this.prisma.pairingRequest.update({
      where: { id: pairing.id },
      data: { consumedAt: new Date() },
    });

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitPaired(code.toUpperCase(), {
      kind: 'court',
      deviceToken,
      courtId,
      courtName: court.name,
      snapshot,
    });

    return { ok: true, courtId, deviceToken };
  }

  async unpair(establishmentId: string, courtId: string) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId } });
    if (!court) throw new NotFoundException('Quadra não encontrada');
    const device = await this.prisma.tvDevice.findUnique({ where: { courtId } });
    if (device?.deviceToken) {
      await this.realtime.revokeDeviceToken(device.deviceToken);
    }
    await this.prisma.tvDevice.deleteMany({ where: { courtId } });
    return { ok: true };
  }

  async isKnownDeviceToken(deviceToken: string) {
    const tv = await this.prisma.tvDevice.findUnique({ where: { deviceToken } });
    if (tv) return true;
    const display = await this.prisma.displayScreen.findFirst({
      where: { deviceToken },
      select: { id: true },
    });
    return Boolean(display);
  }

  async authByToken(deviceToken: string) {
    const device = await this.prisma.tvDevice.findUnique({
      where: { deviceToken },
      include: { court: true },
    });
    if (!device) throw new NotFoundException('TV não vinculada');
    await this.prisma.tvDevice.update({
      where: { id: device.id },
      data: { connectionStatus: 'online', lastSeenAt: new Date() },
    });
    const snapshot = await this.courtState.buildSnapshot(device.courtId);
    return { courtId: device.courtId, courtName: device.court.name, snapshot };
  }

  async heartbeat(deviceToken: string) {
    const device = await this.prisma.tvDevice.findUnique({ where: { deviceToken } });
    if (!device) throw new NotFoundException('TV não vinculada');
    await this.prisma.tvDevice.update({
      where: { id: device.id },
      data: { connectionStatus: 'online', lastSeenAt: new Date() },
    });
    const snapshot = await this.courtState.buildSnapshot(device.courtId);
    return {
      ok: true,
      courtId: device.courtId,
      serverTime: new Date().toISOString(),
      snapshot,
    };
  }

  async markOffline(deviceToken: string) {
    await this.prisma.tvDevice.updateMany({
      where: { deviceToken },
      data: { connectionStatus: 'offline' },
    });
  }

  async listStatus(establishmentId: string) {
    return this.prisma.court.findMany({
      where: { establishmentId, archivedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        tvDevice: {
          select: {
            connectionStatus: true,
            lastSeenAt: true,
            pairingCode: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }
}
