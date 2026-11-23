import { Module, forwardRef } from '@nestjs/common';
import { DisplaysController } from './displays.controller';
import { DisplaysService } from './displays.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { AuditModule } from '../audit/audit.module';
import { PlaylistsModule } from '../playlists/playlists.module';

@Module({
  imports: [forwardRef(() => RealtimeModule), AuditModule, PlaylistsModule],
  controllers: [DisplaysController],
  providers: [DisplaysService],
  exports: [DisplaysService],
})
export class DisplaysModule {}
