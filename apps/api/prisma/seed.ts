import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_LAYOUT, PRESET_GAME_TYPES } from '@arenasport/shared';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

function token(bytes = 16) {
  return randomBytes(bytes).toString('hex');
}

async function main() {
  const slug = 'arena-demo';
  const defaultHours = {
    '1': { open: '08:00', close: '22:00' },
    '2': { open: '08:00', close: '22:00' },
    '3': { open: '08:00', close: '22:00' },
    '4': { open: '08:00', close: '22:00' },
    '5': { open: '08:00', close: '22:00' },
    '6': { open: '08:00', close: '22:00' },
  };
  const establishment = await prisma.establishment.upsert({
    where: { slug },
    create: {
      name: 'Arena Demo',
      slug,
      apiKey: token(24),
      timezone: 'America/Sao_Paulo',
      businessHours: defaultHours,
      contactEmail: 'admin@arenasport.local',
    },
    update: { name: 'Arena Demo' },
  });
  if (!establishment.apiKey) {
    await prisma.establishment.update({
      where: { id: establishment.id },
      data: { apiKey: token(24) },
    });
  }
  if (!establishment.businessHours) {
    await prisma.establishment.update({
      where: { id: establishment.id },
      data: { businessHours: defaultHours, timezone: 'America/Sao_Paulo' },
    });
  }

  const passwordHash = await bcrypt.hash(seedAdminPassword(), 10);
  await prisma.user.upsert({
    where: { email: 'admin@arenasport.local' },
    create: {
      email: 'admin@arenasport.local',
      name: 'Administrador',
      role: 'owner',
      passwordHash,
      establishmentId: establishment.id,
    },
    update: {
      passwordHash,
      name: 'Administrador',
      role: 'owner',
      establishmentId: establishment.id,
    },
  });

  for (const preset of PRESET_GAME_TYPES) {
    await prisma.gameType.upsert({
      where: {
        establishmentId_slug: { establishmentId: establishment.id, slug: preset.slug },
      },
      create: {
        establishmentId: establishment.id,
        name: preset.name,
        slug: preset.slug,
        rules: preset.rules as object,
      },
      update: {
        name: preset.name,
        rules: preset.rules as object,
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
          layout: { create: { config: DEFAULT_LAYOUT as object } },
          controlSlots: { create: [{ side: 'A' }, { side: 'B' }] },
          tickerItems: {
            create: [
              {
                text: `Bem-vindo à ${c.name} — Arena Demo`,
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
        include: { controlSlots: true },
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

  // eslint-disable-next-line no-console
  console.log('Seed OK');
  // eslint-disable-next-line no-console
  console.log('Login: admin@arenasport.local / (senha definida em ADMIN_PASSWORD)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

function seedAdminPassword(): string {
  const value = process.env.ADMIN_PASSWORD?.trim();
  if (!value) {
    throw new Error('Defina ADMIN_PASSWORD no .env antes de correr o seed');
  }
  return value;
}
