import { openConfig, sealConfig } from '../common/secret-box';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asJson } from '../common/json.util';
import { OpenWaClient } from './openwa.client';

export type WhatsappConfig = {
  provider?: 'openwa' | 'meta' | 'log';
  baseUrl?: string;
  apiKey?: string;
  sessionId?: string;
  sessionName?: string;
  reminderEnabled?: boolean;
  feedbackEnabled?: boolean;
  reminderText?: string;
  feedbackText?: string;
};

@Injectable()
export class WhatsappService {
  constructor(private readonly prisma: PrismaService) {}

  async getConfig(establishmentId: string): Promise<WhatsappConfig> {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { whatsappConfig: true },
    });
    return (est?.whatsappConfig ? openConfig('whatsappConfig', asJson<WhatsappConfig>(est.whatsappConfig)) : {}) || {};
  }

  private async saveConfig(establishmentId: string, next: WhatsappConfig) {
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { whatsappConfig: sealConfig('whatsappConfig', next) as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  private client(cfg: WhatsappConfig) {
    try {
      return OpenWaClient.fromConfig(cfg);
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : 'OpenWA não configurado');
    }
  }

  async ensureSession(establishmentId: string) {
    const cfg = await this.getConfig(establishmentId);
    const client = this.client(cfg);
    if (cfg.sessionId) {
      try {
        const s = await client.getSession(cfg.sessionId);
        return { cfg, session: s, sessionId: cfg.sessionId };
      } catch {
        /* recreate */
      }
    }
    const name = cfg.sessionName || 'arenasport';
    const created = await client.createSession(name);
    const sessionId = created.id || created.sessionId;
    if (!sessionId) throw new BadRequestException('OpenWA não devolveu sessionId');
    const next = { ...cfg, provider: 'openwa' as const, sessionId, sessionName: name };
    await this.saveConfig(establishmentId, next);
    return { cfg: next, session: created, sessionId };
  }

  async startAndQr(establishmentId: string) {
    const { cfg, sessionId } = await this.ensureSession(establishmentId);
    const client = this.client(cfg);
    try {
      await client.startSession(sessionId);
    } catch {
      /* already started */
    }
    const qrPayload = await client.getQr(sessionId);
    const qr =
      qrPayload.qr ||
      qrPayload.data ||
      qrPayload.image ||
      (typeof qrPayload === 'object' ? JSON.stringify(qrPayload) : '');
    let status = 'qr';
    try {
      const s = await client.getSession(sessionId);
      status = s.status || s.state || status;
    } catch {
      /* ignore */
    }
    return { sessionId, status, qr };
  }

  async status(establishmentId: string) {
    const cfg = await this.getConfig(establishmentId);
    if (!cfg.sessionId) {
      return {
        provider: cfg.provider || 'log',
        connected: false,
        sessionId: null,
        status: 'idle',
      };
    }
    try {
      const client = this.client(cfg);
      const s = await client.getSession(cfg.sessionId);
      const st = (s.status || s.state || '').toLowerCase();
      const connected = ['connected', 'ready', 'authenticated', 'open'].some((x) => st.includes(x));
      return {
        provider: cfg.provider || 'openwa',
        connected,
        sessionId: cfg.sessionId,
        status: s.status || s.state || 'unknown',
      };
    } catch (e) {
      return {
        provider: cfg.provider || 'openwa',
        connected: false,
        sessionId: cfg.sessionId,
        status: 'error',
        error: e instanceof Error ? e.message : 'erro',
      };
    }
  }

  async disconnect(establishmentId: string) {
    const cfg = await this.getConfig(establishmentId);
    if (cfg.sessionId) {
      try {
        await this.client(cfg).stopSession(cfg.sessionId);
      } catch {
        /* ignore */
      }
    }
    await this.saveConfig(establishmentId, {
      ...cfg,
      sessionId: '',
    });
    return { ok: true };
  }

  async sendTest(establishmentId: string, phone: string, text?: string) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) throw new BadRequestException('Telefone inválido');
    const cfg = await this.getConfig(establishmentId);
    if (!cfg.sessionId) throw new BadRequestException('Ligue a sessão WhatsApp primeiro');
    const body = text || 'Teste ArenaSport — WhatsApp ligado.';
    await this.client(cfg).sendText(cfg.sessionId, digits, body);
    return { ok: true };
  }
}
