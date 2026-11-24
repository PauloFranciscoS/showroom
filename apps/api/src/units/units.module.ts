import { Module } from '@nestjs/common';
import { UnitsController } from './units.controller';
import { UnitsService } from './units.service';
import { AuditModule } from '../audit/audit.module';
import { LicenseModule } from '../license/license.module';

@Module({
  imports: [AuditModule, LicenseModule],
  controllers: [UnitsController],
  providers: [UnitsService],
  exports: [UnitsService],
})
export class UnitsModule {}
