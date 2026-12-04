import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject, Logger, forwardRef } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { WsEvents } from '@arenasport/shared';
import { TvService } from '../tv/tv.service';
import { CourtStateService } from '../court-state/court-state.service';
import { corsOrigins, jwtSecret } from '../config/env';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { SESSION_COOKIE, readCookie } from '../auth/session-cookie';

export const ADMIN_JOIN = 'admin:join';
export const ADMIN_COURT_CHANGED = 'admin:court-changed';

const tokenRoom = (deviceToken: string) => `tv-token:${deviceToken}`;

type TvSocket = Socket & { data: { deviceToken?: string; courtId?: string; pairingCode?: string } };

@WebSocketGateway({
  // Mesma allowlist do REST (CORS_ORIGIN), avaliada a cada handshake.
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) =>
      cb(null, !origin || corsOrigins().includes(origin)),
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    @Inject(forwardRef(() => TvService))
    private readonly tv: TvService,
    private readonly courtState: CourtStateService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** courtId → establishmentId (a quadra não muda de estabelecimento). */
  private readonly courtEstablishment = new Map<string, string>();

  handleConnection(client: TvSocket) {
    this.logger.log(`socket connected ${client.id}`);
  }

  async handleDisconnect(client: TvSocket) {
    this.logger.log(`socket disconnected ${client.id}`);
    if (client.data.deviceToken) {
      await this.tv.markOffline(client.data.deviceToken);
    }
  }

  @SubscribeMessage(WsEvents.PAIRING_JOIN)
  async onPairingJoin(
    @ConnectedSocket() client: TvSocket,
    @MessageBody() body: { code: string; secret?: string },
  ) {
    const code = String(body?.code || '').toUpperCase().slice(0, 16);
    const secret = String(body?.secret || '');
    // Sem o segredo emitido junto com o código, ninguém escuta a entrega do deviceToken.
    const state = code ? await this.tv.joinPairing(code, secret) : { status: 'invalid' as const };
    if (state.status === 'invalid') {
      return { ok: false, message: 'Código de pareamento inválido ou expirado' };
    }
    if (state.status === 'replay') {
      return { ok: true, replay: { kind: state.kind, deviceToken: state.deviceToken } };
    }
    client.data.pairingCode = code;
    await client.join(`pairing:${code}`);
    return { ok: true, room: `pairing:${code}` };
  }

  @SubscribeMessage(WsEvents.TV_AUTH)
  async onTvAuth(
    @ConnectedSocket() client: TvSocket,
    @MessageBody() body: { deviceToken: string },
  ) {
    try {
      const auth = await this.tv.authByToken(body.deviceToken);
      client.data.deviceToken = body.deviceToken;
      client.data.courtId = auth.courtId;
      await client.join(`court:${auth.courtId}`);
      await client.join(tokenRoom(body.deviceToken));
      return { ok: true, ...auth };
    } catch (e) {
      client.emit(WsEvents.ERROR, { message: 'Falha na autenticação da TV' });
      return { ok: false };
    }
  }

  @SubscribeMessage(WsEvents.TV_REGISTER)
  async onTvRegister(
    @ConnectedSocket() client: TvSocket,
    @MessageBody() body: { deviceToken: string },
  ) {
    const token = body?.deviceToken?.trim();
    if (!token) return { ok: false };
    if (!(await this.tv.isKnownDeviceToken(token))) return { ok: false };
    await client.join(tokenRoom(token));
    client.data.deviceToken = token;
    const screen = await this.prisma.displayScreen.findUnique({
      where: { deviceToken: token },
      select: { establishmentId: true },
    });
    if (screen) {
      await client.join(`est:${screen.establishmentId}`);
    }
    return { ok: true };
  }

  @SubscribeMessage(WsEvents.TV_HEARTBEAT)
  async onHeartbeat(
    @ConnectedSocket() client: TvSocket,
    @MessageBody() body: { deviceToken: string },
  ) {
    const token = body?.deviceToken || client.data.deviceToken;
    if (!token) return { ok: false };
    try {
      return await this.tv.heartbeat(token);
    } catch {
      return { ok: false, revoked: true };
    }
  }

  @SubscribeMessage(WsEvents.STATE_SYNC)
  async onStateSync(@ConnectedSocket() client: TvSocket) {
    const courtId = client.data.courtId;
    if (!courtId) return { ok: false };
    const snapshot = await this.courtState.buildSnapshot(courtId);
    client.emit(WsEvents.STATE_UPDATE, snapshot);
    return { ok: true, snapshot };
  }

  emitPaired(code: string, payload: unknown) {
    this.server.to(`pairing:${code}`).emit(WsEvents.PAIRED, payload);
  }

  emitDisplayRefresh(establishmentId: string) {
    this.server.to(`est:${establishmentId}`).emit('display:refresh');
  }

  /** Desvincula TVs ainda ligadas (socket + estado no cliente). */
  async revokeDeviceToken(deviceToken: string) {
    const room = tokenRoom(deviceToken);
    this.server.to(room).emit(WsEvents.TV_UNPAIRED, { reason: 'unpaired' });
    const sockets = await this.server.in(room).fetchSockets();
    for (const remote of sockets) {
      const s = remote as unknown as TvSocket;
      const courtId = s.data.courtId;
      if (courtId) await s.leave(`court:${courtId}`);
      s.data.deviceToken = undefined;
      s.data.courtId = undefined;
      s.disconnect(true);
    }
  }

  emitToCourt(courtId: string, event: string, payload: unknown) {
    this.server.to(`court:${courtId}`).emit(event, payload);
    // Painel admin: só um aviso leve (o admin recarrega pela API, com as permissões dele).
    void this.notifyAdmins(courtId, event);
  }

  /**
   * Painel em tempo real: o admin entra na sala `est:{id}` com a sessão (cookie HttpOnly
   * enviado no handshake, ou token no corpo para clientes de API).
   */
  @SubscribeMessage(ADMIN_JOIN)
  async onAdminJoin(@ConnectedSocket() client: TvSocket, @MessageBody() body: { token?: string } | undefined) {
    try {
      const bodyToken = typeof body?.token === 'string' && body.token ? body.token : null;
      const cookieToken = readCookie({ headers: client.handshake.headers }, SESSION_COOKIE);
      // Sessão por cookie: só a partir das origens do painel (anti cross-site WebSocket hijacking).
      if (!bodyToken) {
        const origin = client.handshake.headers.origin;
        if (origin && !corsOrigins().includes(origin)) return { ok: false };
      }
      const token = bodyToken || cookieToken;
      if (!token) return { ok: false };
      const payload = await this.jwt.verifyAsync<{ sub: string; tv?: number; exp?: number }>(token, {
        secret: jwtSecret(),
      });
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { establishmentId: true, tokenVersion: true },
      });
      if (!user || user.tokenVersion !== (payload.tv ?? 0)) return { ok: false };
      // Uma sala de estabelecimento por socket (troca de conta no mesmo separador).
      for (const room of client.rooms) {
        if (room.startsWith('est:')) await client.leave(room);
      }
      await client.join(`est:${user.establishmentId}`);
      // Quando o token expira, o socket sai (o painel volta a fazer join após novo login).
      if (payload.exp) {
        const ms = payload.exp * 1000 - Date.now();
        const timer = setTimeout(() => client.disconnect(true), Math.max(0, Math.min(ms, 2_147_000_000)));
        client.once('disconnect', () => clearTimeout(timer));
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  private async notifyAdmins(courtId: string, event: string) {
    try {
      let est = this.courtEstablishment.get(courtId);
      if (!est) {
        const court = await this.prisma.court.findUnique({ where: { id: courtId }, select: { establishmentId: true } });
        if (!court) return;
        est = court.establishmentId;
        this.courtEstablishment.set(courtId, est);
      }
      this.server.to(`est:${est}`).emit(ADMIN_COURT_CHANGED, { courtId, event });
    } catch (e) {
      this.logger.warn(`notifyAdmins ${courtId}: ${e instanceof Error ? e.message : e}`);
    }
  }
}
