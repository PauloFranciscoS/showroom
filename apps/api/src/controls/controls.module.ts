import { Module, forwardRef } from '@nestjs/common';
import { ControlsController } from './controls.controller';
import { ControlsService } from './controls.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { MatchesModule } from '../matches/matches.module';

@Module({
  imports: [forwardRef(() => RealtimeModule), forwardRef(() => MatchesModule)],
  controllers: [ControlsController],
  providers: [ControlsService],
  exports: [ControlsService],
})
export class ControlsModule {}
