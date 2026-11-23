import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { IntegrityCheckService } from './integrity-check.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly integrity: IntegrityCheckService,
  ) {}

  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      service: 'arenasport-api',
      time: new Date().toISOString(),
      // Lista vazia = garantias de integridade do banco presentes.
      integrity: { missing: this.integrity.missing },
    };
  }
}
