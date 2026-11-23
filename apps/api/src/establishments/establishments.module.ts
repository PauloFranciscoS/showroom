import { Module, forwardRef } from '@nestjs/common';
import { EstablishmentsController } from './establishments.controller';
import { EstablishmentsService } from './establishments.service';
import { SecretsMigrationService } from './secrets-migration.service';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';

@Module({
  imports: [AuditModule, forwardRef(() => MediaModule)],
  controllers: [EstablishmentsController],
  providers: [EstablishmentsService, SecretsMigrationService],
  exports: [EstablishmentsService],
})
export class EstablishmentsModule {}
