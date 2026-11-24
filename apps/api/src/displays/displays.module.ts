import { Module, forwardRef } from '@nestjs/common';
import { DisplaysController } from './displays.controller';
import { DisplaysService } from './displays.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { AuditModule } from '../audit/audit.module';
import { PlaylistsModule } from '../playlists/playlists.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { LicenseModule } from '../license/license.module';

@Module({
  imports: [
    forwardRef(() => RealtimeModule),
    AuditModule,
    PlaylistsModule,
    SchedulesModule,
    LicenseModule,
  ],
  controllers: [DisplaysController],
  providers: [DisplaysService],
  exports: [DisplaysService],
})
export class DisplaysModule {}
