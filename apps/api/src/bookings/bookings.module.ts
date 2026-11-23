import { Module, forwardRef } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { IntegrationsController } from './integrations.controller';
import { BookingsService } from './bookings.service';
import { SessionsModule } from '../sessions/sessions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [forwardRef(() => SessionsModule), NotificationsModule, AuditModule],
  controllers: [BookingsController, IntegrationsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
