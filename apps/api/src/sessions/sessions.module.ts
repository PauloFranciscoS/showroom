import { Module, forwardRef } from '@nestjs/common';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { ControlsModule } from '../controls/controls.module';
import { MatchesModule } from '../matches/matches.module';
import { FeedbackModule } from '../feedback/feedback.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    forwardRef(() => RealtimeModule),
    forwardRef(() => ControlsModule),
    forwardRef(() => MatchesModule),
    forwardRef(() => FeedbackModule),
    AuditModule,
  ],
  controllers: [SessionsController],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
