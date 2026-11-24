/**
 * Garante estabelecimento + admin no boot (produção Coolify).
 * Idempotente: cria se faltar, atualiza a senha se já existir.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { randomBytes } = require('crypto');

const EMAIL = process.env.ADMIN_EMAIL || 'admin@arenasport.local';
const PASSWORD = resolveAdminPassword();

/**
 * ADMIN_PASSWORD é obrigatório (sem valor padrão público).
 * Em produção: mínimo 12 caracteres e diferente da senha de exemplo antiga.
 */
function resolveAdminPassword() {
  const value = (process.env.ADMIN_PASSWORD || '').trim();
  const weak = new Set(['Paulinho@Santos', 'admin', 'admin123', 'password', '12345678']);
  if (!value) {
    console.error('[ensure-admin-password] ADMIN_PASSWORD não definido — defina uma senha forte no Coolify');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && (value.length < 12 || weak.has(value))) {
    console.error('[ensure-admin-password] ADMIN_PASSWORD fraco: use 12+ caracteres e não reutilize a senha de exemplo');
    process.exit(1);
  }
  return value;
}
const ADMIN_NAME = process.env.ADMIN_NAME || 'Administrador';
const EST_SLUG = process.env.ESTABLISHMENT_SLUG || 'arena-demo';
const EST_NAME = process.env.ESTABLISHMENT_NAME || 'Arena Demo';

function token(bytes = 16) {
  return randomBytes(bytes).toString('hex');
}

/**
 * Defaults do modo sinalização (padaria/farmácia/etc.): sem quadras nem modalidades.
 * Deixa pronto o essencial de divulgação — uma playlist padrão e uma TV para parear.
 * Idempotente: não duplica se já existir.
 */
async function ensureSignageDefaults(prisma, establishment) {
  let playlist = await prisma.playlist.findFirst({
    where: { establishmentId: establishment.id },
    orderBy: { createdAt: 'asc' },
  });
  if (!playlist) {
    playlist = await prisma.playlist.create({
      data: {
        establishmentId: establishment.id,
        name: 'Vitrine',
        tickerMessage: `Bem-vindo à ${establishment.name}`,
        items: [],
      },
    });
  }
  // TVs sem playlist própria caem nesta playlist padrão do estabelecimento.
  if (!establishment.defaultPlaylistId) {
    await prisma.establishment.update({
      where: { id: establishment.id },
      data: { defaultPlaylistId: playlist.id },
    });
  }
  // Unidade padrão (local/filial) onde ficam as TVs.
  let unit = await prisma.unit.findFirst({
    where: { establishmentId: establishment.id, archivedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (!unit) {
    unit = await prisma.unit.create({
      data: { establishmentId: establishment.id, name: establishment.name || 'Loja' },
    });
  }
  const screen = await prisma.displayScreen.findFirst({
    where: { establishmentId: establishment.id },
  });
  if (!screen) {
    await prisma.displayScreen.create({
      data: {
        establishmentId: establishment.id,
        name: 'TV da Loja',
        unitId: unit.id,
        playlist: [],
        playlistId: playlist.id,
      },
    });
  } else if (!screen.unitId) {
    await prisma.displayScreen.update({
      where: { id: screen.id },
      data: { unitId: unit.id },
    });
  }
  await ensureSignageMedia(prisma, establishment);
}

/**
 * Aponta a mídia do cliente para uma pasta própria no Cloudflare R2 (separada de
 * outros clientes/produtos, ex.: a pasta do ArenaSport). Só age se vier por ambiente e
 * ainda não houver mediaConfig (não sobrescreve ajustes feitos no painel). O segredo vai
 * em texto puro: a API o cifra no arranque (SecretsMigrationService).
 */
async function ensureSignageMedia(prisma, establishment) {
  if ((process.env.MEDIA_PROVIDER || '').trim().toLowerCase() !== 'cloudflare') return;
  if (establishment.mediaConfig) return;
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const bucket = (process.env.R2_BUCKET || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const publicBaseUrl = (process.env.R2_PUBLIC_BASE_URL || '').trim();
  // Pasta do cliente no bucket. Default = slug do estabelecimento (ex.: "josepan").
  const folderPath = (process.env.MEDIA_FOLDER || establishment.slug || 'media').trim();
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    console.warn('[ensure-admin-password] MEDIA_PROVIDER=cloudflare sem R2_* completos — mídia fica em disco até configurar no painel');
    return;
  }
  await prisma.establishment.update({
    where: { id: establishment.id },
    data: {
      mediaConfig: {
        provider: 'cloudflare',
        cloudflare: { accountId, bucket, accessKeyId, secretAccessKey, publicBaseUrl, folderPath },
      },
    },
  });
  console.log(`[ensure-admin-password] Mídia Cloudflare R2: bucket ${bucket}, pasta ${folderPath}`);
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const establishment = await prisma.establishment.upsert({
      where: { slug: EST_SLUG },
      create: { name: EST_NAME, slug: EST_SLUG },
      update: { name: EST_NAME },
    });

    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: EMAIL },
      create: {
        email: EMAIL,
        name: ADMIN_NAME,
        role: 'owner',
        passwordHash,
        establishmentId: establishment.id,
      },
      update: {
        passwordHash,
        name: ADMIN_NAME,
        role: 'owner',
        establishmentId: establishment.id,
      },
    });

    const PRODUCT_MODE =
      (process.env.PRODUCT_MODE || '').trim().toLowerCase() === 'signage' ? 'signage' : 'arena';

    if (PRODUCT_MODE === 'signage') {
      await ensureSignageDefaults(prisma, establishment);
      console.log(`[ensure-admin-password] OK (signage) — login ${EMAIL} (senha via ADMIN_PASSWORD)`);
      return;
    }

    let PRESET_GAME_TYPES = [];
    let DEFAULT_LAYOUT = { zones: [] };
    try {
      const shared = require('@arenasport/shared');
      PRESET_GAME_TYPES = shared.PRESET_GAME_TYPES || [];
      DEFAULT_LAYOUT = shared.DEFAULT_LAYOUT || DEFAULT_LAYOUT;
    } catch (err) {
      console.warn('[ensure-admin-password] shared indisponível; só admin será criado:', err.message);
    }

    for (const preset of PRESET_GAME_TYPES) {
      await prisma.gameType.upsert({
        where: {
          establishmentId_slug: { establishmentId: establishment.id, slug: preset.slug },
        },
        create: {
          establishmentId: establishment.id,
          name: preset.name,
          slug: preset.slug,
          rules: preset.rules,
        },
        update: {
          name: preset.name,
          rules: preset.rules,
        },
      });
    }

    const volleyball = await prisma.gameType.findUnique({
      where: { establishmentId_slug: { establishmentId: establishment.id, slug: 'volleyball' } },
    });
    const tennis = await prisma.gameType.findUnique({
      where: { establishmentId_slug: { establishmentId: establishment.id, slug: 'tennis' } },
    });

    const courtNames = [
      { name: 'Quadra Vôlei', gameTypeId: volleyball?.id },
      { name: 'Quadra Tênis 1', gameTypeId: tennis?.id },
      { name: 'Quadra Tênis 2', gameTypeId: tennis?.id },
      { name: 'Quadra Bitênis', gameTypeId: tennis?.id },
      { name: 'Quadra Multi', gameTypeId: volleyball?.id },
    ];

    for (const c of courtNames) {
      const existing = await prisma.court.findFirst({
        where: { establishmentId: establishment.id, name: c.name },
      });
      const court =
        existing ||
        (await prisma.court.create({
          data: {
            name: c.name,
            establishmentId: establishment.id,
            defaultGameTypeId: c.gameTypeId,
            layout: { create: { config: DEFAULT_LAYOUT } },
            controlSlots: { create: [{ side: 'A' }, { side: 'B' }] },
            tickerItems: {
              create: [
                {
                  text: `Bem-vindo à ${c.name} — ${EST_NAME}`,
                  order: 0,
                  active: true,
                },
                {
                  text: 'Escaneie o QR Code do seu lado para marcar pontos',
                  order: 1,
                  active: true,
                },
              ],
            },
          },
        }));

      const slots = await prisma.controlSlot.findMany({ where: { courtId: court.id } });
      for (const slot of slots) {
        const active = await prisma.controlToken.findFirst({
          where: { slotId: slot.id, active: true },
        });
        if (!active) {
          await prisma.controlToken.create({
            data: { slotId: slot.id, token: token(16), active: true },
          });
        }
      }
    }

    console.log(`[ensure-admin-password] OK — login ${EMAIL} (senha via ADMIN_PASSWORD)`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[ensure-admin-password]', err);
  process.exit(1);
});
