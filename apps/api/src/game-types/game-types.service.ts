import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PRESET_GAME_TYPES, type GameTypeRules } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreateGameTypeDto } from './dto/create-game-type.dto';
import { UpdateGameTypeDto } from './dto/update-game-type.dto';
import { asJson } from '../common/json.util';

function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

function heuristicRules(name: string): { rules: GameTypeRules; explanation: string; source: 'heuristic' } {
  const n = name.toLowerCase();
  if (n.includes('tênis') || n.includes('tenis') || n.includes('tennis')) {
    return {
      rules: {
        kind: 'tennis',
        pointSequence: [0, 15, 30, 40],
        useAdvantage: true,
        setsToWin: 2,
        maxSets: 3,
      },
      explanation:
        'Tênis clássico: games 0-15-30-40 com vantagem; normalmente melhor de 3 sets.',
      source: 'heuristic',
    };
  }
  if (n.includes('bitênis') || n.includes('bitenis') || n.includes('beach tennis')) {
    return {
      rules: {
        kind: 'bitennis',
        pointSequence: [0, 15, 30, 40],
        useAdvantage: true,
        setsToWin: 2,
        maxSets: 3,
      },
      explanation: 'Bitênis / beach tennis costuma seguir contagem estilo tênis com vantagem.',
      source: 'heuristic',
    };
  }
  if (n.includes('vôlei') || n.includes('volei') || n.includes('volleyball')) {
    return {
      rules: {
        kind: 'volleyball',
        pointsToWin: 25,
        winBy: 2,
        setsToWin: 3,
        maxSets: 5,
        decidingSetPointsToWin: 15,
      },
      explanation:
        'Vôlei: sets a 25 pontos (diferença de 2); set decisivo a 15; melhor de 5 sets.',
      source: 'heuristic',
    };
  }
  return {
    rules: {
      kind: 'simple',
      pointsToWin: 11,
      winBy: 2,
      setsToWin: 1,
      maxSets: 1,
    },
    explanation:
      'Modalidade genérica: pontuação simples até 11 (ganha por 2). Ajuste as regras conforme o desporto.',
    source: 'heuristic',
  };
}

@Injectable()
export class GameTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(establishmentId: string) {
    return this.prisma.gameType.findMany({
      // Modalidades arquivadas ficam fora da lista (só referenciadas por partidas antigas).
      where: { establishmentId, archivedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async create(establishmentId: string, dto: CreateGameTypeDto, actor?: AuditActor) {
    const slug = dto.slug.trim();
    // Slug de uma modalidade arquivada: reativa-a com os dados novos (o slug é único por estabelecimento).
    const archived = await this.prisma.gameType.findFirst({
      where: { establishmentId, slug, archivedAt: { not: null } },
    });
    const data = { name: dto.name.trim(), slug, rules: dto.rules as object };
    const created = archived
      ? await this.prisma.gameType.update({ where: { id: archived.id }, data: { ...data, archivedAt: null } })
      : await this.prisma.gameType.create({ data: { establishmentId, ...data } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'GameType',
        entityId: created.id,
        summary: `Modalidade criada: ${created.name}`,
        after: created,
      });
    }
    return created;
  }

  async update(
    establishmentId: string,
    id: string,
    dto: UpdateGameTypeDto,
    actor?: AuditActor,
  ) {
    const before = await this.prisma.gameType.findFirst({ where: { id, establishmentId } });
    if (!before) throw new NotFoundException('Tipo de jogo não encontrado');
    const updated = await this.prisma.gameType.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        slug: dto.slug?.trim(),
        rules: dto.rules as object | undefined,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'GameType',
        entityId: id,
        summary: `Modalidade atualizada: ${updated.name}`,
        before,
        after: updated,
      });
    }
    return updated;
  }

  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.prisma.gameType.findFirst({ where: { id, establishmentId } });
    if (!before) throw new NotFoundException('Tipo de jogo não encontrado');
    const inUse = await this.prisma.court.count({ where: { defaultGameTypeId: id } });
    const matches = await this.prisma.match.count({
      where: { gameTypeId: id, status: { in: ['pending', 'active'] } },
    });
    if (inUse > 0 || matches > 0) {
      throw new BadRequestException(
        'Modalidade em uso (quadra padrão ou partida ativa). Remova as ligações primeiro.',
      );
    }
    // Usada em partidas antigas → arquiva (o histórico mantém a referência); senão apaga.
    const history = await this.prisma.match.count({ where: { gameTypeId: id } });
    if (history > 0) {
      await this.prisma.gameType.update({ where: { id }, data: { archivedAt: new Date() } });
    } else {
      await this.prisma.gameType.delete({ where: { id } });
    }
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'GameType',
        entityId: id,
        summary: `Modalidade removida: ${before.name}`,
        before,
      });
    }
    return { ok: true };
  }

  async ensurePresets(establishmentId: string) {
    for (const preset of PRESET_GAME_TYPES) {
      await this.prisma.gameType.upsert({
        where: {
          establishmentId_slug: { establishmentId, slug: preset.slug },
        },
        create: {
          establishmentId,
          name: preset.name,
          slug: preset.slug,
          rules: preset.rules as object,
        },
        update: {
          name: preset.name,
          rules: preset.rules as object,
          // Restaurar presets é explícito: um preset arquivado volta.
          archivedAt: null,
        },
      });
    }
    return this.list(establishmentId);
  }

  async getRules(gameTypeId: string): Promise<GameTypeRules> {
    const gt = await this.prisma.gameType.findUnique({ where: { id: gameTypeId } });
    if (!gt) throw new NotFoundException('Tipo de jogo não encontrado');
    return asJson<GameTypeRules>(gt.rules);
  }

  /**
   * Sugere regras de placar via LLM (OPENAI_API_KEY / LLM_*) ou heurística local.
   */
  async suggestRules(name: string, notes?: string) {
    const fallback = heuristicRules(name);
    const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY;
    const baseUrl = (process.env.LLM_API_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const model = process.env.LLM_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini';

    if (!apiKey) {
      return {
        ...fallback,
        suggestedSlug: slugify(name),
        suggestedName: name.trim(),
      };
    }

    try {
      const prompt = `És especialista em desportos e sistemas de placar digitais.
Modalidade: "${name}".
${notes ? `Notas: ${notes}` : ''}
Responde APENAS JSON válido (sem markdown) com este formato:
{
  "name": "nome limpo",
  "slug": "slug-kebab",
  "explanation": "2-4 frases sobre como funciona o placar",
  "rules": {
    "kind": "tennis"|"bitennis"|"volleyball"|"simple",
    "pointSequence": [0,15,30,40],
    "useAdvantage": true,
    "pointsToWin": 25,
    "winBy": 2,
    "maxSets": 5,
    "setsToWin": 3,
    "decidingSetPointsToWin": 15
  }
}
Usa só os campos relevantes para o kind escolhido.`;

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Respondes só JSON válido para o ArenaSport.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!res.ok) {
        return { ...fallback, suggestedSlug: slugify(name), suggestedName: name.trim(), aiError: await res.text() };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        return { ...fallback, suggestedSlug: slugify(name), suggestedName: name.trim() };
      }
      const parsed = JSON.parse(content) as {
        name?: string;
        slug?: string;
        explanation?: string;
        rules?: GameTypeRules;
      };
      if (!parsed.rules?.kind) {
        return { ...fallback, suggestedSlug: slugify(name), suggestedName: name.trim() };
      }
      return {
        suggestedName: parsed.name || name.trim(),
        suggestedSlug: parsed.slug || slugify(parsed.name || name),
        explanation: parsed.explanation || fallback.explanation,
        rules: parsed.rules,
        source: 'ai' as const,
      };
    } catch {
      return { ...fallback, suggestedSlug: slugify(name), suggestedName: name.trim() };
    }
  }
}
