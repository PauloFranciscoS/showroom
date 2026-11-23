import { Module, forwardRef } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';
import { TvModule } from '../tv/tv.module';
import { CourtStateModule } from '../court-state/court-state.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [forwardRef(() => TvModule), CourtStateModule, AuthModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
