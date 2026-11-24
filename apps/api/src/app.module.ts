import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { loggerConfig } from './observability/logger.config';
import { sentryEnabled } from './observability/instrument';
import { PrismaModule } from './prisma/prisma.module';
import { CourtStateModule } from './court-state/court-state.module';
import { AuthModule } from './auth/auth.module';
import { EstablishmentsModule } from './establishments/establishments.module';
import { CourtsModule } from './courts/courts.module';
import { GameTypesModule } from './game-types/game-types.module';
import { TvModule } from './tv/tv.module';
import { MatchesModule } from './matches/matches.module';
import { ControlsModule } from './controls/controls.module';
import { SessionsModule } from './sessions/sessions.module';
import { LayoutModule } from './layout/layout.module';
import { MediaModule } from './media/media.module';
import { RealtimeModule } from './realtime/realtime.module';
import { UsersModule } from './users/users.module';
import { BookingsModule } from './bookings/bookings.module';
import { DisplaysModule } from './displays/displays.module';
import { UnitsModule } from './units/units.module';
import { SchedulesModule } from './schedules/schedules.module';
import { LicenseModule } from './license/license.module';
import { NotificationsModule } from './notifications/notifications.module';
import { FeedbackModule } from './feedback/feedback.module';
import { AuditModule } from './audit/audit.module';
import { PlaylistsModule } from './playlists/playlists.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { HealthController } from './health.controller';
import { RetentionModule } from './retention/retention.module';
import { IntegrityCheckService } from './integrity-check.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggerModule.forRoot(loggerConfig()),
    SentryModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    PrismaModule,
    CourtStateModule,
    AuthModule,
    EstablishmentsModule,
    CourtsModule,
    GameTypesModule,
    TvModule,
    MatchesModule,
    ControlsModule,
    SessionsModule,
    LayoutModule,
    MediaModule,
    RealtimeModule,
    UsersModule,
    BookingsModule,
    DisplaysModule,
    UnitsModule,
    SchedulesModule,
    LicenseModule,
    PlaylistsModule,
    NotificationsModule,
    FeedbackModule,
    AuditModule,
    WhatsappModule,
    RetentionModule,
  ],
  controllers: [HealthController],
  providers: [
    IntegrityCheckService,
    // Reporta exceções não tratadas ao Sentry — só registado com SENTRY_DSN (sem DSN o comportamento fica igual ao de antes).
    ...(sentryEnabled ? [{ provide: APP_FILTER, useClass: SentryGlobalFilter }] : []),
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
