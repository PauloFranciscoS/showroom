import { Module, forwardRef } from '@nestjs/common';
import { LicenseController } from './license.controller';
import { LicenseService } from './license.service';
import { LicenseSyncService } from './license-sync.service';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [forwardRef(() => RealtimeModule)],
  controllers: [LicenseController],
  providers: [LicenseService, LicenseSyncService],
  exports: [LicenseService],
})
export class LicenseModule {}
