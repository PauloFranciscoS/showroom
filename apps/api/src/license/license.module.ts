import { Module } from '@nestjs/common';
import { LicenseController } from './license.controller';
import { LicenseService } from './license.service';
import { LicenseSyncService } from './license-sync.service';

@Module({
  controllers: [LicenseController],
  providers: [LicenseService, LicenseSyncService],
  exports: [LicenseService],
})
export class LicenseModule {}
