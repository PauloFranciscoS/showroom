import { apiKeyPreview, hashApiKey, sealConfig } from '../common/secret-box';
import { assertAllowedStoragePath } from '../media/storage-path.util';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { UpdateEstablishmentDto } from './dto/update-establishment.dto';
import { DEFAULT_BUSINESS_HOURS } from '../notifications/business-hours';
import { generateToken } from '../common/crypto.util';
import { normalizeLogoUrl } from '../media/logo-url.util';

function redactMediaConfig(cfg: unknown) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const c = { ...(cfg as Record<string, unknown>) };
  if (c.s3 && typeof c.s3 === 'object') {
    const s3 = { ...(c.s3 as Record<string, unknown>) };
    if (typeof s3.secretAccessKey === 'string' && s3.secretAccessKey) {
      s3.secretAccessKey = '••••••••';
    }
    c.s3 = s3;
  }
  if (c.gdrive && typeof c.gdrive === 'object') {
    const g = { ...(c.gdrive as Record<string, unknown>) };
    const connected = Boolean(g.refreshToken || g.connected);
    if (g.refreshToken) g.refreshToken = '••••••••';
    if (g.accessToken) g.accessToken = '••••••••';
    if (g.clientSecret) g.clientSecret = '••••••••';
    g.connected = connected;
    c.gdrive = g;
  }
  if (typeof c.networkPassword === 'string' && c.networkPassword) {
    c.networkPassword = '••••••••';
  }
  if (c.cloudflare && typeof c.cloudflare === 'object') {
    const cf = { ...(c.cloudflare as Record<string, unknown>) };
    if (typeof cf.secretAccessKey === 'string' && cf.secretAccessKey) {
      cf.secretAccessKey = '••••••••';
    }
    c.cloudflare = cf;
  }
  return c;
}

function redactWhatsappConfig(cfg: unknown) {
  const defaults = {
    provider: 'log' as const,
    baseUrl: '',
    apiKey: '',
    sessionId: '',
    sessionName: 'arenasport',
    reminderEnabled: true,
    feedbackEnabled: true,
    reminderText: '',
    feedbackText: '',
  };
  if (!cfg || typeof cfg !== 'object') return defaults;
  const c = { ...defaults, ...(cfg as Record<string, unknown>) };
  if (typeof c.apiKey === 'string' && c.apiKey) {
    c.apiKey = '••••••••';
  } else {
    c.apiKey = '';
  }
  return c;
}

function redactEmailConfig(cfg: unknown) {
  if (!cfg || typeof cfg !== 'object') {
    return {
      enabled: false,
      host: '',
      port: 587,
      secure: false,
      user: '',
      password: '',
      from: '',
      fromName: '',
      replyTo: '',
    };
  }
  const c = { ...(cfg as Record<string, unknown>) };
  if (typeof c.password === 'string' && c.password) {
    c.password = '••••••••';
  } else {
    c.password = '';
  }
  return {
    enabled: Boolean(c.enabled),
    host: (c.host as string) || '',
    port: typeof c.port === 'number' ? c.port : Number(c.port) || 587,
    secure: Boolean(c.secure),
    user: (c.user as string) || '',
    password: c.password as string,
    from: (c.from as string) || '',
    fromName: (c.fromName as string) || '',
    replyTo: (c.replyTo as string) || '',
  };
}

@Injectable()
export class EstablishmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getMine(establishmentId: string) {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
    });
    if (!est) throw new NotFoundException('Estabelecimento não encontrado');
    const { apiKey, ...rest } = est;
    return {
      ...rest,
      logoUrl: normalizeLogoUrl(est.logoUrl, est.slug),
      businessHours: est.businessHours || DEFAULT_BUSINESS_HOURS,
      mediaConfig: redactMediaConfig(est.mediaConfig) || {
        provider: 'local',
      },
      emailConfig: redactEmailConfig(est.emailConfig),
      whatsappConfig: redactWhatsappConfig(est.whatsappConfig),
      autoStartSessions: est.autoStartSessions ?? true,
      apiKeyConfigured: Boolean(apiKey),
      apiKeyPreview: apiKeyPreview(apiKey),
    };
  }

  async updateMine(establishmentId: string, dto: UpdateEstablishmentDto, actor?: AuditActor) {
    const current = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
    });
    if (!current) throw new NotFoundException('Estabelecimento não encontrado');

    let mediaConfig: Prisma.InputJsonValue | undefined;
    if (dto.mediaConfig !== undefined) {
      const prev = (current.mediaConfig || {}) as Record<string, unknown>;
      const next = { ...dto.mediaConfig } as Record<string, unknown>;
      if (next.s3 && typeof next.s3 === 'object') {
        const s3 = { ...(next.s3 as Record<string, unknown>) };
        const prevS3 = (prev.s3 || {}) as Record<string, unknown>;
        if (s3.secretAccessKey === '••••••••' || s3.secretAccessKey === '') {
          s3.secretAccessKey = prevS3.secretAccessKey || '';
        }
        next.s3 = s3;
      }
      if (next.gdrive && typeof next.gdrive === 'object') {
        const g = { ...(next.gdrive as Record<string, unknown>) };
        const prevG = (prev.gdrive || {}) as Record<string, unknown>;
        if (g.refreshToken === '••••••••' || g.refreshToken === '') {
          g.refreshToken = prevG.refreshToken || '';
        }
        if (g.accessToken === '••••••••' || g.accessToken === '') {
          g.accessToken = prevG.accessToken || '';
        }
        if (g.clientSecret === '••••••••' || g.clientSecret === '') {
          g.clientSecret = prevG.clientSecret || '';
        }
        next.gdrive = g;
      }
      if (next.networkPassword === '••••••••' || next.networkPassword === '') {
        next.networkPassword = (prev.networkPassword as string) || '';
      }
      if (next.cloudflare && typeof next.cloudflare === 'object') {
        const cf = { ...(next.cloudflare as Record<string, unknown>) };
        const prevCf = (prev.cloudflare || {}) as Record<string, unknown>;
        if (cf.secretAccessKey === '••••••••' || cf.secretAccessKey === '') {
          cf.secretAccessKey = prevCf.secretAccessKey || '';
        }
        next.cloudflare = cf;
      }
      for (const key of ['localPath', 'networkPath'] as const) {
        const path = next[key];
        if (typeof path === 'string' && path.trim()) next[key] = assertAllowedStoragePath(path);
      }
      mediaConfig = sealConfig('mediaConfig', next) as Prisma.InputJsonValue;
    }

    let emailConfig: Prisma.InputJsonValue | undefined;
    if (dto.emailConfig !== undefined) {
      const prev = (current.emailConfig || {}) as Record<string, unknown>;
      const next = { ...dto.emailConfig } as Record<string, unknown>;
      if (next.password === '••••••••' || next.password === '') {
        next.password = (prev.password as string) || '';
      }
      emailConfig = sealConfig('emailConfig', next) as Prisma.InputJsonValue;
    }

    let whatsappConfig: Prisma.InputJsonValue | undefined;
    if (dto.whatsappConfig !== undefined) {
      const prev = (current.whatsappConfig || {}) as Record<string, unknown>;
      const next = { ...dto.whatsappConfig } as Record<string, unknown>;
      if (next.apiKey === '••••••••' || next.apiKey === '') {
        next.apiKey = (prev.apiKey as string) || '';
      }
      whatsappConfig = sealConfig('whatsappConfig', next) as Prisma.InputJsonValue;
    }

    let defaultPlaylistId: string | null | undefined;
    if (dto.defaultPlaylistId !== undefined) {
      if (dto.defaultPlaylistId === null || dto.defaultPlaylistId === '') {
        defaultPlaylistId = null;
      } else {
        const pl = await this.prisma.playlist.findFirst({
          where: { id: dto.defaultPlaylistId, establishmentId },
        });
        if (!pl) throw new BadRequestException('Playlist de propaganda padrão não encontrada');
        defaultPlaylistId = pl.id;
      }
    }

    const updated = await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: {
        name: dto.name?.trim() || undefined,
        ...(defaultPlaylistId !== undefined ? { defaultPlaylistId } : {}),
        logoUrl:
          dto.logoUrl === undefined
            ? undefined
            : dto.logoUrl === null || dto.logoUrl === ''
              ? null
              : dto.logoUrl,
        timezone: dto.timezone,
        businessHours:
          dto.businessHours === undefined
            ? undefined
            : (dto.businessHours as Prisma.InputJsonValue),
        contactEmail: dto.contactEmail === undefined ? undefined : dto.contactEmail,
        autoStartSessions: dto.autoStartSessions,
        sessionGraceMin: dto.sessionGraceMin,
        preGameLeadMin: dto.preGameLeadMin,
        broadcastTickerMessage:
          dto.broadcastTickerMessage === undefined
            ? undefined
            : dto.broadcastTickerMessage === null || dto.broadcastTickerMessage === ''
              ? null
              : dto.broadcastTickerMessage.trim(),
        mediaConfig,
        emailConfig,
        whatsappConfig,
      },
    });

    if (
      actor &&
      (dto.name !== undefined ||
        dto.logoUrl !== undefined ||
        dto.emailConfig !== undefined ||
        dto.whatsappConfig !== undefined ||
        dto.timezone ||
        dto.businessHours ||
        dto.autoStartSessions !== undefined ||
        dto.sessionGraceMin !== undefined ||
        dto.preGameLeadMin !== undefined ||
        dto.defaultPlaylistId !== undefined ||
        dto.broadcastTickerMessage !== undefined ||
        dto.mediaConfig !== undefined)
    ) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Establishment',
        entityId: establishmentId,
        summary: 'Configuração do estabelecimento atualizada',
      });
    }

    return this.publicEst(updated);
  }

  async setLogoUrl(establishmentId: string, logoUrl: string, actor?: AuditActor) {
    const updated = await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { logoUrl },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Establishment',
        entityId: establishmentId,
        summary: 'Logo do estabelecimento atualizado',
      });
    }
    return this.publicEst(updated);
  }

  private publicEst(updated: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    timezone: string;
    businessHours: Prisma.JsonValue;
    contactEmail: string | null;
    autoStartSessions: boolean;
    sessionGraceMin: number;
    preGameLeadMin: number;
    defaultPlaylistId: string | null;
    broadcastTickerMessage: string | null;
    mediaConfig: Prisma.JsonValue;
    emailConfig: Prisma.JsonValue;
    whatsappConfig: Prisma.JsonValue;
    apiKey: string | null;
    updatedAt: Date;
  }) {
    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      logoUrl: normalizeLogoUrl(updated.logoUrl, updated.slug),
      timezone: updated.timezone,
      businessHours: updated.businessHours,
      contactEmail: updated.contactEmail,
      autoStartSessions: updated.autoStartSessions,
      sessionGraceMin: updated.sessionGraceMin ?? 5,
      preGameLeadMin: updated.preGameLeadMin ?? 15,
      defaultPlaylistId: updated.defaultPlaylistId,
      broadcastTickerMessage: updated.broadcastTickerMessage,
      mediaConfig: redactMediaConfig(updated.mediaConfig),
      emailConfig: redactEmailConfig(updated.emailConfig),
      whatsappConfig: redactWhatsappConfig(updated.whatsappConfig),
      apiKeyConfigured: Boolean(updated.apiKey),
      apiKeyPreview: apiKeyPreview(updated.apiKey),
      updatedAt: updated.updatedAt,
    };
  }

  /**
   * Gera ou regenera a API key de integração externa (agenda).
   * A chave completa só é devolvida nesta resposta.
   */
  async rotateApiKey(establishmentId: string, actor?: AuditActor) {
    const current = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
    });
    if (!current) throw new NotFoundException('Estabelecimento não encontrado');

    const apiKey = generateToken(24);
    // Só o hash fica no banco; a chave completa aparece uma única vez nesta resposta.
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { apiKey: hashApiKey(apiKey) },
    });

    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Establishment',
        entityId: establishmentId,
        summary: current.apiKey
          ? 'API key de integração regenerada'
          : 'API key de integração gerada',
      });
    }

    return {
      apiKey,
      apiKeyPreview: `…${apiKey.slice(-8)}`,
      apiKeyConfigured: true,
      usage: {
        header: 'X-Api-Key',
        endpoint: 'POST /api/integrations/bookings',
        description:
          'Permite que sistemas externos (site, ERP, app) criem ou atualizem reservas na agenda deste estabelecimento.',
      },
    };
  }

  /**
   * Retorna informações públicas do estabelecimento para a tela de login.
   * Busca o primeiro estabelecimento (single-tenant por instância).
   * Em ambientes de demonstração, retorna apenas a marca do produto.
   */
  async getPublicInfo() {
    const est = await this.prisma.establishment.findFirst({
      select: {
        name: true,
        logoUrl: true,
        slug: true,
      },
    });
    
    if (!est) {
      return {
        name: null,
        logoUrl: null,
      };
    }

    // Ambientes demo não exibem nome de estabelecimento
    const brandName = process.env.BRAND_NAME || '';
    const isGenericDemo = 
      !est.name ||
      est.name === brandName ||
      est.name.toLowerCase().includes('showroom') ||
      est.name.toLowerCase().includes('demo') ||
      est.name.toLowerCase().includes('josepan');

    return {
      name: isGenericDemo ? null : est.name,
      logoUrl: isGenericDemo ? null : normalizeLogoUrl(est.logoUrl, est.slug),
    };
  }
}
