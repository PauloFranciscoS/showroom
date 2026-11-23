import { Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { DEFAULT_LAYOUT, WsEvents, type DisplayLayoutConfig } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { asJson } from '../common/json.util';

@Injectable()
export class LayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtState: CourtStateService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  async get(establishmentId: string, courtId: string) {
    await this.assertCourt(establishmentId, courtId);
    const layout = await this.prisma.displayLayout.findUnique({ where: { courtId } });
    return layout?.config ? asJson<DisplayLayoutConfig>(layout.config) : DEFAULT_LAYOUT;
  }

  async update(establishmentId: string, courtId: string, config: DisplayLayoutConfig) {
    await this.assertCourt(establishmentId, courtId);
    await this.prisma.displayLayout.upsert({
      where: { courtId },
      create: { courtId, config: config as object },
      update: { config: config as object },
    });
    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.LAYOUT_CHANGED, snapshot.layout);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }

  async listTicker(establishmentId: string, courtId: string) {
    await this.assertCourt(establishmentId, courtId);
    return this.prisma.tickerItem.findMany({
      where: { courtId },
      orderBy: { order: 'asc' },
    });
  }

  async upsertTicker(
    establishmentId: string,
    courtId: string,
    items: Array<{ id?: string; text: string; order: number; active?: boolean }>,
  ) {
    await this.assertCourt(establishmentId, courtId);
    await this.prisma.tickerItem.deleteMany({ where: { courtId } });
    if (items.length) {
      await this.prisma.tickerItem.createMany({
        data: items.map((i, idx) => ({
          courtId,
          text: i.text,
          order: i.order ?? idx,
          active: i.active !== false,
        })),
      });
    }
    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }

  private async assertCourt(establishmentId: string, courtId: string) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId, archivedAt: null } });
    if (!court) throw new NotFoundException('Quadra não encontrada');
  }
}
