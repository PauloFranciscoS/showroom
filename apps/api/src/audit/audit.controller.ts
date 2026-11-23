import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuditService } from './audit.service';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('owner', 'admin')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @CurrentUser() user: { establishmentId: string },
    @Query('take') take?: string,
    @Query('entityType') entityType?: string,
  ) {
    return this.audit.list(
      user.establishmentId,
      // Número inválido → 100; sempre entre 1 e 500.
      Math.min(Math.max(Number.parseInt(take ?? '', 10) || 100, 1), 500),
      entityType || undefined,
    );
  }
}
