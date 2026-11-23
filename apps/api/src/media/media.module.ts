import { Module, forwardRef } from '@nestjs/common';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { GdriveService } from './gdrive.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { AuditModule } from '../audit/audit.module';
import { CourtStateModule } from '../court-state/court-state.module';

@Module({
  imports: [forwardRef(() => RealtimeModule), AuditModule, CourtStateModule],
  controllers: [MediaController],
  providers: [MediaService, GdriveService],
  exports: [MediaService, GdriveService],
})
export class MediaModule {}
