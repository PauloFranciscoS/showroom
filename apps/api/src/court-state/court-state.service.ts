import { openConfig } from '../common/secret-box';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_LAYOUT,
  type CourtStateSnapshot,
  type DisplayLayoutConfig,
  type GameTypeRules,
  type MatchScoreState,
} from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PlaylistsService } from '../playlists/playlists.service';
import { asJson } from '../common/json.util';
import { playableAssetUrl, type PlaybackConfig } from '../media/playback-url';
import { parseBroadcastTickerMessage } from '../common/broadcast-ticker.util';

@Injectable()
export class CourtStateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playlists: PlaylistsService,
  ) {}

  private controlBaseUrl() {
    return process.env.CONTROL_BASE_URL || 'http://localhost:3003';
  }

  private async resolvePresentation(
    courtId: string,
    session: { status: string } | null,
    match: { status: string } | null,
    sessionGraceMin: number,
    preGameLeadMin: number,
  ) {
    if (session?.status === 'active' || session?.status === 'paused') {
      return { presentationMode: 'match' as const, nextBooking: null };
    }
    if (match && (match.status === 'active' || match.status === 'pending')) {
      return { presentationMode: 'match' as const, nextBooking: null };
    }

    const now = Date.now();
    const graceMs = Math.max(0, sessionGraceMin) * 60_000;
    const leadMs = Math.max(0, preGameLeadMin) * 60_000;

    const booking = await this.prisma.booking.findFirst({
      where: {
        courtId,
        status: { in: ['scheduled', 'checked_in'] },
        courtSessionId: null,
        endsAt: { gt: new Date(now - graceMs) },
        startsAt: { lte: new Date(now + leadMs) },
      },
      orderBy: { startsAt: 'asc' },
      select: { startsAt: true, endsAt: true, customerName: true },
    });

    if (booking) {
      return {
        presentationMode: 'match' as const,
        nextBooking: {
          startsAt: booking.startsAt.toISOString(),
          endsAt: booking.endsAt.toISOString(),
          customerName: booking.customerName,
        },
      };
    }

    return { presentationMode: 'broadcast' as const, nextBooking: null };
  }

  async buildSnapshot(courtId: string): Promise<CourtStateSnapshot> {
    const court = await this.prisma.court.findUnique({
      where: { id: courtId },
      include: {
        tvDevice: true,
        defaultGameType: true,
        layout: true,
        tickerItems: { where: { active: true }, orderBy: { order: 'asc' } },
        mediaAsset: true,
        playlist: true,
        controlSlots: {
          include: {
            tokens: { where: { active: true }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        sessions: {
          where: { status: { in: ['active', 'paused', 'scheduled'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        matches: {
          where: { status: { in: ['pending', 'active'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { gameType: true },
        },
      },
    });
    if (!court) throw new NotFoundException('Quadra não encontrada');

    const reset = await this.prisma.resetIntent.findUnique({ where: { courtId } });
    const session = court.sessions[0] ?? null;
    const match = court.matches[0] ?? null;
    const layout = court.layout?.config
      ? asJson<DisplayLayoutConfig>(court.layout.config)
      : DEFAULT_LAYOUT;

    const slotA = court.controlSlots.find((s) => s.side === 'A');
    const slotB = court.controlSlots.find((s) => s.side === 'B');
    const tokenA = slotA?.tokens[0];
    const tokenB = slotB?.tokens[0];

    const gameType = match?.gameType || court.defaultGameType;

    let sessionBooking: { customerName: string } | null = null;
    if (session?.id) {
      const booking = await this.prisma.booking.findFirst({
        where: { courtSessionId: session.id },
        select: { customerName: true },
      });
      if (booking?.customerName?.trim()) {
        sessionBooking = { customerName: booking.customerName.trim() };
      }
    }

    const reservedName = sessionBooking?.customerName;
    let sideALabel = match?.sideALabel || 'Lado A';
    let sideBLabel = match?.sideBLabel || 'Lado B';
    if (reservedName && !slotA?.displayName && sideALabel === reservedName) {
      sideALabel = 'Lado A';
    }
    if (reservedName && !slotB?.displayName && sideBLabel === reservedName) {
      sideBLabel = 'Lado B';
    }
    const labelA = slotA?.displayName || sideALabel;
    const labelB = slotB?.displayName || sideBLabel;

    const est = await this.prisma.establishment.findUnique({
      where: { id: court.establishmentId },
      select: {
        mediaConfig: true,
        sessionGraceMin: true,
        preGameLeadMin: true,
        defaultPlaylistId: true,
      },
    });
    const { presentationMode, nextBooking } = await this.resolvePresentation(
      court.id,
      session,
      match,
      est?.sessionGraceMin ?? 5,
      est?.preGameLeadMin ?? 15,
    );
    const mediaCfg = est?.mediaConfig ? openConfig('mediaConfig', asJson<PlaybackConfig>(est.mediaConfig)) : null;

    let playlistForMedia = court.playlist;
    let playlistIdForMedia = court.playlistId;
    if (!court.playlistId && !court.mediaAssetId && est?.defaultPlaylistId) {
      playlistIdForMedia = est.defaultPlaylistId;
      if (!playlistForMedia || playlistForMedia.id !== est.defaultPlaylistId) {
        playlistForMedia = await this.prisma.playlist.findFirst({
          where: { id: est.defaultPlaylistId, establishmentId: court.establishmentId },
        });
      }
    }

    const mediaUrl = playlistIdForMedia
      ? null
      : court.mediaAsset
        ? playableAssetUrl(court.mediaAsset, mediaCfg)
        : null;

    return {
      courtId: court.id,
      courtName: court.name,
      status: court.status,
      connectionStatus: court.tvDevice?.connectionStatus || 'offline',
      presentationMode,
      nextBooking,
      sessionBooking,
      gameType: gameType
        ? {
            id: gameType.id,
            name: gameType.name,
            rules: asJson<GameTypeRules>(gameType.rules),
          }
        : null,
      match: match
        ? {
            id: match.id,
            status: match.status,
            score: asJson<MatchScoreState>(match.score),
            sideALabel: labelA,
            sideBLabel: labelB,
            sideAColor: slotA?.color ?? null,
            sideBColor: slotB?.color ?? null,
          }
        : null,
      session: session
        ? {
            id: session.id,
            status: session.status,
            startedAt: session.startedAt?.toISOString() ?? null,
            endsAt: session.endsAt?.toISOString() ?? null,
            pausedRemainingMs: session.pausedRemainingMs,
          }
        : null,
      layout,
      ticker: (() => {
        const courtTicker = court.tickerItems.map((t) => ({
          id: t.id,
          text: t.text,
          order: t.order,
          active: t.active,
        }));
        if (presentationMode === 'broadcast') {
          const playlistTicker = parseBroadcastTickerMessage(playlistForMedia?.tickerMessage);
          if (playlistTicker.length) return playlistTicker;
        }
        return courtTicker;
      })(),
      mediaUrl,
      mediaPlaylist: playlistIdForMedia
        ? await this.playlists.resolveItems(court.establishmentId, playlistForMedia?.items)
        : null,
      controls: {
        A: {
          token: tokenA?.token || '',
          url: tokenA ? `${this.controlBaseUrl()}/c/${tokenA.token}` : '',
          displayName: slotA?.displayName ?? null,
          color: slotA?.color ?? null,
          claimed: Boolean(slotA?.displayName),
        },
        B: {
          token: tokenB?.token || '',
          url: tokenB ? `${this.controlBaseUrl()}/c/${tokenB.token}` : '',
          displayName: slotB?.displayName ?? null,
          color: slotB?.color ?? null,
          claimed: Boolean(slotB?.displayName),
        },
      },
      resetPending: {
        sideA: reset?.sideA ?? false,
        sideB: reset?.sideB ?? false,
        expiresAt: reset?.expiresAt?.toISOString() ?? null,
      },
      serverTime: new Date().toISOString(),
    };
  }
}
