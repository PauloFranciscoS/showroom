import { Module, forwardRef } from '@nestjs/common';
import { TvController } from './tv.controller';
import { TvService } from './tv.service';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [forwardRef(() => RealtimeModule)],
  controllers: [TvController],
  providers: [TvService],
  exports: [TvService],
})
export class TvModule {}
